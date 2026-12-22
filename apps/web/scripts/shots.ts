/**
 * Screenshots of every page on a phone and on a laptop, in both themes, for a review against docs/DESIGN.md.
 *   npm run shots -w apps/web -- <folder> [http://localhost:4000]
 */
import { chromium } from 'playwright';

const [out = 'shots', base = 'http://localhost:4000'] = process.argv.slice(2);
const PAGES = {
  home: '/',
  login: '/login',
  live: '/match/demo',
  scorecard: '/match/demo/scorecard',
  predict: '/match/demo/predict',
  chat: '/match/demo/chat',
  ask: '/match/demo/ask',
  profile: '/profile',
  missing: '/nope',
};
const SIZES = { phone: { width: 390, height: 844 }, laptop: { width: 1440, height: 900 } };

// One real fan with a pick and a message, so the pages are not empty.
const id = Date.now();
const post = async (path: string, body: unknown, token?: string) => {
  const res = await fetch(`${base}/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  return res.json();
};
const session = await post('/auth/signup', { name: 'Screenshot Fan', email: `shots-${id}@example.test`, password: `shots-${id}` });
const { window: open } = await (await fetch(`${base}/api/matches/demo/predictions/window`)).json();
if (open) await post('/matches/demo/predictions', { innings: open.innings, over: open.over, bucket: '6-10' }, session.token);
await post('/matches/demo/chat', { text: 'This over could turn the game' }, session.token);

const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(
  Object.entries(SIZES).flatMap(([size, viewport]) =>
    (['dark', 'light'] as const).map(async (colorScheme) => {
      const page = await browser.newPage({ viewport, colorScheme });
      page.on('console', (msg) => msg.type() === 'error' && console.log(size, colorScheme, 'console error:', msg.text()));
      page.on('pageerror', (err) => console.log(size, colorScheme, 'page error:', err.message));
      await page.goto(base);
      for (const [name, path] of Object.entries(PAGES)) {
        // The home and login pages are for guests, the others show the fan's own data.
        const guest = name === 'home' || name === 'login';
        await page.evaluate(
          (s) => (s ? localStorage.setItem('kb-auth', s) : localStorage.removeItem('kb-auth')),
          guest ? '' : JSON.stringify(session),
        );
        await page.goto(base + path);
        await page.waitForTimeout(path.startsWith('/match') ? 2000 : 800);
        await page.screenshot({ path: `${out}/${name}-${size}-${colorScheme}.png` });
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) console.log(size, colorScheme, name, `is ${wide}px too wide`);
      }
      await page.close();
    }),
  ),
);
await browser.close();
