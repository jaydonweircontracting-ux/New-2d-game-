// Hollowvale v55 probe — 390x844, ?testmode=1 (seed 0).
// Walking speed is constant from the very first step: a one-tile
// press step in Run mode glides in 300ms (not a full 600ms crawl),
// and the next tick lands exactly when that glide finishes.
// Proves: (1) after a press step the tick interval is 300ms in Run
// mode (one tile at run speed); (2) holding right, the player's
// speed in the first 300ms is within 30% of the speed in the
// 600-1200ms window (no slow start); (3) a tap still steps exactly
// 1 tile; (4) 0 errors.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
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
const fails = [];
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await sleep(500);

// (1) A press step in Run mode shortens the next tick to 300ms.
const intervalAfterPress = await page.evaluate(async () => {
  const before = window.__hv.tile();
  await new Promise((res) => {
    const down = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
    document.dispatchEvent(down);
    res();
  });
  // The press fires a tick at once; the interval is set by onTick.
  await new Promise((r) => setTimeout(r, 50));
  const after = window.__hv.tile();
  const up = new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true });
  document.dispatchEvent(up);
  return { before, after, interval: window.__hv.tickIntervalMs() };
});
console.log('press step:', JSON.stringify(intervalAfterPress));
if (intervalAfterPress.after.x - intervalAfterPress.before.x !== 1) fails.push(`a press should step exactly 1 tile, went ${JSON.stringify(intervalAfterPress.before)} -> ${JSON.stringify(intervalAfterPress.after)}`);
if (intervalAfterPress.interval !== 300) fails.push(`after a 1-tile press step in Run mode the next tick should be 300ms, got ${intervalAfterPress.interval}ms`);

// (2) Holding right, the speed is constant from the start.
// Sample the player's pixel X every ~16ms for 2s and compare the
// speed in the first 300ms with the speed in the 600-1200ms window.
await page.evaluate(() => window.__hv.teleport(32, 32));
await sleep(700);
const samples = await page.evaluate(async () => {
  const out = [];
  const start = performance.now();
  const down = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
  document.dispatchEvent(down);
  while (performance.now() - start < 2000) {
    out.push([performance.now() - start, window.__hv.pixel().x]);
    await new Promise((r) => requestAnimationFrame(r));
  }
  const up = new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true });
  document.dispatchEvent(up);
  return out;
});
const speed = (t0, t1) => {
  const a = samples.filter((s) => s[0] >= t0 && s[0] < t1);
  if (a.length < 2) return 0;
  return (a[a.length - 1][1] - a[0][1]) / (a[a.length - 1][0] - a[0][0]);
};
const early = speed(0, 300);
const late = speed(600, 1200);
console.log('speed first 300ms (px/ms):', early.toFixed(4), 'speed 600-1200ms:', late.toFixed(4), 'ratio:', (early / late).toFixed(2));
if (early <= 0) fails.push('the player did not move in the first 300ms of holding right');
if (late <= 0) fails.push('the player did not move in the 600-1200ms window');
if (early / late < 0.7) fails.push(`the start is still slow: first-300ms speed ${early.toFixed(4)} px/ms is only ${(early / late * 100).toFixed(0)}% of the later speed ${late.toFixed(4)} px/ms`);
// Run speed is 2 tiles per 600ms = 64px/600ms ≈ 0.107 px/ms.
if (late < 0.08 || late > 0.14) fails.push(`the sustained speed should be about run speed (0.107 px/ms), got ${late.toFixed(4)} px/ms`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv50-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ intervalAfterPress, early, late, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
