// hv81 — the bed costs 3 wood now, not 5. The user had 3 wood and
// the Craft button was greyed out saying "Wood 3 of 5" — the
// required number was wrong. Proves: (1) the bed recipe needs 3
// wood; (2) with 3 wood the Craft button is enabled and the bed
// crafts; (3) with 2 wood it is still disabled.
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
  // (1) The bed recipe needs 3 wood.
  const recipe = await page.evaluate(() => {
    const r = window.__hv.recipes().find((x) => x.id === 'bed');
    return r ? r.needs : null;
  });
  check('bed recipe needs 3 wood', recipe && recipe.length === 1 && recipe[0].id === 'wood' && recipe[0].count === 3, recipe);
  // Place a table so the bed shows in the menu.
  await page.evaluate(() => {
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
  });
  const openCrafting = async () => {
    await page.evaluate(() => { document.querySelector('#hud')?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
    await sleep(300);
    await page.evaluate(() => { [...document.querySelectorAll('#menu-tabs button')].find((b) => b.dataset.tab === 'crafting')?.click(); });
    await sleep(400);
  };
  const bedRow = () => page.evaluate(() => {
    const btn = document.querySelector('button[data-craft="bed"]');
    return { disabled: btn?.disabled, note: btn?.closest('.tab-row')?.nextElementSibling?.textContent?.trim() };
  });
  // (2) With 3 wood the button is enabled and the bed crafts.
  await page.evaluate(() => { window.__hv.giveItem('wood', 3); window.__hv.equipHand('left', 'wood'); });
  await openCrafting();
  const at3 = await bedRow();
  check('with 3 wood the bed Craft button is enabled', at3.disabled === false && at3.note === 'Wood 3 of 3', at3);
  const crafted = await page.evaluate(() => {
    const before = window.__hv.countOf('bed');
    document.querySelector('button[data-craft="bed"]')?.click();
    return { before, after: window.__hv.countOf('bed'), woodLeft: window.__hv.countOf('wood') };
  });
  check('the bed crafts with 3 wood', crafted.before === 0 && crafted.after === 1 && crafted.woodLeft === 0, crafted);
  // (3) With 2 wood it is still disabled.
  await page.evaluate(() => { document.getElementById('menu-resume')?.click(); });
  await sleep(300);
  await page.evaluate(() => { window.__hv.giveItem('wood', 2); });
  await openCrafting();
  const at2 = await bedRow();
  check('with 2 wood the bed Craft button is still disabled', at2.disabled === true && at2.note === 'Wood 2 of 3', at2);
  console.log(fails.length ? `HV81 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV81 PASS');
  writeFileSync('probe/probe-hv81-result.txt', fails.length ? `HV81 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV81 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
