// Fresh-page check: a long tap on a mushroom while holding wood
// (selected) must pick the mushroom up and NOT drop the wood.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Find a mushroom and stand next to it.
  const mush = await page.evaluate(() => {
    for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
      if (window.__hv.isMushroom(x, y)) return { x, y };
    }
    return null;
  });
  console.log('mushroom:', JSON.stringify(mush));
  if (!mush) { console.log('no mushroom found'); process.exit(2); }
  await page.evaluate((t) => window.__hv.teleport(t.x - 1, t.y), mush);
  await sleep(900);
  // Hold wood in the left hand and select it.
  await page.evaluate(() => { window.__hv.giveItem('wood', 2); window.__hv.equipHand('left', 'wood'); window.__hv.unequipHand('right'); });
  await page.touchscreen.tap(233, 799); // select the left hand
  await sleep(300);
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
  // Long press (400ms — past the 250ms drop timer).
  await page.evaluate(({ x, y }) => {
    const c = document.getElementById('game');
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  }, pt);
  await sleep(400);
  await page.evaluate(({ x, y }) => {
    const c = document.getElementById('game');
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  }, pt);
  await sleep(400);
  const result = await page.evaluate((m) => ({
    hands: window.__hv.hands(),
    dropping: window.__hv.droppingItem(),
    stillThere: window.__hv.isMushroom(m.x, m.y),
    piles: window.__hv.groundItems().filter((g) => g.id === 'wood').length,
  }), mush);
  console.log('result:', JSON.stringify(result));
  const ok = result.dropping === null && result.hands.left?.id === 'wood' && result.stillThere === false && result.piles === 0;
  console.log(ok ? 'long-tap PASS' : 'long-tap FAIL');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
