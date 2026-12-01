// hv109-audit: load the game, play for a while, capture every
// console error and page error. No errors = clean.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  const warnings = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); if (m.type() === 'warning') warnings.push(m.text()); });
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url() + ' ' + (r.failure()?.errorText || '')));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(2000);
  // Walk around with the D-pad, open the menu, open the world map,
  // talk to Eve, and let the world tick — the things a player does.
  await page.touchscreen.tap(105, 675); // up
  await sleep(800);
  await page.touchscreen.tap(167, 737); // right
  await sleep(800);
  await page.touchscreen.tap(105, 799); // down
  await sleep(800);
  // Open the menu (tap the HUD) and switch tabs.
  await page.touchscreen.tap(195, 60);
  await sleep(600);
  for (const tab of ['bag', 'crafting', 'skills', 'stats', 'logbook']) {
    await page.evaluate((t) => { document.querySelector(`button[data-tab="${t}"]`)?.click(); }, tab);
    await sleep(300);
  }
  await page.evaluate(() => { document.getElementById('menu-resume')?.click(); });
  await sleep(600);
  // World map.
  await page.evaluate(() => { document.querySelector('.worldmap-open')?.click(); });
  await sleep(600);
  await page.evaluate(() => { document.getElementById('worldmap-close')?.click(); });
  await sleep(600);
  // Let it run for 30 ticks (animals, NPCs, wind, hunger).
  await page.evaluate(() => window.__hv.setTimeScale(5));
  await sleep(4000);
  await page.evaluate(() => window.__hv.setTimeScale(1));
  // Save and reload (Continue) — the save/load path.
  await page.evaluate(() => window.__hv.save());
  await sleep(400);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('start-continue'), { timeout: 15000 });
  await page.evaluate(() => { document.getElementById('start-continue')?.click(); });
  await sleep(2000);
  const loaded = await page.evaluate(() => !!window.__hv && !!window.__hv.tile());
  console.log('game loaded after Continue:', loaded);
  console.log('page/console/request errors:', errors.length);
  for (const e of errors) console.log('  ERROR:', e);
  console.log('warnings:', warnings.length);
  for (const w of warnings.slice(0, 5)) console.log('  WARN:', w);
  await browser.close();
  console.log(errors.length === 0 && loaded ? 'hv109-audit PASS (no errors)' : 'hv109-audit FAIL');
  process.exit(errors.length === 0 && loaded ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
