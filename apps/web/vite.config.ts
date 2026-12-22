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
        return font ? [{ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${font}`, crossorigin: '' }, injectTo: 'head' }] : [];
      },
    },
  };
}

const server = 'http://localhost:4000';

export default defineConfig({
  plugins: [react(), tailwindcss(), preloadDisplayFont()],
  server: { proxy: { '/api': server, '/ws': { target: server, ws: true } } },
  build: { target: 'es2022' },
  test: { include: ['test/**/*.test.ts'] },
});
