// hv101b: mushroom stacking — one tap, one more in the stack.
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
  // Gather three mushrooms by tapping the left-hand button each time.
  const counts = [];
  for (let i = 0; i < 3; i++) {
    const mush = await page.evaluate(() => {
      for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
        if (window.__hv.isMushroom(x, y)) return { x, y };
      }
      return null;
    });
    if (!mush) { console.log('ran out of mushrooms'); break; }
    await page.evaluate((t) => window.__hv.teleport(t.x, t.y), mush);
    await sleep(700);
    await page.touchscreen.tap(233, 799); // left hand slot
    await sleep(400);
    const h = await page.evaluate(() => window.__hv.hands());
    counts.push(h.left?.count ?? 0);
  }
  check('tapping the mushroom hand adds exactly one each time (1, 2, 3)', JSON.stringify(counts) === '[1,2,3]', { counts });
  const hands = await page.evaluate(() => window.__hv.hands());
  check('the stack stays in the one hand (right stays empty)', hands.right === null && hands.left?.id === 'mushroom', hands);
  // Eating still works: move somewhere with no mushroom nearby,
  // select the mushroom hand, tap the canvas.
  const clear = await page.evaluate(() => {
    for (let y = 10; y < 55; y++) for (let x = 10; x < 55; x++) {
      let ok = true;
      for (let dy = -3; dy <= 3 && ok; dy++) for (let dx = -3; dx <= 3 && ok; dx++) {
        if (window.__hv.isMushroom(x + dx, y + dy)) ok = false;
      }
      if (ok) return { x, y };
    }
    return null;
  });
  await page.evaluate((t) => { window.__hv.teleport(t.x, t.y); window.__hv.setHunger(50); }, clear);
  await sleep(600);
  const hungerBefore = await page.evaluate(() => window.__hv.hunger());
  await page.touchscreen.tap(233, 799); // select the mushroom hand (no mushroom nearby now)
  await sleep(300);
  // Tap a grass tile on the canvas to eat.
  await page.touchscreen.tap(195, 500);
  await sleep(400);
  const afterEat = await page.evaluate(() => ({ hands: window.__hv.hands(), hunger: window.__hv.hunger() }));
  check('eating from the stack still works (count drops by one, hunger rises)', afterEat.hands.left?.count === 2 && afterEat.hunger > hungerBefore, afterEat);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv101b PASS' : `hv101b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
