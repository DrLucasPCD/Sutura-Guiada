import { calculateSpeed, type Point3D } from "./motionAnalysis";

export type Track = { point: Point3D; time: number };

// Anchor the grip to the palm so a single noisy fingertip has limited influence.
export function gripCenter(hand: Point3D[]): Point3D | null {
  const center = { x: 0, y: 0, z: 0 };
  for (const index of [0, 5, 9, 13, 17, 4, 8]) {
    const p = hand[index];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    const weight = index === 4 || index === 8 ? 0.25 : 0.1;
    center.x += weight * p.x;
    center.y += weight * p.y;
  }
  return center;
}

export function trackMotion(previous: Track | null, raw: Point3D, time: number) {
  const dt = previous ? time - previous.time : 0;
  if (!previous || dt <= 0 || dt > 400 ||
      Math.hypot(raw.x - previous.point.x, raw.y - previous.point.y) > 0.32) {
    return { point: raw, time, speed: 0, restart: true };
  }
  const velocity = calculateSpeed(previous.point, raw, dt);
  // Shorter smoothing window for faster movement, independent of frame rate.
  const tau = 115 / (1 + 6 * velocity);
  const alpha = 1 - Math.exp(-dt / tau);
  const point = {
    x: previous.point.x + alpha * (raw.x - previous.point.x),
    y: previous.point.y + alpha * (raw.y - previous.point.y),
    z: 0,
  };
  return { point, time, speed: calculateSpeed(previous.point, point, dt), restart: false };
}
