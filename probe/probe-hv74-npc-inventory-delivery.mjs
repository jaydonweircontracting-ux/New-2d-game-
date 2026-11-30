// hv74 — NPCs keep what they gather and deliver it, and a crafting
// table can stand on a plank floor. Proves: (1) a crafting table
// can be placed on a placed wood plank; (2) when Eve gathers wood
// with no chest in the world, the wood goes into HER inventory
// (eveCarried) and never jumps into your bag; (3) with no chest and
// you near home, she walks to you and hands it over (her carried
// empties, your wood grows); (4) with you far from home she sets
// it down on the ground near home (a ground pile appears, her
// carried empties) and walking onto it picks it up; (5) with a
// chest she stores it there; (6) her dialogue shows what she is
// carrying.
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

// (1) A crafting table can stand on a placed wood plank.
const table = await page.evaluate(() => {
  window.__hv.teleport(30, 30);
  window.__hv.giveItem('plank', 1);
  window.__hv.equipHand('left', 'plank');
  const plankOk = window.__hv.placePlankAt(31, 30);
  window.__hv.giveItem('craftingTable', 1);
  window.__hv.equipHand('left', 'craftingTable');
  const canTable = window.__hv.canPlaceTableAt(31, 30);
  const tableOk = canTable ? window.__hv.placeTableAt(31, 30) : false;
  return { plankOk, canTable, tableOk, isTable: window.__hv.isPlacedTable(31, 30) };
});
console.log('table on planks:', JSON.stringify(table));
if (!table.plankOk || !table.canTable || !table.tableOk || !table.isTable) {
  fails.push('a crafting table should place on a placed wood plank, got ' + JSON.stringify(table));
}

// (2) Eve gathers into her own inventory — nothing jumps to you.
const woodBefore = await page.evaluate(() => window.__hv.countOf('wood'));
await page.evaluate(() => { window.__hv.assignWork('eve', 'wood'); });
let gathered = null;
for (let i = 0; i < 45; i++) {
  await sleep(2000);
  gathered = await page.evaluate(() => ({
    carried: window.__hv.eveCarried(),
    playerWood: window.__hv.countOf('wood'),
  }));
  if (gathered.carried.some((s) => s.id === 'wood' && s.count >= 1)) break;
}
console.log('eve gathers:', JSON.stringify(gathered));
if (!gathered || !gathered.carried.some((s) => s.id === 'wood')) {
  fails.push('Eve should gather wood into her own inventory within ~90s');
} else if (gathered.playerWood !== woodBefore) {
  fails.push(`Eve's gathering should stay in her inventory, but your wood went ${woodBefore} -> ${gathered.playerWood}`);
}
await page.evaluate(() => { window.__hv.stopWork('eve'); });

// (3) No chest, you near home: she walks to you and hands it over.
const handover = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setNpcCarried('eve', 'wood', 3);
  window.__hv.stopWork('eve');
  window.__hv.teleport(32, 32);
  const woodBefore2 = window.__hv.countOf('wood');
  for (let i = 0; i < 40; i++) {
    await sleep2(1500);
    const carried = window.__hv.eveCarried();
    const playerWood = window.__hv.countOf('wood');
    if (carried.length === 0 && playerWood >= woodBefore2 + 3) {
      return { ok: true, playerWood, woodBefore: woodBefore2 };
    }
  }
  return { ok: false, carried: window.__hv.eveCarried(), playerWood: window.__hv.countOf('wood'), woodBefore: woodBefore2 };
});
console.log('handover to player:', JSON.stringify(handover));
if (!handover.ok) fails.push('Eve should walk to you and hand over what she carries, got ' + JSON.stringify(handover));

// (4) You far from home: she sets it down on the ground near home.
const ground = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setNpcCarried('eve', 'wood', 3);
  window.__hv.stopWork('eve');
  window.__hv.teleport(100, 100);
  for (let i = 0; i < 40; i++) {
    await sleep2(1500);
    const carried = window.__hv.eveCarried();
    const piles = window.__hv.groundItems();
    if (carried.length === 0 && piles.some((g) => g.id === 'wood')) {
      return { ok: true, piles };
    }
  }
  return { ok: false, carried: window.__hv.eveCarried(), piles: window.__hv.groundItems() };
});
console.log('ground drop:', JSON.stringify(ground));
if (!ground.ok) fails.push('with you far from home Eve should set what she carries down near home, got ' + JSON.stringify(ground));
// Walking onto the pile picks it up.
if (ground.ok) {
  const pile = ground.piles.find((g) => g.id === 'wood');
  const pickup = await page.evaluate(async (p) => {
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const woodBefore3 = window.__hv.countOf('wood');
    window.__hv.teleport(p.x, p.y);
    await sleep2(1500);
    return { picked: window.__hv.countOf('wood') >= woodBefore3 + p.count, wood: window.__hv.countOf('wood'), piles: window.__hv.groundItems() };
  }, pile);
  console.log('pickup:', JSON.stringify(pickup));
  if (!pickup.picked || pickup.piles.some((g) => g.id === 'wood' && g.x === pile.x && g.y === pile.y)) {
    fails.push('walking onto a ground pile should pick it up, got ' + JSON.stringify(pickup));
  }
}

// (5) With a chest she stores it there.
const chest = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.teleport(32, 32);
  window.__hv.giveItem('chest', 1);
  window.__hv.equipHand('left', 'chest');
  // Place the chest on a free tile near home (try a few).
  let placed = null;
  for (const [x, y] of [[35, 32], [36, 32], [35, 33], [36, 33], [34, 34]]) {
    if (window.__hv.canPlaceChestAt(x, y)) { window.__hv.placeChestAt(x, y); placed = { x, y }; break; }
  }
  if (!placed) return { ok: false, reason: 'no free tile for a chest' };
  window.__hv.setNpcCarried('eve', 'wood', 3);
  window.__hv.stopWork('eve');
  for (let i = 0; i < 40; i++) {
    await sleep2(1500);
    const carried = window.__hv.eveCarried();
    const chests = window.__hv.placedChests();
    const mine = chests.find((c) => c.x === placed.x && c.y === placed.y);
    if (carried.length === 0 && mine && mine.items.some((s) => s.id === 'wood')) {
      return { ok: true, chest: mine };
    }
  }
  return { ok: false, carried: window.__hv.eveCarried(), chests: window.__hv.placedChests() };
});
console.log('chest deposit:', JSON.stringify(chest));
if (!chest.ok) fails.push('with a chest Eve should store what she carries in it, got ' + JSON.stringify(chest));

// (6) Her dialogue shows what she is carrying.
const dialogue = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setNpcCarried('eve', 'wood', 2);
  window.__hv.talkToEve();
  await sleep2(400);
  const text = document.querySelector('#eve-carried-text')?.textContent;
  document.querySelector('#eve-close')?.click();
  return { text };
});
console.log('dialogue carried:', JSON.stringify(dialogue));
if (!dialogue.text || !/2 Wood/.test(dialogue.text)) {
  fails.push('Eve\'s dialogue should show what she is carrying, got ' + JSON.stringify(dialogue.text));
}

if (errors.length) fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
const result = fails.length ? 'PROBE FAIL: ' + fails.join(' | ') : 'PROBE PASS';
console.log(result);
writeFileSync(new URL('probe-hv74-probe-result.txt', import.meta.url).pathname, result + '\n');
await browser.close();
process.exit(fails.length ? 1 : 0);
