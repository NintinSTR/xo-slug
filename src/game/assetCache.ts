// Browser Cache Storage helper for XO SLUG assets (images, SFX, and streamed music)
// Ensures repeat visits load almost instantly from local browser cache.

export const ASSET_CACHE_NAME = 'xo-slug-assets-v2';

let cachePromise: Promise<Cache | null> | null = null;
const warmedUrls = new Set<string>();

function openAssetCache(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return Promise.resolve(null);
  }
  if (!cachePromise) {
    cachePromise = window.caches
      .open(ASSET_CACHE_NAME)
      .then((cache) => {
        // Clean up any older cache versions silently
        void window.caches
          .keys()
          .then((keys) =>
            Promise.all(
              keys
                .filter((k) => k.startsWith('xo-slug-assets-') && k !== ASSET_CACHE_NAME)
                .map((k) => window.caches.delete(k))
            )
          )
          .catch(() => {});
        return cache;
      })
      .catch(() => null);
  }
  return cachePromise;
}

export async function fetchCachedResponse(url: string): Promise<Response | null> {
  try {
    const cache = await openAssetCache();
    if (cache) {
      const hit = await cache.match(url);
      if (hit && hit.ok) {
        return hit.clone();
      }
    }
    const res = await fetch(url);
    if (!res.ok) return null;
    if (cache) {
      try {
        await cache.put(url, res.clone());
      } catch {
        // Ignore storage quota errors cleanly
      }
    }
    return res;
  } catch {
    return null;
  }
}

export async function fetchCachedArrayBuffer(url: string): Promise<ArrayBuffer | null> {
  const res = await fetchCachedResponse(url);
  if (!res) return null;
  try {
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

export async function fetchCachedImage(url: string): Promise<HTMLImageElement> {
  const loadDirect = () =>
    new Promise<HTMLImageElement>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(img);
      img.src = url;
    });

  try {
    const res = await fetchCachedResponse(url);
    if (!res) return loadDirect();
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    return await new Promise<HTMLImageElement>((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        void loadDirect().then(resolve);
      };
      img.src = objectUrl;
    });
  } catch {
    return loadDirect();
  }
}

export async function warmCacheUrl(url: string): Promise<void> {
  if (warmedUrls.has(url)) return;
  warmedUrls.add(url);
  try {
    const cache = await openAssetCache();
    if (!cache) return;
    const hit = await cache.match(url);
    if (hit && hit.ok) return;
    const res = await fetch(url);
    if (res.ok) {
      await cache.put(url, res);
    }
  } catch {
    // Ignore background cache warm errors
  }
}

export function registerAssetServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    window.addEventListener(
      'load',
      () => {
        void navigator.serviceWorker.register('/sw.js').catch(() => {
          // Service Worker optional; Cache Storage API still caches all assets directly
        });
      },
      { once: true }
    );
  } catch {
    // Ignore unsupported SW environments
  }
}
