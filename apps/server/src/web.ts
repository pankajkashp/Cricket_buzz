import fs from 'node:fs';
import path from 'node:path';
import express, { Router } from 'express';

/** Where the built web app is. npm links the workspace into node_modules, so this works from src and from dist. */
function webDist(): string {
  return path.join(path.dirname(require.resolve('@krikbuzz/web/package.json')), 'dist');
}

/**
 * Serves the web app from the same address as the API, so there is no CORS and one free service is enough.
 * Mounted after all API routes. Returns null when the web app has not been built (tests, API-only development).
 */
export function webApp(dist = webDist()): Router | null {
  const page = path.join(dist, 'index.html');
  if (!fs.existsSync(page)) return null;
  const router = Router();

  // The file names in /assets contain a hash of the content: a changed file has a new name, so cache for ever.
  router.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  router.get('/sw.js', (_req, res) => {
    res.set('Cache-Control', 'no-cache'); // the browser must see a new worker at once
    res.sendFile(path.join(dist, 'sw.js'));
  });
  router.use(express.static(dist, { index: false, maxAge: '1h' }));

  // Every other address is a page of the web app, for example /match/demo after a reload.
  router.get(/^(?!\/(api|ws)(\/|$))/, (_req, res) => {
    res.set('Cache-Control', 'no-cache'); // always ask, so a new version is seen at once
    res.sendFile(page);
  });
  return router;
}
