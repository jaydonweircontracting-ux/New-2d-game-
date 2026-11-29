// Diagnostic: log pixel/tile/alpha per frame around the first
// scheduled tick after an initial press, to find the snap source.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto('http://localhost:8902/', { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv, null, { timeout: 10000 });
await page.waitForTimeout(500);
await page.evaluate(() => {
  window.__log = [];
  const t0 = performance.now();
  const loop = (t) => {
    const p = window.__hv.pixel();
    window.__log.push({ t: Math.round(t - t0), x: +(p.x).toFixed(1), y: +(p.y).toFixed(1), tile: window.__hv.tile().x, tick: window.__hv.tick(), alpha: +window.__hv.alpha().toFixed(2) });
    if (t - t0 < 1400) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1400);
await page.keyboard.up('ArrowRight');
const log = await page.evaluate(() => window.__log);
await browser.close();
// Print frames around the snap: t 550-700, plus the press tick.
for (const e of log) {
  if ((e.t >= 540 && e.t <= 720) || e.t < 60) console.log(JSON.stringify(e));
}
