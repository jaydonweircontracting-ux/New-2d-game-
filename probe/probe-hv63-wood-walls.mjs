// Hollowvale v72 probe — 390x844, ?testmode=1 (seed 0).
// Wood walls: craftable, a different colour from the plank
// floor, with collision, and placeable.
// Proves: (1) a wall crafts from 4 wood and makes 2 walls;
// (2) it places from a hand onto a free tile; (3) it blocks the
// player (walk into it, you stop on the tile next to it); (4)
// it is a different colour from the plank floor, in the world
// and on the minimap; (5) it saves and survives Continue;
// (6) 0 errors.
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

// Find a free tile near spawn (not water/tree/boulder/Eve/you).
const spot = await page.evaluate(() => {
  const px = window.__hv.tile().x, py = window.__hv.tile().y;
  for (let r = 1; r <= 6; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const x = px + dx, y = py + dy;
      if (window.__hv.isWater(x, y) || window.__hv.isTree(x, y) || window.__hv.isBoulder(x, y)) continue;
      if (window.__hv.isPlacedBed(x, y) || window.__hv.isPlacedTable(x, y) || window.__hv.isPlacedChest(x, y) || window.__hv.isPlacedWall(x, y)) continue;
      if (window.__hv.eve().tile.x === x && window.__hv.eve().tile.y === y) continue;
      if (x === px && y === py) continue;
      if (!window.__hv.canPlaceWallAt(x, y)) continue;
      return { x, y };
    }
  }
  return null;
});
if (!spot) { fails.push('no free tile near spawn to place a wall on'); await browser.close(); console.log('PROBE FAIL: ' + fails.join(' ; ')); process.exit(1); }
console.log('wall spot:', JSON.stringify(spot));

// (1) Craft walls from 4 wood (makes 2).
const crafted = await page.evaluate(() => {
  window.__hv.giveItem('wood', 4);
  const ok = window.__hv.craft('wall');
  return { ok, count: window.__hv.countOf('wall'), wood: window.__hv.countOf('wood') };
});
console.log('crafted wall:', JSON.stringify(crafted));
if (!crafted.ok || crafted.count !== 2 || crafted.wood !== 0) fails.push('crafting a wall should take 4 wood and make 2 walls, got ' + JSON.stringify(crafted));

// (2) Place it from a hand onto the free tile.
const placed = await page.evaluate((spot) => {
  window.__hv.equipHand('left', 'wall');
  return window.__hv.placeWallAt(spot.x, spot.y);
}, spot);
console.log('placed wall:', placed);
if (!placed) fails.push('the wall should place on the free tile');
const isWall = await page.evaluate((spot) => window.__hv.isPlacedWall(spot.x, spot.y), spot);
if (!isWall) fails.push('isPlacedWall should be true on the placed tile');

// (3) It blocks the player: stand north of it and walk south.
await page.evaluate((spot) => { window.__hv.teleport(spot.x, spot.y - 1); }, spot);
await sleep(700);
const before = await page.evaluate(() => window.__hv.tile());
await page.keyboard.down('ArrowDown');
await sleep(1300);
await page.keyboard.up('ArrowDown');
await sleep(700);
const after = await page.evaluate(() => window.__hv.tile());
console.log('blocked walk:', JSON.stringify({ before, after, wallTile: spot }));
if (after.x === spot.x && after.y === spot.y) fails.push('the player should not be able to walk onto a wall tile');
if (after.y !== spot.y - 1) fails.push('walking south into the wall should leave you on the tile north of it, got ' + JSON.stringify(after));

// (4) A different colour from the plank floor: sample the wall
// tile and a plank tile on the main canvas, and the minimap.
const colours = await page.evaluate(async (spot) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  // Lay a plank next to the wall for comparison. (v74: the wall
  // recipe makes 2 walls, so the left hand still holds one after
  // placing — clear it, since the placeable hand is picked
  // left-first, and the plank lands in the right hand.)
  window.__hv.giveItem('wood', 1);
  window.__hv.craft('plank');
  window.__hv.unequipHand('left');
  window.__hv.equipHand('right', 'plank');
  const plankSpot = { x: spot.x + 1, y: spot.y };
  const plankOk = window.__hv.canPlacePlankAt(plankSpot.x, plankSpot.y) ? window.__hv.placePlankAt(plankSpot.x, plankSpot.y) : false;
  // Stand so both tiles are on screen, then read the canvas.
  window.__hv.teleport(spot.x, spot.y - 3);
  await sleep2(700);
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  // The canvas backing store is scaled by devicePixelRatio, so a
  // tile offset in world units must be multiplied by dpr too.
  const dpr = window.devicePixelRatio || 1;
  const px = (t) => {
    const p = window.__hv.tile();
    const z = window.__hv.zoom();
    const cx = canvas.width / 2 + (t.x - p.x) * 32 * z * dpr;
    const cy = canvas.height / 2 + (t.y - p.y) * 32 * z * dpr;
    return [...ctx.getImageData(Math.round(cx), Math.round(cy), 1, 1).data].slice(0, 3);
  };
  // Minimap: read the wall and plank pixels.
  const mm = document.querySelector('#minimap');
  const mmCtx = mm.getContext('2d');
  const mmPx = (t) => {
    const p = window.__hv.tile();
    const x0 = p.x - 16, y0 = p.y - 16;
    return [...mmCtx.getImageData(Math.round((t.x - x0) * 4 + 2), Math.round((t.y - y0) * 4 + 2), 1, 1).data].slice(0, 3);
  };
  return { wall: px(spot), plank: px(plankSpot), plankOk, mmWall: mmPx(spot), mmPlank: mmPx(plankSpot) };
}, spot);
console.log('colours:', JSON.stringify(colours));
if (!colours.plankOk) fails.push('the comparison plank should place next to the wall');
const wallPx = colours.wall, plankPx = colours.plank;
const colourDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
if (colourDist(wallPx, plankPx) < 30) fails.push('the wall should look different from the plank floor in the world, got wall ' + JSON.stringify(wallPx) + ' vs plank ' + JSON.stringify(plankPx));
if (colourDist(colours.mmWall, colours.mmPlank) < 30) fails.push('the wall should look different from the plank floor on the minimap, got ' + JSON.stringify(colours.mmWall) + ' vs ' + JSON.stringify(colours.mmPlank));
// The wall is the darker reddish-brown: R clearly above G, and
// darker than the light plank floor.
if (!(wallPx[0] > wallPx[1] + 20 && wallPx[0] < 160)) fails.push('the wall should be a dark reddish-brown, got ' + JSON.stringify(wallPx));

// (5) It saves: save, reload plain, Continue, the wall is there.
await page.evaluate(() => { window.__hv.save(); });
await sleep(300);
await page.goto('http://localhost:8902/', { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('#start-menu') && !document.querySelector('#start-menu').hidden, null, { timeout: 10000 });
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('#start-menu button')];
  btns.find((b) => b.textContent.includes('Continue'))?.click();
});
await sleep(800);
const afterLoad = await page.evaluate((spot) => ({
  isWall: window.__hv.isPlacedWall(spot.x, spot.y),
  placedWalls: window.__hv.placedWalls(),
}), spot);
console.log('after Continue:', JSON.stringify(afterLoad));
if (!afterLoad.isWall) fails.push('the wall should survive save + Continue');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv63-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
