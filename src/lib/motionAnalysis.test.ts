import { describe, expect, it } from "vitest";
import {
  assessMotion,
  buildCalibrationProfile,
  calculateSpeed,
  median,
  percentile,
} from "./motionAnalysis";

describe("motionAnalysis", () => {
  it("calcula velocidade normalizada por segundo", () => {
    expect(
      calculateSpeed({ x: 0, y: 0, z: 0 }, { x: 0.2, y: 0, z: 0 }, 500),
    ).toBeCloseTo(0.4);
  });

  it("calcula mediana e percentil sem alterar a entrada", () => {
    const values = [3, 1, 4, 2];
    expect(median(values)).toBe(2.5);
    expect(percentile(values, 0.75)).toBe(3);
    expect(values).toEqual([3, 1, 4, 2]);
  });

  it("cria uma calibração individual", () => {
    const profile = buildCalibrationProfile(
      [0.1, 0.2, 0.3, 0.4].map((speed, index) => ({
        speed,
        timestamp: index * 100,
      })),
      "Right",
    );

    expect(profile.sampleCount).toBe(4);
    expect(profile.medianSpeed).toBeCloseTo(0.25);
    expect(profile.comfortableSpeed).toBe(0.4);
  });

  it("identifica movimento rápido em relação à calibração", () => {
    const assessment = assessMotion(
      { x: 0.5, y: 0.5, z: 0 },
      [0.2, 0.22, 0.24, 0.8],
      {
        createdAt: new Date(0).toISOString(),
        dominantHand: "Right",
        medianSpeed: 0.2,
        comfortableSpeed: 0.4,
        sampleCount: 50,
      },
    );

    expect(assessment.tooFast).toBe(true);
    expect(assessment.nearFrameEdge).toBe(false);
  });
});
