import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** The score uses one font file. Preloading it (its name has a hash) avoids a jump when it arrives. */
function preloadDisplayFont(): Plugin {
  return {
    name: 'preload-display-font',
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle }) {
        const font = Object.keys(bundle ?? {}).find((f) => /saira-condensed-latin-800-normal.*\.woff2$/.test(f));
        return font
          ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${font}`, crossorigin: '' }, injectTo: 'head' }]
          : [];
      },
    },
  };
}

/** Writes dist/sw.js from src/sw.js, with the list of files that the app needs without internet. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => /\.(js|css|woff2)$/.test(f));
      const files = ['/', '/theme.js', '/icon.svg', '/icon-192.png', '/manifest.webmanifest', ...built.map((f) => `/${f}`)];
      const version = createHash('sha256').update(files.join()).digest('hex').slice(0, 12);
      const source = readFileSync(new URL('src/sw.js', import.meta.url), 'utf8');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: source.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)) });
    },
  };
}

const server = 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadDisplayFont(), serviceWorker()],
  server: { proxy: { '/api': server, '/ws': { target: server, ws: true } } },
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'] },
});
