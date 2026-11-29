// Hollowvale v8 probe — 390x844.
// Options button removed from the main screen; Options lives in the menu.
// Proves: (1) no gear button in the top-right controls; (2) the menu
// button is still there; (3) menu opens, its Options button opens the
// options panel, and a toggle still works; (4) 0 page errors.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/';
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

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#menubtns'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];
const buttons = await page.evaluate(() => ({
  gear: document.querySelector('#menubtns button[data-panel="options"]'),
  menu: document.querySelector('#menubtns button[data-panel="menu"]'),
  count: document.querySelectorAll('#menubtns button').length,
}));
console.log('menubtns:', JSON.stringify({ gear: !!buttons.gear, menu: !!buttons.menu, count: buttons.count }));
if (buttons.gear) fails.push('gear options button still on the main screen');
if (!buttons.menu) fails.push('menu button missing');
if (buttons.count !== 1) fails.push(`expected 1 button in menubtns, found ${buttons.count}`);

await page.click('#menubtns button[data-panel="menu"]');
const menuOpen = await page.evaluate(() => ({
  overlay: !document.querySelector('#overlay').hidden,
  menu: !document.querySelector('#menu-panel').hidden,
}));
if (!menuOpen.overlay || !menuOpen.menu) fails.push(`menu did not open: ${JSON.stringify(menuOpen)}`);
await page.click('#menu-options');
const optOpen = await page.evaluate(() => ({
  overlay: !document.querySelector('#overlay').hidden,
  options: !document.querySelector('#options-panel').hidden,
}));
console.log('menu -> options:', JSON.stringify(optOpen));
if (!optOpen.overlay || !optOpen.options) fails.push(`options did not open from menu: ${JSON.stringify(optOpen)}`);
const speedBefore = await page.evaluate(() => window.__hv.speed());
await page.click('#opt-speed');
const speedAfter = await page.evaluate(() => window.__hv.speed());
console.log('speed toggle from menu options:', speedBefore, '->', speedAfter);
if (speedBefore !== 2 || speedAfter !== 1) fails.push(`speed toggle broken: ${speedBefore} -> ${speedAfter}`);
await page.screenshot({ path: OUT + 'hv8-no-gear.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv8-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ buttons, menuOpen, optOpen, speedBefore, speedAfter, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
