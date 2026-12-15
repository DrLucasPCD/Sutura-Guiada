export type Point3D = {
  x: number;
  y: number;
  z: number;
};

export type MotionSample = {
  point?: Point3D;
  speed: number;
  timestamp: number;
};

export type CalibrationProfile = {
  trackingMethod?: "grip-v1";
  speedVariability?: number;
  pauseRatio?: number;
  movementAmplitude?: number;
  createdAt: string;
  dominantHand: "Left" | "Right";
  medianSpeed: number;
  comfortableSpeed: number;
  sampleCount: number;
};

export type MotionAssessment = {
  speed: number;
  steadiness: number;
  nearFrameEdge: boolean;
  tooFast: boolean;
  unstable: boolean;
};

export function distance(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.35);
}

export function calculateSpeed(
  previous: Point3D,
  current: Point3D,
  elapsedMs: number,
): number {
  if (elapsedMs <= 0) return 0;
  return distance(previous, current) / (elapsedMs / 1000);
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

export function percentile(values: number[], quantile: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(quantile * sorted.length) - 1),
  );
  return sorted[index];
}

export function standardDeviation(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    values.length;
  return Math.sqrt(variance);
}

export function buildCalibrationProfile(
  samples: MotionSample[],
  dominantHand: "Left" | "Right",
): CalibrationProfile {
  const speeds = samples
    .map((sample) => sample.speed)
    .filter((speed) => Number.isFinite(speed) && speed >= 0 && speed < 8);

  return {
    trackingMethod: "grip-v1",
    createdAt: new Date().toISOString(),
    dominantHand,
    medianSpeed: median(speeds),
    comfortableSpeed: percentile(speeds, 0.9),
    sampleCount: speeds.length,
    speedVariability: standardDeviation(speeds.filter((speed) => speed > 0.015)),
    pauseRatio: speeds.length ? speeds.filter((speed) => speed <= 0.015).length / speeds.length : 0,
    movementAmplitude: samples.length ? Math.max(0, ...samples.map((sample) => sample.point && samples[0].point ? distance(sample.point, samples[0].point) : 0)) : 0,
  };
}

export function assessMotion(
  wrist: Point3D,
  recentSpeeds: number[],
  profile: CalibrationProfile,
): MotionAssessment {
  const speed = recentSpeeds.at(-1) ?? 0;
  const activeSpeeds = recentSpeeds.filter((value) => value > 0.015);
  const variability = Math.max(0, standardDeviation(activeSpeeds) - (profile.speedVariability ?? 0));
  const reference = Math.max(profile.comfortableSpeed, 0.22);
  const steadiness = Math.round(
    Math.max(0, Math.min(100, 100 - (variability / reference) * 100)),
  );

  return {
    speed,
    steadiness,
    nearFrameEdge:
      wrist.x < 0.08 || wrist.x > 0.92 || wrist.y < 0.08 || wrist.y > 0.92,
    tooFast: speed > Math.max(0.55, reference * 1.65),
    unstable: activeSpeeds.length >= 8 && steadiness < 42,
  };
}
