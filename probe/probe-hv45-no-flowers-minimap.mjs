// Hollowvale v50 probe — 390x844, ?testmode=1 (seed 0).
// Wild flowers no longer show on the minimap.
// Proves: (1) a flower tile reads as grass (green, G > R) on the
// minimap, not as its flower colour; (2) 0 errors.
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

// Find a flower tile near the player, stand a few tiles away so
// your white dot does not cover it, and read its minimap pixel.
const flower = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 12; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isFlower(x, y) && !window.__hv.isWater(x, y) && !window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
if (!flower) fails.push('no flower tile near the player for the minimap test');
else {
  const color = await page.evaluate((f) => window.__hv.flowerColor(f.x, f.y), flower);
  console.log('flower at', JSON.stringify(flower), 'colour:', color);
  await page.evaluate((f) => window.__hv.teleport(f.x, f.y - 3), flower);
  await sleep(500);
  const px = await page.evaluate((f) => {
    const p = window.__hv.tile();
    const x0 = p.x - 16, y0 = p.y - 16;
    const px = Math.round((f.x + 0.5 - x0) * 4);
    const py = Math.round((f.y + 0.5 - y0) * 4);
    const c = document.getElementById('minimap');
    const d = c.getContext('2d').getImageData(Math.max(0, Math.min(127, px)), Math.max(0, Math.min(127, py)), 1, 1).data;
    return { r: d[0], g: d[1], b: d[2] };
  }, flower);
  console.log('minimap pixel over the flower:', JSON.stringify(px));
  // Grass reads green (G well above R); a flower colour would read
  // as its own colour (red/yellow/white/purple).
  if (!(px.g > px.r + 20)) fails.push(`a flower tile should read as grass (G well above R) on the minimap, got (${px.r},${px.g},${px.b})`);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv45-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
