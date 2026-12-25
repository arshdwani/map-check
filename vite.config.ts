import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Offline for the booth: after one load, the game and the board run with the Wi-Fi off. At build time this writes
 * sw.js with the exact list of built files, versioned by their names, so a new build replaces the old cache.
 */
function offline(): Plugin {
  return {
    name: 'map-check-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !f.endsWith('.map')).sort();
      const assets = ['./', './index.html', './board.html', './card.html', ...built.filter((f) => !f.endsWith('.html')).map((f) => `./${f}`), './icon.svg', './manifest.webmanifest'];
      const version = createHash('sha256').update(built.join('|')).digest('hex').slice(0, 12);
      const source = `// Generated at build time by vite.config.ts. Cache-first: the booth keeps working offline.
const CACHE = 'map-check-${version}';
const ASSETS = ${JSON.stringify(assets)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// Relative base: the build runs from any static host, a laptop with `npm run preview`, or GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [offline()],
  build: {
    target: 'es2022',
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), board: resolve(import.meta.dirname, 'board.html'), card: resolve(import.meta.dirname, 'card.html') } },
  },
});
