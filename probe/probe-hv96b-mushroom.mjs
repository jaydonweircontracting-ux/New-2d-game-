// hv96b: mushroom Pickup button is gone; tap with an empty hand puts it in that hand.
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
  // 1. The button is gone from the page entirely.
  const btnGone = await page.evaluate(() => document.getElementById('mushroom-pickup') === null);
  check('no mushroom Pickup button in the page', btnGone, { btnGone });
  // Find a mushroom near spawn.
  const mush = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 15; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isMushroom(me.x + dx, me.y + dy)) return { x: me.x + dx, y: me.y + dy };
    }
    return null;
  });
  if (!mush) { console.log('FAIL: no mushroom found near spawn'); process.exit(1); }
  // 2. Tap it with both hands empty: it lands in the left hand.
  await page.evaluate((m) => window.__hv.teleport(m.x, m.y), mush);
  await sleep(800);
  await page.touchscreen.tap(195, 422);
  await sleep(400);
  const picked = await page.evaluate((m) => ({
    mushroomGone: !window.__hv.isMushroom(m.x, m.y),
    hands: window.__hv.hands(),
  }), mush);
  check('tap with an empty hand puts the mushroom in that hand', picked.mushroomGone && picked.hands.left?.id === 'mushroom', picked);
  // 3. Both hands full: tapping a mushroom leaves it where it is.
  const mush2 = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 15; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isMushroom(me.x + dx, me.y + dy)) return { x: me.x + dx, y: me.y + dy };
    }
    return null;
  });
  if (!mush2) { console.log('FAIL: no second mushroom found near spawn'); process.exit(1); }
  await page.evaluate(() => {
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
    window.__hv.giveItem('wood', 5);
    window.__hv.equipHand('left', 'wood');
    window.__hv.giveItem('stick', 2);
    window.__hv.equipHand('right', 'stick');
  });
  await page.evaluate((m) => window.__hv.teleport(m.x, m.y), mush2);
  await sleep(800);
  await page.touchscreen.tap(195, 422);
  await sleep(400);
  const stayed = await page.evaluate((m) => ({
    mushroomStillThere: window.__hv.isMushroom(m.x, m.y),
    hands: window.__hv.hands(),
  }), mush2);
  check('tap with both hands full leaves the mushroom alone', stayed.mushroomStillThere && stayed.hands.left?.id === 'wood' && stayed.hands.right?.id === 'stick', stayed);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv96b PASS' : `hv96b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
