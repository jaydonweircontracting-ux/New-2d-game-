// hv73 — Options is a tab in the menu: the menu tab row has an
// Options tab, and opening it shows the Save Game button, the name
// field, the movement / minimap / readout toggles and the Dev Tools
// button — no separate options panel, no Options button at the
// bottom of the menu. Proves: (1) an Options tab button exists and
// the old #menu-options button and #options-panel are gone; (2)
// tapping the Options tab shows the options content (and hides the
// Bag content); (3) Save Game writes the save and shows "Saved";
// (4) the movement toggle flips Run/Walk; (5) Dev Tools opens from
// the Options tab and its Close returns to the menu.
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

// (1) The Options tab exists; the old separate panel and its button are gone.
const structure = await page.evaluate(() => ({
  optionsTab: !!document.querySelector('#menu-tabs button[data-tab="options"]'),
  tabCount: document.querySelectorAll('#menu-tabs button[data-tab]').length,
  oldOptionsButton: !!document.querySelector('#menu-options'),
  oldOptionsPanel: !!document.querySelector('#options-panel'),
  oldBackButton: !!document.querySelector('#opt-back'),
}));
console.log('structure:', JSON.stringify(structure));
if (!structure.optionsTab) fails.push('the menu tab row should have an Options tab');
if (structure.tabCount !== 8) fails.push(`the menu should have 8 tabs, got ${structure.tabCount}`);
if (structure.oldOptionsButton) fails.push('the old Options button at the bottom of the menu should be gone');
if (structure.oldOptionsPanel) fails.push('the old separate options panel should be gone');
if (structure.oldBackButton) fails.push('the old options Back button should be gone');

// (2) Open the menu, tap the Options tab: the options content shows.
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(400);
await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="options"]')?.click(); });
await sleep(300);
const onOptions = await page.evaluate(() => ({
  menuTab: window.__hv.menuTab(),
  optionsVisible: !document.querySelector('#menu-tab-content > div[data-content="options"]')?.hidden,
  bagHidden: document.querySelector('#menu-tab-content > div[data-content="bag"]')?.hidden,
  hasName: !!document.querySelector('#menu-tab-content #opt-name'),
  hasSave: !!document.querySelector('#menu-tab-content #opt-save'),
  hasSpeed: !!document.querySelector('#menu-tab-content #opt-speed'),
  hasMinimap: !!document.querySelector('#menu-tab-content #opt-minimap'),
  hasReadout: !!document.querySelector('#menu-tab-content #opt-readout'),
  hasDevtools: !!document.querySelector('#menu-tab-content #opt-devtools'),
}));
console.log('on options tab:', JSON.stringify(onOptions));
if (onOptions.menuTab !== 'options' || !onOptions.optionsVisible) fails.push('tapping the Options tab should show the options content');
if (!onOptions.bagHidden) fails.push('the Bag content should hide when the Options tab is open');
if (!onOptions.hasName || !onOptions.hasSave || !onOptions.hasSpeed || !onOptions.hasMinimap || !onOptions.hasReadout || !onOptions.hasDevtools) {
  fails.push('the Options tab should hold the name field, Save Game, movement, minimap, readout and Dev Tools');
}

// (3) Save Game writes the save and confirms it.
const saved = await page.evaluate(() => {
  document.querySelector('#opt-save')?.click();
  return new Promise((resolve) => setTimeout(() => {
    const status = document.querySelector('#save-status');
    const raw = localStorage.getItem('hollowvale-save-v1');
    resolve({ statusText: status?.textContent, statusVisible: !status?.hidden, hasSave: !!raw });
  }, 300));
});
console.log('save:', JSON.stringify(saved));
if (!saved.hasSave) fails.push('Save Game should write a save to storage');
if (!/Saved/.test(saved.statusText || '')) fails.push('Save Game should confirm it saved, got ' + JSON.stringify(saved.statusText));

// (4) The movement toggle flips Run/Walk.
const speed = await page.evaluate(() => {
  const before = window.__hv.runMode();
  document.querySelector('#opt-speed')?.click();
  const after = window.__hv.runMode();
  const label = document.querySelector('#opt-speed')?.textContent;
  document.querySelector('#opt-speed')?.click();
  return { before, after, label, back: window.__hv.runMode() };
});
console.log('speed toggle:', JSON.stringify(speed));
if (speed.before === speed.after) fails.push('the movement toggle should flip Run/Walk');
if (speed.back !== speed.before) fails.push('toggling twice should return to the original mode');

// (5) Dev Tools opens from the Options tab and closes back to the menu.
await page.evaluate(() => { document.querySelector('#opt-devtools')?.click(); });
await sleep(300);
const devtools = await page.evaluate(() => ({
  devtoolsVisible: !document.querySelector('#devtools-panel')?.hidden,
  menuHidden: document.querySelector('#menu-panel')?.hidden,
}));
console.log('devtools open:', JSON.stringify(devtools));
if (!devtools.devtoolsVisible || !devtools.menuHidden) fails.push('Dev Tools should open from the Options tab');
await page.evaluate(() => { document.querySelector('#devtools-close')?.click(); });
await sleep(300);
const backToMenu = await page.evaluate(() => ({
  menuVisible: !document.querySelector('#menu-panel')?.hidden,
  devtoolsHidden: document.querySelector('#devtools-panel')?.hidden,
  menuTab: window.__hv.menuTab(),
}));
console.log('devtools closed:', JSON.stringify(backToMenu));
if (!backToMenu.menuVisible || !backToMenu.devtoolsHidden) fails.push('closing Dev Tools should return to the menu');

// (6) Reopening the menu still defaults to the Bag tab.
await page.evaluate(() => { document.querySelector('#menu-resume')?.click(); });
await sleep(300);
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(400);
const reopened = await page.evaluate(() => ({
  menuTab: window.__hv.menuTab(),
  bagVisible: !document.querySelector('#menu-tab-content > div[data-content="bag"]')?.hidden,
}));
console.log('reopened menu:', JSON.stringify(reopened));
if (reopened.menuTab !== 'bag' || !reopened.bagVisible) fails.push('reopening the menu should default to the Bag tab');

if (errors.length) fails.push('page errors: ' + errors.slice(0, 3).join(' | '));
const result = fails.length ? 'PROBE FAIL: ' + fails.join(' | ') : 'PROBE PASS';
console.log(result);
writeFileSync(new URL('probe-hv73-probe-result.txt', import.meta.url).pathname, result + '\n');
await browser.close();
process.exit(fails.length ? 1 : 0);
