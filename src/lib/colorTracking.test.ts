import { describe, expect, it } from "vitest";
import { rgbToHsv, sampleColorTarget, trackColor } from "./colorTracking";

function imageWithGreenPatch(): ImageData {
  const width = 20;
  const height = 10;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const green = x >= 12 && x <= 16 && y >= 3 && y <= 7;
      data[index] = green ? 20 : 30;
      data[index + 1] = green ? 220 : 30;
      data[index + 2] = green ? 80 : 30;
      data[index + 3] = 255;
    }
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData;
}

describe("colorTracking", () => {
  it("converte RGB para HSV", () => {
    const green = rgbToHsv({ r: 0, g: 255, b: 0 });
    expect(green.h).toBeCloseTo(120);
    expect(green.s).toBeCloseTo(1);
    expect(green.v).toBeCloseTo(1);
  });

  it("calibra e localiza uma região colorida", () => {
    const image = imageWithGreenPatch();
    const target = sampleColorTarget(image, 14, 5, 1);
    const result = trackColor(image, target, {
      stride: 1,
      minPixels: 4,
      hueTolerance: 8,
      saturationTolerance: 0.15,
      valueTolerance: 0.15,
    });

    expect(result).not.toBeNull();
    expect(result!.x).toBeGreaterThan(0.6);
    expect(result!.y).toBeGreaterThan(0.3);
    expect(result!.confidence).toBeGreaterThan(0);
  });
});
