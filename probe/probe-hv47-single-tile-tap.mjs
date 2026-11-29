// Hollowvale v52 probe — 390x844, ?testmode=1 (seed 0).
// A tap steps exactly one tile (even in Run mode); holding still
// runs; rapid tapping still sprints.
// Proves: (1) a single D-pad tap moves exactly 1 tile in Run mode
// (the default); (2) holding a direction runs at 2 tiles per tick;
// (3) three quick taps move exactly 3 tiles (the tap-sprint still
// works); (4) you can land exactly on the golden apple tile by
// tapping; (5) 0 errors.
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

const tile = async () => page.evaluate(() => window.__hv.tile());
const runMode = await page.evaluate(() => window.__hv.speed());
console.log('run mode (tiles per tick):', runMode);
if (runMode !== 2) fails.push(`run mode should be 2 tiles per tick by default, got ${runMode}`);

// (1) A single D-pad tap moves exactly 1 tile in Run mode.
// Tap the right arrow once (a quick press and release).
const start = await tile();
await page.click('#dpad button[data-dir="right"]');
await sleep(400);
const afterTap = await tile();
console.log('single tap:', JSON.stringify(start), '->', JSON.stringify(afterTap));
if (afterTap.x !== start.x + 1 || afterTap.y !== start.y) {
  fails.push(`one tap should move exactly 1 tile right, went ${JSON.stringify(start)} -> ${JSON.stringify(afterTap)}`);
}

// (2) Holding a direction runs at 2 tiles per tick. Hold right for
// 1300ms (about 2 ticks after the first press step) — expect at
// least 4 tiles total from the hold (1 press step + 2 ticks x 2).
const holdStart = await tile();
await page.mouse.move(300, 700); // near the D-pad right button
const btn = await page.$('#dpad button[data-dir="right"]');
const box = await btn.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await sleep(1300);
await page.mouse.up();
const afterHold = await tile();
const held = afterHold.x - holdStart.x;
console.log('hold right 1300ms:', JSON.stringify(holdStart), '->', JSON.stringify(afterHold), `(${held} tiles)`);
if (held < 4) fails.push(`holding right 1300ms in Run mode should move at least 4 tiles, moved ${held}`);

// (3) Three quick taps move exactly 3 tiles (the tap-sprint).
const sprintStart = await tile();
for (let i = 0; i < 3; i++) {
  await page.click('#dpad button[data-dir="right"]');
  await sleep(120);
}
await sleep(400);
const afterSprint = await tile();
console.log('three quick taps:', JSON.stringify(sprintStart), '->', JSON.stringify(afterSprint));
if (afterSprint.x !== sprintStart.x + 3 || afterSprint.y !== sprintStart.y) {
  fails.push(`three quick taps should move exactly 3 tiles, went ${JSON.stringify(sprintStart)} -> ${JSON.stringify(afterSprint)}`);
}

// (4) You can land exactly on the golden apple tile by tapping.
// Teleport next to it, then tap toward it one tile at a time.
const apple = await page.evaluate(() => window.__hv.goldenAppleTile());
console.log('golden apple at', JSON.stringify(apple));
await page.evaluate((a) => window.__hv.teleport(a.x - 2, a.y), apple);
await sleep(700);
await page.click('#dpad button[data-dir="right"]');
await sleep(400);
await page.click('#dpad button[data-dir="right"]');
await sleep(400);
const onApple = await tile();
console.log('after two taps toward the apple:', JSON.stringify(onApple));
if (onApple.x !== apple.x || onApple.y !== apple.y) {
  fails.push(`two taps from 2 tiles west should land exactly on the apple (${apple.x},${apple.y}), got ${JSON.stringify(onApple)}`);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv47-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
