// Hollowvale v70 probe — 390x844, ?testmode=1 (seed 0).
// The menu opens on the Bag tab by default.
// Proves: (1) after visiting another tab (Crafting) and closing
// the menu, reopening it shows the Bag tab (the grid) by default;
// (2) the Bag tab button is the active one; (3) 0 errors.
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

// (0) The grid shows even with an empty bag — 20 empty slots,
// not just "Your bag is empty" text.
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(400);
const emptyGrid = await page.evaluate(() => {
  const grid = document.querySelector('.bag-grid');
  if (!grid) return null;
  return { totalSlots: grid.querySelectorAll('.bag-slot').length, emptySlots: grid.querySelectorAll('.bag-slot.empty').length };
});
console.log('empty bag grid:', JSON.stringify(emptyGrid));
if (!emptyGrid) fails.push('the bag grid should render even when the bag is empty');
else if (emptyGrid.totalSlots !== 20 || emptyGrid.emptySlots !== 20) fails.push('an empty bag should show 20 empty grid slots, got ' + JSON.stringify(emptyGrid));
await page.evaluate(() => { document.querySelector('#menu-resume')?.click(); });
await sleep(300);

await page.evaluate(() => { window.__hv.giveItem('wood', 5); });
// Open the menu, switch to the Crafting tab, then close it.
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(400);
await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="crafting"]')?.click(); });
await sleep(300);
const onCrafting = await page.evaluate(() => ({
  menuTab: window.__hv.menuTab(),
  craftingVisible: !document.querySelector('#menu-tab-content > div[data-content="crafting"]')?.hidden,
}));
console.log('on crafting tab:', JSON.stringify(onCrafting));
if (onCrafting.menuTab !== 'crafting' || !onCrafting.craftingVisible) fails.push('the menu should switch to the Crafting tab when tapped');
await page.evaluate(() => { document.querySelector('#menu-resume')?.click(); });
await sleep(300);
// Reopen the menu: it should be back on the Bag tab by default.
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(400);
const onReopen = await page.evaluate(() => ({
  menuTab: window.__hv.menuTab(),
  bagVisible: !document.querySelector('#menu-tab-content > div[data-content="bag"]')?.hidden,
  gridVisible: !!document.querySelector('.bag-grid'),
  bagButtonActive: !!document.querySelector('#menu-tabs button[data-tab="bag"].active'),
  craftingHidden: !!document.querySelector('#menu-tab-content > div[data-content="crafting"]')?.hidden,
}));
console.log('after reopening:', JSON.stringify(onReopen));
if (onReopen.menuTab !== 'bag') fails.push('reopening the menu should default to the Bag tab, got ' + onReopen.menuTab);
if (!onReopen.bagVisible || !onReopen.gridVisible) fails.push('the bag grid should be visible when the menu reopens');
if (!onReopen.bagButtonActive) fails.push('the Bag tab button should be the active one on reopen');
if (!onReopen.craftingHidden) fails.push('the Crafting tab should be hidden on reopen');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv62-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
