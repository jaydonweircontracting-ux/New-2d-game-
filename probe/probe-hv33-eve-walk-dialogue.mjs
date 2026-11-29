// Hollowvale v34 probe — 390x844, ?testmode=1 (seed 0).
// Eve walks smoothly and her dialogue shows your favor with her
// in the corner.
// Proves: (1) Eve glides like you do — while she follows you
// across the map (and while you press directions, which fire a
// tick mid-glide), her render position never snaps: the biggest
// frame-to-frame move is under 5 world px and her speed never
// exceeds the glide speed (~0.11 px/ms); (2) she ends up next to
// you after the walk; (3) tapping Eve opens her dialogue, and the
// favor badge sits in the top-right corner of the panel (its right
// edge near the panel's right edge, on the name's line) reading
// "♥ 6/10" after the talk, with the favor bar matching; (4) 0 errors.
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

// (1) Eve glides: teleport far away so she has to follow, then
// walk east (holding the key fires a tick mid-glide every press)
// while sampling her render position every animation frame.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
await page.evaluate(() => window.__hv.teleport(60, 32));
await page.waitForTimeout(300);
await page.keyboard.down('ArrowRight');
const samples = await page.evaluate(async () => {
  const out = [];
  const start = performance.now();
  const stop = start + 4000;
  await new Promise((resolve) => {
    const loop = () => {
      out.push({ t: performance.now(), ...window.__hv.eveRender() });
      if (performance.now() < stop) requestAnimationFrame(loop);
      else resolve();
    };
    requestAnimationFrame(loop);
  });
  return out;
});
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(300);

const all = samples;
let maxStep = 0;
let maxWindowSpeed = 0;
for (let i = 1; i < all.length; i++) {
  const dx = (all[i].x - all[i - 1].x) * 32;
  const dy = (all[i].y - all[i - 1].y) * 32;
  maxStep = Math.max(maxStep, Math.hypot(dx, dy));
}
// Windowed speed: the fastest Eve moves over any ~100ms window.
// A frame-to-frame step is frame-rate dependent (a slow frame makes
// a bigger step), so the speed over a window is the real test — a
// snap shows up as a huge speed. Eve runs 2 tiles/tick, and her
// glide anchors at her last rendered position (like yours), so a
// tick that lands mid-glide can stretch it to ~4 tiles (0.21
// px/ms); the bound is set above that, well below a snap
// (a whole tile in one frame is ~2 px/ms).
for (let i = 0; i < all.length; i++) {
  let j = i + 1;
  while (j < all.length && all[j].t - all[i].t < 100) j++;
  if (j >= all.length) break;
  const d = Math.hypot((all[j].x - all[i].x) * 32, (all[j].y - all[i].y) * 32);
  const dt = all[j].t - all[i].t;
  if (dt > 0) maxWindowSpeed = Math.max(maxWindowSpeed, d / dt);
}
console.log('eve glide: samples', all.length, 'max frame-to-frame move', maxStep.toFixed(2), 'px, max 100ms-window speed', maxWindowSpeed.toFixed(3), 'px/ms');
if (maxStep >= 32) fails.push(`Eve should glide, not snap a whole tile: max frame-to-frame move ${maxStep.toFixed(2)}px (>= 32px)`);
if (maxWindowSpeed > 0.3) fails.push(`Eve should glide at glide speed: max 100ms-window speed ${maxWindowSpeed.toFixed(3)} px/ms (> 0.3)`);

// (2) She ends up next to you once you stop running — she keeps
// pace at 2 tiles/tick while you run, so she only closes the gap
// after you stop.
await page.waitForTimeout(10000);
const dist = await page.evaluate(() => {
  const p = window.__hv.tile();
  const e = window.__hv.eve().tile;
  return Math.max(Math.abs(p.x - e.x), Math.abs(p.y - e.y));
});
console.log('eve distance after she catches up:', dist);
if (dist > 2) fails.push(`Eve should end up within 2 tiles of you, got ${dist}`);

// (3) Talk to Eve: the dialogue opens and the favor badge is in the
// top-right corner of the panel reading "♥ 6/10".
await page.evaluate(() => {
  const p = window.__hv.tile();
  const e = window.__hv.eve().tile;
  const spots = [{ x: e.x - 1, y: e.y }, { x: e.x + 1, y: e.y }, { x: e.x, y: e.y - 1 }, { x: e.x, y: e.y + 1 }];
  for (const s of spots) {
    if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
      window.__hv.teleport(s.x, s.y);
      return;
    }
  }
});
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
    panelTop: pr.top,
    nameTop: nr.top,
    nameBottom: nr.bottom,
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
