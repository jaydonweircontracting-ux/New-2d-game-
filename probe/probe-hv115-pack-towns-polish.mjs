// hv115: backpack halves your load, settlers build cottages at
// home, and the polish (HUD needs bars, first-time hint) is live.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  // --- BACKPACK: 15 wood = 30 weight, over the 20 cap ---
  const before = await page.evaluate(() => {
    window.__hv.giveItem('wood', 15);
    return { weight: window.__hv.carriedWeight(), max: window.__hv.maxCarry(), over: window.__hv.isOverencumbered(), hasPack: window.__hv.hasBackpack() };
  });
  check('15 wood (30 weight) overencumbers you', before.over === true && before.weight === 30 && before.max === 20, { before });
  // Craft a backpack: 2 leather + 4 string, at a crafting table.
  const crafted = await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    window.__hv.placeTableAt(p.x + 2, p.y);
    window.__hv.giveItem('leather', 2);
    window.__hv.giveItem('string', 4);
    const ok = window.__hv.craft('backpack');
    return { ok, hasPack: window.__hv.hasBackpack(), weight: window.__hv.carriedWeight(), over: window.__hv.isOverencumbered() };
  });
  check('a backpack crafts at a table (2 leather + 4 string)', crafted.ok === true && crafted.hasPack === true, { crafted });
  check('with a backpack the same load weighs half and you are free', crafted.weight === 16 && crafted.over === false, { crafted });
  // --- SETTLER BUILD: a grown kid with 5 wood + 2 stone builds a cottage at home ---
  const built = await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('bed', 1);
    window.__hv.equipHand('left', 'bed');
    if (window.__hv.placedBeds().length === 0) window.__hv.placeBedAt(p.x - 2, p.y);
    const et = window.__hv.eve().tile;
    window.__hv.teleport(et.x + 1, et.y);
    for (let i = 0; i < 12; i++) window.__hv.talkToEve();
    window.__hv.spendNightWithEve();
    document.getElementById('eve-close')?.click();
    document.getElementById('eve-night-close')?.click();
    if (window.__hv.kids().length === 0) return { error: 'no kid born' };
    const now = window.__hv.tick();
    window.__hv.setKidBornTick(0, now - 6000); // Adult
    window.__hv.setKidCarried(0, 'wood', 5);
    window.__hv.setKidCarried(0, 'stone', 2);
    const beforeCount = window.__hv.placedBuildings().length;
    window.__hv.checkSettlements();
    const afterCount = window.__hv.placedBuildings().length;
    const kid = window.__hv.kids()[0];
    return { beforeCount, afterCount, kidCarried: kid.carried, buildings: window.__hv.placedBuildings() };
  });
  check('a kid was born for the town test', !built.error, { built });
  check('a grown kid with 5 wood + 2 stone builds a cottage at home', !built.error && built.afterCount === built.beforeCount + 1, { built });
  // --- POLISH: HUD needs bars + first-time hint ---
  const hud = await page.evaluate(() => ({
    hunger: !!document.getElementById('hunger-fill'),
    thirst: !!document.getElementById('thirst-fill'),
    stamina: !!document.getElementById('stamina-fill'),
    hungerText: document.getElementById('hunger-text')?.textContent,
  }));
  check('HUD shows hunger, thirst and stamina bars', hud.hunger && hud.thirst && hud.stamina, { hud });
  await sleep(3000);
  const toast = await page.evaluate(() => document.getElementById('toast')?.textContent ?? '');
  check('a first-time hint shows for a new game', toast.includes('Chop a tree') && toast.includes('Eve'), { toast });
  await page.screenshot({ path: 'probe/hv115-hud.png' });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv115-pack-towns-polish PASS' : `hv115-pack-towns-polish FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
