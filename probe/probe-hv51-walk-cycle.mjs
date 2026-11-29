// Hollowvale v56 probe — 390x844, ?testmode=1 (seed 0).
// The player animates a walk cycle from the sprite sheet (6 frames
// per direction, row 0) while moving, and stands in the idle pose
// (frame 0) when still.
// Proves: (1) the walk frames load; (2) holding a direction, the
// walk frame advances and cycles (it does not stick on one frame);
// (3) the sprite's legs actually change position between frames
// (the pixels in the leg area differ across two frames); (4) 0 errors.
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

// (1) The walk frames load.
await page.waitForFunction(() => window.__hv.playerLoaded(), null, { timeout: 10000 }).catch(() => fails.push('the player walk frames never loaded'));
await sleep(500);

// (2) Holding a direction, the walk frame advances and cycles.
await page.evaluate(() => window.__hv.teleport(32, 32));
await sleep(700);
const frames = await page.evaluate(async () => {
  const seen = [];
  const down = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true });
  document.dispatchEvent(down);
  const start = performance.now();
  while (performance.now() - start < 3600) {
    const f = window.__hv.walkFrame();
    if (seen[seen.length - 1] !== f) seen.push(f);
    await new Promise((r) => requestAnimationFrame(r));
  }
  const up = new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true });
  document.dispatchEvent(up);
  return seen;
});
console.log('walk frames seen while holding right:', JSON.stringify(frames));
const distinct = new Set(frames).size;
if (distinct < 4) fails.push(`the walk cycle should visit at least 4 distinct frames while holding right, saw ${distinct}: ${JSON.stringify(frames)}`);
if (!frames.includes(0)) fails.push(`the walk cycle should wrap back to frame 0, saw ${JSON.stringify(frames)}`);

const legGrid = () => page.evaluate(() => {
  const c = document.getElementById('game');
  const rect = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio;
  const z = window.__hv.zoom();
  const ctx = c.getContext('2d');
  const out = [];
  // Legs/shoes: the sprite is 44px tall with feet at cy+12, so the
  // legs are ~0..12px below the tile centre. Sample a grid there.
  for (let dy = 2; dy <= 11; dy += 3) for (let dx = -6; dx <= 6; dx += 3) {
    const cx = (rect.width * dpr) / 2 + dx * z * dpr;
    const cy = (rect.height * dpr) / 2 + dy * z * dpr;
    const d = ctx.getImageData(Math.round(cx), Math.round(cy), 1, 1).data;
    out.push([d[0], d[1], d[2]]);
  }
  return out;
});
const readGridAtFrame = async (target) => {
  await page.evaluate(() => window.__hv.teleport(32, 32));
  await sleep(700);
  await page.keyboard.down('ArrowRight');
  let grid = null;
  const start = performance.now();
  while (performance.now() - start < 5000) {
    const f = await page.evaluate(() => window.__hv.walkFrame());
    if (f === target) {
      // Read at once, mid-glide, before the frame changes.
      grid = await legGrid();
      break;
    }
    await sleep(16);
  }
  await page.keyboard.up('ArrowRight');
  return grid;
};
const grid0 = await readGridAtFrame(0);
const grid2 = await readGridAtFrame(2);
console.log('leg grid at frame 0:', JSON.stringify(grid0));
console.log('leg grid at frame 2:', JSON.stringify(grid2));
if (!grid0 || !grid2) fails.push('could not sample the leg grid at both walk frames');
else {
  const same = grid0.every((p, i) => JSON.stringify(p) === JSON.stringify(grid2[i]));
  if (same) fails.push('the legs should be in a different pose at walk frame 2 than frame 0, but the leg grid is identical');
}

// (3b) The walk animation is driven by the glide itself: one full
// 6-frame cycle per step, so the feet swing through the whole
// stride. Sample the leg grid at four points in a single glide
// (alpha 0.1, 0.35, 0.6, 0.85) — at least 3 of the four grids
// should differ, proving the frame changes several times per step
// instead of once or twice.
const alpha = () => page.evaluate(() => window.__hv.alpha());
const waitForAlpha = async (target, timeoutMs = 3000) => {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const a = await alpha();
    if (a >= target) return true;
    await sleep(16);
  }
  return false;
};
await page.evaluate(() => window.__hv.teleport(32, 32));
await sleep(700);
await page.keyboard.down('ArrowRight');
const grids = [];
for (const t of [0.1, 0.35, 0.6, 0.85]) {
  if (await waitForAlpha(t)) grids.push(await legGrid());
  else grids.push(null);
}
await page.keyboard.up('ArrowRight');
console.log('leg grids across one glide:', JSON.stringify(grids));
const distinctGrids = new Set(grids.filter(Boolean).map((g) => JSON.stringify(g))).size;
if (grids.some((g) => g === null)) fails.push('could not sample the leg grid at all four points of a glide');
else if (distinctGrids < 3) fails.push(`the walk frame should change several times per step (one full cycle per stride), but only ${distinctGrids} distinct leg poses appeared across the glide`);

await page.screenshot({ path: OUT + 'hv58-walk-cycle.png' });
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv51-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ frames, grid0, grid2, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
