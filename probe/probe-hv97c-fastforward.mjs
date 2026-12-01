// hv97c: fast-forward honesty — 16 days at 1000x, the world must live those days.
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
  // Set up: one baby (hv84 setup — apple, table, bed, spend the night).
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
    window.__hv.spendNightWithEve();
    window.__hv.hideEveNightScene();
  });
  await sleep(500);
  const start = await page.evaluate(() => ({
    tick: window.__hv.tick(),
    mins: window.__hv.gameMinutes(),
    stage: window.__hv.kidStage(),
    kids: window.__hv.kids().length,
  }));
  check('a baby exists before fast-forward', start.kids >= 1 && start.stage === 'Child', start);
  // Run 1000x until the clock shows ~16 days (23040 minutes).
  await page.evaluate(() => window.__hv.setTimeScale(1000));
  let end = null;
  for (let i = 0; i < 120; i++) {
    await sleep(1000);
    end = await page.evaluate(() => ({ tick: window.__hv.tick(), mins: window.__hv.gameMinutes(), day: window.__hv.day(), stage: window.__hv.kidStage(), kids: window.__hv.kids().length }));
    if (end.mins - start.mins >= 23040) break;
  }
  await page.evaluate(() => window.__hv.setTimeScale(1));
  const dTick = end.tick - start.tick;
  const dMins = end.mins - start.mins;
  // The simulation must have lived as many ticks as the clock showed
  // minutes (within 10% — the clock and the world stay in step).
  const ratio = dTick / Math.max(1, dMins);
  check('the world lived as many ticks as the clock showed minutes', ratio >= 0.9 && ratio <= 1.1, { dTick, dMins, ratio: Math.round(ratio * 100) / 100 });
  check('the baby grew up over 16 days', end.stage === 'Adult', { stage: end.stage, day: end.day });
  // Hunger moved too: Eve lived 16 days, so her hunger is not stuck at 100.
  const eve = await page.evaluate(() => window.__hv.eveNeeds());
  check('Eve went hungry and ate over 16 days (hunger cycled)', eve.hunger < 100, eve);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv97c PASS' : `hv97c FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
