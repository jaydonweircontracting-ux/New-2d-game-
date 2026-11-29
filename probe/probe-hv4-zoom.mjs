// Hollowvale v4 probe — 390x844.
// Run speed + zoom buttons.
// Proves: (1) holding a direction moves 2 tiles per 600ms tick (RuneScape
// run speed); (2) the sprite stays still while idle (no snap-back);
// (3) + / - buttons step zoom x1.25; (4) zoom clamps at 0.25x and 5x;
// (5) movement still works zoomed in; (6) 0 page errors.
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
await page.waitForTimeout(500);

const state = () => page.evaluate(() => ({
  tick: window.__hv.tick(),
  tile: window.__hv.tile(),
  pixel: window.__hv.pixel(),
  zoom: window.__hv.zoom(),
}));

const fails = [];
const s0 = await state();
console.log('initial:', JSON.stringify(s0));
if (s0.zoom !== 1) fails.push(`initial zoom not 1: ${s0.zoom}`);

// --- Run: keyboard hold right 1300ms -> 2 tiles/tick, expect +4..+8
// (the press fires a tick at once, then 2/tick; 8 only if the press
// lands in the same frame as a scheduled tick) ---
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const sRun = await state();
console.log('after run right 1300ms:', JSON.stringify(sRun.tile));
const runDx = sRun.tile.x - s0.tile.x;
if (runDx < 4 || runDx > 8) fails.push(`run moved ${runDx} tiles in 1300ms (expect 4-8 at 2/tick)`);

// --- Idle stability: wait for a tick boundary, sample 2s ---
const t = (await state()).tick;
await page.waitForFunction((tt) => window.__hv.tick() > tt, t, { timeout: 5000 });
const samples = [];
for (let i = 0; i < 20; i++) {
  const s = await state();
  samples.push(s.pixel);
  await page.waitForTimeout(100);
}
const spreadX = Math.max(...samples.map((p) => p.x)) - Math.min(...samples.map((p) => p.x));
const spreadY = Math.max(...samples.map((p) => p.y)) - Math.min(...samples.map((p) => p.y));
console.log(`idle 2s: pixel spread x=${spreadX.toFixed(2)} y=${spreadY.toFixed(2)}`);
if (spreadX > 1 || spreadY > 1) fails.push(`pixel not stable while idle: spread x=${spreadX.toFixed(2)} y=${spreadY.toFixed(2)}`);

// --- Zoom buttons: + twice -> 1.5625, - once -> 1.25 ---
await page.click('#zoom button[data-zoom="in"]');
await page.click('#zoom button[data-zoom="in"]');
const z2 = (await state()).zoom;
console.log('after ++ : zoom =', z2);
if (Math.abs(z2 - 1.5625) > 0.001) fails.push(`zoom after ++ is ${z2}, expected 1.5625`);
await page.click('#zoom button[data-zoom="out"]');
const z3 = (await state()).zoom;
console.log('after ++- : zoom =', z3);
if (Math.abs(z3 - 1.25) > 0.001) fails.push(`zoom after ++- is ${z3}, expected 1.25`);

// --- Clamps via hook ---
const zMax = await page.evaluate(() => window.__hv.setZoom(10));
const zMin = await page.evaluate(() => window.__hv.setZoom(0.01));
console.log('clamps: setZoom(10) ->', zMax, ', setZoom(0.01) ->', zMin);
if (zMax !== 5) fails.push(`zoom max clamp failed: ${zMax}`);
if (zMin !== 0.25) fails.push(`zoom min clamp failed: ${zMin}`);

// --- Movement still works zoomed in: setZoom(2), hold right 700ms ---
await page.evaluate(() => window.__hv.setZoom(2));
const beforeZoomed = await state();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(700);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const afterZoomed = await state();
console.log('zoomed 2x, hold right 700ms:', JSON.stringify(beforeZoomed.tile), '->', JSON.stringify(afterZoomed.tile));
await page.screenshot({ path: OUT + 'hv4-zoomed.png' });
const zoomDx = afterZoomed.tile.x - beforeZoomed.tile.x;
if (zoomDx < 2 || zoomDx > 4) fails.push(`zoomed move ${zoomDx} tiles in 700ms (expect 2-4 at 2/tick)`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv4-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ s0, sRun, z2, z3, zMax, zMin, beforeZoomed, afterZoomed, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
