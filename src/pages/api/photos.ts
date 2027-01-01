import type { APIRoute } from 'astro';
// @ts-ignore
import { env } from 'cloudflare:workers';
import { listAllR2Objects, resolvePhotoEntries } from '../../lib/r2';

export const prerender = false;

export const GET: APIRoute = async (context) => {
  const previewStore = env?.peachy_preview_store;
  const fullStore = env?.peachy_full_store;

  if (!previewStore) {
    // Local dev fallback list
    const mockKeys = [
      "full_body-moon-warewolf-side_facing-shadow-crawling-sailor_uniform-mountain.png",
      "half_body-sakura-kimono-portrait-standing-smiling-spring_garden.png",
      "chibi-sweet_peach-maid_dress-winking-holding_tray-cafe.png",
      "landscape-sunset-sea-beach-clouds-peaceful.png",
      "cyberpunk-neon-hud-night_city-futuristic_mask-headshot.png"
    ];
    const mockPhotos = mockKeys.map((key) => ({
      key,
      previewUrl: `/api/photo?key=${encodeURIComponent(key)}&type=preview`,
      fullUrl: `/api/photo?key=${encodeURIComponent(key)}&type=full`,
      fullFilename: key,
      hasFull: true
    }));
    return new Response(JSON.stringify(mockPhotos), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600'
      }
    });
  }

  const edgeCache = (globalThis as any).caches?.default;
  const cacheKey = new Request(context.request.url, { method: 'GET' });
  if (edgeCache) {
    const cached = await edgeCache.match(cacheKey);
    if (cached) return cached;
  }

  try {
    const [previewObjects, fullObjects] = await Promise.all([
      listAllR2Objects(previewStore),
      fullStore ? listAllR2Objects(fullStore) : Promise.resolve([]),
    ]);
    const requestUrl = new URL(context.request.url);
    const photos = resolvePhotoEntries(previewObjects, fullObjects, requestUrl.origin);
    const response = new Response(JSON.stringify(photos), {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600'
      }
    });

    if (edgeCache) {
      await edgeCache.put(cacheKey, response.clone());
    }
    return response;
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json'
      }
    });
  }
};
