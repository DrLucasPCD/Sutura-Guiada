import { describe, expect, it } from "vitest";
import { videoPoint } from "./videoGeometry";
import { assessMotion, buildCalibrationProfile } from "./motionAnalysis";

describe("Coordenadas e referência pessoal", () => {
  it("compensa o recorte horizontal de vídeo em tela vertical", () => {
    const point = videoPoint(0, 250, 400, 500, 1280, 720, false);
    expect(point.x).toBeCloseTo(0.275);
    expect(point.y).toBeCloseTo(0.5);
    expect(videoPoint(400, 250, 400, 500, 1280, 720, true)).toEqual(point);
  });
  it("mantém o centro e os limites quando a proporção é igual", () => {
    expect(videoPoint(640, 360, 1280, 720, 1280, 720, false)).toEqual({ x: 0.5, y: 0.5 });
    expect(videoPoint(0, 0, 1280, 720, 1280, 720, true)).toEqual({ x: 1, y: 0 });
  });
  it("não penaliza a variabilidade presente na própria calibração", () => {
    const speeds = [0.1, 0.4, 0.12, 0.38, 0.1, 0.4, 0.12, 0.38];
    const profile = buildCalibrationProfile(speeds.map((speed, timestamp) => ({ speed, timestamp })), "Right");
    const result = assessMotion({ x: 0.5, y: 0.5, z: 0 }, speeds, profile);
    expect(result.steadiness).toBe(100);
    expect(result.unstable).toBe(false);
    expect(profile.speedVariability).toBeGreaterThan(0);
  });
});
