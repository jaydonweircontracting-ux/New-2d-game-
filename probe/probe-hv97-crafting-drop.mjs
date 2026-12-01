// hv97: every recipe crafts anywhere (no table gate); Craft button honest; bag Drop.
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
  const openTab = async (tab) => {
    const overlayHidden = await page.evaluate(() => document.getElementById('overlay')?.hidden ?? true);
    if (overlayHidden) {
      await page.click('#hud');
      await sleep(300);
    }
    await page.click(`button[data-tab="${tab}"]`);
    await sleep(300);
  };
  // 1. v99 restored the crafting-table gate: away from a table
  // only the 6 basic recipes show, with the "stand near a table"
  // note. (v97 removed the gate; v99 put it back on his word.)
  const total = await page.evaluate(() => window.__hv.recipes().length);
  await openTab('crafting');
  const shown = await page.evaluate(() => document.querySelectorAll('button[data-craft]').length);
  const note = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="crafting"]')?.textContent ?? '');
  check('only the 6 basic recipes show with no crafting table nearby', shown === 6, { shown, total });
  check('the "stand near a table" note is there', note.includes('stand near a crafting table'), { hasNote: note.includes('stand near a crafting table') });
  // 2. A non-basic recipe (bed) refuses to craft with no table.
  await page.evaluate(() => { window.__hv.giveItem('wood', 3); window.__hv.setStamina(100); });
  const crafted = await page.evaluate(() => window.__hv.craft('bed'));
  const bedCount = await page.evaluate(() => window.__hv.countOf('bed'));
  check('a bed refuses to craft with no table nearby', crafted === false && bedCount === 0, { crafted, bedCount });
  // 3. Craft button is disabled when stamina is too low, even with materials.
  // Use a BASIC recipe (plank) — it renders away from a table.
  // Set the stamina and read the button in the SAME evaluate — stamina
  // regenerates +2/tick, so a wait lets it recover past 2 first.
  const bedBtn = await page.evaluate(() => {
    window.__hv.giveItem('wood', 3);
    window.__hv.setStamina(1);
    document.querySelector('button[data-tab="crafting"]')?.click();
    const b = document.querySelector('button[data-craft="plank"]');
    return b ? { disabled: b.disabled } : null;
  });
  check('Craft stays disabled at 1 stamina even with the wood', bedBtn !== null && bedBtn.disabled === true, bedBtn);
  // ...and enabled again at full stamina with the wood.
  const bedBtn2 = await page.evaluate(() => {
    window.__hv.setStamina(100);
    document.querySelector('button[data-tab="crafting"]')?.click();
    const b = document.querySelector('button[data-craft="plank"]');
    return b ? { disabled: b.disabled } : null;
  });
  check('Craft lights up again at full stamina with the wood', bedBtn2 !== null && bedBtn2.disabled === false, bedBtn2);
  // 4. Bag Drop: the button is there, it drops the stack beside you, and you can pick it back up.
  await page.evaluate(() => { window.__hv.giveItem('stone', 4); });
  await page.click('button[data-tab="bag"]');
  await sleep(300);
  await page.click('[data-bag-select="stone"]');
  await sleep(300);
  const dropBtnThere = await page.evaluate(() => document.querySelector('button[data-drop="stone"]') !== null);
  check('a Drop button appears for the selected bag item', dropBtnThere, { dropBtnThere });
  const beforeDrop = await page.evaluate(() => ({ bagStone: window.__hv.countOf('stone'), piles: window.__hv.groundItems().length }));
  await page.click('button[data-drop="stone"]');
  await sleep(300);
  const afterDrop = await page.evaluate(() => {
    const me = window.__hv.tile();
    const piles = window.__hv.groundItems();
    const pile = piles.find((g) => g.id === 'stone');
    return { bagStone: window.__hv.countOf('stone'), pile: pile ?? null, me };
  });
  check('Drop takes the stack out of the bag and sets it down beside you', afterDrop.bagStone === 0 && afterDrop.pile !== null && afterDrop.pile.count === 4, { beforeDrop, afterDrop });
  // Pick it back up by tapping the pile (close the menu first — a
  // DOM click, not a hit-tested one, so the Resume button always
  // lands even when the panel has scrolled).
  await page.evaluate(() => document.getElementById('menu-resume')?.click());
  await sleep(300);
  const picked = await page.evaluate(() => {
    const piles = window.__hv.groundItems();
    const pile = piles.find((g) => g.id === 'stone');
    if (!pile) return { ok: false };
    window.__hv.teleport(pile.x, pile.y);
    return { ok: true, pile };
  });
  if (picked.ok) {
    await sleep(800);
    await page.touchscreen.tap(195, 422);
    await sleep(400);
    const back = await page.evaluate(() => ({ bagStone: window.__hv.countOf('stone'), piles: window.__hv.groundItems().filter((g) => g.id === 'stone').length }));
    check('tapping the dropped pile picks it back up', back.bagStone === 4 && back.piles === 0, back);
  } else {
    check('tapping the dropped pile picks it back up', false, { picked });
  }
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv97 PASS' : `hv97 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
