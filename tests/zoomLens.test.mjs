import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyCameraError,
  formatZoomLabel,
  generateZoomStops,
  getNeutralLensLabel,
  normalizeZoomToStep,
  readVerifiedZoom,
  scoreLensByLabelOrVerifiedZoom,
  shouldRetryConstraints,
} from '../src/scripts/selfie/zoomLens.ts';

test('generateZoomStops produces sorted, step-compatible stops for ultra-wide cameras', () => {
  assert.deepEqual(generateZoomStops(0.5, 3, 0.1), [0.5, 0.7, 1, 2]);
  assert.deepEqual(generateZoomStops(0.7, 2.2, 0.1), [0.7, 1, 2]);
});

test('generateZoomStops shows controls even when minZoom >= 1 if maxZoom >= 2', () => {
  assert.deepEqual(generateZoomStops(1, 3, 0.1), [1, 2]);
  assert.deepEqual(generateZoomStops(1, 1.5, 0.1), []);
});

test('generateZoomStops snaps stops to device step and deduplicates close values', () => {
  assert.deepEqual(generateZoomStops(0.6, 2.5, 0.5), [0.6, 1.1, 2.1]);
  assert.equal(normalizeZoomToStep(1.23, 1, 3, 0.25), 1.25);
});

test('readVerifiedZoom never fabricates minZoom when reportedZoom is missing or invalid', () => {
  assert.deepEqual(readVerifiedZoom(undefined, 0.5, 3), { zoom: null, verified: false });
  assert.deepEqual(readVerifiedZoom(null, 0.5, 3), { zoom: null, verified: false });
  assert.deepEqual(readVerifiedZoom(Number.NaN, 0.5, 3), { zoom: null, verified: false });
  assert.deepEqual(readVerifiedZoom(5, 0.5, 3), { zoom: null, verified: false });
  assert.deepEqual(readVerifiedZoom(0.7, 0.5, 3), { zoom: 0.7, verified: true });
});

test('formatZoomLabel formats integers cleanly and decimals with one digit', () => {
  assert.equal(formatZoomLabel(1), '1×');
  assert.equal(formatZoomLabel(2.01), '2×');
  assert.equal(formatZoomLabel(0.7), '0.7×');
  assert.equal(formatZoomLabel(0.5), '0.5×');
});

test('scoreLensByLabelOrVerifiedZoom relies only on label or verified <1x zoom', () => {
  assert.equal(scoreLensByLabelOrVerifiedZoom('Camera 1', null), 0);
  assert.equal(scoreLensByLabelOrVerifiedZoom('Camera 2', 1), 0);
  assert.ok(scoreLensByLabelOrVerifiedZoom('Ultra Wide 0.5x', null) > 0);
  assert.ok(scoreLensByLabelOrVerifiedZoom('Camera 1', 0.6) > scoreLensByLabelOrVerifiedZoom('Wide Camera', 1));
  assert.ok(scoreLensByLabelOrVerifiedZoom('Telephoto 3x', null) < 0);
});

test('getNeutralLensLabel uses neutral Front/Rear labels unless proven wide', () => {
  const labels = {
    wideLabel: 'Wide',
    frontPrefix: 'Front',
    rearPrefix: 'Rear',
    genericPrefix: 'Lens',
  };
  assert.equal(getNeutralLensLabel('user', 0, 'camera2 1, facing front', null, labels), 'Front 1');
  assert.equal(getNeutralLensLabel('user', 1, 'camera2 2, facing front', 1, labels), 'Front 2');
  assert.equal(getNeutralLensLabel('environment', 0, 'camera2 0, facing back', null, labels), 'Rear 1');
  assert.equal(getNeutralLensLabel('environment', 1, 'camera2 2, ultra wide', null, labels), 'Wide');
  assert.equal(getNeutralLensLabel('user', 0, 'front cam', 0.7, labels), 'Wide');
});

test('shouldRetryConstraints only allows OverconstrainedError and TypeError', () => {
  assert.equal(shouldRetryConstraints({ name: 'OverconstrainedError' }), true);
  assert.equal(shouldRetryConstraints({ name: 'TypeError' }), true);
  assert.equal(shouldRetryConstraints({ name: 'NotAllowedError' }), false);
  assert.equal(shouldRetryConstraints({ name: 'NotFoundError' }), false);
  assert.equal(shouldRetryConstraints({ name: 'NotReadableError' }), false);
});

test('classifyCameraError maps standard MediaDevices errors cleanly', () => {
  assert.equal(classifyCameraError({ name: 'NotAllowedError' }), 'denied');
  assert.equal(classifyCameraError({ name: 'NotFoundError' }), 'not-found');
  assert.equal(classifyCameraError({ name: 'NotReadableError' }), 'in-use');
  assert.equal(classifyCameraError({ name: 'OverconstrainedError' }), 'overconstrained');
  assert.equal(classifyCameraError({ name: 'NotSupportedError' }), 'unsupported');
  assert.equal(classifyCameraError({ name: 'WeirdError' }), 'unknown');
});
