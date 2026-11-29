// Hollowvale v24 probe — 390x844.
// Dirt paths: walking the same tiles wears the grass into dirt.
// Proves: (1) a tile starts at wear 0 and reads as grass; (2) after
// walking the same route back and forth, the middle tiles reach full
// wear (>= 10) and read as dirt brown (R clearly > G) on the main
// canvas; (3) a tile never walked on is still grass; (4) the dirt
// shows on the minimap and on the world map too; (5) 0 errors.
//
// Dirt at full wear is hsl(30,40%,~42%) ≈ rgb(150,107,64): R-G ≈ 43.
// Grass is G-R > 40. So dirt is R-G > 20, grass is G-R > 40.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];
const wearAt = (x, y) => page.evaluate(([xx, yy]) => window.__hv.wearAt(xx, yy), [x, y]);
// Main-canvas pixel at the centre of tile (tx, ty), mapped from the
// player's current render position (zoom 1, dpr 2).
const tilePixel = (tx, ty) => page.evaluate(([ttx, tty]) => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const dpr = window.devicePixelRatio || 1;
  const wx = ttx * 32 + 16, wy = tty * 32 + 16;
  const x = Math.floor(c.width / 2 + (wx - p.x) * dpr);
  const y = Math.floor(c.height / 2 + (wy - p.y) * dpr);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [tx, ty]);
const isDirt = (p) => p[0] - p[1] > 20;
const isGrass = (p) => p[1] - p[0] > 40;

// (1) The route tile starts unworn and grassy.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const wear0 = await wearAt(35, 32);
const px0 = await tilePixel(35, 32);
console.log('before: wear(35,32) =', wear0, 'pixel', JSON.stringify(px0));
if (wear0 !== 0) fails.push(`tile (35,32) already worn before walking: ${wear0}`);
if (!isGrass(px0)) fails.push(`tile (35,32) is not grass before walking: ${JSON.stringify(px0)}`);

// (2) Walk the route back and forth: 10 round trips, 700ms each leg
// (press step = 1 tile + one scheduled tick = 2 tiles, so 3 tiles
// per leg at run speed — a tap steps exactly 1 tile since v52).
// Each trip puts +1 wear on the far tile (35,32) and +2 on (34,32).
for (let i = 0; i < 10; i++) {
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(700);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(100);
}
await page.waitForTimeout(800); // let the last glide finish
const wear35 = await wearAt(35, 32);
const wear34 = await wearAt(34, 32);
const pxDirt = await tilePixel(35, 32);
console.log('after: wear(35,32) =', wear35, 'wear(34,32) =', wear34, 'pixel', JSON.stringify(pxDirt));
if (wear35 < 10) fails.push(`tile (35,32) wear only ${wear35} after 10 round trips (expect >= 10)`);
if (wear34 < 10) fails.push(`tile (34,32) wear only ${wear34} after 10 round trips (expect >= 10)`);
if (!isDirt(pxDirt)) fails.push(`tile (35,32) is not dirt after walking it: ${JSON.stringify(pxDirt)}`);

// (3) A tile never walked on is still grass.
const pxFar = await tilePixel(32, 40);
console.log('unwalked tile (32,40) pixel:', JSON.stringify(pxFar));
if (!isGrass(pxFar)) fails.push(`unwalked tile (32,40) is not grass: ${JSON.stringify(pxFar)}`);
if ((await wearAt(32, 40)) !== 0) fails.push('unwalked tile (32,40) has wear');

// (4) The dirt shows on the minimap (32x32 window centred on the
// player tile (32,32): tile (35,32) is at px (76,64)) and on the
// world map (scale 5, centred on the player: (175,160)).
await page.waitForTimeout(500);
const mmPx = await page.evaluate(() => {
  const c = document.querySelector('#minimap');
  const d = c.getContext('2d').getImageData(76, 64, 1, 1).data;
  return [d[0], d[1], d[2]];
});
console.log('minimap dirt pixel:', JSON.stringify(mmPx));
if (!isDirt(mmPx)) fails.push(`minimap does not show dirt at (35,32): ${JSON.stringify(mmPx)}`);
const btnBox = await page.evaluate(() => {
  const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.touchscreen.tap(btnBox.x, btnBox.y);
await page.waitForTimeout(300);
const wmPx = await page.evaluate(() => {
  const c = document.querySelector('#worldmap-canvas');
  const d = c.getContext('2d').getImageData(175, 160, 1, 1).data;
  return [d[0], d[1], d[2]];
});
console.log('world map dirt pixel:', JSON.stringify(wmPx));
if (!isDirt(wmPx)) fails.push(`world map does not show dirt at (35,32): ${JSON.stringify(wmPx)}`);
await page.evaluate(() => document.querySelector('#worldmap-close').click());
await page.screenshot({ path: OUT + 'hv24-dirt.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv24-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ wear0, wear35, wear34, pxDirt, pxFar, mmPx, wmPx, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
