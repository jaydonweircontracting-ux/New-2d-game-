// Diagnostic: watch Eve's render position at ~60fps and catch a
// flash — a frame where her rendered position jumps backward or by
// more than one glide step. Logs the tile/prevTile/lastRenderTile
// and alpha around the flash.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const OUT = new URL('./', import.meta.url).pathname;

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
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

// Sample Eve's render position + state every ~16ms for 20s.
const samples = [];
const start = Date.now();
while (Date.now() - start < 20000) {
  const s = await page.evaluate(() => {
    const e = window.__hv.eve();
    return {
      t: Date.now(),
      tile: { ...e.tile },
      render: window.__hv.eveRender(),
      alpha: window.__hv.alpha(),
      tick: window.__hv.tick(),
    };
  });
  samples.push(s);
  await page.waitForTimeout(16);
}
console.log('samples:', samples.length);

// A flash is a frame-to-frame render move that goes BACKWARD
// (opposite the travel direction) or jumps more than 4px in one
// 16ms frame (a smooth glide moves ~0.85px/frame at 1 tile/600ms).
let flashes = 0;
for (let i = 2; i < samples.length; i++) {
  const a = samples[i - 1], b = samples[i];
  const dx = (b.render.x - a.render.x) * 32;
  const dy = (b.render.y - a.render.y) * 32;
  const dist = Math.hypot(dx, dy);
  // Direction of travel over the last 3 samples.
  const c = samples[i - 2];
  const tdx = (b.render.x - c.render.x) * 32;
  const tdy = (b.render.y - c.render.y) * 32;
  const dot = dx * tdx + dy * tdy;
  if (dist > 4 || (dist > 1 && dot < 0)) {
    flashes++;
    if (flashes <= 10) {
      console.log(`FLASH #${flashes} at ${b.t}: render (${a.render.x.toFixed(2)},${a.render.y.toFixed(2)}) -> (${b.render.x.toFixed(2)},${b.render.y.toFixed(2)}) dist ${dist.toFixed(1)}px tile ${JSON.stringify(b.tile)} alpha ${b.alpha.toFixed(2)} tick ${b.tick}`);
    }
  }
}
console.log('total flashes:', flashes);
await page.screenshot({ path: OUT + 'hv44-eve-flash.png' });
await browser.close();
writeFileSync(OUT + 'hv44-eve-flash-result.txt', `flashes: ${flashes}\n`);
process.exit(0);
