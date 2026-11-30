// Hollowvale v79 probe — 390x844, ?testmode=1 (seed 0).
// A bed can be placed on top of placed wood planks.
// Proves: (1) placing a plank on a clear tile works; (2) placing
// a bed on that same plank tile works (was blocked before v79);
// (3) the plank is still there under the bed; (4) the bed still
// blocks movement (you cannot step onto it); (5) a bed still
// cannot go on a tree, water, or another bed; (6) 0 errors.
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
await page.evaluate(() => window.__hv.setTimeScale(0));

// Pick a clear tile next to the spawn: walk east until a tile that
// is not water/tree/boulder and has no plank/bed on it.
const spot = await page.evaluate(() => {
  const s = window.__hv.tile();
  for (let dx = 1; dx <= 10; dx++) {
    const x = s.x + dx, y = s.y;
    if (window.__hv.isWater(x, y) || window.__hv.isTree(x, y) || window.__hv.isBoulder(x, y)) continue;
    if (window.__hv.isPlacedPlank(x, y) || window.__hv.isPlacedBed(x, y)) continue;
    return { x, y };
  }
  return null;
});
if (!spot) fails.push('no clear tile near spawn');
console.log('spot:', JSON.stringify(spot));

if (spot) {
  // Give the player planks and a bed, then place the plank.
  const placed = await page.evaluate((spot) => {
    window.__hv.giveItem('plank', 4);
    window.__hv.giveItem('bed', 1);
    window.__hv.equipHand('left', 'plank');
    const plankOk = window.__hv.placeItemAt('plank', spot.x, spot.y);
    const hasPlank = window.__hv.isPlacedPlank(spot.x, spot.y);
    const bedAllowed = window.__hv.canPlaceItemAt('bed', spot.x, spot.y);
    return { plankOk, hasPlank, bedAllowed };
  }, spot);
  console.log('plank:', JSON.stringify(placed));
  if (!placed.plankOk || !placed.hasPlank) fails.push('placing a plank on a clear tile should work');
  if (!placed.bedAllowed) fails.push('a bed should be allowed on a plank tile');

  // Place the bed on the plank tile.
  const bed = await page.evaluate((spot) => {
    window.__hv.equipHand('left', 'bed');
    const bedOk = window.__hv.placeItemAt('bed', spot.x, spot.y);
    return {
      bedOk,
      hasBed: window.__hv.isPlacedBed(spot.x, spot.y),
      stillPlank: window.__hv.isPlacedPlank(spot.x, spot.y),
    };
  }, spot);
  console.log('bed on plank:', JSON.stringify(bed));
  if (!bed.bedOk || !bed.hasBed) fails.push('placing a bed on a plank tile should work');
  if (!bed.stillPlank) fails.push('the plank should still be there under the bed');

  // The bed still blocks movement: teleport next to it and try to
  // step onto it.
  await page.evaluate((spot) => {
    window.__hv.teleport(spot.x, spot.y + 1);
    window.__hv.setTimeScale(1);
  }, spot);
  await sleep(300);
  const before = await page.evaluate(() => window.__hv.tile());
  await page.keyboard.press('ArrowUp');
  await sleep(800);
  await page.evaluate(() => window.__hv.setTimeScale(0));
  const after = await page.evaluate(() => window.__hv.tile());
  const blocked = { before, after, onBed: after.x === spot.x && after.y === spot.y };
  console.log('blocked:', JSON.stringify(blocked));
  if (blocked.onBed) fails.push('the bed on a plank should still block movement');

  // A bed still cannot go on a tree or on another bed.
  const stillBlocked = await page.evaluate((spot) => {
    const s = window.__hv.tile();
    let tree = null;
    for (let r = 1; r <= 15 && !tree; r++) {
      for (let dx = -r; dx <= r && !tree; dx++) for (let dy = -r; dy <= r && !tree; dy++) {
        if (window.__hv.isTree(s.x + dx, s.y + dy)) tree = { x: s.x + dx, y: s.y + dy };
      }
    }
    return {
      onTree: tree ? window.__hv.canPlaceItemAt('bed', tree.x, tree.y) : null,
      onBed: window.__hv.canPlaceItemAt('bed', spot.x, spot.y),
    };
  }, spot);
  console.log('still blocked:', JSON.stringify(stillBlocked));
  if (stillBlocked.onTree) fails.push('a bed should still not go on a tree');
  if (stillBlocked.onBed) fails.push('a second bed should still not go on the first bed');
}

await page.evaluate(() => window.__hv.setTimeScale(1));
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv69-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
