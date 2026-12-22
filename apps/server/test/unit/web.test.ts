import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { webApp } from '../../src/web';

let dist: string;
beforeAll(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-web-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<title>app</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'a-1234.js'), 'x');
});
afterAll(() => fs.rmSync(dist, { recursive: true }));

describe('web app', () => {
  const get = (url: string) => request(express().use(webApp(dist)!)).get(url);

  it('sends the page for app addresses, and asks the browser to check for a new version', async () => {
    for (const url of ['/', '/match/demo', '/login']) {
      const res = await get(url);
      expect(res.text).toContain('<title>app</title>');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('caches hashed files for a year, and answers 404 for a missing one instead of the page', async () => {
    expect((await get('/assets/a-1234.js')).headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await get('/assets/old.js')).status).toBe(404);
  });

  it('never answers an API address with the page, and does not leave its folder', async () => {
    expect((await get('/api/nope')).status).toBe(404);
    expect((await get('/ws')).status).toBe(404);
    expect((await get('/..%2f..%2fpackage.json')).text).not.toContain('"name"');
  });

  it('is off when the web app is not built', () => {
    expect(webApp('/does/not/exist')).toBeNull();
  });
});
