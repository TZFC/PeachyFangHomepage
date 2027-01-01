import {
  classifyCameraError,
  normalizeZoomToStep,
  readVerifiedZoom,
  shouldRetryConstraints,
  type CameraErrorKind,
  type LensFacing,
} from './zoomLens';

export interface ZoomCapabilities extends MediaTrackCapabilities {
  zoom?: {
    min?: number;
    max?: number;
    step?: number;
  };
}

export interface ZoomSettings extends MediaTrackSettings {
  zoom?: number;
}

export interface ZoomState {
  supported: boolean;
  minZoom: number;
  maxZoom: number;
  step: number;
  currentZoom: number | null;
  verified: boolean;
}

export interface CameraReadyPayload {
  stream: MediaStream;
  track: MediaStreamTrack;
  deviceId: string;
  facingMode: 'user' | 'environment';
  zoom: ZoomState;
}

export interface CameraSessionCallbacks {
  onRequesting?: () => void;
  onReady?: (payload: CameraReadyPayload) => void;
  onZoomChange?: (zoom: ZoomState) => void;
  onError?: (kind: CameraErrorKind, err: unknown) => void;
  onTrackEnded?: () => void;
}

const DEFAULT_ZOOM_STATE: ZoomState = {
  supported: false,
  minZoom: 1,
  maxZoom: 1,
  step: 0.1,
  currentZoom: null,
  verified: false,
};

export function getDeviceCapabilitiesSafe(device: MediaDeviceInfo): ZoomCapabilities | null {
  const inputDevice = device as MediaDeviceInfo & { getCapabilities?: () => ZoomCapabilities };
  if (typeof inputDevice.getCapabilities !== 'function') return null;
  try {
    return inputDevice.getCapabilities();
  } catch {
    return null;
  }
}

export function classifyDeviceFacing(device: MediaDeviceInfo): LensFacing {
  const caps = getDeviceCapabilitiesSafe(device);
  if (caps?.facingMode && caps.facingMode.length > 0) {
    if (caps.facingMode.includes('user')) return 'user';
    if (caps.facingMode.includes('environment')) return 'environment';
  }
  const lbl = device.label.toLowerCase();
  if (/front|user|selfie|前置|前摄|前面|frontkamera|avant|frontal|전면/.test(lbl)) return 'user';
  if (/back|rear|environment|后置|后摄|背面|rückkamera|arrière|trasera|후면/.test(lbl)) return 'environment';
  return 'unknown';
}

function buildVideoConstraints(
  deviceId: string | null,
  facingMode: 'user' | 'environment',
  useAdvancedProps: boolean
): MediaTrackConstraints {
  const isPortraitViewport = window.innerHeight >= window.innerWidth;
  const constraints: MediaTrackConstraints & { resizeMode?: string; zoom?: boolean } = {
    width: { ideal: isPortraitViewport ? 1440 : 1920 },
    height: { ideal: isPortraitViewport ? 1920 : 1440 },
    deviceId: deviceId ? { exact: deviceId } : undefined,
    facingMode: deviceId ? undefined : { ideal: facingMode },
  };
  if (useAdvancedProps) {
    constraints.resizeMode = 'none';
    constraints.zoom = true;
  }
  return constraints;
}

export class CameraSession {
  private callbacks: CameraSessionCallbacks;
  private requestId = 0;
  private currentStream: MediaStream | null = null;
  private activeTrack: MediaStreamTrack | null = null;
  private zoomState: ZoomState = { ...DEFAULT_ZOOM_STATE };
  private isApplyingZoom = false;
  private pendingZoom: number | null = null;
  private lastDeviceId: string | null = null;
  private lastFacingMode: 'user' | 'environment' = 'user';
  private suppressResumeForImport = false;
  private wasStoppedForHidden = false;
  private inImportPreview = false;

  constructor(callbacks: CameraSessionCallbacks) {
    this.callbacks = callbacks;
  }

  getZoomState(): ZoomState {
    return { ...this.zoomState };
  }

  getCurrentFacingMode(): 'user' | 'environment' {
    return this.lastFacingMode;
  }

  getLastDeviceId(): string | null {
    return this.lastDeviceId;
  }

  setSuppressResumeForImport(suppressed: boolean) {
    this.suppressResumeForImport = suppressed;
  }

  setInImportPreview(active: boolean) {
    this.inImportPreview = active;
  }

  stop(markHidden = false) {
    this.requestId += 1;
    this.pendingZoom = null;
    if (this.activeTrack) {
      this.activeTrack.onended = null;
      this.activeTrack = null;
    }
    if (this.currentStream) {
      this.currentStream.getTracks().forEach((track) => track.stop());
      this.currentStream = null;
    }
    this.zoomState = { ...DEFAULT_ZOOM_STATE };
    if (markHidden) {
      this.wasStoppedForHidden = true;
    }
  }

  handleVisibilityChange() {
    if (document.hidden) {
      if (this.currentStream) {
        this.stop(true);
      }
      return;
    }
    if (this.wasStoppedForHidden && !this.suppressResumeForImport && !this.inImportPreview) {
      this.wasStoppedForHidden = false;
      void this.start(this.lastDeviceId, this.lastFacingMode);
    }
  }

  async start(deviceId: string | null = null, facingMode: 'user' | 'environment' = this.lastFacingMode): Promise<boolean> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.callbacks.onError?.('unsupported', new Error('getUserMedia unavailable'));
      return false;
    }

    this.wasStoppedForHidden = false;
    this.callbacks.onRequesting?.();
    this.stop(false);
    const reqId = this.requestId;

    let stream: MediaStream | null = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(deviceId, facingMode, true),
          audio: false,
        });
      } catch (firstErr) {
        if (!shouldRetryConstraints(firstErr)) {
          throw firstErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(deviceId, facingMode, false),
          audio: false,
        });
      }

      // Discard late stream if another start/stop occurred while awaiting permission
      if (reqId !== this.requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return false;
      }

      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        this.callbacks.onError?.('not-found', new Error('No video track in stream'));
        return false;
      }

      this.currentStream = stream;
      this.activeTrack = track;

      track.onended = () => {
        if (reqId !== this.requestId) return;
        this.activeTrack = null;
        this.currentStream = null;
        this.zoomState = { ...DEFAULT_ZOOM_STATE };
        this.callbacks.onTrackEnded?.();
      };

      const settings = track.getSettings();
      const resolvedDeviceId = settings.deviceId || deviceId || '';
      const label = track.label.toLowerCase();
      const isFront =
        settings.facingMode === 'user' ||
        (settings.facingMode !== 'environment' &&
          (/front|user|selfie|前置|前摄/.test(label) || (!deviceId && facingMode === 'user')));
      const resolvedFacing: 'user' | 'environment' = isFront ? 'user' : 'environment';

      this.lastDeviceId = resolvedDeviceId || null;
      this.lastFacingMode = resolvedFacing;
      this.configureHardwareZoom(track);

      this.callbacks.onReady?.({
        stream,
        track,
        deviceId: resolvedDeviceId,
        facingMode: resolvedFacing,
        zoom: this.getZoomState(),
      });
      return true;
    } catch (err) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (reqId !== this.requestId) {
        return false;
      }
      this.callbacks.onError?.(classifyCameraError(err), err);
      return false;
    }
  }

  private configureHardwareZoom(track: MediaStreamTrack) {
    this.zoomState = { ...DEFAULT_ZOOM_STATE };
    this.pendingZoom = null;

    if (typeof track.getCapabilities !== 'function') return;
    let capabilities: ZoomCapabilities;
    try {
      capabilities = track.getCapabilities() as ZoomCapabilities;
    } catch {
      return;
    }

    const zoomCap = capabilities.zoom;
    if (
      zoomCap &&
      typeof zoomCap.min === 'number' &&
      typeof zoomCap.max === 'number' &&
      Number.isFinite(zoomCap.min) &&
      Number.isFinite(zoomCap.max) &&
      zoomCap.max > zoomCap.min
    ) {
      const step = typeof zoomCap.step === 'number' && zoomCap.step > 0 ? zoomCap.step : 0.1;
      const settings = track.getSettings() as ZoomSettings;
      const reading = readVerifiedZoom(settings.zoom, zoomCap.min, zoomCap.max);
      this.zoomState = {
        supported: true,
        minZoom: zoomCap.min,
        maxZoom: zoomCap.max,
        step,
        currentZoom: reading.zoom,
        verified: reading.verified,
      };
    }
  }

  requestZoom(targetZoom: number): number | null {
    if (!this.zoomState.supported || !this.activeTrack || this.activeTrack.readyState !== 'live') {
      return null;
    }
    const clamped = normalizeZoomToStep(
      targetZoom,
      this.zoomState.minZoom,
      this.zoomState.maxZoom,
      this.zoomState.step
    );
    this.pendingZoom = clamped;
    void this.flushZoomQueue(this.requestId, this.activeTrack);
    return clamped;
  }

  private async flushZoomQueue(reqId: number, track: MediaStreamTrack) {
    if (this.isApplyingZoom) return;
    this.isApplyingZoom = true;

    try {
      while (
        this.pendingZoom !== null &&
        reqId === this.requestId &&
        track === this.activeTrack &&
        track.readyState === 'live'
      ) {
        const targetZoom = this.pendingZoom;
        this.pendingZoom = null;

        try {
          await track.applyConstraints({
            advanced: [{ zoom: targetZoom } as MediaTrackConstraintSet],
          });
        } catch (err) {
          console.warn('Hardware zoom constraint failed:', err);
          if (reqId === this.requestId && track === this.activeTrack) {
            this.zoomState = { ...this.zoomState, verified: false };
            this.callbacks.onZoomChange?.(this.getZoomState());
          }
          break;
        }

        // Discard stale zoom read-back if user flipped cameras or stopped session while awaiting
        if (reqId !== this.requestId || track !== this.activeTrack || track.readyState !== 'live') {
          break;
        }

        const readSettings = track.getSettings() as ZoomSettings;
        const reading = readVerifiedZoom(
          readSettings.zoom,
          this.zoomState.minZoom,
          this.zoomState.maxZoom
        );
        this.zoomState = {
          ...this.zoomState,
          currentZoom: reading.zoom,
          verified: reading.verified,
        };
        this.callbacks.onZoomChange?.(this.getZoomState());
      }
    } finally {
      this.isApplyingZoom = false;
    }
  }
}
