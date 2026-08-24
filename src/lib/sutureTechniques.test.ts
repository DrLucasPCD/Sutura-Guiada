import { describe, expect, it } from "vitest";
import {
  SUTURE_TECHNIQUES,
  classifySutureTechnique,
  extractTrajectoryFeatures,
  type TrajectorySample,
} from "./sutureTechniques";

function sampleTrajectory(
  points: Array<[number, number]>,
  interval = 120,
): TrajectorySample[] {
  return points.map(([x, y], index) => ({
    point: { x, y, z: 0 },
    speed: index % 10 < 8 ? 0.16 : 0.01,
    timestamp: index * interval,
  }));
}

describe("sutureTechniques", () => {
  it("mantém cinco técnicas essenciais com quatro etapas", () => {
    expect(SUTURE_TECHNIQUES).toHaveLength(5);
    expect(SUTURE_TECHNIQUES.every((technique) => technique.steps.length === 4)).toBe(true);
  });

  it("extrai direção, continuidade e duração da trajetória", () => {
    const samples = sampleTrajectory(
      Array.from({ length: 50 }, (_, index) => [
        0.2 + index * 0.008,
        0.5 + Math.sin(index / 2) * 0.03,
      ]),
    );
    const features = extractTrajectoryFeatures(samples);

    expect(features.sampleCount).toBe(50);
    expect(features.durationSeconds).toBeGreaterThan(5);
    expect(features.horizontalDominance).toBeGreaterThan(1);
    expect(features.continuity).toBeGreaterThan(0.5);
  });

  it("só classifica depois de uma janela mínima", () => {
    const samples = sampleTrajectory(
      Array.from({ length: 20 }, (_, index) => [0.4 + index * 0.002, 0.5]),
    );
    expect(classifySutureTechnique(samples)).toBeNull();
  });

  it("retorna sugestão e confiança limitada para uma trajetória suficiente", () => {
    const samples = sampleTrajectory(
      Array.from({ length: 70 }, (_, index) => [
        0.2 + index * 0.006,
        0.5 + Math.sin(index / 3) * 0.025,
      ]),
    );
    const prediction = classifySutureTechnique(samples);

    expect(prediction).not.toBeNull();
    expect(prediction!.confidence).toBeGreaterThanOrEqual(0);
    expect(prediction!.confidence).toBeLessThanOrEqual(0.92);
    expect(SUTURE_TECHNIQUES.some((item) => item.id === prediction!.techniqueId)).toBe(true);
  });
});
