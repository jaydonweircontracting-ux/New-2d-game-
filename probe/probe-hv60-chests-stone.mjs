// Hollowvale v68 probe — 390x844, ?testmode=1 (seed 0).
// Chests, stone, NPC storage, and slow walking when full.
// Proves: (1) a chest crafts (8 wood) and places, and blocks
// movement; (2) opening a chest, storing an item and taking it
// back works; (3) a boulder mines in 3 hits and gives 1 stone;
// (4) an NPC carrying near her weight limit walks to the nearest
// chest and stores it all; (5) carrying over your limit makes you
// walk slow (half speed); (6) 0 errors.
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
// A crafting table unlocks the full recipe list. Place one next to
// you (wherever you are standing) and stand by it before crafting
// anything that is not a basic recipe.
const tableByYou = async () => {
  await page.evaluate(() => {
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    const t = window.__hv.tile();
    for (let y = t.y - 2; y <= t.y + 2; y++) {
      for (let x = t.x - 2; x <= t.x + 2; x++) {
        if (window.__hv.canPlaceTableAt(x, y) && window.__hv.placeTableAt(x, y)) return;
      }
    }
  });
  await sleep(200);
};


// (1) Craft a chest (8 wood) and place it.
await tableByYou();
await page.evaluate(() => {
  window.__hv.giveItem('wood', 8);
  window.__hv.craft('chest');
  window.__hv.equipHand('left', 'chest');
});
const chestSpot = await page.evaluate(() => {
  const t = window.__hv.tile();
  for (const [dx, dy] of [[2, 0], [0, 2], [-2, 0], [0, -2], [2, 2]]) {
    if (window.__hv.canPlaceChestAt(t.x + dx, t.y + dy)) return { x: t.x + dx, y: t.y + dy };
  }
  return null;
});
if (!chestSpot) fails.push('no free tile to place a chest');
else {
  const placed = await page.evaluate(({ x, y }) => window.__hv.placeChestAt(x, y), chestSpot);
  const chests = await page.evaluate(() => window.__hv.placedChests());
  console.log('chest placed:', placed, 'chests:', JSON.stringify(chests));
  if (!placed || chests.length !== 1) fails.push('a chest should place on a free tile');
  // It blocks movement: teleport next to it and try to walk into it.
  const blocked = await page.evaluate(({ x, y }) => {
    window.__hv.teleport(x, y - 1);
    return window.__hv.tile();
  }, chestSpot);
  await page.keyboard.down('ArrowDown');
  await sleep(800);
  await page.keyboard.up('ArrowDown');
  const afterStep = await page.evaluate(() => window.__hv.tile());
  console.log('tried to walk into chest from', JSON.stringify(blocked), 'now', JSON.stringify(afterStep));
  if (afterStep.x === chestSpot.x && afterStep.y === chestSpot.y) fails.push('a chest should block movement');
}

// (2) Open the chest, store a wood, take it back.
if (chestSpot) {
  await page.evaluate(() => window.__hv.giveItem('wood', 2));
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y - 1), chestSpot);
  await sleep(400);
  const opened = await page.evaluate(({ x, y }) => window.__hv.openChest(x, y), chestSpot);
  const panelVisible = await page.evaluate(() => !document.getElementById('chest-panel').hidden && !document.getElementById('overlay').hidden);
  console.log('chest opened:', opened, 'panel visible:', panelVisible);
  if (!opened || !panelVisible) fails.push('tapping a chest should open its panel');
  const stored = await page.evaluate(() => window.__hv.storeToChest('wood'));
  const chestAfterStore = await page.evaluate(() => window.__hv.placedChests());
  console.log('stored wood in chest:', stored, 'chest now:', JSON.stringify(chestAfterStore));
  if (!stored) fails.push('storeToChest(wood) should put the wood in the chest');
  if (!chestAfterStore[0]?.items.find((s) => s.id === 'wood')) fails.push('the chest should hold the stored wood');
  const taken = await page.evaluate(() => window.__hv.takeFromChest('wood'));
  const chestAfterTake = await page.evaluate(() => window.__hv.placedChests());
  const woodNow = await page.evaluate(() => window.__hv.countOf('wood'));
  console.log('took wood back:', taken, 'chest now:', JSON.stringify(chestAfterTake), 'wood now:', woodNow);
  if (!taken) fails.push('takeFromChest(wood) should give the wood back');
  if (chestAfterTake[0]?.items.find((s) => s.id === 'wood')) fails.push('the chest should be empty after taking the wood back');
  await page.evaluate(() => { document.getElementById('chest-close')?.click(); });
  await sleep(300);
}

// (3) Mine a boulder: 3 hits with a wooden pickaxe equipped
// gives 1 stone. (v74: bare hands can no longer break stone.)
const boulder = await page.evaluate(() => {
  for (let y = 20; y < 48; y++) for (let x = 20; x < 48; x++) {
    if (window.__hv.isBoulder(x, y)) return { x, y };
  }
  return null;
});
if (!boulder) fails.push('no boulder near spawn to mine');
else {
  const stoneBefore = await page.evaluate(() => window.__hv.countOf('stone'));
await tableByYou();
  await page.evaluate(() => {
    window.__hv.giveItem('wood', 3); window.__hv.giveItem('stick', 2);
    window.__hv.craft('woodPickaxe');
    window.__hv.equipHand('left', 'woodPickaxe');
  });
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), boulder);
  await sleep(300);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(({ x, y }) => window.__hv.mineAt(x, y), boulder);
    await sleep(150);
  }
  const stoneAfter = await page.evaluate(() => window.__hv.countOf('stone'));
  const boulderGone = await page.evaluate(({ x, y }) => !window.__hv.isBoulder(x, y), boulder);
  console.log('stone before/after:', stoneBefore, stoneAfter, 'boulder gone:', boulderGone);
  if (stoneAfter !== stoneBefore + 1) fails.push('mining a boulder 3 times should give 1 stone');
  if (!boulderGone) fails.push('a mined-out boulder should be gone');
}

// (4) Eve stores what she carries when she gets near her limit.
// Load her up to the deposit threshold (8 wood = 16 weight) and
// watch her walk to the chest and empty herself into it.
if (chestSpot) {
  await page.evaluate(() => window.__hv.setNpcCarried('eve', 'wood', 8));
  const carriedBefore = await page.evaluate(() => window.__hv.eveCarried());
  console.log('Eve carrying before deposit:', JSON.stringify(carriedBefore));
  let deposited = false;
  for (let i = 0; i < 120; i++) {
    await sleep(500);
    const carried = await page.evaluate(() => window.__hv.eveCarried());
    const chest = await page.evaluate(() => window.__hv.placedChests());
    if (carried.length === 0 && chest[0]?.items.find((s) => s.id === 'wood' && s.count >= 8)) { deposited = true; break; }
  }
  const carriedAfter = await page.evaluate(() => window.__hv.eveCarried());
  const chestAfter = await page.evaluate(() => window.__hv.placedChests());
  console.log('Eve deposited:', deposited, 'carrying now:', JSON.stringify(carriedAfter), 'chest now:', JSON.stringify(chestAfter));
  if (!deposited) fails.push('Eve should walk to the chest and store her wood when she is near her weight limit');
}

// (5) Carrying over your limit makes you walk slow (half speed).
// Max carry is 20 + 5*Strength (Strength 0 here), so 11 wood
// (22 weight) puts you over. Hold right for ~3.6s (6 ticks):
// normal walk is 6 tiles, slow is ~3.
await page.evaluate(() => {
  window.__hv.giveItem('wood', 11);
});
const over = await page.evaluate(() => window.__hv.isOverencumbered());
console.log('overencumbered with 11 wood:', over);
if (!over) fails.push('11 wood (22 weight) should put you over the 20 carry limit');
const startTile = await page.evaluate(() => window.__hv.tile());
await page.keyboard.down('ArrowRight');
await sleep(3600);
await page.keyboard.up('ArrowRight');
const endTile = await page.evaluate(() => window.__hv.tile());
const moved = endTile.x - startTile.x;
console.log('overencumbered walk: moved', moved, 'tiles in 3.6s (normal walk would be ~6)');
if (moved > 4) fails.push('overencumbered, you should walk slow (about half speed), but you moved ' + moved + ' tiles in 3.6s');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv60-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
