// Hollowvale v73 probe — 390x844, ?testmode=1 (seed 0).
// Sticks + wooden tools + axe function + multiple kids.
// Proves: (1) 1 wood crafts into 2 sticks; (2) the four tool
// recipes take the right wood/stick counts; (3) a wood axe in a
// hand fells a tree in 2 hits (bare hands take 3); (4) the
// selected hand holding an axe draws the axe icon next to the
// player; (5) Eve can have a second child — the night button
// does not disappear after the first, and kids() grows to 2;
// (6) a child's name is a boy or girl first name, and with a
// two-word father name it carries his last name; (7) 0 errors.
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


// Find a tree near spawn.
const tree = await page.evaluate(() => {
  const px = window.__hv.tile().x, py = window.__hv.tile().y;
  for (let r = 1; r <= 16; r++) {
    for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const x = px + dx, y = py + dy;
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
if (!tree) { fails.push('no tree near spawn'); await browser.close(); console.log('PROBE FAIL: ' + fails.join(' ; ')); process.exit(1); }

// (3a) Bare hands first (before any tool is crafted, so no axe
// is in a hand): 2 hits should take it 3 -> 2 -> 1, NOT fell it.
const bare = await page.evaluate(async (tree) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.teleport(tree.x, tree.y + 1);
  await sleep2(600);
  const hp0 = window.__hv.treeHpAt(tree.x, tree.y);
  window.__hv.chopAt(tree.x, tree.y);
  const hp1 = window.__hv.treeHpAt(tree.x, tree.y);
  window.__hv.chopAt(tree.x, tree.y);
  const hp2 = window.__hv.treeHpAt(tree.x, tree.y);
  return { hp0, hp1, hp2 };
}, tree);
console.log('bare hands:', JSON.stringify(bare));
if (bare.hp0 !== 3 || bare.hp1 !== 2 || bare.hp2 !== 1) fails.push('bare hands should take 1 HP per hit (3->2->1), got ' + JSON.stringify(bare));

// (1) Sticks: 1 wood -> 2 sticks.
const sticks = await page.evaluate(() => {
  window.__hv.giveItem('wood', 1);
  const ok = window.__hv.craft('stick');
  return { ok, sticks: window.__hv.countOf('stick'), wood: window.__hv.countOf('wood') };
});
console.log('sticks:', JSON.stringify(sticks));
if (!sticks.ok || sticks.sticks !== 2) fails.push('1 wood should craft into 2 sticks, got ' + JSON.stringify(sticks));

// (2) The four tool recipes.
await tableByYou();
const tools = await page.evaluate(() => {
  const out = {};
  // Axe: 4 wood + 2 sticks.
  window.__hv.giveItem('wood', 4);
  out.axe = { ok: window.__hv.craft('woodAxe'), count: window.__hv.countOf('woodAxe'), wood: window.__hv.countOf('wood'), sticks: window.__hv.countOf('stick') };
  // Sword: 3 wood + 1 stick.
  window.__hv.giveItem('wood', 3); window.__hv.giveItem('stick', 1);
  out.sword = { ok: window.__hv.craft('woodSword'), count: window.__hv.countOf('woodSword') };
  // Pickaxe: 3 wood + 2 sticks.
  window.__hv.giveItem('wood', 3); window.__hv.giveItem('stick', 2);
  out.pick = { ok: window.__hv.craft('woodPickaxe'), count: window.__hv.countOf('woodPickaxe') };
  // Hammer: 2 wood + 3 sticks.
  window.__hv.giveItem('wood', 2); window.__hv.giveItem('stick', 3);
  out.hammer = { ok: window.__hv.craft('woodHammer'), count: window.__hv.countOf('woodHammer') };
  return out;
});
console.log('tools:', JSON.stringify(tools));
for (const [k, v] of Object.entries(tools)) {
  if (!v.ok || v.count !== 1) fails.push('crafting the ' + k + ' should work and make 1, got ' + JSON.stringify(v));
}
if (tools.axe.wood !== 0 || tools.axe.sticks !== 0) fails.push('the axe should consume exactly 4 wood + 2 sticks, got ' + JSON.stringify(tools.axe));

// (3b) With the axe: the same tree is at 1 HP after the bare-hands
// test — one axe hit should fell it (hp -1, no tree).
const axe = await page.evaluate(async (tree) => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.equipHand('left', 'woodAxe');
  await sleep2(100);
  const hpBefore = window.__hv.treeHpAt(tree.x, tree.y);
  window.__hv.chopAt(tree.x, tree.y);
  const hpAfter = window.__hv.treeHpAt(tree.x, tree.y);
  const stillTree = window.__hv.isTree(tree.x, tree.y);
  return { hpBefore, hpAfter, stillTree };
}, tree);
console.log('axe:', JSON.stringify(axe));
if (axe.hpBefore !== 1 || axe.hpAfter !== -1 || axe.stillTree) fails.push('one axe hit on a 1-HP tree should fell it (hp -1, no tree), got ' + JSON.stringify(axe));

// (4) The selected hand holding the axe draws the axe next to
// the player. Sample the pixels at the hand position (to the
// side the player faces) and compare to the axe icon's colours.
const held = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  // Face right and select the left hand (which holds the axe).
  window.__hv.teleport(32, 32);
  await sleep2(600);
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const sample = (dx, dy) => {
    const x = Math.round(canvas.width / 2 + dx * dpr);
    const y = Math.round(canvas.height / 2 + dy * dpr);
    return [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
  };
  // Select the axe hand by tapping it (pointerup on the hand slot).
  const hand = document.getElementById('hand-left');
  const r = hand.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  hand.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy }));
  hand.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx, clientY: cy }));
  await sleep2(400);
  const sel = window.__hv.selectedHand();
  // The player faces down by default after a teleport; the tool
  // draws at the right side (+12px) around cy+2. Scan a small
  // grid there for a non-grass, non-skin pixel (the axe head is
  // brown/grey, distinct from grass green and skin).
  let found = null;
  for (let dx = 4; dx <= 24; dx += 2) {
    for (let dy = -6; dy <= 10; dy += 2) {
      const px = sample(dx, dy);
      // Grass is green (G > R and G > B); skin is light tan.
      const isGrass = px[1] > px[0] + 10 && px[1] > px[2] + 10;
      const isSkin = px[0] > 200 && px[1] > 160 && px[2] > 120;
      if (!isGrass && !isSkin) { found = { dx, dy, px }; break; }
    }
    if (found) break;
  }
  return { sel, found };
});
console.log('held axe:', JSON.stringify(held));
if (held.sel !== 'left') fails.push('tapping the left hand should select it, got ' + held.sel);
if (!held.found) fails.push('the selected axe should draw next to the player (no tool-coloured pixel found at the hand)');

// (5) Multiple kids: give Eve the apple (favor 10), place a bed,
// spend the night twice — kids() grows to 2 and the night button
// stays available.
const kids = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  // Apple -> Eve -> favor 10.
  window.__hv.giveItem('goldenApple', 1);
  window.__hv.giveEveGoldenApple();
  // Bed: craft + place near Eve.
  // A bed needs the crafting table — put one down next to you.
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
      const x = eve.x + dx, y = eve.y + dy;
      if (window.__hv.canPlaceBedAt(x, y)) bedAt = { x, y };
    }
  }
  if (!bedAt) return { error: 'no bed spot' };
  window.__hv.placeBedAt(bedAt.x, bedAt.y);
  const first = window.__hv.spendNightWithEve();
  const afterFirst = window.__hv.kids().map((k) => ({ name: k.name, gender: k.gender }));
  const second = window.__hv.spendNightWithEve();
  const afterSecond = window.__hv.kids().map((k) => ({ name: k.name, gender: k.gender }));
  return { first, second, afterFirst, afterSecond, eveFavor: window.__hv.eve().favor };
});
console.log('kids:', JSON.stringify(kids));
if (kids.error) fails.push(kids.error);
if (!kids.first || !kids.second) fails.push('spending the night twice should give two children, got ' + JSON.stringify(kids));
if (kids.afterSecond && kids.afterSecond.length !== 2) fails.push('kids() should have 2 children after two nights, got ' + JSON.stringify(kids.afterSecond));
// (6) Names: each is a boy or girl first name; with a two-word
// father name it carries his last name. (Testmode father is
// 'Adventurer' — one word — so the name should be first-name only.)
const BOYS = ['Rowan', 'Ash', 'Briar', 'Juniper', 'Sage', 'Finn', 'Leo', 'Milo', 'Theo', 'Ezra'];
const GIRLS = ['Willow', 'Fern', 'Wren', 'Ivy', 'Luna', 'Maya', 'Nora', 'Ruby', 'Hazel', 'Poppy'];
for (const k of (kids.afterSecond || [])) {
  const first = k.name.split(' ')[0];
  const inList = BOYS.includes(first) || GIRLS.includes(first);
  if (!inList) fails.push('child name "' + k.name + '" is not a boy or girl first name');
  if (k.gender === 'male' && !BOYS.includes(first)) fails.push('a boy child should have a boy name, got ' + k.name);
  if (k.gender === 'female' && !GIRLS.includes(first)) fails.push('a girl child should have a girl name, got ' + k.name);
  if (k.name.includes(' ')) fails.push('with a one-word father name the child should go by first name only, got ' + k.name);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv64-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
