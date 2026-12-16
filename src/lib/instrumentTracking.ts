import { rgbToHsv, type ColorTarget, type ColorTrackResult } from "./colorTracking";

type Point = { x: number; y: number };
type Box = { minX: number; maxX: number; minY: number; maxY: number };
export type InstrumentTarget = ColorTarget & {
  mode: "color" | "contrast";
  kind: "needle" | "thread";
  polarity: number;
  seed: Point;
};
type Frame = Pick<ImageData, "width" | "height" | "data">;

function pixel(image: Frame, i: number) {
  return { r: image.data[i * 4], g: image.data[i * 4 + 1], b: image.data[i * 4 + 2] };
}
function brightness(image: Frame, i: number) {
  const { r, g, b } = pixel(image, i);
  return (r * 0.299 + g * 0.587 + b * 0.114) / 255;
}
function surrounding(image: Frame, x: number, y: number) {
  const x0 = Math.max(0, x - 4), x1 = Math.min(image.width - 1, x + 4);
  const y0 = Math.max(0, y - 4), y1 = Math.min(image.height - 1, y + 4);
  return (brightness(image, y0 * image.width + x0) + brightness(image, y0 * image.width + x1)
        + brightness(image, y1 * image.width + x0) + brightness(image, y1 * image.width + x1)) / 4;
}
const circularDistance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

/** Pick the actual thin feature near a tap, rather than average it together with the pad. */
export function calibrateInstrument(image: Frame, x: number, y: number, kind: InstrumentTarget["kind"]): InstrumentTarget | null {
  const cx = Math.round(x), cy = Math.round(y);
  const background = surrounding(image, cx, cy);
  const candidates: Array<{ target: InstrumentTarget; priority: number }> = [];
  for (let py = Math.max(0, cy - 5); py <= Math.min(image.height - 1, cy + 5); py++) {
    for (let px = Math.max(0, cx - 5); px <= Math.min(image.width - 1, cx + 5); px++) {
      const i = py * image.width + px;
      const rgb = pixel(image, i);
      const hsv = rgbToHsv(rgb);
      const contrast = brightness(image, i) - background;
      const color = hsv.s >= 0.33 && hsv.v >= 0.18 && Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b) >= 34;
      if (!color && (hsv.s > 0.27 || Math.abs(contrast) < 0.24)) continue;
      candidates.push({
        target: { ...rgb, ...hsv, mode: color ? "color" : "contrast", kind, polarity: Math.sign(contrast), seed: { x: px / image.width, y: py / image.height } },
        priority: (color ? 0.15 : 0) - Math.hypot(px - cx, py - cy) * 0.026 + Math.abs(contrast) * 0.12,
      });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  // The selected component must actually touch the tap neighborhood.
  return candidates.slice(0, 3).find(({ target }) => detectInstrument(image, target, target.seed, 0.055))?.target ?? null;
}

/** Calibrated, on-device heuristic. Points are image coordinates, never proof of instrument identity. */
export function detectInstrument(image: Frame, target: InstrumentTarget, previous?: Point | null, requiredSeedDistance?: number): ColorTrackResult | null {
  const { width, height } = image;
  if (!width || !height) return null;
  const minDimension = Math.min(width, height);
  const maxLength = minDimension * (target.kind === "needle" ? 0.5 : 1.4);
  const minLength = Math.max(6, minDimension * (target.kind === "needle" ? 0.032 : 0.05));
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const rgb = pixel(image, i);
    const chroma = Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
    if (target.mode === "color" && chroma < 26) continue;
    if (target.mode === "contrast" && chroma > 55) continue;
    const hsv = rgbToHsv(rgb);
    if (target.mode === "color") {
      if (hsv.s >= 0.28 && circularDistance(hsv.h, target.h) <= 15 && Math.abs(hsv.s - target.s) <= 0.38 && Math.abs(hsv.v - target.v) <= 0.32) mask[i] = 1;
    } else if (hsv.s <= 0.27 && Math.abs(hsv.v - target.v) <= 0.29) {
      const x = i % width, y = Math.floor(i / width);
      if (target.polarity * (brightness(image, i) - surrounding(image, x, y)) >= 0.2) mask[i] = 1;
    }
  }

  const queue = new Int32Array(mask.length);
  const candidates: Array<{ result: ColorTrackResult; score: number }> = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let end = 1, sx = 0, sy = 0, nearestSeed = Infinity;
    const box: Box = { minX: width, minY: height, maxX: 0, maxY: 0 };
    queue[0] = start;
    mask[start] = 2;
    for (let cursor = 0; cursor < end; cursor++) {
      const p = queue[cursor], x = p % width, y = Math.floor(p / width);
      sx += x; sy += y;
      if (requiredSeedDistance !== undefined) nearestSeed = Math.min(nearestSeed, Math.hypot(x / width - target.seed.x, y / height - target.seed.y));
      box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
      box.minY = Math.min(box.minY, y); box.maxY = Math.max(box.maxY, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const next = ny * width + nx;
        if (mask[next] !== 1) continue;
        mask[next] = 2;
        queue[end++] = next;
      }
    }
    if (requiredSeedDistance !== undefined && nearestSeed > requiredSeedDistance) continue;
    const bw = box.maxX - box.minX + 1, bh = box.maxY - box.minY + 1, length = Math.hypot(bw, bh);
    if (length < minLength || length > maxLength || end < 6) continue;
    // Thick solid areas are not a needle/thread, including the training pad and color matches from clothes.
    const thickness = end / length;
    const density = end / (bw * bh);
    if (thickness > Math.max(5.5, minDimension * 0.027) || (density > 0.78 && Math.max(bw, bh) < Math.min(bw, bh) * 3)) continue;
    const x = sx / end / width, y = sy / end / height;
    const distance = previous ? Math.hypot(x - previous.x, y - previous.y) : 0;
    if (previous && requiredSeedDistance === undefined && distance > 0.18) continue;
    const points: Point[] = [];
    for (let index = 0; index < end; index += Math.ceil(end / 100)) {
      points.push({ x: (queue[index] % width) / width, y: Math.floor(queue[index] / width) / height });
    }
    const score = Math.min(1.35, length / minLength) * 0.40 + (1 - Math.min(1, thickness / 8)) * 0.35 - distance * 1.8;
    candidates.push({ result: { x, y, points, pixelCount: end, span: length / Math.hypot(width, height), confidence: Math.min(0.8, Math.max(0, score)) }, score });
  }
  candidates.sort((a, b) => b.score - a.score);
  if (!candidates[0] || (candidates[1] && candidates[0].score - candidates[1].score < 0.12)) return null;
  return candidates[0].result;
}
