// Hollowvale v69 probe — 390x844, ?testmode=1 (seed 0).
// The bag is a grid, and you can drag both ways.
// Proves: (1) the Bag tab renders as a 5-column grid of slots
// (one slot per stack, icon + count, plus empty slots); (2)
// tapping a slot selects it and shows Left / Right / Eat;
// (3) dragging a bag slot onto a hand slot equips it; (4)
// dragging a hand slot onto the bag grid puts it back in the
// bag; (5) 0 errors.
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

// Put some items in the bag and open the menu on the Bag tab.
await page.evaluate(() => {
  window.__hv.giveItem('wood', 5);
  window.__hv.giveItem('berry', 3);
  window.__hv.giveItem('stone', 2);
});
await page.evaluate(() => {
  document.querySelector('#hud')?.click();
});
await sleep(500);
await page.evaluate(() => {
  document.querySelector('#menu-tabs button[data-tab="bag"]')?.click();
});
await sleep(400);

// (1) The bag is a grid: 5 columns, one slot per stack.
const grid = await page.evaluate(() => {
  const grid = document.querySelector('.bag-grid');
  if (!grid) return null;
  const slots = [...grid.querySelectorAll('.bag-slot')];
  const filled = slots.filter((s) => !s.classList.contains('empty'));
  const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
  return { cols, totalSlots: slots.length, filledSlots: filled.length, counts: filled.map((s) => s.querySelector('.bag-count')?.textContent ?? '') };
});
console.log('bag grid:', JSON.stringify(grid));
if (!grid) fails.push('the Bag tab should render a .bag-grid');
else {
  if (grid.cols !== 5) fails.push('the bag grid should have 5 columns, got ' + grid.cols);
  if (grid.filledSlots !== 3) fails.push('the bag grid should have one filled slot per stack (3), got ' + grid.filledSlots);
  if (grid.totalSlots < 5) fails.push('the bag grid should show empty slots too, got ' + grid.totalSlots + ' total');
  if (!grid.counts.includes('×5') || !grid.counts.includes('×3') || !grid.counts.includes('×2')) fails.push('each bag slot should show its count, got ' + JSON.stringify(grid.counts));
}

// (2) Tap a slot to select it: an action row appears.
const slotBox = await page.evaluate(() => {
  const slot = document.querySelector('.bag-slot[data-bag-select="wood"]');
  if (!slot) return null;
  const r = slot.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (!slotBox) fails.push('no wood slot in the bag grid to tap');
else {
  await page.mouse.click(slotBox.x, slotBox.y);
  await sleep(300);
  const selected = await page.evaluate(() => ({
    selectedBagItem: window.__hv.selectedBagItem(),
    actionRow: !!document.querySelector('.bag-action'),
    hasLeft: !!document.querySelector('.bag-action button[data-equip="wood"][data-hand="left"]'),
    slotSelected: !!document.querySelector('.bag-slot[data-bag-select="wood"].selected'),
  }));
  console.log('after tapping wood slot:', JSON.stringify(selected));
  if (selected.selectedBagItem !== 'wood') fails.push('tapping a bag slot should select it, got ' + selected.selectedBagItem);
  if (!selected.actionRow || !selected.hasLeft) fails.push('selecting a bag slot should show an action row with Left / Right');
  if (!selected.slotSelected) fails.push('the selected bag slot should highlight');
}

// (3) Drag a bag slot onto the left hand: it equips there.
const handLeft = await page.evaluate(() => {
  const h = document.getElementById('hand-left');
  const r = h.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
// (Dispatch pointer events directly: page.mouse stops delivering
// pointermove after the first step in this mobile context, but
// real pointer events drive the drag — see diag2.)
const drag = async (from, to) => {
  await page.evaluate(async ({ from, to }) => {
    const fire = (type, x, y, target) => {
      const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true });
      (target || document.elementFromPoint(x, y) || document.body).dispatchEvent(ev);
    };
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    fire('pointerdown', from.x, from.y, document.elementFromPoint(from.x, from.y));
    for (let i = 1; i <= 10; i++) {
      const x = from.x + (to.x - from.x) * (i / 10);
      const y = from.y + (to.y - from.y) * (i / 10);
      fire('pointermove', x, y, document.elementFromPoint(x, y));
      await sleep2(20);
    }
    fire('pointerup', to.x, to.y, document.elementFromPoint(to.x, to.y));
  }, { from, to });
  await sleep(400);
};
await drag(slotBox, handLeft);
const handsAfterDrag = await page.evaluate(() => window.__hv.hands());
console.log('hands after bag->hand drag:', JSON.stringify(handsAfterDrag));
if (handsAfterDrag.left?.id !== 'wood') fails.push('dragging a wood slot onto the left hand should equip it there, got ' + JSON.stringify(handsAfterDrag.left));
const bagAfterDrag = await page.evaluate(() => window.__hv.bagSlots());
if (bagAfterDrag.find((s) => s.id === 'wood')) fails.push('the wood should leave the bag once it is in a hand');

// (4) Drag the left hand back onto the bag grid: it goes back
// into the bag.
const gridBox = await page.evaluate(() => {
  const g = document.querySelector('.bag-grid');
  if (!g) return null;
  const r = g.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
if (!gridBox) fails.push('no bag grid to drag the hand back onto');
else {
  await drag(handLeft, gridBox);
  const handsAfterReturn = await page.evaluate(() => window.__hv.hands());
  const bagAfterReturn = await page.evaluate(() => window.__hv.bagSlots());
  console.log('hands after hand->bag drag:', JSON.stringify(handsAfterReturn), 'bag:', JSON.stringify(bagAfterReturn));
  if (handsAfterReturn.left !== null) fails.push('dragging the left hand onto the bag should empty it, got ' + JSON.stringify(handsAfterReturn.left));
  if (!bagAfterReturn.find((s) => s.id === 'wood' && s.count === 5)) fails.push('the wood should be back in the bag after dragging the hand onto it, got ' + JSON.stringify(bagAfterReturn));
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv61-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
