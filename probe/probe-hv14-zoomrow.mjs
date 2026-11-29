// Hollowvale v14 probe — 390x844.
// Zoom buttons side by side, not stacked up and down.
// Proves: (1) the + and - buttons share the same row (tops within
// 2px) with - to the right of +; (2) both still work (zoom steps
// x1.25 up and back down); (3) the top-right column order is still
// readout -> minimap -> zoom; (4) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#zoom'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];
const rects = await page.evaluate(() => {
  const r = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right };
  };
  return {
    readout: r('#tick-readout'),
    minimap: r('#minimap'),
    zoomIn: r('#zoom button[data-zoom="in"]'),
    zoomOut: r('#zoom button[data-zoom="out"]'),
  };
});
console.log('rects:', JSON.stringify(rects));
if (!rects.zoomIn || !rects.zoomOut) fails.push('zoom buttons missing');
else {
  if (Math.abs(rects.zoomIn.top - rects.zoomOut.top) > 2) fails.push(`zoom buttons are not on the same row: + top=${rects.zoomIn.top}, - top=${rects.zoomOut.top}`);
  if (rects.zoomOut.left <= rects.zoomIn.right) fails.push('zoom - is not to the right of zoom +');
}
if (rects.readout && rects.minimap && rects.readout.bottom > rects.minimap.top) fails.push('minimap is not below the readout');
if (rects.minimap && rects.zoomIn && rects.minimap.bottom > rects.zoomIn.top) fails.push('zoom row is not below the minimap');

// Both buttons still work.
const z0 = await page.evaluate(() => window.__hv.zoom());
await page.click('#zoom button[data-zoom="in"]');
const z1 = await page.evaluate(() => window.__hv.zoom());
await page.click('#zoom button[data-zoom="out"]');
const z2 = await page.evaluate(() => window.__hv.zoom());
console.log('zoom:', z0, '->', z1, '->', z2);
if (Math.abs(z1 - z0 * 1.25) > 0.001) fails.push(`zoom + did not step x1.25: ${z0} -> ${z1}`);
if (Math.abs(z2 - z0) > 0.001) fails.push(`zoom - did not step back: ${z1} -> ${z2} (expect ${z0})`);
await page.screenshot({ path: OUT + 'hv14-layout.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv14-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ rects, z0, z1, z2, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
