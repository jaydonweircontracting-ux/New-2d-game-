// Hollowvale v18 probe — 390x844.
// Wider zoom range: in to 5x, out to 0.25x (was 3x / 0.5x).
// Proves: (1) setZoom(10) clamps to 5, setZoom(0.01) clamps to 0.25;
// (2) one + tap still steps 1 -> 1.25 and one - tap back to 1;
// (3) tapping + 8 times from 1x reaches 5x, tapping - 8 times from 1x
// reaches 0.25x; (4) the ground still fills the whole screen at both
// extremes — 12/12 grass samples at 0.25x and at 5x (samples kept
// clear of the player sprite, which is huge at 5x); (5) 0 errors.
//
// Ground check (from hv7, extended): grass, water, vegetation,
// dirt, and now rocks, boulders and wild flowers — anything the
// world paints for a tile. The flat background fill #2c5a24 (G 90)
// stays excluded; speckle-darkened grass (~125) still counts.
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
const zoom = () => page.evaluate(() => window.__hv.zoom());
const setZoom = (z) => page.evaluate((zz) => window.__hv.setZoom(zz), z);
const tapBtn = async (dir) => {
  const box = await page.evaluate((d) => {
    const b = document.querySelector(`#zoom button[data-zoom="${d}"]`).getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, dir);
  await page.touchscreen.tap(box.x, box.y);
  await page.waitForTimeout(120);
};
// Canvas pixel (CSS coords -> backing store at dpr 2).
const px = (x, y) => page.evaluate(([px, py]) => {
  const c = document.querySelector('#game');
  const d = c.getContext('2d').getImageData(px * 2, py * 2, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [x, y]);
const isGround = (p) => (p[1] > 110 && p[1] - p[0] > 40) // grass
  || (p[2] > 150 && p[2] - p[1] > 40) // water
  || (p[1] >= 70 && p[1] <= 130 && p[1] - p[0] > 30) // tree/bush dark green
  || (p[1] > 175 && p[1] - p[0] > 40) // tuft bright green
  || (p[0] > p[1] + 20 && p[0] > 100) // dirt
  || (Math.abs(p[0] - p[1]) <= 12 && Math.abs(p[1] - p[2]) <= 12 && p[0] >= 90 && p[0] <= 170) // boulder/rock grey
  || (p[0] > 180 && p[0] - p[1] > 100) // red flower
  || (p[0] > 200 && p[1] > 180 && p[2] < 120) // yellow flower
  || (p[0] > 220 && p[1] > 220 && p[2] > 220) // white flower
  || (p[2] > 120 && p[2] - p[1] > 40); // purple flower
const grassCount = async (points) => {
  let n = 0;
  for (const [x, y] of points) if (isGround(await px(x, y))) n++;
  return n;
};

// (1) Clamps.
await setZoom(10);
const zMax = await zoom();
await setZoom(0.01);
const zMin = await zoom();
console.log('clamps: setZoom(10) ->', zMax, ', setZoom(0.01) ->', zMin);
if (zMax !== 5) fails.push(`max clamp is ${zMax}, expected 5`);
if (zMin !== 0.25) fails.push(`min clamp is ${zMin}, expected 0.25`);

// (2) Single steps unchanged.
await setZoom(1);
await tapBtn('in');
const z1 = await zoom();
await tapBtn('out');
const z2 = await zoom();
console.log('steps: + ->', z1, ', - ->', z2);
if (Math.abs(z1 - 1.25) > 0.001) fails.push(`one + tap is ${z1}, expected 1.25`);
if (Math.abs(z2 - 1) > 0.001) fails.push(`one - tap is ${z2}, expected 1`);

// (3) Button taps reach the new extremes.
await setZoom(1);
for (let i = 0; i < 8; i++) await tapBtn('in');
const zIn = await zoom();
await setZoom(1);
for (let i = 0; i < 8; i++) await tapBtn('out');
const zOut = await zoom();
console.log('8x + ->', zIn, ', 8x - ->', zOut);
if (zIn !== 5) fails.push(`8 + taps reached ${zIn}, expected 5`);
if (zOut !== 0.25) fails.push(`8 - taps reached ${zOut}, expected 0.25`);

// (4) Ground fills the screen at both extremes.
const widePts = [[30, 100], [100, 100], [200, 100], [300, 100], [360, 100], [30, 400], [100, 400], [300, 400], [360, 400], [30, 700], [200, 700], [360, 700]];
await setZoom(0.25);
await page.waitForTimeout(300);
const wideGrass = await grassCount(widePts);
await page.screenshot({ path: OUT + 'hv18-zoomout.png' });
// At 5x the sprite covers the centre (135-255, 352-492 CSS), so sample
// the edges and corners only.
const closePts = [[30, 100], [360, 100], [30, 750], [360, 750], [30, 422], [360, 422], [100, 100], [290, 100], [100, 750], [290, 750], [195, 100], [195, 750]];
await setZoom(5);
await page.waitForTimeout(300);
const closeGrass = await grassCount(closePts);
await page.screenshot({ path: OUT + 'hv18-zoomin.png' });
console.log('ground at 0.25x:', wideGrass, '/ 12, at 5x:', closeGrass, '/ 12');
if (wideGrass !== 12) fails.push(`only ${wideGrass}/12 ground at 0.25x zoom-out`);
if (closeGrass !== 12) fails.push(`only ${closeGrass}/12 ground at 5x zoom-in`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv18-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ zMax, zMin, z1, z2, zIn, zOut, wideGrass, closeGrass, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
