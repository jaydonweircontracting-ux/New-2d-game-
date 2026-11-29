// Hollowvale v22 probe — 390x844.
// World map: scrollable, zoomable, with fog of discovery.
// Proves: (1) fog — the map opens centred on the player and the
// land you have found is grass while anything you have not found is
// BLACK (not dark green); (2) scroll — dragging the canvas pans the
// view (the player dot follows the finger and mapView.center moves);
// (3) zoom — the +/− buttons change mapView.scale x1.5 per tap and
// clamp at 1..16 px/tile; (4) zooming all the way out leaves the map
// mostly black fog with the explored patch still visible; (5) Close
// still hides the overlay; (6) 0 errors.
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
const mapView = () => page.evaluate(() => window.__hv.mapView());
// Scan the world map canvas: counts of black (fog), grass, white, gold.
const scanMap = () => page.evaluate(() => {
  const c = document.querySelector('#worldmap-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let black = 0, grass = 0, white = 0, gold = 0, wx = 0, wy = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const px = (i / 4) % c.width, py = Math.floor(i / 4 / c.width);
    if (r < 12 && g < 12 && b < 12) black++;
    else if (g > 100 && g - r > 30) grass++;
    else if (r > 240 && g > 240 && b > 240) { white++; wx += px; wy += py; }
    else if (r > 200 && g > 150 && g < 210 && b < 80) gold++;
  }
  return { black, grass, white, gold, dot: white > 0 ? { x: wx / white, y: wy / white } : null };
});
const openMap = async () => {
  const box = await page.evaluate(() => {
    const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.touchscreen.tap(box.x, box.y);
  await page.waitForTimeout(300);
};

// (1) Fog: explored land is grass, undiscovered is black.
await openMap();
const v0 = await mapView();
const s0 = await scanMap();
console.log('map on open:', JSON.stringify(v0), 'scan:', JSON.stringify(s0));
if (v0.scale !== 5) fails.push(`map scale on open is ${v0.scale}, expected 5`);
if (s0.black < 5000) fails.push(`fog: only ${s0.black} black pixels (undiscovered should be black)`);
if (s0.grass < 5000) fails.push(`fog: only ${s0.grass} grass pixels (explored land should show)`);
if (!s0.dot) fails.push('player dot not found on the map');

// (2) Scroll: drag the canvas right 50px — the dot follows the
// finger (moves right) and the view centre moves left (west).
const dotBefore = s0.dot;
const centerBefore = v0;
const canvasBox = await page.evaluate(() => {
  const b = document.querySelector('#worldmap-canvas').getBoundingClientRect();
  return { x: b.left, y: b.top, w: b.width, h: b.height };
});
const cx = canvasBox.x + canvasBox.w / 2, cy = canvasBox.y + canvasBox.h / 2;
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx + 50, cy, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(300);
const v1 = await mapView();
const s1 = await scanMap();
console.log('after drag:', JSON.stringify(v1), 'dot:', JSON.stringify(s1.dot));
if (!s1.dot) fails.push('player dot missing after drag');
else if (s1.dot.x - dotBefore.x < 30) fails.push(`drag did not pan: dot moved only ${(s1.dot.x - dotBefore.x).toFixed(1)}px (expect ~+50)`);
if (v1.centerX > centerBefore.centerX - 5) fails.push(`drag did not move the view centre west: ${centerBefore.centerX} -> ${v1.centerX}`);

// (3) Zoom: + steps x1.5, clamps at 16; − steps back, clamps at 1.
await page.evaluate(() => document.querySelector('#map-zoom-in').click());
await page.waitForTimeout(200);
const vz1 = await mapView();
console.log('after +:', JSON.stringify(vz1));
if (Math.abs(vz1.scale - 7.5) > 0.01) fails.push(`zoom + gave scale ${vz1.scale}, expected 7.5`);
await page.evaluate(() => document.querySelector('#map-zoom-in').click());
await page.waitForTimeout(200);
const vz2 = await mapView();
if (Math.abs(vz2.scale - 11.25) > 0.01) fails.push(`second zoom + gave scale ${vz2.scale}, expected 11.25`);
for (let i = 0; i < 5; i++) await page.evaluate(() => document.querySelector('#map-zoom-in').click());
await page.waitForTimeout(200);
const vzMax = await mapView();
if (vzMax.scale !== 16) fails.push(`zoom + did not clamp at 16 (got ${vzMax.scale})`);
for (let i = 0; i < 12; i++) await page.evaluate(() => document.querySelector('#map-zoom-out').click());
await page.waitForTimeout(200);
const vzMin = await mapView();
if (vzMin.scale !== 1) fails.push(`zoom − did not clamp at 1 (got ${vzMin.scale})`);

// (4) Zoomed all the way out the map is mostly black fog.
const sMin = await scanMap();
console.log('at min zoom scan:', JSON.stringify(sMin));
if (sMin.black < 50000) fails.push(`at min zoom only ${sMin.black} black pixels (expect mostly fog)`);
if (sMin.grass < 500) fails.push(`at min zoom only ${sMin.grass} grass pixels (explored patch should still show)`);
if (!sMin.dot) fails.push('player dot missing at min zoom');

// (5) Close still works.
await page.evaluate(() => document.querySelector('#worldmap-close').click());
await page.waitForTimeout(200);
const overlayHidden = await page.evaluate(() => document.querySelector('#overlay').hidden);
if (!overlayHidden) fails.push('Close did not hide the overlay');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv22-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ v0, s0, v1, vzMax, vzMin, sMin, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
