// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';

import tailwindcss from '@tailwindcss/vite';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildServiceWorker, isPrecacheFile } from './src/lib/pwa-sw.ts';

/** @type {import('astro').AstroIntegration} */
const pwa = {
  name: 'velocity-pwa',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      const root = fileURLToPath(dir);
      const entries = await readdir(root, { recursive: true, withFileTypes: true });
      const files = [];

      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const location = join(entry.parentPath, entry.name);
        const path = relative(root, location).split(sep).join('/');
        if (!isPrecacheFile(path)) continue;
        const content = await readFile(location);
        files.push({ path, size: content.byteLength, revision: createHash('sha256').update(content).digest('hex') });
      }

      const { source, totalBytes } = buildServiceWorker(files);
      await writeFile(new URL('sw.js', dir), source);
      logger.info(`Precache: ${totalBytes} bytes`);
    },
  },
};

// https://astro.build/config
export default defineConfig({
  integrations: [react(), pwa],

  vite: {
    plugins: [tailwindcss()]
  }
});
