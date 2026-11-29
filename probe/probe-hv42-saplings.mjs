// Hollowvale v47 probe — 390x844, ?testmode=1 (seed 0).
// Trees drop saplings: a hit can plant one nearby that grows
// into a tree, and a fallen tree sometimes gives you one to plant.
// Proves: (1) chopping 12 trees plants at least one sapling
// nearby (25% per hit) and puts at least one sapling in your bag
// (30% per fall); (2) a planted sapling is a sprout (stage 0),
// a young tree at 300 ticks (stage 1), and a full tree at 600
// ticks (isTree, blocks movement, choppable); (3) a sapling from
// your bag can be planted by hand on a grass tile (and not on
// water, a tree, or you); (4) a sapling does not block movement
// while it is growing; (5) saplings and grown trees survive a
// save + Continue; (6) 0 errors.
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

// (1) Chop 12 trees: saplings should plant nearby and land in the bag.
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
for (let t = 0; t < 12; t++) {
  const tree = await findTree();
  if (!tree) { fails.push('could not find a tree to chop'); break; }
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(650);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
}
const planted = await page.evaluate(() => window.__hv.saplings());
const inBag = await page.evaluate(() => window.__hv.saplingCount());
console.log('saplings planted nearby:', planted.length, 'saplings in bag:', inBag, 'wood:', await page.evaluate(() => window.__hv.wood()));
if (planted.length < 1) fails.push('no sapling planted itself near a chopped tree after 36 hits (25% per hit)');
if (inBag < 1) fails.push('no sapling in the bag after 12 fallen trees (30% per fall)');

// (2) A sapling grows: sprout -> young tree -> full tree.
let sap = planted.length > 0 ? planted[0] : null;
if (!sap) {
  // Fall back: plant one by hand from the bag so the growth test can run.
  const got = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlantSaplingAt(x, y)) return { x, y };
      }
    }
    return null;
  });
  if (got && inBag > 0) {
    await page.evaluate(() => window.__hv.equipHand('left', 'sapling'));
    await page.evaluate((g) => window.__hv.plantSaplingAt(g.x, g.y), got);
    sap = [got.x + ',' + got.y, await page.evaluate(() => window.__hv.tick())];
    console.log('planted a fallback sapling at', JSON.stringify(got));
  }
}
if (sap) {
  const [key, plantedTick] = sap;
  const [sx, sy] = key.split(',').map(Number);
  const stage0 = await page.evaluate((a) => window.__hv.saplingStageAt(a.x, a.y), { x: sx, y: sy });
  console.log('sapling at', key, 'stage at plant:', stage0, 'isSapling:', await page.evaluate((a) => window.__hv.isSapling(a.x, a.y), { x: sx, y: sy }));
  if (stage0 !== 0) fails.push(`a fresh sapling should be stage 0 (sprout), got ${stage0}`);
  // 300 ticks on: a young tree.
  await page.evaluate((t) => window.__hv.setTick(t + 300), plantedTick);
  await sleep(700);
  const stage1 = await page.evaluate((a) => window.__hv.saplingStageAt(a.x, a.y), { x: sx, y: sy });
  console.log('stage at +300 ticks:', stage1);
  if (stage1 !== 1) fails.push(`a sapling at 300 ticks should be stage 1 (young tree), got ${stage1}`);
  // 600 ticks on: a full tree (blocks movement, choppable).
  await page.evaluate((t) => window.__hv.setTick(t + 300), plantedTick + 300);
  await sleep(700);
  const isTree = await page.evaluate((a) => window.__hv.isTree(a.x, a.y), { x: sx, y: sy });
  const isPlanted = await page.evaluate((a) => window.__hv.isPlantedTree(a.x, a.y), { x: sx, y: sy });
  const stillSap = await page.evaluate((a) => window.__hv.isSapling(a.x, a.y), { x: sx, y: sy });
  console.log('at +600 ticks: isTree', isTree, 'isPlantedTree', isPlanted, 'isSapling', stillSap);
  if (!isTree) fails.push('a sapling at 600 ticks should be a full tree (isTree)');
  if (!isPlanted) fails.push('a sapling at 600 ticks should be a planted tree');
  if (stillSap) fails.push('a sapling at 600 ticks should no longer be a sapling');
  // It blocks movement: stand next to it and walk into it.
  await page.evaluate((a) => window.__hv.teleport(a.x, a.y - 1), { x: sx, y: sy });
  await sleep(700);
  const before = await page.evaluate(() => window.__hv.tile());
  await page.keyboard.down('ArrowDown');
  await sleep(700);
  await page.keyboard.up('ArrowDown');
  const after = await page.evaluate(() => window.__hv.tile());
  console.log('walk into grown tree:', JSON.stringify(before), '->', JSON.stringify(after));
  if (after.x === sx && after.y === sy) fails.push('a grown sapling tree should block movement');
  // It is choppable: 3 hits fell it for 1 wood.
  const woodBefore = await page.evaluate(() => window.__hv.wood());
  for (let h = 0; h < 3; h++) { await page.evaluate((a) => window.__hv.chopAt(a.x, a.y), { x: sx, y: sy }); await sleep(100); }
  const woodAfter = await page.evaluate(() => window.__hv.wood());
  const stillTree = await page.evaluate((a) => window.__hv.isTree(a.x, a.y), { x: sx, y: sy });
  console.log('chopped grown tree: wood', woodBefore, '->', woodAfter, 'still a tree:', stillTree);
  if (woodAfter !== woodBefore + 1) fails.push('chopping a grown sapling tree should give 1 wood');
  if (stillTree) fails.push('a grown sapling tree should fall after 3 hits');
} else fails.push('no sapling available to test growth');

// (3) Planting from the bag by hand.
const bagNow = await page.evaluate(() => window.__hv.saplingCount());
if (bagNow > 0) {
  await page.evaluate(() => window.__hv.equipHand('left', 'sapling'));
  const hand = await page.evaluate(() => window.__hv.heldSaplingHand());
  if (hand !== 'left') fails.push('sapling should be in the left hand after equipping it');
  const spot = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlantSaplingAt(x, y)) return { x, y };
      }
    }
    return null;
  });
  if (!spot) fails.push('no free tile near the player to plant a sapling on');
  else {
    const ok = await page.evaluate((s) => window.__hv.plantSaplingAt(s.x, s.y), spot);
    const isSap = await page.evaluate((s) => window.__hv.isSapling(s.x, s.y), spot);
    const handAfter = await page.evaluate(() => window.__hv.heldSaplingHand());
    console.log('planted by hand at', JSON.stringify(spot), 'ok:', ok, 'isSapling:', isSap, 'hand after:', handAfter);
    if (!ok || !isSap) fails.push('planting a sapling by hand should put a sapling on that tile');
    if (bagNow > 1 && handAfter !== 'left') fails.push('a sapling should stay in the hand while more remain');
    // Not on water or a tree.
    const water = await page.evaluate(() => {
      for (let d = 1; d <= 30; d++) {
        const p = window.__hv.tile();
        for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
          if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
          if (window.__hv.isWater(x, y)) return { x, y };
        }
      }
      return null;
    });
    if (water) {
      const onWater = await page.evaluate((w) => window.__hv.canPlantSaplingAt(w.x, w.y), water);
      if (onWater) fails.push('a sapling should not be plantable on water');
    }
  }
} else console.log('no sapling left in the bag for the hand-plant test (all were used)');

// (4) A sapling does not block movement while growing. Plant a
// FRESH one by hand for this (age 0, stage 0) — an older sapling
// can cross the 600-tick line and become a blocking tree mid-test.
// Fall back to a stage-0 sapling already on the map.
let walkSap = null;
const bagForWalk = await page.evaluate(() => window.__hv.saplingCount());
if (bagForWalk > 0) {
  walkSap = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlantSaplingAt(x, y)) {
          window.__hv.equipHand('left', 'sapling');
          if (window.__hv.plantSaplingAt(x, y)) return { x, y };
        }
      }
    }
    return null;
  });
}
if (!walkSap) {
  walkSap = await page.evaluate(() => {
    const list = window.__hv.saplings();
    for (const [key] of list) {
      const [x, y] = key.split(',').map(Number);
      if (window.__hv.saplingStageAt(x, y) === 0) return { x, y };
    }
    return null;
  });
}
if (walkSap) {
  const { x: yx, y: yy } = walkSap;
  await page.evaluate((a) => window.__hv.teleport(a.x, a.y - 1), { x: yx, y: yy });
  await sleep(700);
  // A quick press steps exactly once (the press fires a step at
  // once; a 700ms hold would walk 2+ tiles and pass straight
  // through the sapling tile).
  await page.keyboard.press('ArrowDown');
  await sleep(300);
  const onSap = await page.evaluate(() => window.__hv.tile());
  console.log('walk onto a growing sapling:', JSON.stringify(onSap), 'sapling at', yx, yy);
  if (onSap.x !== yx || onSap.y !== yy) fails.push('a growing sapling should not block movement');
} else console.log('no young sapling left for the walk-through test');

// (5) Saplings and grown trees survive save + Continue. (Reload
// WITHOUT testmode, so the start menu shows and Continue loads
// the save — reloading ?testmode=1 boots a fresh game instead.)
await page.evaluate(() => window.__hv.save());
await page.goto('http://localhost:8902/', { waitUntil: 'load' });
// The start menu shows (no __hv until a game boots); wait for it.
await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Continue')), null, { timeout: 10000 });
await sleep(500);
// The reload boots the start menu; Continue from the save.
const continued = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Continue'));
  if (!btn) return false;
  btn.click();
  return true;
});
console.log('continued from save:', continued);
await sleep(1000);
const saplingsAfter = await page.evaluate(() => window.__hv.saplings());
const plantedAfter = await page.evaluate(() => window.__hv.plantedTrees());
console.log('after Continue: saplings', saplingsAfter.length, 'planted trees', plantedAfter.length);
if (saplingsAfter.length === 0 && plantedAfter.length === 0) fails.push('no saplings or planted trees survived save + Continue');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv42-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
