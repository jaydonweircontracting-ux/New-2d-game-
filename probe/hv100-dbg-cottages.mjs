// Debug: why do settlement cottages stop at 2-7 instead of 20?
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  const r = await page.evaluate(() => window.__hv.skipYears(1000));
  const dbg = await page.evaluate(() => {
    const all = window.__hv.allSettlements();
    const s = all[1]; // first founded settlement
    // Count trees/boulders/water in a 25x25 box around the centre.
    let trees = 0, boulders = 0, water = 0, clear4x3 = 0;
    for (let y = s.y - 12; y <= s.y + 12; y++) {
      for (let x = s.x - 12; x <= s.x + 12; x++) {
        if (window.__hv.isTree(x, y)) trees++;
        if (window.__hv.isBoulder(x, y)) boulders++;
        if (window.__hv.isWater(x, y)) water++;
      }
    }
    // How many 4x3 footprints are fully clear?
    for (let y = s.y - 12; y <= s.y + 9; y++) {
      for (let x = s.x - 12; x <= s.x + 9; x++) {
        let ok = true;
        for (let dy = 0; dy < 3 && ok; dy++) for (let dx = 0; dx < 4 && ok; dx++) {
          if (window.__hv.isTree(x + dx, y + dy) || window.__hv.isBoulder(x + dx, y + dy) || window.__hv.isWater(x + dx, y + dy)) ok = false;
        }
        if (ok) clear4x3++;
      }
    }
    return { centre: { x: s.x, y: s.y }, trees, boulders, water, clear4x3 };
  });
  console.log('settlement area:', JSON.stringify(dbg));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
