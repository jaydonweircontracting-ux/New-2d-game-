// Hollowvale v25 probe — 390x844.
// Vegetation: trees, bushes and grass tufts, placed deterministically.
// Proves: (1) trees, bushes and tufts all exist near spawn, and no
// tree grows within 5 tiles of spawn; (2) a tree blocks movement —
// holding into it from the adjacent tile leaves the player in place,
// facing the tree, and the tree renders as a dark-green canopy on the
// main canvas; (3) a bush does NOT block — holding into it walks the
// player onto the bush tile; (4) a grass tuft does NOT block either;
// (5) trees read as dark patches on the world map; (6) 0 errors.
//
// Tree canopy: leafy crown hsl(122,45%,24%) ≈ rgb(34,89,34), pine
// hsl(130,48%,28%) ≈ rgb(37,106,37). Sampling 2px above the tile
// centre reads dark green: G 70-130, G-R > 30. Grass is G 140-172,
// so a dark-green pixel is a tree, not grass.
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
const tile = () => page.evaluate(() => window.__hv.tile());
const isTree = (x, y) => page.evaluate(([xx, yy]) => window.__hv.isTree(xx, yy), [x, y]);
const isBush = (x, y) => page.evaluate(([xx, yy]) => window.__hv.isBush(xx, yy), [x, y]);
const isTuft = (x, y) => page.evaluate(([xx, yy]) => window.__hv.isTuft(xx, yy), [x, y]);
// Main-canvas pixel at a world point (wx, wy), mapped from the
// player's current render position (zoom 1, dpr 2).
const worldPixel = (wx, wy) => page.evaluate(([wwx, wwy]) => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const dpr = window.devicePixelRatio || 1;
  const x = Math.floor(c.width / 2 + (wwx - p.x) * dpr);
  const y = Math.floor(c.height / 2 + (wwy - p.y) * dpr);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [wx, wy]);
// Find the nearest tile of a kind to (x, y) within radius r.
const nearest = (kind, x, y, r) => page.evaluate(([k, xx, yy, rr]) => {
  let best = null;
  let bestD = Infinity;
  for (let ty = yy - rr; ty <= yy + rr; ty++) {
    for (let tx = xx - rr; tx <= xx + rr; tx++) {
      const hit = k === 'tree' ? window.__hv.isTree(tx, ty) : k === 'bush' ? window.__hv.isBush(tx, ty) : window.__hv.isTuft(tx, ty);
      if (!hit) continue;
      const d = Math.abs(tx - xx) + Math.abs(ty - yy);
      if (d < bestD) { bestD = d; best = { x: tx, y: ty }; }
    }
  }
  return best;
}, [kind, x, y, r]);
// Walk one step toward (tx, ty) from the adjacent tile (ax, ay):
// hold the direction for 1300ms and return the tile after.
async function holdToward(ax, ay, tx, ty) {
  await page.evaluate(([a, b]) => window.__hv.teleport(a, b), [ax, ay]);
  await page.waitForTimeout(500);
  const key = tx > ax ? 'ArrowRight' : tx < ax ? 'ArrowLeft' : ty > ay ? 'ArrowDown' : 'ArrowUp';
  await page.keyboard.down(key);
  await page.waitForTimeout(1300);
  await page.keyboard.up(key);
  await page.waitForTimeout(300);
  return tile();
}

// (1) Vegetation exists near spawn; no tree within 5 tiles of spawn.
const counts = await page.evaluate(() => {
  let trees = 0, bushes = 0, tufts = 0;
  for (let y = 20; y < 44; y++) {
    for (let x = 12; x < 52; x++) {
      if (window.__hv.isTree(x, y)) trees++;
      else if (window.__hv.isBush(x, y)) bushes++;
      else if (window.__hv.isTuft(x, y)) tufts++;
    }
  }
  let nearTree = null;
  for (let y = 27; y <= 37; y++) for (let x = 27; x <= 37; x++) {
    if (window.__hv.isTree(x, y)) nearTree = { x, y };
  }
  return { trees, bushes, tufts, nearTree };
});
console.log('patch 12..52 x 20..44:', JSON.stringify(counts));
if (counts.trees < 5) fails.push(`too few trees near spawn: ${counts.trees}`);
if (counts.bushes < 10) fails.push(`too few bushes near spawn: ${counts.bushes}`);
if (counts.tufts < 50) fails.push(`too few grass tufts near spawn: ${counts.tufts}`);
if (counts.nearTree) fails.push(`tree within 5 tiles of spawn: ${JSON.stringify(counts.nearTree)}`);

// (2) A tree blocks: find the nearest tree, stand next to it on the
// west side, hold right into it.
const tree = await nearest('tree', 32, 32, 20);
console.log('nearest tree to spawn:', JSON.stringify(tree));
if (!tree) fails.push('no tree found within 20 tiles of spawn');
else {
  const end = await holdToward(tree.x - 1, tree.y, tree.x, tree.y);
  const facing = await page.evaluate(() => window.__hv.facing());
  console.log('tree blocking: ended at', JSON.stringify(end), 'facing', JSON.stringify(facing));
  if (end.x !== tree.x - 1 || end.y !== tree.y) fails.push(`tree did not block: player ended at ${JSON.stringify(end)}, tree at ${JSON.stringify(tree)}`);
  if (facing.x !== 1 || facing.y !== 0) fails.push(`facing did not turn toward the tree: ${JSON.stringify(facing)}`);
  // The tree renders as a real tree (trunk + canopy): sample the
  // canopy 2 world px above the tile centre — the leafy crown's main
  // circle and the pine's middle triangle both cover that point
  // (dark green), clear of the bright highlight at the very top.
  await page.waitForTimeout(500);
  const px = await worldPixel(tree.x * 32 + 16, tree.y * 32 + 16 - 2);
  console.log('tree canopy pixel:', JSON.stringify(px));
  if (!(px[1] >= 70 && px[1] <= 130 && px[1] - px[0] > 30)) fails.push(`tree canopy is not dark green: ${JSON.stringify(px)}`);
}

// (3) A bush does NOT block: hold into it and the player steps on.
const bush = await nearest('bush', 32, 32, 20);
console.log('nearest bush to spawn:', JSON.stringify(bush));
if (!bush) fails.push('no bush found within 20 tiles of spawn');
else {
  const end = await holdToward(bush.x - 1, bush.y, bush.x, bush.y);
  console.log('bush walk: ended at', JSON.stringify(end));
  // The player runs 2 tiles/tick, so they pass through the bush tile
  // rather than stopping on it — reaching it or beyond proves the
  // bush does not block (a blocker would leave them west of it).
  if (end.x < bush.x || end.y !== bush.y) fails.push(`bush blocked the player: ended at ${JSON.stringify(end)}, bush at ${JSON.stringify(bush)}`);
}

// (4) A grass tuft does NOT block either.
const tuft = await nearest('tuft', 32, 32, 20);
console.log('nearest tuft to spawn:', JSON.stringify(tuft));
if (!tuft) fails.push('no grass tuft found within 20 tiles of spawn');
else {
  const end = await holdToward(tuft.x - 1, tuft.y, tuft.x, tuft.y);
  console.log('tuft walk: ended at', JSON.stringify(end));
  // Same as the bush: reaching the tuft tile or beyond proves it
  // does not block (a blocker would leave the player west of it).
  if (end.x < tuft.x || end.y !== tuft.y) fails.push(`grass tuft blocked the player: ended at ${JSON.stringify(end)}, tuft at ${JSON.stringify(tuft)}`);
}

// (5) Trees read as dark patches on the world map: open it centred
// on the player and sample the nearest tree's tile.
if (tree) {
  await page.evaluate(() => window.__hv.teleport(32, 32));
  await page.waitForTimeout(500);
  const btnBox = await page.evaluate(() => {
    const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  });
  await page.touchscreen.tap(btnBox.x, btnBox.y);
  await page.waitForTimeout(300);
  const mapPx = await page.evaluate(([tx, ty]) => {
    const c = document.querySelector('#worldmap-canvas');
    const v = window.__hv.mapView();
    const x = Math.floor(160 + (tx + 0.5 - v.centerX) * v.scale);
    const y = Math.floor(160 + (ty + 0.5 - v.centerY) * v.scale);
    const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2]];
  }, [tree.x, tree.y]);
  console.log('world map tree pixel:', JSON.stringify(mapPx));
  if (!(mapPx[1] >= 70 && mapPx[1] <= 130 && mapPx[1] - mapPx[0] > 30)) fails.push(`world map does not show the tree dark: ${JSON.stringify(mapPx)}`);
  await page.evaluate(() => document.querySelector('#worldmap-close').click());
}
await page.screenshot({ path: OUT + 'hv25-trees.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv25-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ counts, tree, bush, tuft, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
