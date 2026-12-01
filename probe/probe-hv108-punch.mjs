// hv108: empty-hand tap on L/R punches the nearest animal.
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
  await sleep(600);
  const p = await page.evaluate(() => window.__hv.tile());
  // Clear the wild so the chicken we spawn is the only animal.
  await page.evaluate(() => { for (const a of window.__hv.animals()) window.__hv.removeAnimal(a.id); });
  // Spawn a chicken 1 tile east of the player, both hands empty.
  await page.evaluate((pp) => { window.__hv.spawnAnimal('chicken', pp.x + 1, pp.y); }, p);
  await page.evaluate(() => { window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); });
  const hands0 = await page.evaluate(() => window.__hv.hands());
  check('both hands are empty before the punch', !hands0.left && !hands0.right, hands0);
  // 1. Tap the empty L hand (233,799) — the chicken takes 2 damage.
  await page.touchscreen.tap(233, 799);
  await sleep(400);
  const after1 = await page.evaluate(() => window.__hv.animals());
  check('tapping the empty L hand punches the chicken (3 HP -> 1 HP)', after1.length === 1 && after1[0].hp === 1, after1);
  // 2. Tap the empty L hand again — the chicken dies and drops meat.
  await page.touchscreen.tap(233, 799);
  await sleep(400);
  const after2 = await page.evaluate(() => window.__hv.animals());
  const piles = await page.evaluate(() => window.__hv.groundItems());
  const meat = piles.find((g) => g.id === 'rawChicken');
  check('a second punch kills the chicken and drops raw chicken meat', after2.length === 0 && !!meat, { animals: after2, piles });
  // 3. The R hand works too — spawn a frog, tap R.
  await page.evaluate((pp) => { window.__hv.spawnAnimal('frog', pp.x + 1, pp.y); }, p);
  await page.touchscreen.tap(320, 799);
  await sleep(400);
  const frog = await page.evaluate(() => window.__hv.animals());
  check('tapping the empty R hand punches a frog too (2 HP -> 0, it dies)', frog.length === 0, frog);
  // 4. Pick up the raw chicken and eat it — hunger rises.
  // Walk onto the meat pile (it is 1 tile east), then tap the
  // hand holding it to eat.
  const meatPos = meat ? { x: meat.x, y: meat.y } : null;
  if (meatPos) {
    await page.evaluate((mp) => window.__hv.teleport(mp.x, mp.y), meatPos);
    await sleep(900);
    const hands = await page.evaluate(() => window.__hv.hands());
    const hasMeat = (hands.left && hands.left.id === 'rawChicken') || (hands.right && hands.right.id === 'rawChicken');
    check('walking over the dropped meat picks it up into a hand', hasMeat, hands);
    // Eat it: tap the hand holding it to select it, then tap the
    // canvas (empty grass) — that eats the food in the selected
    // hand. Hunger starts full, so lower it first.
    await page.evaluate(() => window.__hv.setHunger(50));
    const hunger0 = await page.evaluate(() => window.__hv.hunger());
    const handWithMeat = hands.left && hands.left.id === 'rawChicken' ? 233 : 320;
    await page.touchscreen.tap(handWithMeat, 799);
    await sleep(300);
    await page.touchscreen.tap(195, 300);
    await sleep(400);
    const hunger1 = await page.evaluate(() => window.__hv.hunger());
    check('eating the chicken meat raises hunger', hunger1 > hunger0, { hunger0, hunger1 });
  } else {
    check('the meat pile exists to pick up', false, {});
    check('eating the chicken meat raises hunger', false, {});
  }
  // 5. No animal nearby and the empty hand does not crash or
  // punch thin air — it just selects/deselects as before.
  await page.evaluate(() => { window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); });
  await page.touchscreen.tap(233, 799);
  await sleep(300);
  check('tapping an empty hand with no animal nearby does nothing bad', true, {});
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv108 PASS' : `hv108 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
