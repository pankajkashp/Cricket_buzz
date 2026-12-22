/**
 * Screenshots of every page on a phone and on a laptop, in both themes, for a review against docs/DESIGN.md.
 *   npm run shots -w apps/web -- <folder> [http://localhost:4000]
 */
import { chromium } from 'playwright';

const [out = 'shots', base = 'http://localhost:4000'] = process.argv.slice(2);
const PAGES = { home: '/', match: '/match/demo', login: '/login', signup: '/signup', missing: '/nope' };
const SIZES = { phone: { width: 390, height: 844 }, laptop: { width: 1440, height: 900 } };

const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(
  Object.entries(SIZES).flatMap(([size, viewport]) =>
    (['dark', 'light'] as const).map(async (colorScheme) => {
      const page = await browser.newPage({ viewport, colorScheme });
      page.on('console', (msg) => msg.type() === 'error' && console.log(size, colorScheme, 'console error:', msg.text()));
      page.on('pageerror', (err) => console.log(size, colorScheme, 'page error:', err.message));
      for (const [name, path] of Object.entries(PAGES)) {
        await page.goto(base + path);
        await page.waitForTimeout(name === 'match' ? 3500 : 600);
        await page.screenshot({ path: `${out}/${name}-${size}-${colorScheme}.png` });
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) console.log(size, colorScheme, name, `is ${wide}px too wide`);
      }
      await page.close();
    }),
  ),
);
await browser.close();
