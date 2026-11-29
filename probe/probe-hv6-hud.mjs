// Hollowvale v6 probe — 390x844.
// Health bar + XP bar + name + level, top-left.
// Proves: (1) HUD shows Adventurer, Lv 1, HP 100/100 (full bar), XP
// 0/100 (empty bar); (2) moving grants NO XP and costs NO HP (honesty:
// walking/clicking never grants XP); (3) renaming in Options updates
// the HUD; (4) gainXp fills the bar and levels up (50 -> 50/100, +60
// -> Lv 2, 10/200); (5) damage/heal move the HP bar; (6) 0 errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#hud'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const hud = () => page.evaluate(() => ({
  name: document.querySelector('#hud-name-text').textContent,
  level: document.querySelector('#hud-level').textContent,
  hpText: document.querySelector('#hp-text').textContent,
  hpFill: document.querySelector('#hp-fill').style.width,
  xpText: document.querySelector('#xp-text').textContent,
  xpFill: document.querySelector('#xp-fill').style.width,
  state: { name: window.__hv.name(), hp: window.__hv.hp(), xp: window.__hv.xp(), level: window.__hv.level() },
}));

const fails = [];
// --- (1) Initial HUD ---
const h0 = await hud();
console.log('initial HUD:', JSON.stringify(h0));
if (h0.name !== 'Adventurer') fails.push(`name not Adventurer: ${h0.name}`);
if (h0.level !== 'Lv 1') fails.push(`level not Lv 1: ${h0.level}`);
if (h0.hpText !== '100/100' || h0.hpFill !== '100%') fails.push(`HP bar wrong: ${h0.hpText} / ${h0.hpFill}`);
if (h0.xpText !== '0/100 XP' || h0.xpFill !== '0%') fails.push(`XP bar wrong: ${h0.xpText} / ${h0.xpFill}`);

// --- (2) Moving grants no XP and costs no HP ---
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const hMove = await hud();
console.log('after run 1300ms:', JSON.stringify(hMove.state));
if (hMove.state.xp !== 0 || hMove.state.level !== 1) fails.push(`movement granted XP: ${JSON.stringify(hMove.state)}`);
if (hMove.state.hp !== 100) fails.push(`movement cost HP: ${hMove.state.hp}`);

// --- (3) Rename in Options updates the HUD ---
// (Gear button removed in v8; Options is reached via the HUD tap -> menu.)
await page.click('#hud');
await page.click('#menu-options');
await page.fill('#opt-name', 'Jaydon');
await page.waitForTimeout(200);
const hName = await hud();
console.log('after rename:', JSON.stringify(hName.name), '| state:', hName.state.name);
if (hName.name !== 'Jaydon' || hName.state.name !== 'Jaydon') fails.push(`rename did not reach HUD: ${hName.name} / ${hName.state.name}`);
await page.click('#opt-back');
await page.click('#menu-resume');

// --- (4) gainXp fills the bar and levels up ---
await page.evaluate(() => window.__hv.gainXp(50));
const hXp50 = await hud();
console.log('after +50 XP:', JSON.stringify(hXp50));
if (hXp50.xpText !== '50/100 XP' || hXp50.xpFill !== '50%') fails.push(`+50 XP bar wrong: ${hXp50.xpText} / ${hXp50.xpFill}`);
await page.evaluate(() => window.__hv.gainXp(60));
const hLv2 = await hud();
console.log('after +60 more XP:', JSON.stringify(hLv2));
if (hLv2.level !== 'Lv 2' || hLv2.xpText !== '10/200 XP') fails.push(`level-up wrong: ${hLv2.level} / ${hLv2.xpText}`);

// --- (5) damage/heal move the HP bar ---
await page.evaluate(() => window.__hv.damage(25));
const hDmg = await hud();
console.log('after damage 25:', JSON.stringify(hDmg));
if (hDmg.hpText !== '75/100' || hDmg.hpFill !== '75%') fails.push(`damage bar wrong: ${hDmg.hpText} / ${hDmg.hpFill}`);
await page.evaluate(() => window.__hv.heal(10));
const hHeal = await hud();
if (hHeal.hpText !== '85/100' || hHeal.hpFill !== '85%') fails.push(`heal bar wrong: ${hHeal.hpText} / ${hHeal.hpFill}`);
await page.screenshot({ path: OUT + 'hv6-hud.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv6-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ h0, hMove, hName, hXp50, hLv2, hDmg, hHeal, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
