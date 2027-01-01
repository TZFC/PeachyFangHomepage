export type FramingMode = 'full' | 'fit' | 'fill';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameGeometry {
  mode: FramingMode;
  dx: number;
  dy: number;
  drawW: number;
  drawH: number;
  maxPanX: number;
  maxPanY: number;
  offsetX: number;
  offsetY: number;
  scale: number;
}

export interface PreviewMediaStyle {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export const MASK_WIDTH = 1252;
export const MASK_HEIGHT = 1890;

export const CUTOUT: Rect = {
  x: 8,
  y: 235,
  width: 1236,
  height: 1212,
};

export const CUTOUT_CSS: PreviewMediaStyle = {
  leftPct: (CUTOUT.x / MASK_WIDTH) * 100,
  topPct: (CUTOUT.y / MASK_HEIGHT) * 100,
  widthPct: (CUTOUT.width / MASK_WIDTH) * 100,
  heightPct: (CUTOUT.height / MASK_HEIGHT) * 100,
};

export function clampOffset(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-1, Math.min(1, value));
}

/**
 * Single shared geometry computation for both live/import preview CSS
 * and canvas export compositing.
 */
export function computeFrameGeometry(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: FramingMode,
  offsetX = 0,
  offsetY = 0
): FrameGeometry {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const scale =
    mode === 'fill'
      ? Math.max(safeDstW / safeSrcW, safeDstH / safeSrcH)
      : Math.min(safeDstW / safeSrcW, safeDstH / safeSrcH);

  const drawW = safeSrcW * scale;
  const drawH = safeSrcH * scale;
  const maxPanX = mode === 'fill' ? Math.max(0, (drawW - safeDstW) / 2) : 0;
  const maxPanY = mode === 'fill' ? Math.max(0, (drawH - safeDstH) / 2) : 0;
  const clampedX = mode === 'fill' ? clampOffset(offsetX) : 0;
  const clampedY = mode === 'fill' ? clampOffset(offsetY) : 0;

  const dx = (safeDstW - drawW) / 2 + clampedX * maxPanX;
  const dy = (safeDstH - drawH) / 2 + clampedY * maxPanY;

  return {
    mode,
    dx,
    dy,
    drawW,
    drawH,
    maxPanX,
    maxPanY,
    offsetX: clampedX,
    offsetY: clampedY,
    scale,
  };
}

/**
 * Convert shared frame geometry into percentage CSS coordinates relative to the container.
 */
export function getPreviewMediaStyle(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  mode: FramingMode,
  offsetX = 0,
  offsetY = 0
): PreviewMediaStyle {
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);
  const geom = computeFrameGeometry(srcW, srcH, safeDstW, safeDstH, mode, offsetX, offsetY);

  return {
    leftPct: (geom.dx / safeDstW) * 100,
    topPct: (geom.dy / safeDstH) * 100,
    widthPct: (geom.drawW / safeDstW) * 100,
    heightPct: (geom.drawH / safeDstH) * 100,
  };
}

/**
 * Convert a pointer drag delta in preview container pixels into updated normalized pan offsets.
 */
export function applyPanDelta(
  srcW: number,
  srcH: number,
  containerW: number,
  containerH: number,
  currentOffsetX: number,
  currentOffsetY: number,
  deltaPxX: number,
  deltaPxY: number
): { offsetX: number; offsetY: number } {
  const geom = computeFrameGeometry(
    srcW,
    srcH,
    containerW,
    containerH,
    'fill',
    currentOffsetX,
    currentOffsetY
  );
  const nextX = geom.maxPanX > 0 ? clampOffset(geom.offsetX + deltaPxX / geom.maxPanX) : 0;
  const nextY = geom.maxPanY > 0 ? clampOffset(geom.offsetY + deltaPxY / geom.maxPanY) : 0;
  return { offsetX: nextX, offsetY: nextY };
}

/**
 * Return export canvas dimensions for a given framing mode.
 */
export function getExportDimensions(
  mode: FramingMode,
  srcW: number,
  srcH: number
): { width: number; height: number } {
  if (mode === 'full') {
    return { width: Math.max(1, Math.round(srcW)), height: Math.max(1, Math.round(srcH)) };
  }
  return { width: MASK_WIDTH, height: MASK_HEIGHT };
}
