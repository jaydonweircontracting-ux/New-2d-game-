// Hollowvale v65 probe — 390x844, ?testmode=1 (seed 0).
// Reproduces the user's screenshot: the player stands facing a
// tree with EMPTY hands and presses L / R. Proves: (1) with both
// hands empty, tapping L chops the tree in front (HP 3 -> 2);
// (2) tapping R chops it again (HP 2 -> 1); (3) the facing is the
// tree's direction; (4) 0 errors.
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

// Find a tree near spawn, and stand one tile south of it facing up.
const tree = await page.evaluate(() => {
  for (let y = 28; y < 40; y++) for (let x = 28; x < 40; x++) {
    if (window.__hv.isTree(x, y)) return { x, y };
  }
  return null;
});
if (!tree) fails.push('no tree found near spawn to test against');
else {
  console.log('tree at:', JSON.stringify(tree));
  // Make sure both hands are empty, then stand south of the tree.
  await page.evaluate(() => {
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
  });
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), tree);
  await sleep(400);
  // Face the tree (press up; the step is blocked by the tree but
  // the facing should point at it).
  await page.keyboard.press('ArrowUp');
  await sleep(400);
  const facing = await page.evaluate(() => window.__hv.facing());
  const hands = await page.evaluate(() => window.__hv.hands());
  console.log('facing:', JSON.stringify(facing), 'hands:', JSON.stringify(hands));
  if (facing.x !== 0 || facing.y !== -1) fails.push('the player should be facing up at the tree, but facing is ' + JSON.stringify(facing));
  if (hands.left || hands.right) fails.push('both hands should be empty for this test, got ' + JSON.stringify(hands));
  const hp0 = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  console.log('tree HP before:', hp0);
  if (hp0 !== 3) fails.push('the tree should start at 3 HP, got ' + hp0);
  // (1) Tap L with empty hands.
  await page.touchscreen.tap(233, 799);
  await sleep(300);
  const hp1 = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  console.log('tree HP after tapping L (empty hands):', hp1);
  if (hp1 !== hp0 - 1) fails.push('tapping L with empty hands should chop the tree in front (HP ' + hp0 + ' -> ' + (hp0 - 1) + '), but it is ' + hp1);
  // (2) Tap R with empty hands.
  await page.touchscreen.tap(320, 799);
  await sleep(300);
  const hp2 = await page.evaluate(({ x, y }) => window.__hv.treeHpAt(x, y), tree);
  console.log('tree HP after tapping R (empty hands):', hp2);
  if (hp2 !== hp1 - 1) fails.push('tapping R with empty hands should chop the tree again (HP ' + hp1 + ' -> ' + (hp1 - 1) + '), but it is ' + hp2);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv57-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
