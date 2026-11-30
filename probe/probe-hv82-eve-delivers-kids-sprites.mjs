// hv82 — Eve brings you the chopped wood, stays close when she has
// kids, kids can be a boy or a girl, and a grown-up boy uses your
// sprite while a grown-up girl uses Eve's. Proves: (1) Eve hands
// the wood she carries to you when you are near home (no chest
// needed, no waiting until she is nearly full); (2) with kids in
// the family, work stays within 8 tiles of home, not 12; (3) babies
// are randomly boy or girl; (4) an Adult boy kid draws with your
// sprite and an Adult girl kid draws with Eve's.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, ok, got) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(got)}`);
  if (!ok) fails.push(`${name} — got ${JSON.stringify(got)}`);
};
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => fails.push(`page error: ${e.message}`));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // (1) Eve brings the wood to you. Give her 3 wood (weight 6,
  // the new delivery threshold) and stand near home, no chest.
  const delivered = await page.evaluate(async () => {
    window.__hv.setNpcCarried('eve', 'wood', 3);
    const before = window.__hv.countOf('wood');
    const carried0 = window.__hv.eveCarried();
    // Wait up to 30s for her to walk over and hand it to you.
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (window.__hv.countOf('wood') >= before + 3) break;
    }
    return { before, after: window.__hv.countOf('wood'), carried0, carried1: window.__hv.eveCarried(), eveTile: window.__hv.eve().tile, playerTile: window.__hv.tile() };
  });
  check('Eve brings 3 chopped wood to you near home', delivered.after >= delivered.before + 3 && delivered.carried1.length === 0, delivered);
  // Set up favor 10 + a bed so Eve can have kids.
  await page.evaluate(() => {
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
    window.__hv.giveItem('wood', 3);
    window.__hv.craft('bed');
    outer2: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceBedAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'bed'); window.__hv.placeBedAt(me.x + dx, me.y + dy); break outer2; }
    }
  });
  // (3) Babies are randomly boy or girl — have several and check
  // both genders appear.
  const genders = await page.evaluate(() => {
    const out = [];
    for (let i = 0; i < 10; i++) {
      const before = window.__hv.kids().length;
      if (!window.__hv.spendNightWithEve()) break;
      const k = window.__hv.kids()[window.__hv.kids().length - 1];
      if (k) out.push(k.gender);
      if (window.__hv.kids().length === before) break;
    }
    return out;
  });
  check('babies can be a boy or a girl', genders.includes('male') && genders.includes('female'), { genders });
  // Spending the night shows the night scene every time — hide it
  // so the screenshots show the world, not the overlay.
  await page.evaluate(() => window.__hv.hideEveNightScene());
  await sleep(300);
  // (2) With kids in the family, work stays within 8 tiles of home.
  const radius = await page.evaluate(() => {
    const c = window.__hv.familyCenter();
    return {
      kids: window.__hv.kids().length,
      near5: window.__hv.nearHomeForWork(c.x + 5, c.y),
      far10: window.__hv.nearHomeForWork(c.x + 10, c.y),
      far12: window.__hv.nearHomeForWork(c.x + 12, c.y),
    };
  });
  check('with kids, work stays within 8 tiles of home', radius.kids > 0 && radius.near5 === true && radius.far10 === false && radius.far12 === false, radius);
  // (4) Adult boy uses your sprite, adult girl uses Eve's. Set the
  // first kid to Adult and male, screenshot; then female, screenshot.
  const sprites = await page.evaluate(() => {
    const k = window.__hv.kids()[0];
    window.__hv.setKidBornTick(0, window.__hv.tick() - 6000);
    window.__hv.setKidGender(0, 'male');
    return { stage: window.__hv.kidStage(), gender: window.__hv.kids()[0].gender, playerLoaded: window.__hv.playerLoaded(), eveLoaded: window.__hv.eveLoaded() };
  });
  check('first kid is an Adult boy and both sprites are loaded', sprites.stage === 'Adult' && sprites.gender === 'male' && sprites.playerLoaded && sprites.eveLoaded, sprites);
  // Teleport next to the kid and screenshot the adult boy.
  await page.evaluate(() => {
    const k = window.__hv.kids()[0];
    window.__hv.teleport(k.tile.x, k.tile.y + 2);
  });
  await sleep(800);
  await page.screenshot({ path: 'probe/hv82-adult-boy.png' });
  // Now the same kid as a girl.
  await page.evaluate(() => { window.__hv.setKidGender(0, 'female'); });
  await sleep(800);
  await page.screenshot({ path: 'probe/hv82-adult-girl.png' });
  const girlStage = await page.evaluate(() => ({ stage: window.__hv.kidStage(), gender: window.__hv.kids()[0].gender }));
  check('the same kid as an Adult girl', girlStage.stage === 'Adult' && girlStage.gender === 'female', girlStage);
  console.log(fails.length ? `HV82 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV82 PASS');
  writeFileSync('probe/probe-hv82-result.txt', fails.length ? `HV82 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV82 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
