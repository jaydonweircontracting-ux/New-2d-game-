// hv99: the table gates advanced recipes again (basics only away
// from a table); Craft button stays honest; bag Drop still works.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
const BASIC_IDS = ['wall', 'plank', 'stick', 'craftingTable', 'waterBottle', 'woodBowl'];
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  const openTab = async (tab) => {
    const overlayHidden = await page.evaluate(() => document.getElementById('overlay')?.hidden ?? true);
    if (overlayHidden) {
      await page.click('#hud');
      await sleep(300);
    }
    await page.click(`button[data-tab="${tab}"]`);
    await sleep(300);
  };
  // 1. No table anywhere: only the basics show, with the table note.
  const total = await page.evaluate(() => window.__hv.recipes().length);
  await openTab('crafting');
  const shownAway = await page.evaluate(() => [...document.querySelectorAll('button[data-craft]')].map((b) => b.getAttribute('data-craft')));
  const noteAway = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="crafting"]')?.textContent ?? '');
  check('away from a table only the basics show (plank, table, wall, etc.)', shownAway.length === BASIC_IDS.length && BASIC_IDS.every((id) => shownAway.includes(id)), { shownAway, total });
  check('the "stand near a table" note is back', noteAway.includes('stand near a crafting table'), { hasNote: noteAway.includes('stand near a crafting table') });
  // 2. A bed does NOT craft away from a table.
  await page.evaluate(() => { window.__hv.giveItem('wood', 3); window.__hv.setStamina(100); });
  const bedAway = await page.evaluate(() => ({ crafted: window.__hv.craft('bed'), count: window.__hv.countOf('bed') }));
  check('a bed refuses to craft away from a table', bedAway.crafted === false && bedAway.count === 0, bedAway);
  // 3. Place a table, stand by it: the full list shows and a bed crafts.
  await page.evaluate(() => {
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
  });
  await sleep(300);
  const nearTable = await page.evaluate(() => window.__hv.nearCraftingTable());
  await page.click('button[data-tab="crafting"]');
  await sleep(300);
  const shownNear = await page.evaluate(() => document.querySelectorAll('button[data-craft]').length);
  check('near a table the full recipe list shows', nearTable === true && shownNear === total, { nearTable, shownNear, total });
  const bedNear = await page.evaluate(() => { window.__hv.giveItem('wood', 3); window.__hv.setStamina(100); return { crafted: window.__hv.craft('bed'), count: window.__hv.countOf('bed') }; });
  check('a bed crafts near a table', bedNear.crafted === true && bedNear.count === 1, bedNear);
  // 4. Craft button stays honest: disabled at 1 stamina even with materials.
  const bedBtn = await page.evaluate(() => {
    window.__hv.giveItem('wood', 3);
    window.__hv.setStamina(1);
    document.querySelector('button[data-tab="crafting"]')?.click();
    const b = document.querySelector('button[data-craft="bed"]');
    return b ? { disabled: b.disabled } : null;
  });
  check('Craft stays disabled at 1 stamina even with the wood', bedBtn !== null && bedBtn.disabled === true, bedBtn);
  // 5. Bag Drop still works.
  await page.evaluate(() => { window.__hv.giveItem('stone', 4); });
  await page.click('button[data-tab="bag"]');
  await sleep(300);
  await page.click('[data-bag-select="stone"]');
  await sleep(300);
  const dropBtnThere = await page.evaluate(() => document.querySelector('button[data-drop="stone"]') !== null);
  check('a Drop button appears for the selected bag item', dropBtnThere, { dropBtnThere });
  await page.click('button[data-drop="stone"]');
  await sleep(300);
  const afterDrop = await page.evaluate(() => {
    const piles = window.__hv.groundItems();
    const pile = piles.find((g) => g.id === 'stone');
    return { bagStone: window.__hv.countOf('stone'), pile: pile ?? null };
  });
  check('Drop takes the stack out of the bag and sets it down beside you', afterDrop.bagStone === 0 && afterDrop.pile !== null && afterDrop.pile.count === 4, afterDrop);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv99 PASS' : `hv99 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
