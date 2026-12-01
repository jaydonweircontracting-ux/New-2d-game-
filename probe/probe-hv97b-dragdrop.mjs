// hv97b: hold-to-drop — select wood in a hand, hold, drag the yellow square, release to drop.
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
  // Screen point for a world tile (hv76 pattern).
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
  const fire = async (type, x, y) => page.evaluate(({ type, x, y }) => {
    const c = document.getElementById('game');
    c.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, bubbles: true, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  }, { type, x, y });
  // Put 5 wood in the left hand and select it.
  await page.evaluate(() => {
    window.__hv.giveItem('wood', 5);
    window.__hv.equipHand('left', 'wood');
  });
  await page.touchscreen.tap(233, 799); // left hand slot
  await sleep(300);
  const sel = await page.evaluate(() => window.__hv.selectedHand());
  check('the left hand is selected with wood in it', sel === 'left', { sel });
  const me = await page.evaluate(() => window.__hv.tile());
  // Find a droppable tile 2 to the east (walkable, no tree/water).
  const dest = await page.evaluate((m) => {
    for (let dx = 2; dx >= 1; dx--) {
      const t = { x: m.x + dx, y: m.y };
      if (!window.__hv.isWater(t.x, t.y) && !window.__hv.isTree(t.x, t.y) && !window.__hv.isBoulder(t.x, t.y)) return t;
    }
    return { x: m.x + 1, y: m.y };
  }, me);
  const startPt = await pointFor(me.x, me.y);
  const destPt = await pointFor(dest.x, dest.y);
  // 1. Hold: after 250ms the yellow drop square appears.
  await fire('pointerdown', startPt.x, startPt.y);
  await sleep(400);
  const held = await page.evaluate(() => ({ dropping: window.__hv.droppingItem(), target: window.__hv.dropTarget() }));
  check('holding shows the drop square with the wood', held.dropping === 'wood' && held.target !== null, held);
  // 2. Drag far off to the corner — the square must stay within 2 tiles of you.
  await fire('pointermove', 380, 100);
  await sleep(200);
  const clamped = await page.evaluate(() => {
    const t = window.__hv.dropTarget();
    const m = window.__hv.tile();
    return { target: t, dist: t ? Math.max(Math.abs(t.x - m.x), Math.abs(t.y - m.y)) : null };
  });
  check('dragging far away keeps the square within 2 tiles', clamped.dist !== null && clamped.dist <= 2, clamped);
  // 3. Drag to the destination tile and release — the wood drops there.
  await fire('pointermove', destPt.x, destPt.y);
  await sleep(200);
  const atDest = await page.evaluate(() => window.__hv.dropTarget());
  await fire('pointerup', destPt.x, destPt.y);
  await sleep(400);
  const dropped = await page.evaluate((d) => {
    const piles = window.__hv.groundItems();
    const pile = piles.find((g) => g.id === 'wood' && g.x === d.x && g.y === d.y);
    return { hands: window.__hv.hands(), pile: pile ?? null, dropping: window.__hv.droppingItem() };
  }, dest);
  check('releasing drops the wood stack on the square', dropped.hands.left === null && dropped.pile !== null && dropped.pile.count === 5 && dropped.dropping === null, { ...dropped, atDest });
  // 4. A quick tap (no hold) with an item selected does NOT drop it.
  await page.evaluate(() => {
    window.__hv.giveItem('stone', 3);
    window.__hv.equipHand('left', 'stone');
  });
  await page.touchscreen.tap(233, 799);
  await sleep(300);
  const me2 = await page.evaluate(() => window.__hv.tile());
  const pt2 = await pointFor(me2.x, me2.y);
  await fire('pointerdown', pt2.x, pt2.y);
  await sleep(80);
  await fire('pointerup', pt2.x, pt2.y);
  await sleep(300);
  const stillThere = await page.evaluate(() => ({ hands: window.__hv.hands(), piles: window.__hv.groundItems().filter((g) => g.id === 'stone').length }));
  check('a quick tap does not drop the stone', stillThere.hands.left?.id === 'stone' && stillThere.piles === 0, stillThere);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv97b PASS' : `hv97b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
