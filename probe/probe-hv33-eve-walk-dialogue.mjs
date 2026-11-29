// Hollowvale v34 probe — 390x844, ?testmode=1 (seed 0).
// Eve stays where she is, and her dialogue shows your favor with
// her in the corner.
// Proves: (1) Eve does NOT follow you — teleport far away and wait,
// and she is still at her spawn tile; (2) tapping Eve opens her
// dialogue, and the favor badge sits in the top-right corner of
// the panel (its right edge near the panel's right edge, on the
// name's line) reading "♥ 6/10" after the talk, with the favor
// bar matching; (3) 0 errors.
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

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];

// (1) Eve stays put: teleport far away and wait.
const eveStart = await page.evaluate(() => window.__hv.eve().tile);
await page.evaluate(() => window.__hv.teleport(80, 32));
await page.waitForTimeout(5000);
const eveAfter = await page.evaluate(() => window.__hv.eve().tile);
console.log('eve start:', JSON.stringify(eveStart), 'after 5s far away:', JSON.stringify(eveAfter));
if (eveAfter.x !== eveStart.x || eveAfter.y !== eveStart.y) {
  fails.push(`Eve should stay where she is, but she moved from ${JSON.stringify(eveStart)} to ${JSON.stringify(eveAfter)}`);
}

// (2) Talk to Eve: the dialogue opens and the favor badge is in the
// top-right corner of the panel reading "♥ 6/10".
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const eveTile = await page.evaluate(() => window.__hv.eve().tile);
const pos = await page.evaluate(([x, y]) => {
  const p = window.__hv.pixel();
  return {
    x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
}, [eveTile.x, eveTile.y]);
await page.touchscreen.tap(pos.x, pos.y);
await page.waitForTimeout(400);
const panel = await page.evaluate(() => {
  const p = document.querySelector('#eve-panel');
  const badge = document.querySelector('#eve-favor-badge');
  const name = document.querySelector('#eve-name');
  if (!p || p.hidden) return { open: false };
  const pr = p.getBoundingClientRect();
  const br = badge.getBoundingClientRect();
  const nr = name.getBoundingClientRect();
  return {
    open: true,
    badgeText: badge.textContent,
    panelRight: pr.right,
    badgeRight: br.right,
    badgeTop: br.top,
    nameTop: nr.top,
    favorText: document.querySelector('#eve-favor-text')?.textContent,
    favorFill: document.querySelector('#eve-favor-fill')?.style.width,
  };
});
console.log('eve panel:', JSON.stringify(panel));
if (!panel.open) fails.push('tapping Eve should open her dialogue');
else {
  if (panel.badgeText !== '♥ 6/10') fails.push(`the corner favor badge should read "♥ 6/10", got ${JSON.stringify(panel.badgeText)}`);
  if (panel.panelRight - panel.badgeRight > 28) fails.push(`the favor badge should sit in the panel's top-right corner (gap ${panel.panelRight - panel.badgeRight}px)`);
  if (Math.abs(panel.badgeTop - panel.nameTop) > 12) fails.push('the favor badge should sit on the name line in the corner');
  if (panel.favorText !== 'Favor 6/10') fails.push(`the favor text should read "Favor 6/10", got ${JSON.stringify(panel.favorText)}`);
  if (panel.favorFill !== '60%') fails.push(`the favor bar should be 60% wide, got ${JSON.stringify(panel.favorFill)}`);
}
await page.screenshot({ path: OUT + 'hv33-eve-dialogue.png' });
await page.evaluate(() => document.querySelector('#eve-close').click());
await page.waitForTimeout(200);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv33-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
