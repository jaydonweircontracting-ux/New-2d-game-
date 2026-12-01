// Debug: why doesn't a tap pick up the mushroom at (9,0)?
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Teleport next to the mushroom at (9,0).
  await page.evaluate(() => window.__hv.teleport(8, 0));
  await sleep(800);
  const state = await page.evaluate(() => ({
    me: window.__hv.tile(),
    pixel: window.__hv.pixel(),
    zoom: window.__hv.zoom(),
    isMush: window.__hv.isMushroom(9, 0),
    hands: window.__hv.hands(),
  }));
  console.log('state:', JSON.stringify(state));
  const pt = await page.evaluate(() => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const z = window.__hv.zoom();
    const p = window.__hv.pixel();
    const visW = r.width / z, visH = r.height / z;
    const camX = p.x - visW / 2, camY = p.y - visH / 2;
    const wx = (9 + 0.5) * 32, wy = (0 + 0.5) * 32;
    return { x: r.left + (wx - camX) * z, y: r.top + (wy - camY) * z, rect: { left: r.left, top: r.top, w: r.width, h: r.height } };
  });
  console.log('tap point for (9,0):', JSON.stringify(pt));
  // Fill both hands, then tap.
  await page.evaluate(() => {
    window.__hv.giveItem('wood', 1); window.__hv.equipHand('left', 'wood');
    window.__hv.giveItem('stone', 1); window.__hv.equipHand('right', 'stone');
  });
  await sleep(300);
  await page.touchscreen.tap(pt.x, pt.y);
  await sleep(500);
  const after = await page.evaluate(() => ({
    stillThere: window.__hv.isMushroom(9, 0),
    bagMush: window.__hv.countOf('mushroom'),
    hands: window.__hv.hands(),
    toast: window.__hv.toastText(),
  }));
  console.log('after tap:', JSON.stringify(after));
  // Now call gatherMushroom directly via the hook.
  const direct = await page.evaluate(() => {
    const ok = window.__hv.gatherMushroom(9, 0);
    return { ok, stillThere: window.__hv.isMushroom(9, 0), bagMush: window.__hv.countOf('mushroom') };
  });
  console.log('direct gatherMushroom:', JSON.stringify(direct));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
