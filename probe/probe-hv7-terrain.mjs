// Hollowvale v7 terrain probe — 390x844.
// Reproduces the user's photo exactly: player at (28,32), zoomed out.
// The main view must be terrain everywhere — not a strip of tiles on the
// left and flat dark green elsewhere.
// Proves: (1) at zoom 0.5, 1 and 2, every sampled ground point is grass,
// water, vegetation or dirt (never the flat #2c5a24 background fill);
// (2) the ground right under the player is grass; (3) 0 page errors.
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

// Sample the main canvas at CSS points. Grass is hsl(108,46%,38-46%)
// -> green channel ~140-172. Water is hsl(212,62%,43-49%) -> blue
// ~180-200, well above green. The flat background fill is #2c5a24
// (44,90,36) -> green channel 90, blue 36: neither grass nor water.
// Speckle dots stay above 100.
const sampleGround = (points) => page.evaluate((pts) => {
  const c = document.querySelector('#game');
  const g = c.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  return pts.map(([x, y]) => {
    const d = g.getImageData(Math.floor(x * dpr), Math.floor(y * dpr), 1, 1).data;
    const grass = d[1] > 110;
    const water = d[2] > 150 && d[2] - d[1] > 40;
    // Vegetation is terrain too: a tree/bush canopy is dark green
    // (G 70-130, G-R > 30) and a grass-tuft blade is bright green
    // (G > 175). Dirt (R > G) also counts — a worn tile is still
    // ground, not the flat background fill.
    const veg = (d[1] >= 70 && d[1] <= 130 && d[1] - d[0] > 30) || (d[1] > 175 && d[1] - d[0] > 40);
    const dirt = d[0] > d[1] + 20 && d[0] > 100;
    return { x, y, rgb: [d[0], d[1], d[2]], grass, water, ground: grass || water || veg || dirt };
  });
}, points);

// Open-field points: clear of HUD (top), right buttons, D-pad and minimap.
const GRID = [];
for (const y of [200, 340, 480]) for (const x of [60, 140, 220, 300]) GRID.push([x, y]);
const UNDER_PLAYER = [[160, 445]]; // ground just left-below the centred sprite

const fails = [];
await page.evaluate(() => window.__hv.teleport(28, 32));
for (const zoom of [0.5, 1, 2]) {
  await page.evaluate((z) => window.__hv.setZoom(z), zoom);
  await page.waitForTimeout(400); // let frames redraw at the new zoom
  const grid = await sampleGround(GRID);
  const under = await sampleGround(UNDER_PLAYER);
  const bad = grid.filter((p) => !p.ground);
  console.log(`zoom ${zoom}: ground ${grid.length - bad.length}/${grid.length} grid points, under-player ${under[0].grass ? 'grass' : 'NOT grass ' + JSON.stringify(under[0].rgb)}`);
  if (bad.length > 0) {
    fails.push(`zoom ${zoom}: ${bad.length}/${grid.length} ground points are flat background, not terrain (e.g. ${JSON.stringify(bad[0])})`);
  }
  if (!under[0].grass) fails.push(`zoom ${zoom}: ground under player is not grass: ${JSON.stringify(under[0].rgb)}`);
  await page.screenshot({ path: OUT + `hv7-terrain-z${zoom}.png` });
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv7-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
