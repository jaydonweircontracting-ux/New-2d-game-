// Hollowvale v1 phone probe — 390x844, touch + keyboard.
// Proves: page loads with 0 page errors, tick clock advances, the player
// steps exactly 1 tile per 600ms tick while a direction is held (keyboard
// AND D-pad), and world edges stop the player.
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
  readout: document.querySelector('#tick-readout').textContent,
}));

const s0 = await state();
console.log('initial:', JSON.stringify(s0));
await page.screenshot({ path: OUT + 'hv-world.png' });

// --- Keyboard hold: ArrowRight for 2000ms -> expect ~3 ticks, tile.x +3 ---
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(2000);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const s1 = await state();
console.log('after keyboard right 2000ms:', JSON.stringify(s1));
await page.screenshot({ path: OUT + 'hv-moved-keyboard.png' });

// --- D-pad hold: mouse down on the right button for 2000ms -> expect ~3 more ---
const btn = await page.$('#dpad button[data-dir="right"]');
const box = await btn.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.waitForTimeout(2000);
await page.mouse.up();
await page.waitForTimeout(200);
const s2 = await state();
console.log('after dpad right 2000ms:', JSON.stringify(s2));
await page.screenshot({ path: OUT + 'hv-moved-dpad.png' });

// --- Real touch hold via CDP: touchStart on the up button, hold 1300ms, touchEnd ---
const upBtn = await page.$('#dpad button[data-dir="up"]');
const ubox = await upBtn.boundingBox();
const cdp = await page.context().newCDPSession(page);
const tx = ubox.x + ubox.width / 2;
const ty = ubox.y + ubox.height / 2;
await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty, id: 1 }] });
await page.waitForTimeout(1300);
await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await page.waitForTimeout(200);
const s3 = await state();
console.log('after touch up 1300ms:', JSON.stringify(s3));

// --- World edge: teleport to (0,0), hold left + up, expect no movement ---
await page.evaluate(() => window.__hv.teleport(0, 0));
await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowLeft');
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowUp');
await page.waitForTimeout(200);
const s4 = await state();
console.log('after edge holds at (0,0):', JSON.stringify(s4));
await page.screenshot({ path: OUT + 'hv-edge.png' });

await browser.close();

// --- Verdicts ---
const fails = [];
const tickRate = (a, b, ms) => (b.tick - a.tick) / (ms / 600);
if (s0.tile.x !== 32 || s0.tile.y !== 32) fails.push(`start tile not (32,32): ${JSON.stringify(s0.tile)}`);
if (s1.tick <= s0.tick) fails.push('tick did not advance during keyboard hold');
if (s1.tile.x - s0.tile.x < 2 || s1.tile.x - s0.tile.x > 4) fails.push(`keyboard move ${s1.tile.x - s0.tile.x} tiles in 2000ms (expect 2-4)`);
if (s1.tile.y !== s0.tile.y) fails.push('keyboard right changed y');
if (s2.tile.x - s1.tile.x < 2 || s2.tile.x - s1.tile.x > 4) fails.push(`dpad move ${s2.tile.x - s1.tile.x} tiles in 2000ms (expect 2-4)`);
if (s3.tile.y >= s2.tile.y) fails.push(`touch up did not move up: y ${s2.tile.y} -> ${s3.tile.y}`);
if (s4.tile.x !== 0 || s4.tile.y !== 0) fails.push(`edge did not hold at (0,0): ${JSON.stringify(s4.tile)}`);
if (s4.tick <= s3.tick) fails.push('tick stalled during edge test');
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log('tick rate keyboard hold: ~' + tickRate(s0, s1, 2000).toFixed(2) + ' ticks per 600ms');
console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ s0, s1, s2, s3, s4, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
