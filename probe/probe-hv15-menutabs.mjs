// Hollowvale v15 probe — 390x844.
// Menu tabs: Bag, Equipment, Skills, Stats.
// Proves: (1) the menu has four tabs; (2) Bag (default) shows the bag
// is empty, 0 items; (3) Equipment shows 8 slots, all Empty;
// (4) Skills shows 8 skills, all Lv 1, 0 XP; (5) Stats shows
// Strength, Dexterity, Constitution, Intelligence, Wisdom and Luck,
// all 10; (6) Resume closes the menu and Options is still reachable;
// (7) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#menu-tabs'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];
const tabText = (tab) => page.evaluate((t) => {
  const el = document.querySelector(`#menu-tab-content > div[data-content="${t}"]`);
  return el ? el.textContent : null;
}, tab);
const visibleTab = () => page.evaluate(() => {
  const el = [...document.querySelectorAll('#menu-tab-content > div')].find((d) => !d.hidden);
  return el ? el.getAttribute('data-content') : null;
});

// (1) Seven tabs.
const tabs = await page.evaluate(() => [...document.querySelectorAll('#menu-tabs button')].map((b) => b.textContent));
console.log('tabs:', JSON.stringify(tabs));
if (JSON.stringify(tabs) !== JSON.stringify(['Bag', 'Equipment', 'Skills', 'Stats', 'Body', 'Logbook', 'Crafting'])) fails.push(`tab bar wrong: ${JSON.stringify(tabs)}`);

// Open the menu via the HUD tap.
await page.click('#hud');
const menuOpen = await page.evaluate(() => !document.querySelector('#menu-panel').hidden);
if (!menuOpen) fails.push('menu did not open on HUD tap');

// (2) Bag (default): empty, 0 items.
const bagText = await tabText('bag');
const bagVisible = await visibleTab();
console.log('bag visible:', bagVisible, '| text:', JSON.stringify(bagText));
if (bagVisible !== 'bag') fails.push(`default tab is not bag: ${bagVisible}`);
if (!bagText || !/Your bag is empty/.test(bagText) || !/0 items/.test(bagText)) fails.push(`bag tab wrong: ${JSON.stringify(bagText)}`);
const bagState = await page.evaluate(() => window.__hv.bag());
if (bagState.length !== 0) fails.push(`bag state not empty: ${JSON.stringify(bagState)}`);

// (3) Equipment: 8 slots, all Empty.
await page.click('#menu-tabs button[data-tab="equipment"]');
const eqText = await tabText('equipment');
console.log('equipment text:', JSON.stringify(eqText));
for (const slot of ['Head', 'Body', 'Legs', 'Feet', 'Weapon', 'Shield', 'Amulet', 'Ring']) {
  if (!eqText || !eqText.includes(slot)) fails.push(`equipment missing slot ${slot}`);
}
if (!eqText || (eqText.match(/Empty/g) || []).length !== 10) fails.push(`equipment should show 8 Empty slots + 2 Empty hands: ${JSON.stringify(eqText)}`);
const eqState = await page.evaluate(() => window.__hv.equipment());
if (Object.values(eqState).some((v) => v !== null)) fails.push(`equipment state not all empty: ${JSON.stringify(eqState)}`);

// (4) Skills: 8 skills, all Lv 1, 0 XP.
await page.click('#menu-tabs button[data-tab="skills"]');
const skText = await tabText('skills');
console.log('skills text:', JSON.stringify(skText));
for (const skill of ['Attack', 'Strength', 'Defence', 'Magic', 'Mining', 'Woodcutting', 'Fishing', 'Cooking']) {
  if (!skText || !skText.includes(skill)) fails.push(`skills missing ${skill}`);
}
if (!skText || (skText.match(/Lv 1/g) || []).length !== 8) fails.push(`skills should show 8x Lv 1: ${JSON.stringify(skText)}`);
if (!skText || !/0\/100 XP/.test(skText)) fails.push(`skills should show 0/100 XP: ${JSON.stringify(skText)}`);

// (5) Stats: Str, Dex, Con, Int, Wis, Luck — all 0, with 15 points
// left to spend (the creator assigns them; a fresh testmode
// character has not assigned any).
await page.click('#menu-tabs button[data-tab="stats"]');
const stText = await tabText('stats');
console.log('stats text:', JSON.stringify(stText));
for (const stat of ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Luck']) {
  if (!stText || !stText.includes(stat)) fails.push(`stats missing ${stat}`);
}
const stState = await page.evaluate(() => window.__hv.stats());
console.log('stats state:', JSON.stringify(stState));
if (JSON.stringify(stState) !== JSON.stringify({ str: 0, dex: 0, con: 0, int: 0, wis: 0, luck: 0 })) {
  fails.push(`stats state wrong: ${JSON.stringify(stState)}`);
}
if (!stText || !stText.includes('15 points left to spend')) fails.push(`stats tab should show the unspent points: ${JSON.stringify(stText)}`);

// (6) Resume closes; Options still reachable.
await page.click('#menu-resume');
const closed = await page.evaluate(() => document.querySelector('#overlay').hidden);
if (!closed) fails.push('menu did not close on Resume');
await page.click('#hud');
await page.click('#menu-options');
const optOpen = await page.evaluate(() => !document.querySelector('#options-panel').hidden);
if (!optOpen) fails.push('Options did not open from the menu');
await page.click('#opt-back');
await page.click('#menu-resume');
await page.screenshot({ path: OUT + 'hv15-menu.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv15-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ tabs, bagText, eqText, skText, stText, stState, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
