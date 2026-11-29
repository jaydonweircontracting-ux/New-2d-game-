// Hollowvale v49 probe — 390x844, ?testmode=1 (seed 0).
// Saplings place by hold-to-place (like a bed), and the crafting
// table (4 wood) crafts, places, blocks movement, shows on the
// minimap, and saves.
// Proves: (1) holding a sapling in a hand, pressing and holding a
// grass tile highlights it yellow and releasing plants the sapling
// there (placingItem 'sapling'); a quick tap does NOT plant;
// (2) the Crafting Table recipe (4 wood) is listed and crafts;
// (3) the table places by hold-to-place, blocks movement, and is a
// dark-brown square on the minimap; (4) the table survives save +
// Continue; (5) 0 errors.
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

// Screen position of a world tile's centre.
const tilePos = async (x, y) => page.evaluate(([tx, ty]) => {
  const p = window.__hv.pixel();
  return {
    x: 195 + ((tx + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((ty + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
}, [x, y]);
// Hold a tile for ms (press, wait, release) — the hold-to-place path.
const holdTile = async (x, y, ms = 400) => {
  const pos = await tilePos(x, y);
  await page.mouse.move(pos.x, pos.y);
  await page.mouse.down();
  await sleep(ms);
  const placing = await page.evaluate(() => window.__hv.placingItem());
  await page.mouse.up();
  await sleep(200);
  return placing;
};
// A free grass tile near the player (not water/tree/boulder/bed).
const freeTile = async () => page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 5; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.canPlantSaplingAt(x, y)) return { x, y };
    }
  }
  return null;
});

// Chop trees until we have 9 wood (5 for a bed is not needed here —
// 4 for the table, and a sapling or two in the bag along the way).
const findTree = async () => page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 25; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
let wood = 0;
for (let t = 0; t < 12 && wood < 9; t++) {
  const tree = await findTree();
  if (!tree) break;
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(650);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
  wood = await page.evaluate(() => window.__hv.wood());
}
console.log('wood:', wood, 'saplings in bag:', await page.evaluate(() => window.__hv.saplingCount()));

// (1) Sapling hold-to-place. First make sure one is in the bag.
let saplings = await page.evaluate(() => window.__hv.saplingCount());
if (saplings === 0) {
  // Chop more until a sapling drops into the bag.
  for (let t = 0; t < 12 && saplings === 0; t++) {
    const tree = await findTree();
    if (!tree) break;
    await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
    await sleep(650);
    for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
    saplings = await page.evaluate(() => window.__hv.saplingCount());
  }
}
console.log('saplings in bag for the hold test:', saplings);
if (saplings > 0) {
  await page.evaluate(() => window.__hv.equipHand('left', 'sapling'));
  const spot = await freeTile();
  if (!spot) fails.push('no free tile near the player to hold-place a sapling on');
  else {
    // A quick tap must NOT plant (it is a normal tap).
    const quickPos = await tilePos(spot.x, spot.y);
    await page.touchscreen.tap(quickPos.x, quickPos.y);
    await sleep(300);
    const afterTap = await page.evaluate((s) => window.__hv.isSapling(s.x, s.y), spot);
    if (afterTap) fails.push('a quick tap should not plant a sapling — only a hold should');
    // Hold it: the highlight appears (placingItem 'sapling') and
    // releasing plants it.
    const placing = await holdTile(spot.x, spot.y, 400);
    const planted = await page.evaluate((s) => window.__hv.isSapling(s.x, s.y), spot);
    console.log('sapling hold: placingItem during hold:', placing, 'planted:', planted, 'at', JSON.stringify(spot));
    if (placing !== 'sapling') fails.push(`holding a sapling should set placingItem 'sapling', got ${placing}`);
    if (!planted) fails.push('holding and releasing on a grass tile should plant the sapling');
  }
} else fails.push('no sapling in the bag after chopping for the hold test');

// (2) The Crafting Table recipe (4 wood) is listed and crafts.
const recipes = await page.evaluate(() => window.__hv.recipes());
console.log('recipes:', JSON.stringify(recipes));
const tableRecipe = recipes.find((r) => r.id === 'craftingTable');
if (!tableRecipe) fails.push('no Crafting Table recipe in the Crafting tab');
else if (tableRecipe.needs.length !== 1 || tableRecipe.needs[0].id !== 'wood' || tableRecipe.needs[0].count !== 4) {
  fails.push(`the Crafting Table should need 4 wood, got ${JSON.stringify(tableRecipe.needs)}`);
}
if (wood < 4) fails.push(`only ${wood} wood, need 4 for the table`);
else {
  await page.evaluate(() => window.__hv.craft('craftingTable'));
  const tables = await page.evaluate(() => window.__hv.countOf('craftingTable'));
  console.log('crafting tables in bag+hands after crafting:', tables);
  if (tables < 1) fails.push('crafting a table with 4 wood should give you a Crafting Table');
}

// (3) The table places by hold-to-place, blocks movement, and is a
// dark-brown square on the minimap.
const tableSpot = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 5; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.canPlaceTableAt(x, y)) return { x, y };
    }
  }
  return null;
});
if (!tableSpot) fails.push('no free tile near the player to place the table on');
else {
  await page.evaluate(() => window.__hv.equipHand('left', 'craftingTable'));
  const placing = await holdTile(tableSpot.x, tableSpot.y, 400);
  const placed = await page.evaluate((s) => window.__hv.isPlacedTable(s.x, s.y), tableSpot);
  console.log('table hold: placingItem during hold:', placing, 'placed:', placed, 'at', JSON.stringify(tableSpot));
  if (placing !== 'craftingTable') fails.push(`holding a table should set placingItem 'craftingTable', got ${placing}`);
  if (!placed) fails.push('holding and releasing on a grass tile should place the crafting table');
  if (placed) {
    // It blocks movement: stand above it and step down onto it.
    await page.evaluate((s) => window.__hv.teleport(s.x, s.y - 1), tableSpot);
    await sleep(700);
    await page.keyboard.press('ArrowDown');
    await sleep(300);
    const after = await page.evaluate(() => window.__hv.tile());
    if (after.x === tableSpot.x && after.y === tableSpot.y) fails.push('a placed crafting table should block movement');
    // It is a dark-brown square (#8a5a2a) on the minimap.
    const mapPx = await page.evaluate((s) => {
      const p = window.__hv.tile();
      const x0 = p.x - 16, y0 = p.y - 16;
      const px = Math.round((s.x + 0.5 - x0) * 4);
      const py = Math.round((s.y + 0.5 - y0) * 4);
      const c = document.getElementById('minimap');
      const d = c.getContext('2d').getImageData(Math.max(0, Math.min(127, px)), Math.max(0, Math.min(127, py)), 1, 1).data;
      return { r: d[0], g: d[1], b: d[2] };
    }, tableSpot);
    console.log('table minimap pixel:', JSON.stringify(mapPx));
    const close = (a, b, tol = 40) => Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol;
    if (!close(mapPx, { r: 138, g: 90, b: 42 })) fails.push(`the table should be a dark-brown square (138,90,42) on the minimap, got (${mapPx.r},${mapPx.g},${mapPx.b})`);
  }
}

// (4) The table survives save + Continue.
await page.evaluate(() => window.__hv.save());
await page.goto('http://localhost:8902/', { waitUntil: 'load' });
await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some((b) => b.textContent.includes('Continue')), null, { timeout: 10000 });
await page.click('button:has-text("Continue")');
await page.waitForFunction(() => window.__hv, null, { timeout: 10000 });
await sleep(500);
const afterContinue = await page.evaluate(() => window.__hv.placedTables());
console.log('placed tables after Continue:', JSON.stringify(afterContinue));
if (afterContinue.length < 1) fails.push('a placed crafting table should survive save + Continue');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv44-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
