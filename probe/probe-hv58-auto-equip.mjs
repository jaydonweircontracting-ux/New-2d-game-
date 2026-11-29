// Hollowvale v66 probe — 390x844, ?testmode=1 (seed 0).
// Items you gain go into a hand automatically when one is free.
// Proves: (1) with both hands empty, chopping a tree until it
// falls puts the log in the left hand (not just the bag); (2) a
// second log stacks onto the hand already holding wood; (3) when
// both hands hold something else, the log goes into the bag
// instead; (4) 0 errors.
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

// Find two trees near spawn to fell.
const trees = await page.evaluate(() => {
  const found = [];
  for (let y = 20; y < 48 && found.length < 3; y++) for (let x = 20; x < 48 && found.length < 3; x++) {
    if (window.__hv.isTree(x, y)) found.push({ x, y });
  }
  return found;
});
if (trees.length < 3) fails.push('fewer than 3 trees near spawn (' + trees.length + '), cannot test all cases');
else {
  // Both hands empty, stand next to the first tree and fell it.
  await page.evaluate(() => {
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
  });
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), trees[0]);
  await sleep(300);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(({ x, y }) => window.__hv.chopAt(x, y), trees[0]);
    await sleep(150);
  }
  const hands1 = await page.evaluate(() => window.__hv.hands());
  const bagWood1 = await page.evaluate(() => window.__hv.bag().find((s) => s.id === 'wood')?.count ?? 0);
  console.log('after felling tree 1 (empty hands): hands=', JSON.stringify(hands1), 'wood in bag=', bagWood1);
  if (hands1.left?.id !== 'wood' || hands1.left.count !== 1) fails.push('(1) the log should appear in the left hand after felling a tree, got ' + JSON.stringify(hands1));
  if (bagWood1 !== 0) fails.push('(1) the log should go to the hand, not the bag, but the bag has ' + bagWood1 + ' wood');
  // (2) Fell a second tree — the log stacks onto the hand holding wood.
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), trees[1]);
  await sleep(300);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(({ x, y }) => window.__hv.chopAt(x, y), trees[1]);
    await sleep(150);
  }
  const hands2 = await page.evaluate(() => window.__hv.hands());
  console.log('after felling tree 2 (left hand holds wood): hands=', JSON.stringify(hands2));
  if (hands2.left?.id !== 'wood' || hands2.left.count !== 2) fails.push('(2) the second log should stack onto the hand holding wood (count 2), got ' + JSON.stringify(hands2));
  // (3) Both hands full with other items — the log goes to the bag.
  await page.evaluate(() => {
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
    window.__hv.giveItem('bed', 1);
    window.__hv.giveItem('plank', 4);
    window.__hv.equipHand('left', 'bed');
    window.__hv.equipHand('right', 'plank');
  });
  const hands3 = await page.evaluate(() => window.__hv.hands());
  console.log('hands filled for case 3:', JSON.stringify(hands3));
  await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), trees[2]);
  await sleep(300);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(({ x, y }) => window.__hv.chopAt(x, y), trees[2]);
    await sleep(150);
  }
  const hands4 = await page.evaluate(() => window.__hv.hands());
  const bagWood3 = await page.evaluate(() => window.__hv.bag().find((s) => s.id === 'wood')?.count ?? 0);
  console.log('after felling tree 3 (both hands full): hands=', JSON.stringify(hands4), 'wood in bag=', bagWood3);
  if (hands4.left?.id === 'wood' || hands4.right?.id === 'wood') fails.push('(3) with both hands holding other items, the log should not go into a hand, got ' + JSON.stringify(hands4));
  if (bagWood3 < 1) fails.push('(3) with both hands full, the log should go into the bag, but the bag has ' + bagWood3 + ' wood');
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv58-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
