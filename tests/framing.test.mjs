import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUTOUT,
  MASK_HEIGHT,
  MASK_WIDTH,
  applyPanDelta,
  clampOffset,
  computeFrameGeometry,
  getExportDimensions,
  getPreviewMediaStyle,
} from '../src/scripts/selfie/framing.ts';

test('clampOffset restricts pan offsets to [-1, 1] and defaults non-finite values', () => {
  assert.equal(clampOffset(-2.5), -1);
  assert.equal(clampOffset(3.2), 1);
  assert.equal(clampOffset(0.4), 0.4);
  assert.equal(clampOffset(Number.NaN), 0);
  assert.equal(clampOffset(Number.POSITIVE_INFINITY), 0);
});

test('fit mode contains landscape source inside cutout with symmetric letterbox padding', () => {
  const geom = computeFrameGeometry(1600, 900, CUTOUT.width, CUTOUT.height, 'fit', 0.9, -0.9);
  assert.equal(geom.offsetX, 0);
  assert.equal(geom.offsetY, 0);
  assert.equal(geom.maxPanX, 0);
  assert.equal(geom.maxPanY, 0);
  assert.ok(Math.abs(geom.drawW - CUTOUT.width) < 1e-6);
  assert.ok(geom.drawH < CUTOUT.height);
  assert.ok(Math.abs(geom.dy - (CUTOUT.height - geom.drawH) / 2) < 1e-6);
});

test('fill mode covers cutout and applies clamped drag-to-reposition offset', () => {
  const centered = computeFrameGeometry(1920, 1080, 1000, 1000, 'fill', 0, 0);
  assert.equal(centered.drawH, 1000);
  assert.ok(centered.drawW > 1000);
  assert.ok(centered.maxPanX > 0);
  assert.equal(centered.maxPanY, 0);
  assert.ok(Math.abs(centered.dx + centered.maxPanX) < 1e-6);

  const pannedRight = computeFrameGeometry(1920, 1080, 1000, 1000, 'fill', 5, 0);
  assert.equal(pannedRight.offsetX, 1);
  assert.ok(Math.abs(pannedRight.dx - 0) < 1e-6);

  const pannedLeft = computeFrameGeometry(1920, 1080, 1000, 1000, 'fill', -5, 0);
  assert.equal(pannedLeft.offsetX, -1);
  assert.ok(Math.abs(pannedLeft.dx - (1000 - pannedLeft.drawW)) < 1e-6);
});

test('getPreviewMediaStyle percentages match computeFrameGeometry canvas coordinates', () => {
  const dstW = CUTOUT.width;
  const dstH = CUTOUT.height;
  const geom = computeFrameGeometry(1080, 1920, dstW, dstH, 'fill', 0.25, -0.5);
  const style = getPreviewMediaStyle(1080, 1920, dstW, dstH, 'fill', 0.25, -0.5);

  assert.ok(Math.abs((style.leftPct / 100) * dstW - geom.dx) < 1e-6);
  assert.ok(Math.abs((style.topPct / 100) * dstH - geom.dy) < 1e-6);
  assert.ok(Math.abs((style.widthPct / 100) * dstW - geom.drawW) < 1e-6);
  assert.ok(Math.abs((style.heightPct / 100) * dstH - geom.drawH) < 1e-6);
});

test('applyPanDelta scales pixel drag into normalized offsets without exceeding bounds', () => {
  const updated = applyPanDelta(2000, 1000, 1000, 1000, 0, 0, 250, 100);
  assert.ok(Math.abs(updated.offsetX - 0.5) < 1e-6);
  assert.equal(updated.offsetY, 0);

  const clamped = applyPanDelta(2000, 1000, 1000, 1000, 0.8, 0, 500, 0);
  assert.equal(clamped.offsetX, 1);
});

test('getExportDimensions returns natural dimensions for full view and mask dimensions for fit/fill', () => {
  assert.deepEqual(getExportDimensions('full', 1280, 720), { width: 1280, height: 720 });
  assert.deepEqual(getExportDimensions('fit', 1280, 720), { width: MASK_WIDTH, height: MASK_HEIGHT });
  assert.deepEqual(getExportDimensions('fill', 1280, 720), { width: MASK_WIDTH, height: MASK_HEIGHT });
});
