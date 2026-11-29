// Hollowvale v61 probe — 390x844, ?testmode=1 (seed 0).
// Three changes in one build:
// (1) Pickup only when standing ON the apple's tile.
// (2) Hand slots select for use (yellow highlight) instead of
//     unequipping: tap a hand to select it, tap a tile to place a
//     placeable, tap the selected hand again to swing a weapon.
// (3) Dirt paths fade slower the more they were walked on — a
//     max-worn tile (wear 50) barely fades while a faint one
//     (wear 1) is gone in a few passes.
// Proves: (1) the Pickup button shows on the apple tile and hides
// 1 tile away; (2) tapping a hand slot keeps the item in the hand
// and marks it selected, tapping it again chops the tree in front,
// and tapping a grass tile with a selected bed places it; (3)
// after 60 decay passes a wear-50 tile is still above 25 while a
// wear-1 tile is gone; (4) 0 errors.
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

// (1) Pickup only on the apple's tile.
const apple = await page.evaluate(() => window.__hv.goldenAppleTile());
const pickupHidden = () => page.evaluate(() => document.getElementById('apple-pickup').hidden);
await page.evaluate(({ x, y }) => window.__hv.teleport(x, y), apple);
await sleep(400);
const hiddenOn = await pickupHidden();
console.log('Pickup hidden standing ON the apple:', hiddenOn);
if (hiddenOn) fails.push('the Pickup button should show when standing on the golden apple, but it is hidden');
await page.evaluate(({ x, y }) => window.__hv.teleport(x + 1, y), apple);
await sleep(400);
const hiddenOff = await pickupHidden();
console.log('Pickup hidden 1 tile away from the apple:', hiddenOff);
if (!hiddenOff) fails.push('the Pickup button should be hidden when standing 1 tile from the golden apple, but it is showing');

// (2) Hand select + swing + tap to place.
// Give wood and a bed, put wood in the left hand and the bed in
// the right hand.
await page.evaluate(() => {
  window.__hv.giveItem('wood', 10);
  window.__hv.craft('bed'); // uses 5 wood, leaves 5 to equip
});
await page.evaluate(() => {
  window.__hv.equipHand('left', 'wood');
  window.__hv.equipHand('right', 'bed');
});
const hands = await page.evaluate(() => window.__hv.hands());
console.log('hands:', JSON.stringify(hands));
if (hands.left?.id !== 'wood' || hands.right?.id !== 'bed') fails.push('could not set up the hands (wood left, bed right)');
// Find a tree near spawn, stand next to it facing it.
const tree = await page.evaluate(() => {
  for (let r = 1; r <= 12; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const x = 32 + dx, y = 32 + dy;
    if (window.__hv.isTree(x, y)) return { x, y };
  }
  return null;
});
console.log('tree near spawn:', JSON.stringify(tree));
if (!tree) fails.push('no tree found near spawn to chop');
else {
  // Stand one tile west of the tree, facing east (right).
  await page.evaluate(({ x, y }) => window.__hv.teleport(x - 1, y), tree);
  await sleep(300);
  await page.keyboard.press('ArrowRight');
  await sleep(300);
  const hpBefore = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  // Tap the left hand once: it selects (yellow), the wood stays,
  // AND it swings at once — one tap still chops like it used to.
  await page.click('#hand-left');
  await sleep(200);
  const afterSelect = await page.evaluate(() => ({
    sel: window.__hv.selectedHand(),
    hands: window.__hv.hands(),
    cls: document.getElementById('hand-left').classList.contains('selected'),
  }));
  console.log('after tapping the left hand:', JSON.stringify(afterSelect));
  if (afterSelect.sel !== 'left') fails.push('tapping the left hand should select it, but selectedHand is ' + afterSelect.sel);
  if (!afterSelect.hands.left || afterSelect.hands.left.id !== 'wood') fails.push('tapping a hand slot should NOT unequip the item, but the wood left the left hand');
  if (!afterSelect.cls) fails.push('the selected hand should highlight yellow (selected class), but it does not');
  const hpAfterFirstTap = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  console.log('tree HP before/after the first tap:', hpBefore, hpAfterFirstTap);
  if (hpAfterFirstTap >= hpBefore) fails.push('the first tap on a hand (wood) should select it AND swing at the tree in front, but its HP did not drop');
  // Tap the left hand again: it swings again — the tree loses HP.
  await page.click('#hand-left');
  await sleep(200);
  const hpAfter = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  console.log('tree HP after the second tap:', hpAfter);
  if (hpAfter >= hpAfterFirstTap) fails.push('tapping the selected hand (wood) should swing and chop the tree in front, but its HP did not drop');
}
// Tap to place: select the right hand (bed) and tap a grass tile
// one tile east of the player — the bed lands there.
await page.evaluate(() => window.__hv.teleport(32, 32));
await sleep(400);
await page.click('#hand-right');
await sleep(200);
const selBed = await page.evaluate(() => window.__hv.selectedHand());
console.log('selected hand for the bed:', selBed);
if (selBed !== 'right') fails.push('tapping the right hand (bed) should select it, but selectedHand is ' + selBed);
const eastGrass = await page.evaluate(() => {
  const p = window.__hv.tile();
  return { ok: !window.__hv.isTree(p.x + 1, p.y) && !window.__hv.isWater(p.x + 1, p.y) && window.__hv.canPlaceItemAt('bed', p.x + 1, p.y), x: p.x + 1, y: p.y };
});
console.log('tile east of the player takes a bed:', JSON.stringify(eastGrass));
if (!eastGrass.ok) fails.push('the tile east of the player cannot take a bed, cannot test tap-to-place');
else {
  // Tap the centre of the screen + one tile east (32px at zoom 1).
  await page.touchscreen.tap(195 + 32, 422);
  await sleep(300);
  const placed = await page.evaluate(({ x, y }) => window.__hv.isPlacedBed(x, y), eastGrass);
  console.log('bed placed on the tapped tile:', placed);
  if (!placed) fails.push('tapping a grass tile with a selected bed should place the bed there, but nothing was placed');
}

// (3) Paths fade slower the more they were walked on. Set a
// max-worn tile (50) and a faint one (1), then run 60 decay
// passes — under the old flat rule both would drop by 60 (the
// faint one gone, the max one at 0 too). Now the faint one is
// gone in a few passes while the max one is still well above 25.
await page.evaluate(() => {
  window.__hv.setWear(40, 40, 50);
  window.__hv.setWear(41, 40, 1);
});
await page.evaluate(() => { for (let i = 0; i < 60; i++) window.__hv.decayWear(); });
const wear = await page.evaluate(() => ({ heavy: window.__hv.wearAt(40, 40), faint: window.__hv.wearAt(41, 40) }));
console.log('wear after 60 decay passes (heavy 50, faint 1):', JSON.stringify(wear));
if (wear.heavy <= 25) fails.push(`a max-worn path (wear 50) should still be well above 25 after 60 decay passes, but it is ${wear.heavy}`);
if (wear.faint !== 0) fails.push(`a faint trail (wear 1) should be gone after 60 decay passes, but it is ${wear.faint}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv54-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ wear, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
