import type { Point3D } from "./motionAnalysis";

export const handSettings = {
  minHandDetectionConfidence: .38,
  minHandPresenceConfidence: .4,
  minTrackingConfidence: .45,
};

export type Side = "Left" | "Right";
type Category = { categoryName: string; score: number };
type Track = { wrist: Point3D; time: number; streak: number; confirmed: boolean };
const sides = ["Left", "Right"] as const;
const gap = (a: Point3D, b: Point3D) => Math.hypot(a.x - b.x, a.y - b.y);
const valid = (p: Point3D[] | undefined) =>
  p?.length === 21 && p.every(v => [v.x, v.y, v.z].every(Number.isFinite)) &&
  Math.hypot(p[0].x-p[9].x,p[0].y-p[9].y,p[0].z-p[9].z) > .004;

// Adapted from Mapa Clínico, Mão ao Vivo (hand-association.ts).
// Use the wrist to assign a hand; opposing grips can meet during training.
// Raw detector coordinates only. Do not associate using the mirrored preview.
export function createHandContinuity<T extends Point3D>() {
  const tracks = new Map<Side, Track>();
  return (landmarks: T[][], world: Point3D[][], labels: Category[][], time: number) => {
    for (const [side, track] of tracks) if (time - track.time > 480 || time <= track.time) tracks.delete(side);
    const candidates = landmarks.flatMap((hand, i) => {
      const label = labels[i]?.[0];
      return valid(hand) && valid(world[i])
        ? [{ hand, wrist: hand[0], label }]
        : [];
    });
    const last = new Map(tracks);
    const contradicted = candidates.length === 2 && sides.every(s => last.get(s)?.confirmed) &&
      candidates.every(c => {
        const side = c.label?.categoryName;
        if (c.label.score < .68 || (side !== "Left" && side !== "Right")) return false;
        const same = last.get(side)!, other = last.get(side === "Left" ? "Right" : "Left")!;
        return gap(c.wrist, other.wrist) + .075 < gap(c.wrist, same.wrist);
      });
    const closeWrists = candidates.length === 2 && gap(candidates[0].wrist, candidates[1].wrist) < .075;
    const accepted: Partial<Record<Side, T[]>> = {};
    for (const side of sides) {
      const matches = candidates.filter(c => c.label?.categoryName === side && c.label.score >= .68);
      const next = matches.length === 1 && !contradicted && !closeWrists ? matches[0] : undefined;
      const prior = last.get(side);
      const other = last.get(side === "Left" ? "Right" : "Left");
      const otherIsCloser = next && prior?.confirmed && other?.confirmed &&
        gap(next.wrist, other.wrist) + .075 < gap(next.wrist, prior.wrist);
      if (!next || otherIsCloser || (prior?.confirmed && gap(next.wrist, prior.wrist) > .27)) {
        // Keep an unobserved identity briefly to guard against swaps, but drop
        // its continuity. Never feed an old or interpolated sample to scoring.
        const oneDrop = prior?.confirmed && prior.streak >= 3 && candidates.length === 0;
        if (prior) tracks.set(side, { ...prior, streak: oneDrop ? -1 : 0 });
        continue;
      }
      const compatible = prior && time - prior.time <= 350 && gap(next.wrist, prior.wrist) <= .22;
      const recovered = compatible && prior.streak === -1 && next.label.score >= .85 &&
        gap(next.wrist, prior.wrist) < .065;
      const streak = recovered ? 3 : (compatible ? Math.max(0, prior.streak) : 0) + 1;
      tracks.set(side, { wrist: next.wrist, time, streak, confirmed: !!prior?.confirmed || streak >= 3 });
      if (streak >= 3) accepted[side] = next.hand;
    }
    return accepted;
  };
}
