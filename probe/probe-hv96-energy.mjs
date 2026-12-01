// hv96: walking around home must not exhaust anyone; resting recovers to 80.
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
  await page.evaluate(() => {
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
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    for (let n = 0; n < 3; n++) { window.__hv.spendNightWithEve(); window.__hv.hideEveNightScene(); }
  });
  await sleep(500);
  const eveE = () => page.evaluate(() => window.__hv.eveNeeds().energy);
  const startE = await eveE();
  // 1. Wander 60s with 3 kids — energy must stay high (was 97 -> 21).
  await sleep(60000);
  const afterWander = await eveE();
  const kidsE = await page.evaluate(() => window.__hv.kids().map((k) => k.energy));
  check('Eve keeps her energy while living around home with kids', afterWander >= 90, { startE, afterWander, kidsE });
  // 2. Exhausted Eve rests back to 80 (was capped at 50).
  await page.evaluate(() => window.__hv.setEveNeeds(100, 100, 10));
  let rested = 10;
  for (let i = 0; i < 40; i++) {
    await sleep(2500);
    rested = await eveE();
    if (rested >= 80) break;
  }
  check('an exhausted Eve rests back to 80%', rested >= 80, { rested });
  // 3. Feeding a crying baby costs her no energy.
  const beforeFeed = await eveE();
  await page.evaluate(() => window.__hv.setKidHunger(0, 40));
  await sleep(15000);
  const afterFeed = await eveE();
  const babyHunger = await page.evaluate(() => window.__hv.kids()[0].hunger);
  check('feeding a crying baby does not drain the mother', afterFeed >= beforeFeed - 2, { beforeFeed, afterFeed, babyHunger });
  // 4. Work still costs energy (assign Eve wood, watch it fall).
  const beforeWork = await eveE();
  await page.evaluate(() => window.__hv.assignWork('eve', 'wood'));
  await sleep(30000);
  const afterWork = await eveE();
  check('working still tires her (energy is not free)', afterWork < beforeWork, { beforeWork, afterWork });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv96 PASS' : `hv96 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
