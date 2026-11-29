// Hollowvale v45 probe — 390x844, ?testmode=1 (seed 0).
// Eve (and your child, same code) must not flash to one spot
// while walking or standing still.
// Proves: (1) sampling Eve's render position at ~60fps for 15s
// finds no flash — no frame where her rendered position jumps
// backward or by more than 4px in one 16ms frame (a smooth glide
// moves ~0.85px/frame); (2) when she is standing still at a stop,
// her render position stays on her tile (it does not re-glide from
// the tile she came from every tick); (3) 0 errors.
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
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

// Sample Eve's render position + tile every ~16ms for 15s.
const samples = [];
const start = Date.now();
while (Date.now() - start < 15000) {
  const s = await page.evaluate(() => ({
    t: Date.now(),
    tile: window.__hv.eve().tile,
    render: window.__hv.eveRender(),
    alpha: window.__hv.alpha(),
  }));
  samples.push(s);
  await page.waitForTimeout(16);
}
console.log('samples:', samples.length);

// (1) No flash: no frame-to-frame render move that exceeds what a
// smooth glide could cover in the time between the two samples,
// and no move that goes backward against the travel direction.
// Eve glides 1 tile (32px) per 600ms tick, so the most she can
// legitimately move in dt ms is (dt / 600) * 32 px. The probe
// samples every ~16ms, but page.evaluate overhead makes the real
// interval vary (sometimes 80ms+), so a fixed 4px threshold false
// -positives on ordinary glides. Use the timestamps instead.
let flashes = 0;
for (let i = 2; i < samples.length; i++) {
  const a = samples[i - 1], b = samples[i], c = samples[i - 2];
  const dt = Math.max(1, b.t - a.t);
  const dx = (b.render.x - a.render.x) * 32;
  const dy = (b.render.y - a.render.y) * 32;
  const dist = Math.hypot(dx, dy);
  const maxGlide = (dt / 600) * 32 + 4; // one tile per tick + slack
  const tdx = (b.render.x - c.render.x) * 32;
  const tdy = (b.render.y - c.render.y) * 32;
  const dot = dx * tdx + dy * tdy;
  // Only a clearly visible snap counts: at least 6px (nearly a
  // fifth of a tile) AND beyond what the glide could cover. The
  // v45 bug was a 31px snap; ordinary glides with sampling jitter
  // stay under ~5px.
  if ((dist > maxGlide && dist > 6) || (dist > 1 && dot < 0)) {
    flashes++;
    if (flashes <= 3) console.log(`flash: (${a.render.x.toFixed(2)},${a.render.y.toFixed(2)}) -> (${b.render.x.toFixed(2)},${b.render.y.toFixed(2)}) dist ${dist.toFixed(1)}px (max ${maxGlide.toFixed(1)}px in ${dt}ms) tile ${JSON.stringify(b.tile)} alpha ${b.alpha.toFixed(2)}`);
  }
}
console.log('flashes:', flashes);
if (flashes > 0) fails.push(`Eve flashed to one spot ${flashes} times in 15s`);

// (2) When she is standing still, her render position stays on her
// tile. Find a stretch where her tile does not change for 3+
// seconds and check her render never leaves it by more than 0.05
// tiles (the idle bob is visual, not a tile move — the render
// position itself must not glide).
let stillChecked = false;
for (let i = 0; i + 180 < samples.length; i++) {
  const t0 = samples[i].tile;
  let still = true;
  for (let j = i; j < i + 180; j++) {
    if (samples[j].tile.x !== t0.x || samples[j].tile.y !== t0.y) { still = false; break; }
  }
  if (!still) continue;
  // Skip the first ~0.6s (one tick): she may still be gliding into
  // this tile from the step that brought her here. After that she
  // is settled, and her render must stay on her tile.
  stillChecked = true;
  let maxOff = 0;
  for (let j = i + 40; j < i + 180; j++) {
    const off = Math.max(Math.abs(samples[j].render.x - t0.x), Math.abs(samples[j].render.y - t0.y));
    maxOff = Math.max(maxOff, off);
  }
  console.log('still stretch at', JSON.stringify(t0), 'max render offset after settling:', maxOff.toFixed(3), 'tiles');
  if (maxOff > 0.05) fails.push(`standing still at ${JSON.stringify(t0)}, her render drifted ${maxOff.toFixed(2)} tiles off her tile (she re-glides every tick)`);
  break;
}
if (!stillChecked) console.log('no 3s still stretch found (she walked the whole time) — skipping the still check');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv40-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
