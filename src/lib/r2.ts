export interface R2ObjectLike {
  key: string;
}

export interface R2ListResultLike {
  objects: R2ObjectLike[];
  truncated?: boolean;
  cursor?: string;
}

export interface R2BucketListLike {
  list(options?: { cursor?: string; limit?: number }): Promise<R2ListResultLike>;
}

export interface ResolvedPhotoItem {
  key: string;
  previewUrl: string;
  fullUrl: string | null;
  fullFilename: string | null;
  hasFull: boolean;
}

/**
 * List every object in an R2 bucket by looping through paginated cursor responses.
 */
export async function listAllR2Objects(bucket: R2BucketListLike): Promise<R2ObjectLike[]> {
  const allObjects: R2ObjectLike[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  while (true) {
    const res = await bucket.list(cursor ? { cursor } : undefined);
    if (Array.isArray(res.objects)) {
      allObjects.push(...res.objects);
    }

    if (!res.truncated) {
      break;
    }

    const nextCursor = res.cursor;
    if (!nextCursor || seenCursors.has(nextCursor)) {
      break;
    }
    seenCursors.add(nextCursor);
    cursor = nextCursor;
  }

  return allObjects;
}

/**
 * Return the object key stem (preserving folder prefix) without its file extension.
 */
export function getKeyStem(key: string): string {
  const lastSlash = key.lastIndexOf('/');
  const lastDot = key.lastIndexOf('.');
  if (lastDot > lastSlash) {
    return key.slice(0, lastDot);
  }
  return key;
}

/**
 * Return the basename portion of an object key.
 */
export function getKeyBasename(key: string): string {
  const lastSlash = key.lastIndexOf('/');
  return lastSlash >= 0 ? key.slice(lastSlash + 1) : key;
}

/**
 * Build a URL pointing to a custom R2 public hostname with properly encoded key segments.
 */
export function buildR2PublicUrl(origin: string, hostname: string, key: string): string {
  const encodedPath = '/' + key.split('/').map(encodeURIComponent).join('/');
  const url = new URL(origin);
  url.hostname = hostname;
  url.pathname = encodedPath;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/**
 * Match preview objects with their real full-resolution counterparts by stem.
 */
export function resolvePhotoEntries(
  previewObjects: R2ObjectLike[],
  fullObjects: R2ObjectLike[],
  origin: string,
  previewHost = 'preview.peachyfang.muxiaokong.com',
  fullHost = 'full.peachyfang.muxiaokong.com'
): ResolvedPhotoItem[] {
  const exactFullByStem = new Map<string, R2ObjectLike>();
  const lowerFullByStem = new Map<string, R2ObjectLike>();

  for (const obj of fullObjects) {
    const stem = getKeyStem(obj.key);
    if (!exactFullByStem.has(stem)) {
      exactFullByStem.set(stem, obj);
    }
    const lowerStem = stem.toLowerCase();
    if (!lowerFullByStem.has(lowerStem)) {
      lowerFullByStem.set(lowerStem, obj);
    }
  }

  return previewObjects.map((previewObj) => {
    const stem = getKeyStem(previewObj.key);
    const fullObj =
      exactFullByStem.get(stem) ?? lowerFullByStem.get(stem.toLowerCase()) ?? null;

    return {
      key: previewObj.key,
      previewUrl: buildR2PublicUrl(origin, previewHost, previewObj.key),
      fullUrl: fullObj ? buildR2PublicUrl(origin, fullHost, fullObj.key) : null,
      fullFilename: fullObj ? getKeyBasename(fullObj.key) : null,
      hasFull: fullObj !== null,
    };
  });
}
