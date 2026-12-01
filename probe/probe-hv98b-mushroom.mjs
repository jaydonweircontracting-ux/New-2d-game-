// hv98b: reproduce the mushroom pickup report.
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
  const pointFor = async (tx, ty) => page.evaluate(({ tx, ty }) => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const z = window.__hv.zoom();
    const p = window.__hv.pixel();
    const visW = r.width / z, visH = r.height / z;
    const camX = p.x - visW / 2, camY = p.y - visH / 2;
    const wx = (tx + 0.5) * 32, wy = (ty + 0.5) * 32;
    return { x: r.left + (wx - camX) * z, y: r.top + (wy - camY) * z };
  }, { tx, ty });
  // Find a mushroom within 2 tiles of the player.
  const findMush = async (near) => page.evaluate((n) => {
    for (let r = 1; r <= 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isMushroom(n.x + dx, n.y + dy)) return { x: n.x + dx, y: n.y + dy };
    }
    return null;
  }, near);
  // If none is near, scan the wide world and teleport next to one.
  const findAnyMush = async () => {
    let m = await findMush(await page.evaluate(() => window.__hv.tile()));
    if (m) return m;
    m = await page.evaluate(() => {
      for (let y = 5; y < 100; y++) for (let x = 5; x < 100; x++) {
        if (window.__hv.isMushroom(x, y)) return { x, y };
      }
      return null;
    });
    if (!m) return null;
    await page.evaluate((t) => window.__hv.teleport(t.x - 1, t.y), m);
    await sleep(900);
    return m;
  };
  const mush = await findMush(await page.evaluate(() => window.__hv.tile()));
  console.log('mushroom near spawn:', JSON.stringify(mush));
  // If none nearby, scan a wider area and teleport next to one.
  let target = mush;
  if (!target) {
    target = await page.evaluate(() => {
      for (let y = 10; y < 60; y++) for (let x = 10; x < 60; x++) {
        if (window.__hv.isMushroom(x, y)) return { x, y };
      }
      return null;
    });
    if (target) {
      await page.evaluate((t) => window.__hv.teleport(t.x - 1, t.y), target);
      await sleep(500);
    }
  }
  console.log('target mushroom:', JSON.stringify(target));
  if (!target) { console.log('NO MUSHROOM FOUND in the area'); process.exit(2); }
  const tapMush = async () => {
    const pt = await pointFor(target.x, target.y);
    await page.touchscreen.tap(pt.x, pt.y);
    await sleep(400);
  };
  // 1. Both hands empty — tap the mushroom.
  await page.evaluate(() => { window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); });
  await sleep(300);
  await tapMush();
  const empty = await page.evaluate((t) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(t.x, t.y) }), target);
  check('empty hands: tapping a mushroom picks it up', (empty.hands.left?.id === 'mushroom' || empty.hands.right?.id === 'mushroom') && empty.stillThere === false, empty);
  // 2. One hand full (wood), one empty — tap another mushroom.
  const mush2 = await findAnyMush();
  console.log('second mushroom:', JSON.stringify(mush2));
  if (mush2) {
    await page.evaluate(() => { window.__hv.giveItem('wood', 1); window.__hv.equipHand('left', 'wood'); window.__hv.unequipHand('right'); });
    await sleep(300);
    const pt2 = await pointFor(mush2.x, mush2.y);
    await page.touchscreen.tap(pt2.x, pt2.y);
    await sleep(400);
    const oneFull = await page.evaluate((m) => ({ hands: window.__hv.hands(), stillThere: window.__hv.isMushroom(m.x, m.y) }), mush2);
    check('one hand full: tapping a mushroom puts it in the empty hand', oneFull.hands.right?.id === 'mushroom' && oneFull.stillThere === false, oneFull);
  }
  // 3. Both hands full — tap a mushroom (the silent-fail case).
  // It should go in the bag now, with a toast saying so.
  const mush3 = await findAnyMush();
  console.log('third mushroom:', JSON.stringify(mush3));
  if (mush3) {
    await page.evaluate(() => { window.__hv.giveItem('wood', 1); window.__hv.equipHand('left', 'wood'); window.__hv.giveItem('stone', 1); window.__hv.equipHand('right', 'stone'); });
    await sleep(300);
    const pt3 = await pointFor(mush3.x, mush3.y);
    await page.touchscreen.tap(pt3.x, pt3.y);
    await sleep(400);
    const bothFull = await page.evaluate((m) => ({ hands: window.__hv.hands(), bagMush: window.__hv.countOf('mushroom'), stillThere: window.__hv.isMushroom(m.x, m.y), toast: window.__hv.toastText() }), mush3);
    check('both hands full: the mushroom goes in the bag and you are told', bothFull.stillThere === false && bothFull.bagMush >= 1 && bothFull.toast.text.includes('bag'), bothFull);
  }
  // 4. A long tap on a mushroom while holding wood must NOT drop
  // the wood — the mushroom is interactive, so the drop timer
  // never starts on it.
  const mush4 = await findAnyMush();
  console.log('fourth mushroom:', JSON.stringify(mush4));
  if (mush4) {
    await page.evaluate(() => { window.__hv.giveItem('wood', 2); window.__hv.equipHand('left', 'wood'); window.__hv.unequipHand('right'); });
    await page.touchscreen.tap(233, 799); // select the left hand (wood)
    await sleep(300);
    const pt4 = await pointFor(mush4.x, mush4.y);
    // A long press (400ms — past the 250ms drop timer).
    await page.evaluate(({ x, y }) => {
      const c = document.getElementById('game');
      c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    }, pt4);
    await sleep(400);
    await page.evaluate(({ x, y }) => {
      const c = document.getElementById('game');
      c.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    }, pt4);
    await sleep(400);
    const longTap = await page.evaluate((m) => ({ hands: window.__hv.hands(), dropping: window.__hv.droppingItem(), stillThere: window.__hv.isMushroom(m.x, m.y), piles: window.__hv.groundItems().filter((g) => g.id === 'wood').length }), mush4);
    check('a long tap on a mushroom picks it up and keeps your wood', longTap.dropping === null && longTap.hands.left?.id === 'wood' && longTap.stillThere === false && longTap.piles === 0, longTap);
  }
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv98b PASS' : `hv98b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
