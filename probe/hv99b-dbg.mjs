import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  const info = await page.evaluate(() => {
    const me = window.__hv.tile();
    window.__tapLog = [];
    const c = document.getElementById('game');
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'click']) {
      c.addEventListener(t, (e) => window.__tapLog.push(t), { passive: true });
    }
    return { me, north: { x: me.x, y: me.y - 1 }, isTree: window.__hv.isTree(me.x, me.y - 1), isWater: window.__hv.isWater(me.x, me.y - 1), touchAction: getComputedStyle(document.getElementById('game')).touchAction };
  });
  console.log('info:', JSON.stringify(info));
  await page.touchscreen.tap(195, 390);
  await sleep(1500);
  const after = await page.evaluate(() => ({ tile: window.__hv.tile(), log: window.__tapLog }));
  console.log('after tap:', JSON.stringify(after));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
