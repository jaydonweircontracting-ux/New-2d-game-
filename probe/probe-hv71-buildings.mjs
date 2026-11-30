// hv71 — buildings: blueprints in the crafting menu, placing a
// building, walking into its door to an interior instance, wall
// collision inside and out, and leaving through the exit door.
// Also: the object recipes are craftable items.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const GAME_URL = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const fails = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// One quick key press = exactly one tile (onPress fires fireNow;
// a hold would keep stepping on later ticks).
const step = async (key) => { await page.keyboard.down(key); await sleep(150); await page.keyboard.up(key); await sleep(250); };

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(GAME_URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__hv && window.__hv.tick, null, { timeout: 15000 });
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


// (1) The crafting menu has all 10 building blueprints and the
// object recipes (10 buildings + 88 objects + the old recipes).
const recipes = await page.evaluate(() => window.__hv.recipes());
const blueprints = recipes.filter((r) => r.id.endsWith('Blueprint'));
const objects = recipes.filter((r) => ['anvil', 'workbench', 'bookshelf', 'well', 'market_stall', 'wardrobe'].includes(r.id));
console.log('recipes:', recipes.length, 'blueprints:', blueprints.length, 'sample objects:', objects.length);
if (blueprints.length !== 10) fails.push(`there should be 10 building blueprints, got ${blueprints.length}`);
if (!blueprints.some((r) => r.id === 'cottageBlueprint')) fails.push('cottageBlueprint should be a recipe');
if (objects.length !== 6) fails.push(`the 6 sample object recipes should exist, got ${objects.length}`);

// (2) Craft a cottage blueprint: 20 wood + 5 stone.
await tableByYou();
const craft = await page.evaluate(() => {
  window.__hv.giveItem('wood', 30);
  window.__hv.giveItem('stone', 10);
  const before = window.__hv.countOf('cottageBlueprint');
  const ok = window.__hv.craft('cottageBlueprint');
  return { ok, before, after: window.__hv.countOf('cottageBlueprint'), wood: window.__hv.countOf('wood'), stone: window.__hv.countOf('stone') };
});
console.log('craft cottage blueprint:', JSON.stringify(craft));
if (!craft.ok || craft.after !== 1) fails.push('crafting a cottage blueprint should give 1 blueprint');
if (craft.wood !== 10 || craft.stone !== 5) fails.push('crafting a cottage blueprint should spend 20 wood + 5 stone');

// (3) Craft an object (an anvil): 5 wood + 5 stone.
const obj = await page.evaluate(() => {
  const ok = window.__hv.craft('anvil');
  return { ok, anvil: window.__hv.countOf('anvil') };
});
console.log('craft anvil:', JSON.stringify(obj));
if (!obj.ok || obj.anvil !== 1) fails.push('crafting an anvil should give 1 anvil');

// (4) Place the cottage on a clear 4x3 spot. Scan for one near
// spawn so the probe does not depend on a lucky clear patch.
const placed = await page.evaluate(() => {
  window.__hv.equipHand('left', 'cottageBlueprint');
  for (let y = 28; y <= 44; y++) {
    for (let x = 28; x <= 44; x++) {
      if (window.__hv.canPlaceBuildingAt('cottage', x, y)) {
        const ok = window.__hv.placeBuildingAt('cottageBlueprint', x, y);
        return { ok, x, y };
      }
    }
  }
  return { ok: false, x: -1, y: -1 };
});
console.log('place cottage:', JSON.stringify(placed));
if (!placed.ok) fails.push('a cottage blueprint should place on a clear 4x3 spot');
const B = await page.evaluate(() => window.__hv.buildings());
console.log('buildings:', JSON.stringify(B));
if (B.length !== 1 || B[0].id !== 'cottage') fails.push('one cottage should be placed');
const door = { x: placed.x + Math.floor(4 / 2), y: placed.y + 3 - 1 };
console.log('door tile:', JSON.stringify(door));
const doorCheck = await page.evaluate(({ x, y }) => ({ isDoor: window.__hv.isBuildingDoor(x, y), blocked: window.__hv.isBuildingBlocked(x, y) }), door);
if (!doorCheck.isDoor || doorCheck.blocked) fails.push('the south-centre tile should be the door and walkable');
// A non-door footprint tile blocks.
const wallCheck = await page.evaluate(({ x, y }) => window.__hv.isBuildingBlocked(x, y), { x: placed.x, y: placed.y });
if (!wallCheck) fails.push('a non-door footprint tile should block movement');

// (5) Walk onto the door tile from the south — you go inside.
const entered = await page.evaluate(async (d) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.teleport(d.x, d.y + 1);
  await sleep2(100);
  return window.__hv.tile();
}, door);
console.log('teleported south of door:', JSON.stringify(entered));
await step('ArrowUp');
const inside = await page.evaluate(() => ({ inside: window.__hv.insideBuilding(), itile: window.__hv.interiorTile(), tile: window.__hv.tile() }));
console.log('after walking north onto the door:', JSON.stringify(inside));
if (!inside.inside || inside.inside.id !== 'cottage') fails.push('stepping onto the door should take you inside the cottage');
if (!inside.itile) fails.push('inside, there should be an interior tile');
// The interior room for a 4x3 cottage is 6x5; you spawn just
// inside the exit door (south-centre, one up from it).
const isize = await page.evaluate(() => window.__hv.interiorSize('cottage'));
console.log('interior size:', JSON.stringify(isize));
if (isize.w !== 6 || isize.h !== 5) fails.push('a 4x3 cottage interior should be 6x5');
if (inside.itile.x !== 3 || inside.itile.y !== 3) fails.push(`you should spawn just inside the exit door (3,3), got (${inside.itile.x},${inside.itile.y})`);

// (6) Inside: the north wall blocks, and walking around works.
const move = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = window.__hv.interiorTile();
  return t0;
}, {});
await step('ArrowUp');
const afterNorth = await page.evaluate(() => window.__hv.interiorTile());
console.log('interior tile before/after walking north:', JSON.stringify(move), JSON.stringify(afterNorth));
if (afterNorth.y !== move.y - 1) fails.push('walking north inside should move you one tile up');
await step('ArrowUp');
await step('ArrowUp');
const atWall = await page.evaluate(() => window.__hv.interiorTile());
console.log('interior tile after walking north into the wall:', JSON.stringify(atWall));
if (atWall.y !== 1) fails.push('the north wall should stop you at y=1 (the wall itself is y=0)');

// (7) Walk back south to the exit door — you leave, outside the
// building's door.
await step('ArrowDown');
await step('ArrowDown');
await step('ArrowDown');
const exited = await page.evaluate(() => ({ inside: window.__hv.insideBuilding(), tile: window.__hv.tile() }));
console.log('after walking south to the exit door:', JSON.stringify(exited));
if (exited.inside) fails.push('stepping on the exit door should take you back outside');
if (exited.tile.x !== door.x || exited.tile.y !== door.y + 1) fails.push(`you should leave just south of the door (${door.x},${door.y + 1}), got (${exited.tile.x},${exited.tile.y})`);

// (8) The building saves: reload the plain URL and Continue —
// testmode boots fresh and ignores the save, so the plain URL
// with the Continue button is the way to test a real reload.
await page.evaluate(() => window.__hv.save());
await page.goto(GAME_URL.split('?')[0], { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#start-continue:not([disabled])', { timeout: 10000 });
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv && window.__hv.tick, null, { timeout: 15000 });
await sleep(300);
const reloaded = await page.evaluate(() => window.__hv.buildings());
console.log('buildings after reload:', JSON.stringify(reloaded));
if (reloaded.length !== 1 || reloaded[0].id !== 'cottage' || reloaded[0].x !== placed.x || reloaded[0].y !== placed.y) fails.push('the cottage should still be placed after save + reload');

// (9) The player cannot walk through the building from outside.
// Stand west of it and walk east into its wall.
const blocked = await page.evaluate(async ({ bx, by }) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.teleport(bx - 1, by + 1);
  await sleep2(100);
  return window.__hv.tile();
}, { bx: placed.x, by: placed.y });
await step('ArrowRight');
const afterEast = await page.evaluate(() => window.__hv.tile());
console.log('tile before/after walking east into the building wall:', JSON.stringify(blocked), JSON.stringify(afterEast));
if (afterEast.x !== blocked.x) fails.push('walking east into a building wall should leave you where you were');

if (errors.length) fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
const result = fails.length ? 'PROBE FAIL: ' + fails.join(' | ') : 'PROBE PASS';
console.log(result);
writeFileSync(new URL('probe-hv71-probe-result.txt', import.meta.url).pathname, result + '\n');
await browser.close();
process.exit(fails.length ? 1 : 0);
