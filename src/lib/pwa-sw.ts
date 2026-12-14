import { createHash } from 'node:crypto';

type BuildFile = { path: string; size: number; revision?: string };

const cachePrefix = 'velocity-precache-';
const maxBytes = 2_000_000;

export function isPrecacheFile(path: string) {
  return !path.endsWith('.map') && path !== 'sw.js';
}

export function buildServiceWorker(files: readonly BuildFile[]) {
  const entries = files.filter(({ path }) => isPrecacheFile(path))
    .map(({ path, size, revision }) => ({ url: '/' + path.split('/').map(encodeURIComponent).join('/'), size, revision }))
    .sort((a, b) => (a.url < b.url ? -1 : Number(a.url > b.url)));
  const totalBytes = entries.reduce((total, { size }) => total + size, 0);

  if (totalBytes > maxBytes) {
    throw new Error(`Precache: ${totalBytes} bytes exceeds the ${maxBytes}-byte limit`);
  }

  const urls = entries.map(({ url }) => url);
  const hash = createHash('sha256').update(JSON.stringify(entries)).digest('hex').slice(0, 16);
  const cacheName = cachePrefix + hash;
  const source = `const CACHE = ${JSON.stringify(cacheName)};
const PREFIX = ${JSON.stringify(cachePrefix)};
const URLS = ${JSON.stringify(urls)};

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(URLS.map(url => new Request(new URL(url, self.location.origin), { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Precache stores one static representation, also used by module requests
    // that send an Origin header when the precache request did not.
    const cached = await cache.match(request, { ignoreVary: true });
    if (cached) return cached;

    // Static files are precached by filename; route URLs omit index.html.
    const index = url.pathname.replace(/\\/$/, '') + '/index.html';
    const page = await cache.match(index);
    if (page) return page;

    try {
      return await fetch(request);
    } catch (error) {
      if (request.mode === 'navigate') {
        const home = await cache.match('/index.html');
        if (home) return home;
      }
      throw error;
    }
  })());
});
`;

  return { cacheName, source, totalBytes, urls };
}
