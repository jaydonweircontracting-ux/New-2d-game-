// Hollowvale v17 probe — 390x844.
// Less delay on movement when tapping a direction: a fresh press
// steps at once instead of waiting up to a full 600ms tick.
// Proves: (1) right after a tick boundary, a quick keyboard tap moves
// the player within 300ms — exactly one tick's worth (run: +2 tiles),
// so the step came from the press, not the next scheduled tick;
// (2) the clock's tick advanced by exactly 1 for that press;
// (3) a real touchscreen tap on the D-pad right button also moves the
// player within 300ms, exactly one tick's worth; (4) holding still
// steps on the 600ms cadence (+4..+6 tiles in 1300ms); (5) 0 errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#dpad'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];
const state = () => page.evaluate(() => ({ tile: window.__hv.tile(), tick: window.__hv.tick() }));

// Wait for a tick boundary so the next scheduled tick is ~600ms away.
const t0 = await state();
await page.waitForFunction((t) => window.__hv.tick() > t, t0.tick, { timeout: 1500 });
const atBoundary = await state();

// (1)+(2) Quick keyboard tap right after the boundary: the player must
// move within 300ms (the scheduled tick can't fire before ~575ms).
const tapStart = Date.now();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(80);
await page.keyboard.up('ArrowRight');
let movedMs = -1;
let sTap = null;
for (let i = 0; i < 12; i++) {
  sTap = await state();
  if (sTap.tile.x !== atBoundary.tile.x) { movedMs = Date.now() - tapStart; break; }
  await page.waitForTimeout(25);
}
console.log('keyboard tap: moved after', movedMs, 'ms |', JSON.stringify(atBoundary), '->', JSON.stringify(sTap));
if (movedMs < 0) fails.push('quick keyboard tap did not move the player within 300ms');
if (movedMs > 300) fails.push(`keyboard tap took too long: ${movedMs}ms`);
if (sTap && sTap.tile.x - atBoundary.tile.x !== 1) fails.push(`tap moved ${sTap.tile.x - atBoundary.tile.x} tiles (expect exactly +1, one tap step)`);
if (sTap && sTap.tick - atBoundary.tick !== 1) fails.push(`tap advanced the tick by ${sTap.tick - atBoundary.tick} (expect exactly 1)`);

// (3) Real touchscreen tap on the D-pad right button: same, within 300ms.
const btnBox = await page.evaluate(() => {
  const b = document.querySelector('#dpad button[data-dir="right"]').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
const beforeDpad = await state();
const dpadStart = Date.now();
await page.touchscreen.tap(btnBox.x, btnBox.y);
let dpadMs = -1;
let sDpad = null;
for (let i = 0; i < 12; i++) {
  sDpad = await state();
  if (sDpad.tile.x !== beforeDpad.tile.x) { dpadMs = Date.now() - dpadStart; break; }
  await page.waitForTimeout(25);
}
console.log('dpad tap: moved after', dpadMs, 'ms |', JSON.stringify(beforeDpad), '->', JSON.stringify(sDpad));
if (dpadMs < 0) fails.push('D-pad tap did not move the player within 300ms');
if (dpadMs > 300) fails.push(`D-pad tap took too long: ${dpadMs}ms`);
if (sDpad && sDpad.tile.x - beforeDpad.tile.x !== 1) fails.push(`D-pad tap moved ${sDpad.tile.x - beforeDpad.tile.x} tiles (expect exactly +1, one tap step)`);

// (4) Holding still steps on the 600ms cadence.
const beforeHold = await state();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const afterHold = await state();
const holdDx = afterHold.tile.x - beforeHold.tile.x;
console.log('hold 1300ms:', JSON.stringify(beforeHold.tile), '->', JSON.stringify(afterHold.tile), `(+${holdDx})`);
if (holdDx < 4 || holdDx > 6) fails.push(`hold moved ${holdDx} tiles in 1300ms (expect 4-6 at run cadence)`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv17-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ movedMs, dpadMs, holdDx, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
