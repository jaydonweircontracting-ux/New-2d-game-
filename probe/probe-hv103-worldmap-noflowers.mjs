// hv103: world map shows no wild-flower dots (they stay in the field).
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Confirm flowers still exist in the world (they are not removed).
  const flowerCount = await page.evaluate(() => {
    let n = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      if (window.__hv.isFlower(x, y)) n++;
    }
    return n;
  });
  console.log('flowers in the field near spawn:', flowerCount);
  // Open the world map and count flower-coloured pixels on its canvas.
  await page.click('#worldmap-btn');
  await sleep(600);
  const map = await page.evaluate(() => {
    const c = document.getElementById('worldmap-canvas');
    if (!c) return { error: 'no worldmap canvas' };
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    // Flower colours from World.flowerColor (HSL): red
    // hsl(0,70%,55%) ~ rgb(221,60,60), yellow hsl(50,90%,55%) ~
    // rgb(244,209,37), purple hsl(280,60%,62%) ~ rgb(177,100,216).
    // White is skipped — the settlement label and player dot are
    // white too, so it would be a false positive.
    const flower = [[221, 60, 60], [244, 209, 37], [177, 100, 216]];
    let hits = 0;
    for (let i = 0; i < d.length; i += 4) {
      for (const [r, g, b] of flower) {
        if (Math.abs(d[i] - r) <= 10 && Math.abs(d[i + 1] - g) <= 10 && Math.abs(d[i + 2] - b) <= 10) { hits++; break; }
      }
    }
    return { canvas: `${c.width}x${c.height}`, flowerPixels: hits };
  });
  console.log('world map:', JSON.stringify(map));
  check('flowers still grow in the field', flowerCount > 0, { flowerCount });
  check('the world map has no flower-coloured dots', map.flowerPixels === 0, map);
  await page.screenshot({ path: 'probe/hv103-worldmap-noflowers.png' });
  console.log('world map screenshot: probe/hv103-worldmap-noflowers.png');
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv103 PASS' : `hv103 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
