// Hollowvale v57 probe — 390x844, ?testmode=1 (seed 0).
// Eve uses her own sprite sheet (long brown hair, grey dress) with
// a real walk cycle (6 frames per direction, row 0) as she wanders.
// Proves: (1) Eve's walk frames load; (2) her walk frame advances
// and cycles as she wanders on her own; (3) her sprite shows the
// new art — brown hair at the top of her head, grey dress on her
// body; (4) 0 errors.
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

// (1) Eve's walk frames load.
await page.waitForFunction(() => window.__hv.eveLoaded(), null, { timeout: 10000 }).catch(() => fails.push("Eve's walk frames never loaded"));
await sleep(500);

// (2) Her walk frame advances and cycles as she wanders on her own.
// She wanders the starting area, so give her time to step.
const frames = await page.evaluate(async () => {
  const seen = [];
  const start = performance.now();
  while (performance.now() - start < 20000) {
    const f = window.__hv.eveWalkFrame();
    if (seen[seen.length - 1] !== f) seen.push(f);
    await new Promise((r) => setTimeout(r, 100));
  }
  return seen;
});
console.log('Eve walk frames seen:', JSON.stringify(frames));
const distinct = new Set(frames).size;
if (distinct < 3) fails.push(`Eve's walk cycle should visit at least 3 distinct frames while wandering, saw ${distinct}: ${JSON.stringify(frames)}`);

// (3) Her sprite shows the new art. Stand next to her first (she
// wanders, so she may be off-screen after the 20s walk-frame
// sample), then sample her hair (top of her head) for brown and her
// dress (body) for grey.
await page.evaluate(() => {
  const e = window.__hv.eve();
  window.__hv.teleport(e.tile.x + 1, e.tile.y);
});
await sleep(800);
const sample = await page.evaluate(() => {
  const c = document.getElementById('game');
  const ctx = c.getContext('2d');
  const dpr = window.devicePixelRatio;
  const z = window.__hv.zoom();
  const p = window.__hv.pixel(); // player's interpolated pixel
  const e = window.__hv.eveRender(); // Eve's interpolated tile
  const ex = e.x + 0.5, ey = e.y + 0.5;
  const px = p.x / 32, py = p.y / 32;
  // The player is at the canvas centre (390, 844) in backing px.
  // Eve's screen position is that plus her tile offset from the
  // player, scaled by zoom and the device pixel ratio.
  const cx = 390 + (ex - px) * 32 * z * dpr;
  const cy = 844 + (ey - py) * 32 * z * dpr;
  const at = (dx, dy) => {
    const d = ctx.getImageData(Math.round(cx + dx * z * dpr), Math.round(cy + dy * z * dpr), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  // Hair: top of the head, ~26px above the tile centre (the sprite
  // is 44px tall with feet at cy+12, so the head top is ~32px up;
  // the hair is thickest a little below the very top).
  // Dress: the body is narrow, so sample a small grid around the
  // centre and take the greyest pixel — a single point can land on
  // grass beside her.
  const hair = at(0, -26);
  let dress = [0, 0, 0];
  let dressScore = 999;
  for (let dy = -8; dy <= 6; dy += 2) for (let dx = -4; dx <= 4; dx += 2) {
    const p = at(dx, dy);
    // The dress is mid-tone grey; skip the near-black outline and
    // shadow pixels (all channels under 60) before judging neutral.
    if (p[0] < 60 || p[1] < 60 || p[2] < 60) continue;
    const s = Math.abs(p[0] - p[1]) + Math.abs(p[1] - p[2]);
    if (s < dressScore) { dressScore = s; dress = p; }
  }
  return { hair, dress, eveTile: e, playerPixel: p };
});
console.log('Eve hair pixel:', JSON.stringify(sample.hair), 'dress pixel:', JSON.stringify(sample.dress), 'eve tile:', JSON.stringify(sample.eveTile));
const isBrown = (p) => p[0] > 90 && p[0] < 215 && p[1] > 40 && p[1] < 130 && p[2] < 100 && p[0] > p[1] + 20;
const isGrey = (p) => Math.abs(p[0] - p[1]) < 25 && Math.abs(p[1] - p[2]) < 25 && p[0] > 60 && p[0] < 210;
if (!isBrown(sample.hair)) fails.push(`Eve's hair should be brown, got ${JSON.stringify(sample.hair)}`);
if (!isGrey(sample.dress)) fails.push(`Eve's dress should be grey, got ${JSON.stringify(sample.dress)}`);

await page.screenshot({ path: OUT + 'hv57-eve-walk.png' });
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv52-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ frames, sample, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
