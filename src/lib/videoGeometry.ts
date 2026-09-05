/** Map a pointer in a centered object-fit:cover viewport to source pixels. */
export function videoPoint(x: number, y: number, width: number, height: number, sourceWidth: number, sourceHeight: number, mirrored: boolean) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const visibleX = mirrored ? width - x : x;
  return {
    x: (visibleX + (sourceWidth * scale - width) / 2) / scale / sourceWidth,
    y: (y + (sourceHeight * scale - height) / 2) / scale / sourceHeight,
  };
}
