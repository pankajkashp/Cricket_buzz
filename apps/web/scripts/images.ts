/**
 * Draws the app icons and the share image from our own SVG and fonts, with a local Chrome.
 *   npm run images -w apps/web      (needed again only when the logo changes)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const file = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const font = readFileSync(fileURLToPath(import.meta.resolve('@fontsource/saira-condensed/files/saira-condensed-latin-800-normal.woff2'))).toString(
  'base64',
);
const icon = readFileSync(file('public/icon.svg'), 'utf8');

const chip = (text: string, fill: string, ink = '#0F0D0B') =>
  `<span style="display:grid;place-items:center;width:104px;height:104px;border-radius:50%;background:${fill};color:${ink};font-size:56px">${text}</span>`;
const share = `<style>@font-face{font-family:Saira;src:url(data:font/woff2;base64,${font})}*{margin:0}</style>
<body style="width:1200px;height:630px;background:#0F0D0B;color:#F5F1EA;font-family:Saira;display:grid;align-content:center;gap:56px;padding:0 88px;box-sizing:border-box">
  <h1 style="font-size:190px;line-height:.9;font-style:italic">KRIKBUZZ <span style="color:#C6F432">LIVE</span></h1>
  <div style="display:flex;gap:24px">${chip('1', '#24201C', '#F5F1EA')}${chip('4', '#FFB000')}${chip('W', '#FF4433')}${chip('6', '#FF2D87')}${chip('2', '#24201C', '#F5F1EA')}${chip('4', '#FFB000')}</div>
</body>`;

const browser = await chromium.launch({ channel: 'chrome' });
const shoot = async (html: string, width: number, height: number, out: string) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file(out) });
  await page.close();
};
for (const size of [192, 512])
  await shoot(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${icon}`, size, size, `public/icon-${size}.png`);
await shoot(share, 1200, 630, 'public/og.png');
await browser.close();
