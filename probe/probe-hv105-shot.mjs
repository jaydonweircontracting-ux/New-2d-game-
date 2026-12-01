import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(800);
  // Spawn one of each animal in a row near the player, on dry grass.
  await page.evaluate(() => {
    const p = window.__hv.tile();
    const kinds = ['chicken', 'frog', 'sparrow', 'cat', 'dog', 'wolf', 'slime', 'bat'];
    kinds.forEach((k, i) => window.__hv.spawnAnimal(k, p.x - 3 + i, p.y + 2));
  });
  await sleep(1200);
  await page.screenshot({ path: 'probe/hv105-animals-close.png' });
  console.log('saved probe/hv105-animals-close.png');
  await browser.close();
})();
