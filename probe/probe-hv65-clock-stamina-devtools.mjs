// Hollowvale v74 probe — 390x844, ?testmode=1 (seed 0).
// Pickaxe-gated mining, wall recipe, stamina/hunger, clock +
// seasons, day/night, dev-tools time control.
// Proves: (1) a boulder does NOT break without a pickaxe, and
// DOES break (3 hits) with one equipped; (2) 4 wood crafts into
// 2 walls; (3) chopping costs 5 stamina + 2 hunger, and a chop
// with 0 stamina does nothing; (4) eating a berry restores hunger
// + stamina, drinking restores thirst + stamina, sleeping in a
// bed restores stamina to 100 and wakes you at 06:00; (5) the
// clock starts Day 1 06:00 Spring and advances 1 minute per tick
// at 1x; (6) darkness is 0 at noon and 1 at midnight; (7) the
// seasons change every 30 days; (8) the dev-tools time control
// sets 100x (clock jumps 100 minutes per tick) and Pause freezes
// the clock; (9) 0 errors.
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


// Find a boulder near spawn.
const boulder = await page.evaluate(() => {
  const px = window.__hv.tile().x, py = window.__hv.tile().y;
  for (let r = 1; r <= 16; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const x = px + dx, y = py + dy;
      if (window.__hv.isBoulder(x, y)) return { x, y };
    }
  }
  return null;
});
if (!boulder) { fails.push('no boulder near spawn'); await browser.close(); console.log('PROBE FAIL: ' + fails.join(' ; ')); process.exit(1); }

// (1) No pickaxe: mining does nothing. With a pickaxe: 3 hits break it.
const mining = await page.evaluate(async (boulder) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.teleport(boulder.x, boulder.y + 1);
  await sleep2(600);
  // A pickaxe needs the crafting table — put one down next to you.
  window.__hv.giveItem('craftingTable', 1);
  window.__hv.equipHand('left', 'craftingTable');
  const pt = window.__hv.tile();
  let placedTable = false;
  for (let y = pt.y - 2; y <= pt.y + 2 && !placedTable; y++) {
    for (let x = pt.x - 2; x <= pt.x + 2; x++) {
      if (window.__hv.canPlaceTableAt(x, y) && window.__hv.placeTableAt(x, y)) { placedTable = true; break; }
    }
  }
  const hp0 = window.__hv.boulderHpAt(boulder.x, boulder.y);
  const noPick = window.__hv.mineAt(boulder.x, boulder.y);
  const hpAfterNoPick = window.__hv.boulderHpAt(boulder.x, boulder.y);
  // Craft a pickaxe (3 wood + 2 sticks) and equip it.
  window.__hv.giveItem('wood', 3); window.__hv.giveItem('stick', 2);
  window.__hv.craft('woodPickaxe');
  window.__hv.equipHand('left', 'woodPickaxe');
  const withPick = window.__hv.mineAt(boulder.x, boulder.y);
  const hpAfterPick = window.__hv.boulderHpAt(boulder.x, boulder.y);
  window.__hv.mineAt(boulder.x, boulder.y);
  window.__hv.mineAt(boulder.x, boulder.y);
  const hpFinal = window.__hv.boulderHpAt(boulder.x, boulder.y);
  const isBoulder = window.__hv.isBoulder(boulder.x, boulder.y);
  const stone = window.__hv.countOf('stone');
  return { hp0, noPick, hpAfterNoPick, withPick, hpAfterPick, hpFinal, isBoulder, stone };
}, boulder);
console.log('mining:', JSON.stringify(mining));
if (mining.hp0 !== 3) fails.push('a boulder should start at 3 HP, got ' + mining.hp0);
if (mining.noPick !== false || mining.hpAfterNoPick !== 3) fails.push('mining without a pickaxe should do nothing, got ' + JSON.stringify(mining));
if (mining.withPick !== true || mining.hpAfterPick !== 2) fails.push('mining with a pickaxe should take 1 HP, got ' + JSON.stringify(mining));
if (mining.hpFinal !== 0 || mining.isBoulder !== false) fails.push('3 pickaxe hits should break the boulder, got ' + JSON.stringify(mining));
if (mining.stone !== 1) fails.push('a broken boulder should give 1 stone, got ' + mining.stone);

// (2) Wall recipe: 4 wood -> 2 walls.
const walls = await page.evaluate(() => {
  window.__hv.giveItem('wood', 4);
  const ok = window.__hv.craft('wall');
  return { ok, walls: window.__hv.countOf('wall'), wood: window.__hv.countOf('wood') };
});
console.log('walls:', JSON.stringify(walls));
if (!walls.ok || walls.walls !== 2 || walls.wood !== 0) fails.push('4 wood should craft into 2 walls, got ' + JSON.stringify(walls));

// (3) Chopping costs 5 stamina + 2 hunger; 0 stamina blocks it.
const chopCost = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  // Find a tree.
  const px = window.__hv.tile().x, py = window.__hv.tile().y;
  let tree = null;
  for (let r = 1; r <= 16 && !tree; r++) {
    for (let dx = -r; dx <= r && !tree; dx++) for (let dy = -r; dy <= r && !tree; dy++) {
      if (window.__hv.isTree(px + dx, py + dy)) tree = { x: px + dx, y: py + dy };
    }
  }
  if (!tree) return { error: 'no tree' };
  window.__hv.teleport(tree.x, tree.y + 1);
  await sleep2(600);
  window.__hv.setStamina(100); window.__hv.setHunger(100);
  const hp0 = window.__hv.treeHpAt(tree.x, tree.y);
  const ok = window.__hv.chopAt(tree.x, tree.y);
  const hp1 = window.__hv.treeHpAt(tree.x, tree.y);
  const stam1 = window.__hv.stamina(), hung1 = window.__hv.hunger();
  // Now drain stamina to 0 and try again.
  window.__hv.setStamina(0);
  const ok2 = window.__hv.chopAt(tree.x, tree.y);
  const hp2 = window.__hv.treeHpAt(tree.x, tree.y);
  return { hp0, ok, hp1, stam1, hung1, ok2, hp2 };
});
console.log('chop cost:', JSON.stringify(chopCost));
if (chopCost.error) fails.push(chopCost.error);
if (!chopCost.ok || chopCost.hp1 !== chopCost.hp0 - 1) fails.push('a chop should take 1 HP, got ' + JSON.stringify(chopCost));
if (chopCost.stam1 !== 95 || chopCost.hung1 !== 98) fails.push('a chop should cost 5 stamina + 2 hunger, got stamina ' + chopCost.stam1 + ' hunger ' + chopCost.hung1);
if (chopCost.ok2 !== false || chopCost.hp2 !== chopCost.hp1) fails.push('a chop at 0 stamina should do nothing, got ' + JSON.stringify(chopCost));

// (4) Recovery: berry -> hunger + stamina; water -> thirst +
// stamina; sleeping in a bed -> stamina 100 and wake at 06:00.
const recovery = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setHunger(50); window.__hv.setThirst(50); window.__hv.setStamina(50);
  window.__hv.giveItem('berry', 1);
  const ate = window.__hv.eatItem('berry');
  const afterEat = { hunger: window.__hv.hunger(), stamina: window.__hv.stamina() };
  // Drink: find water near spawn (the river is west).
  let water = null;
  for (let r = 1; r <= 40 && !water; r++) {
    for (let dx = -r; dx <= r && !water; dx++) for (let dy = -r; dy <= r && !water; dy++) {
      if (window.__hv.isWater(32 + dx, 32 + dy)) water = { x: 32 + dx, y: 32 + dy };
    }
  }
  let afterDrink = null;
  if (water) {
    window.__hv.teleport(water.x, water.y + 1);
    await sleep2(600);
    const drank = window.__hv.drinkAt(water.x, water.y);
    afterDrink = { drank, thirst: window.__hv.thirst(), stamina: window.__hv.stamina() };
  }
  // Sleep: place a bed and sleep in it. A bed needs the crafting
  // table, so put one down next to you first.
  window.__hv.giveItem('craftingTable', 1);
  window.__hv.equipHand('left', 'craftingTable');
  const pt = window.__hv.tile();
  let placedTable = false;
  for (let y = pt.y - 2; y <= pt.y + 2 && !placedTable; y++) {
    for (let x = pt.x - 2; x <= pt.x + 2; x++) {
      if (window.__hv.canPlaceTableAt(x, y) && window.__hv.placeTableAt(x, y)) { placedTable = true; break; }
    }
  }
  window.__hv.giveItem('wood', 5);
  window.__hv.craft('bed');
  window.__hv.equipHand('right', 'bed');
  const eve = window.__hv.eve().tile;
  let bedAt = null;
  for (let r = 1; r <= 3 && !bedAt; r++) {
    for (let dx = -r; dx <= r && !bedAt; dx++) for (let dy = -r; dy <= r && !bedAt; dy++) {
      if (window.__hv.canPlaceBedAt(eve.x + dx, eve.y + dy)) bedAt = { x: eve.x + dx, y: eve.y + dy };
    }
  }
  let afterSleep = null;
  if (bedAt) {
    window.__hv.placeBedAt(bedAt.x, bedAt.y);
    window.__hv.setStamina(10);
    window.__hv.setGameMinutes(22 * 60); // 22:00, night
    window.__hv.sleepInBed();
    afterSleep = { stamina: window.__hv.stamina(), day: window.__hv.day(), time: window.__hv.timeString() };
  }
  return { ate, afterEat, afterDrink, afterSleep, bedAt: !!bedAt };
});
console.log('recovery:', JSON.stringify(recovery));
if (!recovery.ate || recovery.afterEat.hunger !== 65 || recovery.afterEat.stamina !== 55) fails.push('eating a berry should give +15 hunger +5 stamina, got ' + JSON.stringify(recovery.afterEat));
if (!recovery.afterDrink || !recovery.afterDrink.drank || recovery.afterDrink.thirst !== 70 || recovery.afterDrink.stamina !== 60) fails.push('drinking should give +20 thirst +5 stamina, got ' + JSON.stringify(recovery.afterDrink));
if (!recovery.afterSleep || recovery.afterSleep.stamina !== 100) fails.push('sleeping should restore stamina to 100, got ' + JSON.stringify(recovery.afterSleep));
if (recovery.afterSleep && recovery.afterSleep.time !== '06:00') fails.push('sleeping at night should wake you at 06:00, got ' + recovery.afterSleep.time);

// (5) The clock: starts Day 1 06:00 Spring, advances 1 minute per
// tick at 1x. Reset to a known time and watch it tick.
const clock = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setTimeScale(1);
  window.__hv.setGameMinutes(360); // Day 1, 06:00
  const before = { day: window.__hv.day(), time: window.__hv.timeString(), season: window.__hv.season(), dark: window.__hv.darkness() };
  await sleep2(1400); // ~2 ticks
  const after = { day: window.__hv.day(), time: window.__hv.timeString(), mins: window.__hv.gameMinutes() };
  // Noon and midnight darkness.
  window.__hv.setGameMinutes(12 * 60);
  const noonDark = window.__hv.darkness();
  window.__hv.setGameMinutes(0); // midnight
  const midnightDark = window.__hv.darkness();
  // Seasons: Day 31 = Summer, Day 61 = Autumn, Day 91 = Winter.
  window.__hv.setGameMinutes(30 * 1440 + 360); // Day 31
  const s31 = window.__hv.season();
  window.__hv.setGameMinutes(60 * 1440 + 360); // Day 61
  const s61 = window.__hv.season();
  window.__hv.setGameMinutes(90 * 1440 + 360); // Day 91
  const s91 = window.__hv.season();
  return { before, after, noonDark, midnightDark, s31, s61, s91 };
});
console.log('clock:', JSON.stringify(clock));
if (clock.before.day !== 1 || clock.before.time !== '06:00' || clock.before.season !== 'Spring') fails.push('the clock should start Day 1 06:00 Spring, got ' + JSON.stringify(clock.before));
if (clock.after.mins < 362) fails.push('the clock should advance ~1 minute per tick at 1x, got ' + JSON.stringify(clock.after));
if (clock.noonDark !== 0) fails.push('noon should be full daylight (darkness 0), got ' + clock.noonDark);
if (clock.midnightDark !== 1) fails.push('midnight should be full night (darkness 1), got ' + clock.midnightDark);
if (clock.s31 !== 'Summer' || clock.s61 !== 'Autumn' || clock.s91 !== 'Winter') fails.push('seasons should change every 30 days (Day 31 Summer, 61 Autumn, 91 Winter), got ' + clock.s31 + '/' + clock.s61 + '/' + clock.s91);

// (6) Dev-tools time control: 100x jumps the clock 100 minutes
// per tick; Pause freezes it.
const timeCtrl = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setGameMinutes(360);
  window.__hv.setTimeScale(100);
  const m0 = window.__hv.gameMinutes();
  await sleep2(1400); // ~2 ticks at 100ms interval
  const m100 = window.__hv.gameMinutes();
  window.__hv.setTimeScale(0); // Pause
  const mp0 = window.__hv.gameMinutes();
  await sleep2(1400);
  const mp1 = window.__hv.gameMinutes();
  window.__hv.setTimeScale(1); // back to normal
  return { m0, m100, mp0, mp1 };
});
console.log('time control:', JSON.stringify(timeCtrl));
if (timeCtrl.m100 - timeCtrl.m0 < 100) fails.push('at 100x the clock should jump at least 100 minutes per tick, got ' + (timeCtrl.m100 - timeCtrl.m0) + ' over ~2 ticks');
if (timeCtrl.mp1 !== timeCtrl.mp0) fails.push('Pause should freeze the clock, got ' + timeCtrl.mp0 + ' -> ' + timeCtrl.mp1);

// (7) The dev-tools panel opens from Options and its buttons work.
const devUi = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelector('#hud').click();
  await sleep2(300);
  // Open the Options tab in the menu.
  const optBtn = document.querySelector('#menu-tabs button[data-tab="options"]');
  if (!optBtn) return { error: 'no Options tab button' };
  optBtn.click();
  await sleep2(300);
  const devBtn = document.querySelector('#opt-devtools');
  if (!devBtn) return { error: 'no opt-devtools button' };
  devBtn.click();
  await sleep2(300);
  const panel = document.querySelector('#devtools-panel');
  const open = panel && !panel.hidden;
  // Click 5x and check the scale + the active button.
  const b5 = document.querySelector('#dev-time-5');
  b5.click();
  await sleep2(200);
  const scale = window.__hv.timeScale();
  const active = b5.classList.contains('active');
  const status = document.querySelector('#dev-time-status')?.textContent;
  // Back to 1x and close.
  document.querySelector('#dev-time-1').click();
  document.querySelector('#devtools-close').click();
  await sleep2(200);
  return { open, scale, active, status };
});
console.log('dev ui:', JSON.stringify(devUi));
if (devUi.error) fails.push(devUi.error);
if (devUi.open !== true) fails.push('the Dev Tools panel should open from Options');
if (devUi.scale !== 5 || devUi.active !== true) fails.push('clicking 5x should set the time scale to 5 and highlight it, got scale ' + devUi.scale + ' active ' + devUi.active);
if (!devUi.status || !/5x/.test(devUi.status)) fails.push('the dev-tools status should show the 5x speed, got ' + JSON.stringify(devUi.status));

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv65-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
