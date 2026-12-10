export const MAX_CANVAS_DIM = 16384;
export const MAX_CANVAS_PIXELS = 67_108_864; // 64 MP single-canvas limit

export interface Dimensions {
  width: number;
  height: number;
}

export interface TileRect {
  x: number;
  y: number;
  width: number;
  height: number;
  row: number;
  col: number;
}

export interface StripRange {
  y: number;
  height: number;
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxDim: number,
): Dimensions {
  if (width <= 0 || height <= 0 || maxDim <= 0) {
    return { width: 1, height: 1 };
  }
  if (width <= maxDim && height <= maxDim) {
    return { width: Math.round(width), height: Math.round(height) };
  }
  const scale = Math.min(maxDim / width, maxDim / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function computeSafeOutputDimensions(
  width: number,
  height: number,
  maxDim: number = MAX_CANVAS_DIM,
  maxPixels: number = MAX_CANVAS_PIXELS,
): Dimensions {
  let target = computeScaledDimensions(width, height, maxDim);
  const totalPixels = target.width * target.height;
  if (totalPixels > maxPixels) {
    const scale = Math.sqrt(maxPixels / totalPixels);
    target = {
      width: Math.max(1, Math.floor(target.width * scale)),
      height: Math.max(1, Math.floor(target.height * scale)),
    };
  }
  return target;
}

export function computeTileGrid(
  width: number,
  height: number,
  rows: number = 2,
  cols: number = 2,
  overlapRatio: number = 0.12,
): TileRect[] {
  const safeRows = Math.max(1, Math.floor(rows));
  const safeCols = Math.max(1, Math.floor(cols));
  const tileBaseW = Math.ceil(width / safeCols);
  const tileBaseH = Math.ceil(height / safeRows);
  const overlapX = Math.round(tileBaseW * overlapRatio);
  const overlapY = Math.round(tileBaseH * overlapRatio);

  const tiles: TileRect[] = [];
  for (let row = 0; row < safeRows; row += 1) {
    for (let col = 0; col < safeCols; col += 1) {
      const startX = Math.max(0, col * tileBaseW - (col > 0 ? overlapX : 0));
      const startY = Math.max(0, row * tileBaseH - (row > 0 ? overlapY : 0));
      const endX = Math.min(
        width,
        (col + 1) * tileBaseW + (col + 1 < safeCols ? overlapX : 0),
      );
      const endY = Math.min(
        height,
        (row + 1) * tileBaseH + (row + 1 < safeRows ? overlapY : 0),
      );

      tiles.push({
        x: startX,
        y: startY,
        width: Math.max(1, endX - startX),
        height: Math.max(1, endY - startY),
        row,
        col,
      });
    }
  }
  return tiles;
}

export function computeStripRanges(
  height: number,
  maxStripHeight: number,
): StripRange[] {
  const safeHeight = Math.max(1, Math.floor(height));
  const safeStep = Math.max(1, Math.floor(maxStripHeight));
  const strips: StripRange[] = [];
  for (let y = 0; y < safeHeight; y += safeStep) {
    strips.push({
      y,
      height: Math.min(safeStep, safeHeight - y),
    });
  }
  return strips;
}
