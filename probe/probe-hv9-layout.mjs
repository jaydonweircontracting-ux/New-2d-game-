// Hollowvale v9 probe — 390x844.
// Minimap moved to top-right; menu (options) and zoom below it.
// Proves: (1) minimap sits top-right (top < 20px, right edge within
// 15px of the viewport edge); (2) vertical order top-to-bottom is
// minimap, menu button, zoom buttons; (3) menu still opens, Options
// still reachable from it, zoom + still works; (4) 0 page errors.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/';
const OUT = new URL('./', import.meta.url).pathname;

const errors = [];
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#minimap'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const rects = await page.evaluate(() => {
  const r = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
  };
  return {
    vw: window.innerWidth,
    minimap: r('#minimap'),
    menu: r('#menubtns button[data-panel="menu"]'),
    zoomIn: r('#zoom button[data-zoom="in"]'),
    zoomOut: r('#zoom button[data-zoom="out"]'),
  };
});
console.log('rects:', JSON.stringify(rects));

const fails = [];
if (!rects.minimap) fails.push('minimap missing');
else {
  if (rects.minimap.top > 20) fails.push(`minimap not at top: top=${rects.minimap.top}`);
  if (rects.vw - rects.minimap.right > 15) fails.push(`minimap not at right edge: right=${rects.minimap.right} vw=${rects.vw}`);
  if (rects.menu && rects.minimap.bottom > rects.menu.top) fails.push('menu button is not below the minimap');
}
if (!rects.menu) fails.push('menu button missing');
if (rects.menu && rects.zoomIn && rects.menu.bottom > rects.zoomIn.top) fails.push('zoom buttons are not below the menu button');
if (!rects.zoomIn || !rects.zoomOut) fails.push('zoom buttons missing');

// Menu -> Options still works; zoom + still works.
await page.click('#menubtns button[data-panel="menu"]');
const menuOpen = await page.evaluate(() => !document.querySelector('#overlay').hidden && !document.querySelector('#menu-panel').hidden);
if (!menuOpen) fails.push('menu did not open');
await page.click('#menu-options');
const optOpen = await page.evaluate(() => !document.querySelector('#options-panel').hidden);
if (!optOpen) fails.push('options did not open from menu');
await page.click('#opt-back');
await page.click('#menu-resume');
const z0 = await page.evaluate(() => window.__hv.zoom());
await page.click('#zoom button[data-zoom="in"]');
const z1 = await page.evaluate(() => window.__hv.zoom());
console.log('zoom after + :', z0, '->', z1);
if (Math.abs(z1 - z0 * 1.25) > 0.001) fails.push(`zoom + did not step x1.25: ${z0} -> ${z1}`);
await page.screenshot({ path: OUT + 'hv9-layout.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv9-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ rects, menuOpen, optOpen, z0, z1, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
