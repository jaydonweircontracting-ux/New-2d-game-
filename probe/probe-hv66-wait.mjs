// Hollowvale v75 probe — 390x844, ?testmode=1 (seed 0).
// Wait (fast-forward time) in the Bag tab.
// Proves: (1) the Bag tab shows a Wait row with 1 hour / 6 hours
// / Until morning buttons; (2) waiting 1 hour advances the clock
// exactly 60 minutes and the player does not move; (3) waiting
// until morning lands at 06:00 the next day; (4) the world keeps
// living while you wait — Eve moves and hunger drains; (5) the
// Wait buttons work by tapping them in the menu; (6) 0 errors.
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

// (1) The Bag tab shows the Wait row.
const bagWait = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  document.querySelector('#hud').click();
  await sleep2(400);
  const btns = [...document.querySelectorAll('button[data-wait]')].map((b) => ({ w: b.dataset.wait, text: b.textContent }));
  return btns;
});
console.log('wait buttons:', JSON.stringify(bagWait));
if (bagWait.length !== 3) fails.push('the Bag tab should show 3 Wait buttons, got ' + JSON.stringify(bagWait));
const has1h = bagWait.some((b) => b.w === '60');
const has6h = bagWait.some((b) => b.w === '360');
const hasMorning = bagWait.some((b) => b.w === 'morning');
if (!has1h || !has6h || !hasMorning) fails.push('the Wait buttons should be 1 hour, 6 hours and Until morning, got ' + JSON.stringify(bagWait));

// (2) Waiting 1 hour advances the clock exactly 60 minutes and
// the player does not move.
const wait1h = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setGameMinutes(360); // Day 1, 06:00
  const tile0 = window.__hv.tile();
  const mins0 = window.__hv.gameMinutes();
  const waited = window.__hv.wait(60);
  const mins1 = window.__hv.gameMinutes();
  const tile1 = window.__hv.tile();
  return { waited, mins0, mins1, tile0, tile1 };
});
console.log('wait 1h:', JSON.stringify(wait1h));
if (wait1h.waited !== 60 || wait1h.mins1 - wait1h.mins0 !== 60) fails.push('waiting 1 hour should advance the clock exactly 60 minutes, got ' + JSON.stringify(wait1h));
if (wait1h.tile0.x !== wait1h.tile1.x || wait1h.tile0.y !== wait1h.tile1.y) fails.push('waiting should not move the player, got ' + JSON.stringify(wait1h.tile0) + ' -> ' + JSON.stringify(wait1h.tile1));

// (3) Waiting until morning lands at 06:00 the next day.
const morning = await page.evaluate(() => {
  window.__hv.setGameMinutes(22 * 60); // 22:00 Day 1
  const day0 = window.__hv.day();
  const waited = window.__hv.wait('morning');
  return { waited, day: window.__hv.day(), time: window.__hv.timeString(), day0 };
});
console.log('wait until morning:', JSON.stringify(morning));
if (morning.time !== '06:00') fails.push('waiting until morning should land at 06:00, got ' + morning.time);
if (morning.day !== morning.day0 + 1) fails.push('waiting until morning from 22:00 should be the next day, got Day ' + morning.day + ' (was ' + morning.day0 + ')');
if (morning.waited !== 8 * 60) fails.push('waiting from 22:00 to 06:00 should be 480 minutes, got ' + morning.waited);

// (4) The world keeps living while you wait — Eve moves and
// hunger drains.
const alive = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setGameMinutes(360);
  window.__hv.setHunger(100);
  const eve0 = window.__hv.eve().tile;
  // Watch Eve for a few seconds of real time first (she wanders
  // slowly), then wait 6 hours and see where she is.
  await sleep2(3000);
  const eveMid = window.__hv.eve().tile;
  window.__hv.wait(360);
  const eve1 = window.__hv.eve().tile;
  const hunger1 = window.__hv.hunger();
  return { eve0, eveMid, eve1, hunger1 };
});
console.log('world alive:', JSON.stringify(alive));
const eveMoved = alive.eve0.x !== alive.eve1.x || alive.eve0.y !== alive.eve1.y;
if (!eveMoved) fails.push('Eve should have moved during a 6-hour wait, got ' + JSON.stringify(alive.eve0) + ' -> ' + JSON.stringify(alive.eve1));
if (alive.hunger1 >= 100) fails.push('hunger should drain during a 6-hour wait, got ' + alive.hunger1);

// (5) The Wait buttons work by tapping them in the menu. Pause
// time first so no real-time tick fires during the tap and skews
// the count.
const tapWait = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setTimeScale(0); // Pause
  window.__hv.setGameMinutes(360);
  const mins0 = window.__hv.gameMinutes();
  const btn = document.querySelector('button[data-wait="60"]');
  if (!btn) return { error: 'no 1-hour button' };
  btn.click();
  await sleep2(300);
  const mins1 = window.__hv.gameMinutes();
  window.__hv.setTimeScale(1);
  return { mins0, mins1 };
});
console.log('tap wait:', JSON.stringify(tapWait));
if (tapWait.error) fails.push(tapWait.error);
if (tapWait.mins1 - tapWait.mins0 !== 60) fails.push('tapping "1 hour" in the Bag tab should advance the clock 60 minutes, got ' + JSON.stringify(tapWait));

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv66-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
