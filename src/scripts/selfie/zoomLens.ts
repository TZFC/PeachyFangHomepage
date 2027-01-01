export type LensFacing = 'user' | 'environment' | 'unknown';

export type CameraErrorKind =
  | 'denied'
  | 'not-found'
  | 'in-use'
  | 'overconstrained'
  | 'unsupported'
  | 'unknown';

export interface VerifiedZoomReading {
  zoom: number | null;
  verified: boolean;
}

export interface NeutralLensLabels {
  wideLabel: string;
  frontPrefix: string;
  rearPrefix: string;
  genericPrefix: string;
}

const ZOOM_STOP_CANDIDATES = [0.5, 0.7, 1, 2];

/**
 * Clamp and snap a zoom target to the track's step grid anchored at minZoom.
 */
export function normalizeZoomToStep(
  value: number,
  minZoom: number,
  maxZoom: number,
  step = 0.1
): number {
  const clamped = Math.min(maxZoom, Math.max(minZoom, value));
  if (!Number.isFinite(step) || step <= 0) {
    return Number(clamped.toFixed(4));
  }
  const snapped = minZoom + Math.round((clamped - minZoom) / step) * step;
  return Math.min(maxZoom, Math.max(minZoom, Number(snapped.toFixed(4))));
}

/**
 * Generate sorted, step-compatible, deduplicated zoom stops from [minZoom, 0.5, 0.7, 1, 2]
 * within [minZoom, maxZoom]. Includes stops even when minZoom >= 1 if maxZoom >= 2.
 */
export function generateZoomStops(
  minZoom: number,
  maxZoom: number,
  step = 0.1
): number[] {
  if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || maxZoom <= minZoom) {
    return [];
  }

  const rawCandidates = [minZoom, ...ZOOM_STOP_CANDIDATES];
  const stops: number[] = [];

  for (const candidate of rawCandidates) {
    if (candidate < minZoom - 0.001 || candidate > maxZoom + 0.001) continue;
    const normalized = normalizeZoomToStep(candidate, minZoom, maxZoom, step);
    if (!stops.some((existing) => Math.abs(existing - normalized) < 0.02)) {
      stops.push(normalized);
    }
  }

  stops.sort((a, b) => a - b);
  return stops.length >= 2 ? stops : [];
}

/**
 * Format a zoom factor for compact pill buttons (e.g. 0.5×, 0.7×, 1×, 2×).
 */
export function formatZoomLabel(value: number): string {
  if (!Number.isFinite(value)) return '?';
  if (Math.abs(value - Math.round(value)) < 0.04) return `${Math.round(value)}×`;
  return `${value.toFixed(1)}×`;
}

/**
 * Read back zoom from MediaTrackSettings without fabricating minZoom when absent.
 */
export function readVerifiedZoom(
  reportedZoom: unknown,
  minZoom: number,
  maxZoom: number
): VerifiedZoomReading {
  if (typeof reportedZoom !== 'number' || !Number.isFinite(reportedZoom)) {
    return { zoom: null, verified: false };
  }
  const withinBounds = reportedZoom >= minZoom - 0.05 && reportedZoom <= maxZoom + 0.05;
  if (!withinBounds) {
    return { zoom: null, verified: false };
  }
  return { zoom: reportedZoom, verified: true };
}

/**
 * Score a camera lens using only explicit device labels and verified <1× zoom capabilities.
 */
export function scoreLensByLabelOrVerifiedZoom(
  label: string,
  verifiedMinZoom?: number | null
): number {
  let score = 0;
  const lbl = (label || '').toLowerCase();

  if (/ultra\s*wide|0\.[567]|超广/.test(lbl)) score += 120;
  else if (/wide|广角/.test(lbl)) score += 50;
  if (/tele|zoom|macro|长焦|微距/.test(lbl)) score -= 80;

  if (typeof verifiedMinZoom === 'number' && Number.isFinite(verifiedMinZoom) && verifiedMinZoom < 0.99) {
    score += 200 + Math.round((1 - verifiedMinZoom) * 100);
  }

  return score;
}

/**
 * Check whether a lens explicitly indicates ultra-wide/wide via label or verified <1× zoom.
 */
export function isProvenWideLens(label: string, verifiedMinZoom?: number | null): boolean {
  if (typeof verifiedMinZoom === 'number' && Number.isFinite(verifiedMinZoom) && verifiedMinZoom < 0.99) {
    return true;
  }
  return /ultra\s*wide|0\.[567]|超广/.test((label || '').toLowerCase());
}

/**
 * Return neutral lens labels (e.g. "Front 1", "Rear 2") unless device label or verified <1× zoom proves wide.
 */
export function getNeutralLensLabel(
  facing: LensFacing,
  index: number,
  deviceLabel: string,
  verifiedMinZoom: number | null | undefined,
  labels: NeutralLensLabels
): string {
  if (isProvenWideLens(deviceLabel, verifiedMinZoom)) {
    return labels.wideLabel;
  }
  const prefix =
    facing === 'user'
      ? labels.frontPrefix
      : facing === 'environment'
        ? labels.rearPrefix
        : labels.genericPrefix;
  return `${prefix} ${index + 1}`;
}

/**
 * Return true only when retrying getUserMedia with relaxed constraints can help.
 */
export function shouldRetryConstraints(err: unknown): boolean {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  return name === 'OverconstrainedError' || name === 'TypeError';
}

/**
 * Map a MediaDevices error into a localized UI error category.
 */
export function classifyCameraError(err: unknown): CameraErrorKind {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'not-found';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in-use';
    case 'OverconstrainedError':
    case 'TypeError':
      return 'overconstrained';
    case 'NotSupportedError':
      return 'unsupported';
    default:
      return 'unknown';
  }
}
