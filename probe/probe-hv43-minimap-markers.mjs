// Hollowvale v48 probe — 390x844, ?testmode=1 (seed 0).
// The minimap shows Eve, your child, dirt pathways, placed beds,
// saplings and the golden apple.
// Proves: (1) Eve is a rose dot on the minimap at her rendered
// position; (2) your child is a green dot on the minimap; (3) a
// dirt pathway worn by walking shows as dirt on the minimap (and
// grass shows as grass before it is worn); (4) a placed bed is a
// tan square on the minimap; (5) a planted sapling is a
// light-green dot on the minimap; (6) the golden apple is a gold
// dot on the minimap while it is on the ground; (7) 0 errors.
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

// Read the RGB of the minimap pixel at a fractional world position
// (fx, fy are tile coords, e.g. Eve's render position). The minimap
// is 128px, 32 tiles, 4px per tile, centred on the player.
const minimapPixel = async (fx, fy) => page.evaluate(([x, y]) => {
  const p = window.__hv.tile();
  const x0 = p.x - 16, y0 = p.y - 16;
  const px = Math.round((x + 0.5 - x0) * 4);
  const py = Math.round((y + 0.5 - y0) * 4);
  const c = document.getElementById('minimap');
  const g = c.getContext('2d');
  const d = g.getImageData(Math.max(0, Math.min(127, px)), Math.max(0, Math.min(127, py)), 1, 1).data;
  return { r: d[0], g: d[1], b: d[2], px, py };
}, [fx, fy]);
const close = (a, b, tol = 40) => Math.abs(a.r - b.r) <= tol && Math.abs(a.g - b.g) <= tol && Math.abs(a.b - b.b) <= tol;

// (1) Eve is a rose dot (#c85a6a = 200, 90, 106) on the minimap.
const eveR = await page.evaluate(() => window.__hv.eveRender());
const evePx = await minimapPixel(eveR.x, eveR.y);
console.log('eve render:', JSON.stringify(eveR), 'minimap pixel:', JSON.stringify(evePx));
if (!close(evePx, { r: 200, g: 90, b: 106 })) fails.push(`Eve's minimap dot should be rose (200,90,106), got (${evePx.r},${evePx.g},${evePx.b}) at (${evePx.px},${evePx.py})`);

// (6) The golden apple is a gold dot (#e8b923 = 232, 185, 35).
const appleT = await page.evaluate(() => window.__hv.goldenAppleTile());
const applePx = await minimapPixel(appleT.x, appleT.y);
console.log('apple tile:', JSON.stringify(appleT), 'minimap pixel:', JSON.stringify(applePx));
if (!close(applePx, { r: 232, g: 185, b: 35 })) fails.push(`the golden apple's minimap dot should be gold (232,185,35), got (${applePx.r},${applePx.g},${applePx.b})`);

// (3) A dirt pathway: wear a tile by walking back and forth on it,
// then check the minimap pixel turns from grass-green to dirt-brown.
// First read the unworn grass pixel for comparison.
const pathTile = await page.evaluate(() => {
  const p = window.__hv.tile();
  // A clear grass tile east of the player (not water/tree/boulder).
  for (let d = 1; d <= 6; d++) {
    const x = p.x + d, y = p.y;
    if (!window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y)) return { x, y };
  }
  return null;
});
if (!pathTile) fails.push('no clear grass tile east of the player for the pathway test');
else {
  const before = await minimapPixel(pathTile.x, pathTile.y);
  console.log('path tile before wearing:', JSON.stringify(pathTile), 'pixel:', JSON.stringify(before));
  // Walk back and forth across it 10 times (20 steps wear it fully).
  await page.evaluate((t) => window.__hv.teleport(t.x - 1, t.y), pathTile);
  await sleep(700);
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('ArrowRight');
    await sleep(150);
    await page.keyboard.press('ArrowLeft');
    await sleep(150);
  }
  const after = await minimapPixel(pathTile.x, pathTile.y);
  console.log('path tile after wearing (player standing on it):', JSON.stringify(after));
  // The player is standing on the path tile, so its white dot
  // covers the pixel — step 3 tiles away and sample again.
  await page.evaluate((t) => window.__hv.teleport(t.x, t.y - 3), pathTile);
  await sleep(500);
  const afterClear = await minimapPixel(pathTile.x, pathTile.y);
  console.log('path tile after wearing (player clear of it):', JSON.stringify(afterClear));
  // Dirt is brown: red clearly above green, and greener than the
  // grass was (grass has G well above R). Check it is no longer
  // grass-green and is brownish (R > G).
  if (!(afterClear.r > afterClear.g)) fails.push(`the worn path should read as dirt (R > G) on the minimap, got (${afterClear.r},${afterClear.g},${afterClear.b})`);
  if (before.r > before.g) fails.push(`the unworn tile should read as grass (G > R) before wearing, got (${before.r},${before.g},${before.b})`);
}

// (4) A placed bed is a tan square (#d8a05a = 216, 160, 90).
// (5) A planted sapling is a light-green dot (#7dd87d = 125, 216, 125).
// Chop 5 trees for a bed, and get a sapling in the bag along the way.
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
for (let t = 0; t < 5; t++) {
  const tree = await findTree();
  if (!tree) { fails.push('could not find a tree to chop for the bed'); break; }
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(650);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
}
const wood = await page.evaluate(() => window.__hv.wood());
const saplingsInBag = await page.evaluate(() => window.__hv.saplingCount());
console.log('wood:', wood, 'saplings in bag:', saplingsInBag);
if (wood >= 5) {
  await page.evaluate(() => window.__hv.craft('bed'));
  const bedSpot = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlaceBedAt(x, y)) return { x, y };
      }
    }
    return null;
  });
  if (!bedSpot) fails.push('no free tile near the player to place a bed on');
  else {
    await page.evaluate(() => window.__hv.equipHand('left', 'bed'));
    const placed = await page.evaluate((s) => window.__hv.placeBedAt(s.x, s.y), bedSpot);
    await sleep(300);
    const bedPx = await minimapPixel(bedSpot.x, bedSpot.y);
    console.log('bed placed:', placed, 'at', JSON.stringify(bedSpot), 'minimap pixel:', JSON.stringify(bedPx));
    if (!placed) fails.push('placeBedAt failed');
    else if (!close(bedPx, { r: 216, g: 160, b: 90 })) fails.push(`the placed bed should be a tan square (216,160,90) on the minimap, got (${bedPx.r},${bedPx.g},${bedPx.b})`);
  }
} else fails.push(`only ${wood} wood, need 5 for the bed`);
// Plant a sapling (from the bag, or one that auto-planted nearby).
if (saplingsInBag > 0) {
  await page.evaluate(() => window.__hv.equipHand('left', 'sapling'));
  const sapSpot = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlantSaplingAt(x, y)) return { x, y };
      }
    }
    return null;
  });
  if (sapSpot) {
    await page.evaluate((s) => window.__hv.plantSaplingAt(s.x, s.y), sapSpot);
    await sleep(300);
    const sapPx = await minimapPixel(sapSpot.x, sapSpot.y);
    console.log('sapling planted at', JSON.stringify(sapSpot), 'minimap pixel:', JSON.stringify(sapPx));
    // Light green: G well above R and B (the small dot's dark
    // outline blends the exact shade, so check greenish, not exact).
    if (!(sapPx.g > 150 && sapPx.g > sapPx.r + 30 && sapPx.g > sapPx.b + 30)) fails.push(`the planted sapling should be a light-green dot on the minimap, got (${sapPx.r},${sapPx.g},${sapPx.b})`);
  } else fails.push('no free tile near the player to plant a sapling on');
} else {
  // No sapling in the bag: use one that auto-planted near a chopped tree.
  const auto = await page.evaluate(() => {
    const list = window.__hv.saplings();
    return list.length > 0 ? list[0][0] : null;
  });
  if (auto) {
    const [ax, ay] = auto.split(',').map(Number);
    // Stand NEXT to it (not on it) so your white dot does not
    // cover the sapling dot, and it is inside the minimap window.
    await page.evaluate((a) => window.__hv.teleport(a.x, a.y - 1), { x: ax, y: ay });
    await sleep(500);
    const sapPx = await minimapPixel(ax, ay);
    console.log('auto-planted sapling at', ax, ay, 'minimap pixel:', JSON.stringify(sapPx));
    if (!(sapPx.g > 150 && sapPx.g > sapPx.r + 30 && sapPx.g > sapPx.b + 30)) fails.push(`the auto-planted sapling should be a light-green dot on the minimap, got (${sapPx.r},${sapPx.g},${sapPx.b})`);
  } else fails.push('no sapling in the bag and none auto-planted for the minimap test');
}

// (2) Your child is a green dot (#3a8a4a = 58, 138, 74) on the minimap.
// Build one: favor 10 + spend the night (the bed is already placed).
await page.evaluate(() => window.__hv.setEveNeeds(100, 100, 100));
for (let i = 0; i < 5; i++) {
  await page.evaluate(() => {
    const e = window.__hv.eve();
    window.__hv.teleport(e.tile.x, e.tile.y - 1);
  });
  await sleep(700);
  await page.evaluate(() => window.__hv.talkToEve());
  await sleep(200);
  await page.click('#eve-close');
  await sleep(200);
}
const favor = await page.evaluate(() => window.__hv.eve().favor);
if (favor >= 10) {
  await page.evaluate(() => window.__hv.spendNightWithEve());
  await sleep(500);
  const kid = await page.evaluate(() => window.__hv.kid());
  if (!kid) fails.push('no kid was born for the minimap test');
  else {
    const kidR = await page.evaluate(() => window.__hv.kidRender());
    const kidPx = await minimapPixel(kidR.x, kidR.y);
    console.log('kid render:', JSON.stringify(kidR), 'minimap pixel:', JSON.stringify(kidPx));
    if (!close(kidPx, { r: 58, g: 138, b: 74 })) fails.push(`your child's minimap dot should be green (58,138,74), got (${kidPx.r},${kidPx.g},${kidPx.b})`);
  }
} else fails.push(`eve favor only ${favor}, need 10 for the night`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv43-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
