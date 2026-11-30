// hv72 — table-gated crafting: the menu only shows the basic
// recipes (walls, planks, sticks, crafting table) until you stand
// near a placed crafting table; the rest need the table to craft.
// Proves: (1) the basic set is exactly those four; (2) away from a
// table a bed will not craft but a wall will; (3) the Crafting tab
// shows only the basic six away from a table; (4) placing a table
// and standing by it unlocks the full list in the tab and lets a
// bed craft; (5) walking away hides the table recipes again.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const GAME_URL = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const fails = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

const openCrafting = async () => {
  await page.evaluate(() => { document.querySelector('#hud')?.click(); });
  await sleep(400);
  await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="crafting"]')?.click(); });
  await sleep(300);
};
const closeMenu = async () => {
  await page.evaluate(() => { document.querySelector('#menu-resume')?.click(); });
  await sleep(300);
};
const shownRecipes = () => page.evaluate(() =>
  [...document.querySelectorAll('#menu-tab-content > div[data-content="crafting"] button[data-craft]')].map((b) => b.dataset.craft));

// (1) The basic set is exactly walls, planks, sticks, and the table.
const basic = await page.evaluate(() => window.__hv.basicRecipes());
console.log('basic recipes:', JSON.stringify(basic));
if (JSON.stringify([...basic].sort()) !== JSON.stringify(['craftingTable', 'plank', 'stick', 'wall', 'waterBottle', 'woodBowl'])) {
  fails.push(`basic crafting should be exactly wall/plank/stick/craftingTable/waterBottle/woodBowl, got ${JSON.stringify(basic)}`);
}

// (2) Away from any table: a bed will not craft, but a wall will.
const away = await page.evaluate(() => {
  window.__hv.giveItem('wood', 50);
  window.__hv.giveItem('stone', 20);
  const bedOk = window.__hv.craft('bed');
  const wallOk = window.__hv.craft('wall');
  const bpOk = window.__hv.craft('cottageBlueprint');
  return { near: window.__hv.nearCraftingTable(), bedOk, wallOk, bpOk, bed: window.__hv.countOf('bed'), wall: window.__hv.countOf('wall') };
});
console.log('away from a table:', JSON.stringify(away));
if (away.near) fails.push('you should not be near a crafting table at spawn');
if (away.bedOk || away.bed !== 0) fails.push('a bed should not craft away from a crafting table');
if (away.bpOk) fails.push('a building blueprint should not craft away from a crafting table');
if (!away.wallOk || away.wall < 2) fails.push('a wood wall should still craft anywhere (basic crafting)');

// (3) The Crafting tab away from a table shows only the basic six.
await openCrafting();
const shownAway = await shownRecipes();
console.log('recipes shown away from a table:', JSON.stringify(shownAway));
await closeMenu();
if (JSON.stringify([...shownAway].sort()) !== JSON.stringify(['craftingTable', 'plank', 'stick', 'wall', 'waterBottle', 'woodBowl'])) {
  fails.push(`the Crafting tab away from a table should show only the basic six, got ${JSON.stringify(shownAway)}`);
}

// (4) Place a crafting table and stand by it: the full list opens.
const table = await page.evaluate(() => {
  window.__hv.giveItem('craftingTable', 1);
  window.__hv.equipHand('left', 'craftingTable');
  // A clear spot near spawn: scan for one.
  for (let y = 30; y <= 38; y++) {
    for (let x = 30; x <= 38; x++) {
      if (window.__hv.canPlaceTableAt(x, y)) {
        const ok = window.__hv.placeTableAt(x, y);
        if (ok) return { ok, x, y };
      }
    }
  }
  return { ok: false, x: -1, y: -1 };
});
console.log('place table:', JSON.stringify(table));
if (!table.ok) fails.push('a crafting table should place on a clear spot near spawn');
await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), table);
await sleep(300);
const near = await page.evaluate(() => window.__hv.nearCraftingTable());
console.log('near table:', near);
if (!near) fails.push('standing next to the placed table should count as near it');
await openCrafting();
const shownNear = await shownRecipes();
console.log('recipes shown near a table:', shownNear.length, 'includes bed:', shownNear.includes('bed'), 'blueprint:', shownNear.includes('cottageBlueprint'), 'anvil:', shownNear.includes('anvil'));
await closeMenu();
if (!shownNear.includes('bed') || !shownNear.includes('cottageBlueprint') || !shownNear.includes('anvil')) {
  fails.push('near a crafting table the tab should show beds, blueprints and objects');
}
if (shownNear.length < 100) fails.push(`near a table the tab should show the full list (108), got ${shownNear.length}`);

// (5) Near the table, a bed crafts.
const craftNear = await page.evaluate(() => {
  const bedOk = window.__hv.craft('bed');
  return { bedOk, bed: window.__hv.countOf('bed') };
});
console.log('craft bed near table:', JSON.stringify(craftNear));
if (!craftNear.bedOk || craftNear.bed < 1) fails.push('a bed should craft when you stand near a crafting table');

// (6) Walk away and the table recipes hide again. (Spawn is only
// 2 tiles from where the table landed, which still counts as near
// — so go well clear of it.)
await page.evaluate(({ x, y }) => window.__hv.teleport(x + 10, y + 10), table);
await sleep(300);
const awayAgain = await page.evaluate(() => window.__hv.nearCraftingTable());
if (awayAgain) fails.push('teleporting back to spawn should leave you away from the table');
await openCrafting();
const shownAwayAgain = await shownRecipes();
await closeMenu();
console.log('recipes shown after walking away:', JSON.stringify(shownAwayAgain));
if (JSON.stringify([...shownAwayAgain].sort()) !== JSON.stringify(['craftingTable', 'plank', 'stick', 'wall', 'waterBottle', 'woodBowl'])) {
  fails.push('walking away from the table should hide the table recipes again');
}

if (errors.length) fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
const result = fails.length ? 'PROBE FAIL: ' + fails.join(' | ') : 'PROBE PASS';
console.log(result);
writeFileSync(new URL('probe-hv72-probe-result.txt', import.meta.url).pathname, result + '\n');
await browser.close();
process.exit(fails.length ? 1 : 0);
