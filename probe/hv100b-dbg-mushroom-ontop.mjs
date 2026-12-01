// Reproduce: standing ON a mushroom, tap it on the canvas,
// and tap an empty hand slot — does it pick up?
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  const mush = await page.evaluate(() => {
    for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
      if (window.__hv.isMushroom(x, y)) return { x, y };
    }
    return null;
  });
  console.log('mushroom:', JSON.stringify(mush));
  // Stand ON the mushroom tile.
  await page.evaluate((t) => window.__hv.teleport(t.x, t.y), mush);
  await sleep(900);
  console.log('player tile:', JSON.stringify(await page.evaluate(() => window.__hv.tile())));
  // 1. Tap the mushroom on the canvas (its screen point).
  const pt = await page.evaluate((t) => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const z = window.__hv.zoom();
    const p = window.__hv.pixel();
    const visW = r.width / z, visH = r.height / z;
    const camX = p.x - visW / 2, camY = p.y - visH / 2;
    const wx = (t.x + 0.5) * 32, wy = (t.y + 0.5) * 32;
    return { x: r.left + (wx - camX) * z, y: r.top + (wy - camY) * z };
  }, mush);
  console.log('tap point:', JSON.stringify(pt));
  await page.touchscreen.tap(pt.x, pt.y);
  await sleep(400);
  const afterTap = await page.evaluate((m) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(m.x, m.y), toast: window.__hv.toastText() }), mush);
  console.log('after canvas tap:', JSON.stringify(afterTap));
  // 2. Fresh mushroom, stand on it, tap the empty LEFT hand slot.
  const mush2 = await page.evaluate(() => {
    for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
      if (window.__hv.isMushroom(x, y)) return { x, y };
    }
    return null;
  });
  console.log('second mushroom:', JSON.stringify(mush2));
  if (mush2) {
    await page.evaluate((t) => { window.__hv.teleport(t.x, t.y); window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); }, mush2);
    await sleep(900);
    await page.touchscreen.tap(233, 799); // left hand slot
    await sleep(400);
    const afterSlot = await page.evaluate((m) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(m.x, m.y) }), mush2);
    console.log('after left-hand-slot tap:', JSON.stringify(afterSlot));
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
