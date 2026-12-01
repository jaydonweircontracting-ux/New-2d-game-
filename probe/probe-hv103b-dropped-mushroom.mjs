// hv103b: a dropped mushroom is NOT auto-picked up on walk;
// the hand button picks it up. Other piles still auto-pick up.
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
  // 1. Drop 2 mushrooms on the ground at (32, 33), then walk onto them.
  await page.evaluate(() => {
    window.__hv.giveItem('mushroom', 2);
    window.__hv.equipHand('left', 'mushroom');
    window.__hv.dropHandItem('left', 32, 33);
  });
  await sleep(300);
  const pile = await page.evaluate(() => window.__hv.groundItems().filter((g) => g.id === 'mushroom'));
  console.log('dropped pile:', JSON.stringify(pile));
  await page.evaluate(() => window.__hv.teleport(32, 32));
  await sleep(400);
  // Step onto the pile tile.
  await page.evaluate(() => window.__hv.teleport(32, 33));
  await sleep(1200); // let ticks run so the walk-on pickup would fire
  const afterWalk = await page.evaluate(() => ({ hands: window.__hv.hands(), piles: window.__hv.groundItems().filter((g) => g.id === 'mushroom') }));
  check('walking onto a dropped mushroom does NOT pick it up', afterWalk.hands.left === null && afterWalk.hands.right === null && afterWalk.piles.length === 1 && afterWalk.piles[0].count === 2, afterWalk);
  // 2. Tap the empty LEFT hand while standing on the pile — it picks it up.
  await page.touchscreen.tap(233, 799);
  await sleep(400);
  const afterTap = await page.evaluate(() => ({ hands: window.__hv.hands(), piles: window.__hv.groundItems().filter((g) => g.id === 'mushroom') }));
  check('tapping the empty left hand picks up the dropped pile into that hand', afterTap.hands.left?.id === 'mushroom' && afterTap.hands.left.count === 2 && afterTap.piles.length === 0, afterTap);
  // 3. Drop it again, then tap the mushroom hand — it stacks.
  await page.evaluate(() => window.__hv.dropHandItem('left', 32, 33));
  await sleep(300);
  await page.evaluate(() => { window.__hv.giveItem('mushroom', 1); window.__hv.equipHand('right', 'mushroom'); });
  await sleep(300);
  await page.touchscreen.tap(320, 799); // right hand (has 1 mushroom)
  await sleep(400);
  const afterStack = await page.evaluate(() => ({ hands: window.__hv.hands(), piles: window.__hv.groundItems().filter((g) => g.id === 'mushroom') }));
  check('tapping the mushroom hand stacks the dropped pile onto it (1 + 2 = 3)', afterStack.hands.right?.count === 3 && afterStack.piles.length === 0, afterStack);
  // 4. Other piles still auto-pick up on walk (wood).
  await page.evaluate(() => { window.__hv.giveItem('wood', 3); window.__hv.dropBagItem('wood'); });
  await sleep(300);
  const woodPile = await page.evaluate(() => window.__hv.groundItems().filter((g) => g.id === 'wood'));
  console.log('wood pile:', JSON.stringify(woodPile));
  if (woodPile.length > 0) {
    const wp = woodPile[0];
    await page.evaluate((t) => window.__hv.teleport(t.x, t.y), wp);
    await sleep(1200);
    const afterWood = await page.evaluate((t) => ({ bagWood: window.__hv.countOf('wood'), piles: window.__hv.groundItems().filter((g) => g.id === 'wood') }), wp);
    check('walking onto a wood pile still auto-picks it up', afterWood.piles.length === 0 && afterWood.bagWood > 0, afterWood);
  }
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv103b PASS' : `hv103b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
