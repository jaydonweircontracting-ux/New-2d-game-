// Hollowvale v21 probe — 390x844.
// Movement smoothness: turning and reversing must not flash/snap.
// The render position is sampled every animation frame while the
// player runs right, then reverses left mid-glide. Before the fix,
// the reversal snaps the sprite (and the whole screen, since the
// camera follows it) by up to a tile in a single frame — that is the
// flash. After the fix the position stays continuous: the biggest
// frame-to-frame move is just the glide itself (~2px/frame at run
// speed). Proves: (1) max frame-to-frame render displacement < 10px
// across the whole run including the reversal; (2) the player really
// reversed (tile.x ends west of its peak); (3) 0 errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];

// Sample the rendered player position every animation frame for 2.6s.
await page.evaluate(() => {
  window.__samples = [];
  const t0 = performance.now();
  const loop = (t) => {
    const p = window.__hv.pixel();
    window.__samples.push({ t: t - t0, x: p.x, y: p.y, tile: window.__hv.tile() });
    if (t - t0 < 2600) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
// Run right, then reverse mid-glide (~900ms in: the tick phase was
// reset by the first press, so alpha is ~0.5 — mid-glide).
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(900);
await page.keyboard.down('ArrowLeft');
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(600);

const analysis = await page.evaluate(() => {
  const s = window.__samples;
  let maxDelta = 0, maxAt = -1, maxSpeed = 0;
  let peakX = -Infinity, endX = 0;
  for (let i = 1; i < s.length; i++) {
    const dx = s[i].x - s[i - 1].x, dy = s[i].y - s[i - 1].y;
    const d = Math.hypot(dx, dy);
    const dt = s[i].t - s[i - 1].t;
    if (d > maxDelta) { maxDelta = d; maxAt = s[i].t; }
    if (dt > 0) maxSpeed = Math.max(maxSpeed, d / dt);
    peakX = Math.max(peakX, s[i].tile.x);
  }
  endX = s[s.length - 1].tile.x;
  return { n: s.length, maxDelta, maxAt, maxSpeed, peakX, endX, startTileX: s[0].tile.x };
});
console.log('smoothness:', JSON.stringify(analysis));
if (analysis.maxDelta >= 10) fails.push(`render snapped ${analysis.maxDelta.toFixed(1)}px in one frame at t=${analysis.maxAt.toFixed(0)}ms (expect < 10px)`);
if (analysis.maxSpeed >= 0.4) fails.push(`render speed spiked to ${analysis.maxSpeed.toFixed(2)}px/ms (glide is ~0.11px/ms)`);
if (!(analysis.endX < analysis.peakX)) fails.push(`player did not reverse: peak tile.x ${analysis.peakX}, end ${analysis.endX}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv21-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ analysis, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
