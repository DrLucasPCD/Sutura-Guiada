export type RgbColor = {
  r: number;
  g: number;
  b: number;
};

export type HsvColor = {
  h: number;
  s: number;
  v: number;
};

export type ColorTarget = RgbColor & HsvColor;

export type ColorTrackResult = {
  x: number;
  y: number;
  confidence: number;
  pixelCount: number;
  span: number;
  points: Array<{ x: number; y: number }>;
};

export type TrackColorOptions = {
  previous?: { x: number; y: number } | null;
  maxDistance?: number;
  hueTolerance?: number;
  saturationTolerance?: number;
  valueTolerance?: number;
  minPixels?: number;
  stride?: number;
};

export function rgbToHsv({ r, g, b }: RgbColor): HsvColor {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;

  if (delta !== 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  if (hue < 0) hue += 360;

  return {
    h: hue,
    s: max === 0 ? 0 : delta / max,
    v: max,
  };
}

export function sampleColorTarget(
  image: ImageData,
  x: number,
  y: number,
  radius = 3,
): ColorTarget {
  const centerX = Math.round(x);
  const centerY = Math.round(y);
  let red = 0;
  let green = 0;
  let blue = 0;
  let count = 0;

  for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
    for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
      const pixelX = Math.min(image.width - 1, Math.max(0, centerX + offsetX));
      const pixelY = Math.min(image.height - 1, Math.max(0, centerY + offsetY));
      const index = (pixelY * image.width + pixelX) * 4;
      red += image.data[index];
      green += image.data[index + 1];
      blue += image.data[index + 2];
      count += 1;
    }
  }

  const rgb = {
    r: Math.round(red / count),
    g: Math.round(green / count),
    b: Math.round(blue / count),
  };
  return { ...rgb, ...rgbToHsv(rgb) };
}

function hueDistance(a: number, b: number): number {
  const difference = Math.abs(a - b);
  return Math.min(difference, 360 - difference);
}

export function trackColor(
  image: ImageData,
  target: ColorTarget,
  options: TrackColorOptions = {},
): ColorTrackResult | null {
  const {
    previous,
    maxDistance = 0.12,
    hueTolerance = 18,
    saturationTolerance = 0.34,
    valueTolerance = 0.38,
    minPixels = 5,
    stride = 2,
  } = options;
  let weightedX = 0;
  let weightedY = 0;
  let totalWeight = 0;
  let pixelCount = 0;
  let minX = image.width;
  let maxX = 0;
  let minY = image.height;
  let maxY = 0;
  const points: Array<{ x: number; y: number }> = [];

  for (let y = 0; y < image.height; y += stride) {
    for (let x = 0; x < image.width; x += stride) {
      if (previous && Math.hypot(x / image.width - previous.x, y / image.height - previous.y) > maxDistance) continue;
      const index = (y * image.width + x) * 4;
      const rgb = {
        r: image.data[index],
        g: image.data[index + 1],
        b: image.data[index + 2],
      };
      const hsv = rgbToHsv(rgb);
      const hueMatch = hueDistance(hsv.h, target.h) <= hueTolerance;
      const saturationMatch = Math.abs(hsv.s - target.s) <= saturationTolerance;
      const valueMatch = Math.abs(hsv.v - target.v) <= valueTolerance;

      if (!hueMatch || !saturationMatch || !valueMatch) continue;
      const weight = 1 + hsv.s;
      weightedX += x * weight;
      weightedY += y * weight;
      totalWeight += weight;
      pixelCount += 1;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      if (points.length < 120 && pixelCount % 3 === 0) {
        points.push({ x: x / image.width, y: y / image.height });
      }
    }
  }

  if (pixelCount < minPixels || totalWeight === 0) return null;
  const span = Math.hypot(maxX - minX, maxY - minY) / Math.hypot(image.width, image.height);

  return {
    x: weightedX / totalWeight / image.width,
    y: weightedY / totalWeight / image.height,
    confidence: Math.min(1, pixelCount / Math.max(minPixels * 8, 1)),
    pixelCount,
    span,
    points,
  };
}
