import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(500);
  const info = await page.evaluate(() => {
    const out = {};
    for (let y = 59; y <= 63; y++) {
      for (let x = 59; x <= 61; x++) {
        out[`${x},${y}`] = {
          water: window.__hv.isWater(x, y),
          tree: window.__hv.isTree(x, y),
          boulder: window.__hv.isBoulder(x, y),
          building: window.__hv.isBuildingTile ? window.__hv.isBuildingTile(x, y) : '?',
        };
      }
    }
    return { tiles: out, player: window.__hv.tile(), eve: window.__hv.eve() };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})();
