import { describe, expect, it } from "vitest";
import { calibrateInstrument, detectInstrument } from "./instrumentTracking";

const LIGHT = [229, 229, 224];
const NEEDLE = [100, 104, 109];
const THREAD = [0, 139, 185];
function frame(width = 320, height = 220) {
  const data = new Uint8ClampedArray(width * height * 4);
  const set = (x: number, y: number, c: number[]) => data.set([...c, 255], (y * width + x) * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) set(x, y, LIGHT);
  return {
    data, width, height, set,
    arc(cx: number, cy: number) {
      for (let deg = 22; deg <= 154; deg++) {
        const angle = deg * Math.PI / 180;
        const x = cx + Math.round(20 * Math.cos(angle)), y = cy - Math.round(20 * Math.sin(angle));
        set(x, y, NEEDLE); set(x + 1, y, NEEDLE);
      }
    },
    thread(start: number, y: number) {
      for (let x = start; x < start + 78; x++) set(x, y + Math.round(9 * Math.sin(x / 21)), THREAD);
    },
  };
}

describe("calibrated instrument recognition", () => {
  it("distinguishes a visible steel-gray curved needle body from one-pixel colored thread", () => {
    const f = frame();
    f.arc(106, 100); f.thread(171, 145);
    const n = calibrateInstrument(f, 106, 80, "needle");
    const t = calibrateInstrument(f, 188, 149, "thread");
    expect(n?.mode).toBe("contrast");
    expect(t?.mode).toBe("color");
    const nd = detectInstrument(f, n!);
    const td = detectInstrument(f, t!);
    expect(nd?.x).toBeCloseTo(106 / f.width, 1);
    expect(td?.x).toBeCloseTo(209 / f.width, 1);
    expect(nd?.points.length).toBeGreaterThan(12);
    expect(td?.points.length).toBeGreaterThan(20);
  });
  it("does not report anything in an empty frame after either calibration", () => {
    const f = frame();
    f.arc(106, 100); f.thread(171, 145);
    for (const [x, y, kind] of [[106, 80, "needle"], [188, 149, "thread"]] as const) {
      const calibration = calibrateInstrument(f, x, y, kind);
      expect(calibration).not.toBeNull();
      expect(detectInstrument(frame(), calibration!)).toBeNull();
      expect(calibrateInstrument(frame(), x, y, kind)).toBeNull();
    }
  });
  it("rejects a solid colored object after the thread is occluded", () => {
    const f = frame();
    f.thread(171, 145);
    const t = calibrateInstrument(f, 188, 149, "thread")!;
    const blocked = frame();
    for (let y = 127; y < 154; y++) for (let x = 179; x < 209; x++) blocked.set(x, y, THREAD);
    expect(detectInstrument(blocked, t)).toBeNull();
  });
  it("does not choose between equally plausible pieces when reacquiring", () => {
    const f = frame();
    f.arc(88, 110);
    const n = calibrateInstrument(f, 88, 90, "needle")!;
    f.arc(228, 110);
    expect(detectInstrument(f, n)).toBeNull();
    expect(detectInstrument(f, n, { x: 88 / f.width, y: 93 / f.height })?.x).toBeCloseTo(88 / f.width, 1);
  });
  it("keeps the location correct in a portrait camera frame", () => {
    const f = frame(220, 400);
    f.arc(118, 280);
    const n = calibrateInstrument(f, 118, 260, "needle")!;
    expect(detectInstrument(f, n)?.x).toBeCloseTo(118 / f.width, 1);
    expect(detectInstrument(f, n)?.y).toBeCloseTo(265 / f.height, 1);
  });
});
