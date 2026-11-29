// Hollowvale v2 movement probe — 390x844, real touch + keyboard.
// Regression test for the user's report: "movement flashes and player
// doesn't move". Root cause found by reading the code: after a step,
// prevTile stayed at the old tile while alpha cycled 0..1 each tick, so
// the sprite snapped back to the previous tile at every tick boundary.
// Proves: (1) one step then idle 2s -> tile stays put AND the rendered
// pixel position stays constant (no snap-back flash); (2) D-pad touch
// hold still steps 1 tile per tick; (3) 0 page errors.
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
  readout: document.querySelector('#tick-readout').textContent,
}));

const s0 = await state();
console.log('initial:', JSON.stringify(s0));

// --- One step right (hold 700ms = ~1 tick), then release and idle 2s ---
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(700);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const sStep = await state();
console.log('after one step right:', JSON.stringify(sStep));

// Sample the rendered pixel position every 100ms for 2s of TRUE idle:
// wait for one tick boundary first, so the tail of the last step's glide
// (and the prevTile pin) is past, then the pixel must not move at all.
const tickAfterStep = (await state()).tick;
await page.waitForFunction((t) => window.__hv.tick() > t, tickAfterStep, { timeout: 5000 });
const samples = [];
for (let i = 0; i < 20; i++) {
  const s = await state();
  samples.push({ tick: s.tick, tile: { ...s.tile }, pixel: { ...s.pixel } });
  await page.waitForTimeout(100);
}
await page.screenshot({ path: OUT + 'hv2-idle.png' });
const px = samples.map((s) => s.pixel.x);
const py = samples.map((s) => s.pixel.y);
const spreadX = Math.max(...px) - Math.min(...px);
const spreadY = Math.max(...py) - Math.min(...py);
const tilesMoved = new Set(samples.map((s) => s.tile.x + ',' + s.tile.y)).size;
console.log(`idle 2s: ${samples.length} samples, pixel spread x=${spreadX.toFixed(2)} y=${spreadY.toFixed(2)}, distinct tiles=${tilesMoved}`);

// --- D-pad real touch hold right 1300ms -> expect +2 tiles ---
const btn = await page.$('#dpad button[data-dir="right"]');
const box = await btn.boundingBox();
const cdp = await page.context().newCDPSession(page);
const tx = box.x + box.width / 2;
const ty = box.y + box.height / 2;
const beforeTouch = await state();
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }] });
await page.waitForTimeout(1300);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(200);
const afterTouch = await state();
console.log('touch dpad right 1300ms:', JSON.stringify(beforeTouch.tile), '->', JSON.stringify(afterTouch.tile));
await page.screenshot({ path: OUT + 'hv2-moved-touch.png' });

await browser.close();

// --- Verdicts ---
const fails = [];
if (sStep.tile.x - s0.tile.x < 2 || sStep.tile.x - s0.tile.x > 4 || sStep.tile.y !== s0.tile.y) fails.push(`one step moved ${sStep.tile.x - s0.tile.x} x in a 700ms hold (expect 2-4: the press fires a tick at once (+2 run), and a 700ms hold can span one more scheduled tick)`);
if (tilesMoved !== 1) fails.push(`tile changed while idle: ${tilesMoved} distinct tiles (snap-back?)`);
if (spreadX > 1 || spreadY > 1) fails.push(`rendered pixel position not stable while idle: spread x=${spreadX.toFixed(2)} y=${spreadY.toFixed(2)} (snap-back flash)`);
const touchDx = afterTouch.tile.x - beforeTouch.tile.x;
if (touchDx < 4 || touchDx > 8) fails.push(`touch dpad moved ${touchDx} tiles in 1300ms (expect 4-8: the press fires a tick at once (+2 run), then 2/tick)`);
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv2-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ s0, sStep, samples, beforeTouch, afterTouch, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
