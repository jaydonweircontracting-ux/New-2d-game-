// hv117-shop-travel: gold, buying and selling with the trader,
// and fast travel to a settlement from the world map.
import { chromium } from 'playwright-core';
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  // --- SHOP: sell a wolf pelt (+8g), buy bread (6g) ---
  const sell = await page.evaluate(() => {
    window.__hv.giveItem('wolfPelt', 1);
    const goldBefore = window.__hv.gold();
    const ok = window.__hv.sellToShop('wolfPelt');
    return { ok, goldBefore, goldAfter: window.__hv.gold(), pelts: window.__hv.countOf('wolfPelt') };
  });
  check('selling a wolf pelt pays 8 gold', sell.ok === true && sell.goldAfter - sell.goldBefore === 8 && sell.pelts === 0, { sell });
  const buy = await page.evaluate(() => {
    const goldBefore = window.__hv.gold();
    const ok = window.__hv.buyFromShop('bread');
    return { ok, goldBefore, goldAfter: window.__hv.gold(), bread: window.__hv.countOf('bread') };
  });
  check('buying bread costs 6 gold', buy.ok === true && buy.goldBefore - buy.goldAfter === 6 && buy.bread === 1, { buy });
  // Can't buy what you can't afford.
  const broke = await page.evaluate(() => {
    window.__hv.setGold(0);
    return { ok: window.__hv.buyFromShop('bread'), gold: window.__hv.gold(), bread: window.__hv.countOf('bread') };
  });
  check('buying with no gold fails', broke.ok === false && broke.gold === 0 && broke.bread === 1, { broke });
  // The HUD shows gold, and the Shop tab lists it.
  const hud = await page.evaluate(() => document.getElementById('hud-gold')?.textContent ?? '');
  check('the HUD shows your gold', hud.includes('0g'), { hud });
  await page.evaluate(() => { window.__hv.setGold(10); document.getElementById('hud')?.click(); });
  await page.click('button[data-tab="shop"]');
  const shopText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="shop"]')?.textContent ?? '');
  check('the Shop tab shows gold, buy and sell lists', shopText.includes('Gold: 10g') && shopText.includes('Buy:') && shopText.includes('Sell'), { shopText: shopText.slice(0, 300) });
  await page.evaluate(() => { document.getElementById('menu-resume')?.click(); });
  // --- FAST TRAVEL: walk far from home, then travel back ---
  const travel = await page.evaluate(() => {
    const home = window.__hv.allSettlements().find((s) => s.id === 'home');
    const before = { x: home.x + 50, y: home.y + 30 };
    window.__hv.teleport(before.x, before.y);
    const minutesBefore = window.__hv.gameMinutes();
    const ok = window.__hv.travelToSettlement('home');
    const after = window.__hv.tile();
    const minutesAfter = window.__hv.gameMinutes();
    const dist = Math.max(Math.abs(home.x - before.x), Math.abs(home.y - before.y));
    return { ok, home: home.name, dist, before, after, minutesBefore, minutesAfter, nearTarget: Math.max(Math.abs(home.x - after.x), Math.abs(home.y - after.y)) };
  });
  check('fast travel moves you to the home settlement edge', travel.ok === true && travel.nearTarget <= 2, { travel });
  check('the trip costs 1 game minute per tile', travel.minutesAfter - travel.minutesBefore === travel.dist, { travel });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv117-shop-travel PASS' : `hv117-shop-travel FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
