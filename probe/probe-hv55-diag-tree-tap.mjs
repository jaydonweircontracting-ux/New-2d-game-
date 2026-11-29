// Diagnostic: why can't the user hit trees after v61?
// Tests the REAL phone path — a touchscreen tap on the hand slot
// (not a synthetic page.click) — and a canvas tap on a tree.
// (1) Tap the hand once with wood: does it select (yellow)?
// (2) Tap it again: does the tree lose HP?
// (3) Tap a tree on the canvas: does it chop?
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

// Where is the left hand slot on screen?
const handBox = await page.evaluate(() => {
  const el = document.getElementById('hand-left');
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
});
console.log('left hand slot centre (CSS px):', JSON.stringify(handBox));

// Give wood, put it in the left hand.
await page.evaluate(() => {
  window.__hv.giveItem('wood', 5);
  window.__hv.equipHand('left', 'wood');
});
// Find a tree, stand next to it facing it.
const tree = await page.evaluate(() => {
  for (let r = 1; r <= 12; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const x = 32 + dx, y = 32 + dy;
    if (window.__hv.isTree(x, y)) return { x, y };
  }
  return null;
});
await page.evaluate(({ x, y }) => window.__hv.teleport(x - 1, y), tree);
await sleep(300);
await page.keyboard.press('ArrowRight');
await sleep(300);
const hp0 = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
console.log('tree HP before:', hp0);

// (1) Touchscreen tap on the hand slot (the real phone path).
await page.touchscreen.tap(handBox.x, handBox.y);
await sleep(300);
const afterTap1 = await page.evaluate(() => ({
  sel: window.__hv.selectedHand(),
  hands: window.__hv.hands(),
  cls: document.getElementById('hand-left').classList.contains('selected'),
}));
console.log('after 1st touchscreen tap on the hand:', JSON.stringify(afterTap1));
if (afterTap1.sel !== 'left') fails.push('a real touchscreen tap on the hand slot did NOT select it (selectedHand is ' + afterTap1.sel + ')');
if (!afterTap1.hands.left) fails.push('the wood left the hand after one tap');
// (2) Second touchscreen tap: should swing and chop.
await page.touchscreen.tap(handBox.x, handBox.y);
await sleep(300);
const hp1 = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
console.log('tree HP after 2nd tap:', hp1);
if (hp1 >= hp0) fails.push('the second tap on the selected hand did NOT chop the tree (HP ' + hp0 + ' -> ' + hp1 + ')');
// (3) Canvas tap on a tree: stand next to another tree and tap it.
const tree2 = await page.evaluate(() => {
  for (let r = 1; r <= 12; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
    const x = 32 + dx, y = 32 + dy;
    if (window.__hv.isTree(x, y) && !(x === 32 && y === 32)) return { x, y };
  }
  return null;
});
const hp2before = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree2);
await page.evaluate(({ x, y }) => window.__hv.teleport(x - 1, y), tree2);
await sleep(400);
// The tree is one tile east of the player: screen centre + 32px.
await page.touchscreen.tap(195 + 32, 422);
await sleep(300);
const hp2after = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree2);
console.log('canvas tap on a tree: HP', hp2before, '->', hp2after);
if (hp2after >= hp2before) fails.push('tapping a tree on the canvas did NOT chop it (HP ' + hp2before + ' -> ' + hp2after + ')');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv55-diag-tree-tap.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
