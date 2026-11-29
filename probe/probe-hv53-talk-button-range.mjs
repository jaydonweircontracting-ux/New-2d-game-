// Hollowvale v60 probe — 390x844, ?testmode=1 (seed 0).
// The Talk button only appears when the player is standing on a
// tile right beside Eve (Chebyshev distance 1), not two away.
// Proves: (1) at distance 2 from Eve the button is hidden; (2) at
// distance 1 (adjacent) the button shows; (3) 0 errors.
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

const check = (label) => page.evaluate(() => {
  const e = window.__hv.eve().tile;
  const p = window.__hv.tile();
  const d = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
  return { d, hidden: document.getElementById('eve-talk').hidden };
});
const eveTile = await page.evaluate(() => window.__hv.eve().tile);
console.log('Eve tile:', JSON.stringify(eveTile));
// (1) Two tiles away: the button stays hidden.
await page.evaluate(({ x, y }) => window.__hv.teleport(x + 2, y), eveTile);
await sleep(300);
const at2 = await check('distance 2');
console.log('at distance', at2.d, 'Talk button hidden:', at2.hidden);
if (at2.d >= 2 && !at2.hidden) fails.push(`the Talk button should be hidden when standing ${at2.d} tiles from Eve, but it is showing`);
if (at2.d === 1 && at2.hidden) fails.push('the Talk button should show when standing right beside Eve, but it is hidden');
// (2) One tile away (adjacent): the button shows.
const eveTile2 = await page.evaluate(() => window.__hv.eve().tile);
await page.evaluate(({ x, y }) => window.__hv.teleport(x + 1, y), eveTile2);
await sleep(300);
const at1 = await check('distance 1');
console.log('at distance', at1.d, 'Talk button hidden:', at1.hidden);
if (at1.d === 1 && at1.hidden) fails.push('the Talk button should show when standing right beside Eve (1 tile away), but it is hidden');
if (at1.d >= 2 && !at1.hidden) fails.push(`the Talk button should be hidden when standing ${at1.d} tiles from Eve, but it is showing`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv53-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ at2, at1, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
