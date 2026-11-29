// Hollowvale v10 probe — 390x844.
// Area title + tick counter + coords moved above the minimap (top-right);
// minimap moved down so it sits below them, not on top.
// Proves: (1) readout is top-right (top < 20px, right edge within 15px
// of the viewport); (2) vertical order top-to-bottom is readout,
// minimap, menu button, zoom buttons, with no overlap; (3) the readout
// still updates (tick cycles, tile coords change on movement);
// (4) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#tick-readout'), null, { timeout: 10000 });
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
    readout: r('#tick-readout'),
    minimap: r('#minimap'),
    menu: r('#menubtns button[data-panel="menu"]'),
    zoomIn: r('#zoom button[data-zoom="in"]'),
    hud: r('#hud'),
  };
});
console.log('rects:', JSON.stringify(rects));

const fails = [];
if (!rects.readout) fails.push('readout missing');
else {
  if (rects.readout.top > 20) fails.push(`readout not at top: top=${rects.readout.top}`);
  if (rects.vw - rects.readout.right > 15) fails.push(`readout not at right edge: right=${rects.readout.right} vw=${rects.vw}`);
  if (rects.minimap && rects.readout.bottom > rects.minimap.top) fails.push('minimap overlaps / is not below the readout');
  if (rects.hud && rects.readout.left < rects.hud.right && rects.readout.top < rects.hud.bottom) fails.push('readout overlaps the HUD');
}
if (!rects.minimap) fails.push('minimap missing');
if (rects.minimap && rects.menu && rects.minimap.bottom > rects.menu.top) fails.push('menu button is not below the minimap');
if (rects.menu && rects.zoomIn && rects.menu.bottom > rects.zoomIn.top) fails.push('zoom buttons are not below the menu button');

// Readout still updates: move right, tile in the readout text must change.
const before = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const after = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
console.log('readout before:', before, '| after move:', after);
const tileBefore = before.match(/tile \((\d+), (\d+)\)/);
const tileAfter = after.match(/tile \((\d+), (\d+)\)/);
if (!tileBefore || !tileAfter) fails.push(`readout text lost its tile coords: "${before}" / "${after}"`);
else if (tileAfter[1] === tileBefore[1]) fails.push(`readout tile did not update on movement: ${before} -> ${after}`);
if (!/HOLLOWVALE · tick [0-3] · tile/.test(after)) fails.push(`readout lost title/tick format: "${after}"`);
await page.screenshot({ path: OUT + 'hv10-layout.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv10-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ rects, before, after, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
