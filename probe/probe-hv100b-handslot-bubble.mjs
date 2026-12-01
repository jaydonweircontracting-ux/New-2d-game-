// hv100b: hand-slot mushroom pickup + thought-bubble fit.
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
  // 1. Stand ON a mushroom, tap the empty LEFT hand slot.
  const mush = await page.evaluate(() => {
    for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
      if (window.__hv.isMushroom(x, y)) return { x, y };
    }
    return null;
  });
  await page.evaluate((t) => { window.__hv.teleport(t.x, t.y); window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); }, mush);
  await sleep(900);
  await page.touchscreen.tap(233, 799); // left hand slot
  await sleep(400);
  const left = await page.evaluate((m) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(m.x, m.y) }), mush);
  check('standing on a mushroom, tapping the empty left hand picks it up there', left.hands.left?.id === 'mushroom' && left.stillThere === false, left);
  // 2. Stand on another mushroom, tap the empty RIGHT hand slot.
  const mush2 = await page.evaluate(() => {
    for (let y = 5; y < 60; y++) for (let x = 5; x < 60; x++) {
      if (window.__hv.isMushroom(x, y)) return { x, y };
    }
    return null;
  });
  await page.evaluate((t) => { window.__hv.teleport(t.x, t.y); window.__hv.unequipHand('right'); }, mush2);
  await sleep(900);
  await page.touchscreen.tap(320, 799); // right hand slot
  await sleep(400);
  const right = await page.evaluate((m) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(m.x, m.y) }), mush2);
  check('standing on a mushroom, tapping the empty right hand picks it up there', right.hands.right?.id === 'mushroom' && right.stillThere === false, right);
  // 3. No mushroom nearby: tapping an empty hand slot still just
  // selects/deselects (no crash, no phantom pickup). Find a tile
  // with no mushroom within 3 tiles first.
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
  await page.evaluate((t) => { window.__hv.teleport(t.x, t.y); window.__hv.unequipHand('left'); }, clear);
  await sleep(600);
  await page.touchscreen.tap(233, 799);
  await sleep(300);
  const noMush = await page.evaluate(() => ({ hands: window.__hv.hands() }));
  check('no mushroom nearby: tapping an empty hand slot does not invent one', noMush.hands.left === null, noMush);
  // 4. Eve's "Nice day" bubble: force the thought and screenshot it.
  await page.evaluate(() => window.__hv.forceThought('eve'));
  await sleep(200);
  const thought = await page.evaluate(() => window.__hv.thoughtText('eve'));
  console.log('eve thought:', JSON.stringify(thought));
  // Walk Eve next to the player so the bubble is on screen.
  await page.evaluate(() => { const e = window.__hv.eve(); window.__hv.teleport(e.x, e.y); });
  await sleep(600);
  await page.evaluate(() => window.__hv.forceThought('eve'));
  await sleep(200);
  await page.screenshot({ path: 'probe/hv100b-bubble.png' });
  console.log('bubble screenshot: probe/hv100b-bubble.png');
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv100b PASS' : `hv100b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
