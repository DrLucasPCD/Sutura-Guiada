import { gripCenter } from "./visualMotion";
import type { Point3D } from "./motionAnalysis";

export type Side = "Left" | "Right";
type Category = { categoryName: string; score: number };
type Observation<T> = { hand: T[]; point: Point3D; time: number };
const sides = ["Left", "Right"] as const;
const distance = (a: Point3D, b: Point3D) => Math.hypot(a.x - b.x, a.y - b.y);

// Return measured frames only. A missing, contradictory or crossing frame cannot
// bridge two motion samples. Two compatible frames are needed after any gap.
export function createHandContinuity<T extends Point3D>() {
  const previous: Partial<Record<Side, Observation<T>>> = {};
  const pending: Partial<Record<Side, Observation<T>>> = {};
  return (landmarks: T[][], labels: Category[][], time: number) => {
    const candidates = landmarks.flatMap((hand, i) => {
      const label = labels[i]?.[0];
      const point = hand.length >= 21 && hand.every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) && gripCenter(hand);
      return point ? [{ hand, point, label, time }] : [];
    });
    const last = { ...previous };
    const accepted: Partial<Record<Side, T[]>> = {};
    for (const side of sides) {
      const matches = candidates.filter(c => c.label?.categoryName === side && c.label.score >= .7);
      const next = matches.length === 1 ? matches[0] : null;
      const old = last[side];
      const other = last[side === "Left" ? "Right" : "Left"];
      const fresh = (p: Observation<T> | undefined) => p && time > p.time && time - p.time <= 350;
      const ambiguous = next && (
        candidates.some(c => c !== next && distance(c.point, next.point) < .10) ||
        (fresh(old) && fresh(other) && old && other &&
         distance(next.point, other.point) + .035 < distance(next.point, old.point)));
      if (!next || ambiguous) {
        delete pending[side];
        continue;
      }
      const prior = pending[side];
      pending[side] = next;
      if (!fresh(prior) || !prior || distance(prior.point, next.point) > .15) continue;
      previous[side] = next;
      accepted[side] = next.hand;
    }
    return accepted;
  };
}
