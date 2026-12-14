import { expect, test } from 'bun:test';
import { buildServiceWorker } from './pwa-sw';

const files = [
  { path: 'index.html', size: 100 },
  { path: 'sorteo/index.html', size: 200 },
  { path: 'twister-roulette/index.html', size: 300 },
  { path: '_astro/main.js.map', size: 999 },
  { path: 'sw.js', size: 999 },
];

test('precaches the generated HTML for all three routes', () => {
  const result = buildServiceWorker(files);
  expect(result.urls).toEqual(['/index.html', '/sorteo/index.html', '/twister-roulette/index.html']);
  for (const url of result.urls) expect(result.source).toContain(JSON.stringify(url));
});

test('excludes source maps and the generated worker from the precache and its size', () => {
  const result = buildServiceWorker(files);
  expect(result.source).not.toContain('main.js.map');
  expect(result.source).not.toContain('"/sw.js"');
  expect(result.totalBytes).toBe(600);
});

test('cache identity is stable across enumeration order and changes with precached files', () => {
  const result = buildServiceWorker(files);
  expect(buildServiceWorker([...files].reverse())).toEqual(result);
  expect(buildServiceWorker([...files, { path: 'new.png', size: 1 }]).cacheName).not.toBe(result.cacheName);
  expect(buildServiceWorker([{ ...files[0], size: 101 }, ...files.slice(1)]).cacheName).not.toBe(result.cacheName);
});

test('excluded maps preserve cache identity; a same-size content edit rotates it', () => {
  const home = { path: 'index.html', size: 1, revision: 'a' };
  const original = buildServiceWorker([home]);
  expect(buildServiceWorker([
    { path: 'large.js.map', size: 2_100_000, revision: 'map' },
    home,
  ])).toEqual(original);

  const updated = buildServiceWorker([{ ...home, revision: 'b' }]);
  expect(updated.totalBytes).toBe(original.totalBytes);
  expect(updated.urls).toEqual(original.urls);
  expect(updated.cacheName).not.toBe(original.cacheName);
});

test('allows exactly 2 MB and rejects larger precaches with the measured size', () => {
  expect(buildServiceWorker([{ path: 'index.html', size: 2_000_000 }]).totalBytes).toBe(2_000_000);
  expect(() => buildServiceWorker([{ path: 'index.html', size: 2_000_001 }]))
    .toThrow('Precache: 2000001 bytes exceeds the 2000000-byte limit');
});
