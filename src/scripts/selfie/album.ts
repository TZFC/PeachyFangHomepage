export interface CapturedPhotoItem {
  id: string;
  blob: Blob;
  objectUrl: string;
  timeText: string;
}

export const MAX_SESSION_PHOTOS = 30;

export class SessionAlbum {
  private items: CapturedPhotoItem[] = [];
  private maxItems: number;

  constructor(maxItems = MAX_SESSION_PHOTOS) {
    this.maxItems = maxItems;
  }

  getAll(): readonly CapturedPhotoItem[] {
    return this.items;
  }

  getCount(): number {
    return this.items.length;
  }

  getLatest(): CapturedPhotoItem | null {
    return this.items[0] ?? null;
  }

  add(blob: Blob): CapturedPhotoItem {
    const now = new Date();
    const item: CapturedPhotoItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      blob,
      objectUrl: URL.createObjectURL(blob),
      timeText: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    this.items.unshift(item);
    while (this.items.length > this.maxItems) {
      const evicted = this.items.pop();
      if (evicted) {
        URL.revokeObjectURL(evicted.objectUrl);
      }
    }

    return item;
  }

  remove(id: string): boolean {
    const idx = this.items.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    const [removed] = this.items.splice(idx, 1);
    if (removed) {
      URL.revokeObjectURL(removed.objectUrl);
    }
    return true;
  }

  clear() {
    for (const item of this.items) {
      URL.revokeObjectURL(item.objectUrl);
    }
    this.items = [];
  }
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Canvas PNG encoding failed'));
      }
    }, 'image/png');
  });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

/**
 * Share a photo blob via Web Share API on mobile when supported, falling back to download.
 * Ignores AbortError so cancelling the share sheet does not trigger an unwanted download.
 */
export async function shareOrDownloadBlob(
  blob: Blob,
  filename: string | undefined,
  shareTitle: string
): Promise<void> {
  const finalName = filename || `peachy_selfie_${Date.now()}.png`;
  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (nav.share && /mobile|android|iphone|ipad/i.test(navigator.userAgent)) {
    try {
      const file = new File([blob], finalName, { type: blob.type || 'image/png' });
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], title: shareTitle });
        return;
      }
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
      if (name === 'AbortError') {
        return;
      }
      console.warn('Share failed, falling back to download:', err);
    }
  }

  triggerBlobDownload(blob, finalName);
}
