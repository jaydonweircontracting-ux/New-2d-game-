// hv121-requirements: levels are requirements, not efficiency.
// A wood sword needs Attack 2 to craft and wield; mushroom soup
// needs Cooking 2; a higher Woodcutting level does NOT chop harder.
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
  // Sword: Attack 1 cannot craft or wield it; Attack 2 can.
  const swordRes = await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    window.__hv.placeTableAt(p.x + 2, p.y);
    window.__hv.giveItem('wood', 10);
    window.__hv.giveItem('stick', 5);
    const atk = window.__hv.skillLevel('Attack');
    const craftBefore = window.__hv.craft('woodSword');
    window.__hv.setSkillLevel('Attack', 2);
    const craftAfter = window.__hv.craft('woodSword');
    // The crafted sword lands in the empty left hand, so move it
    // to the bag first, then equip it properly.
    window.__hv.unequipHand('left');
    const equipAfter = window.__hv.equipHand('right', 'woodSword');
    return { atk, craftBefore, craftAfter, equipAfter };
  });
  // Select the right hand with a real tap, then read the damage.
  await page.touchscreen.tap(320, 799);
  const dmg = await page.evaluate(() => {
    window.__hv.setSkillLevel('Attack', 1);
    const dmgAt1 = window.__hv.playerWeaponDamage();
    window.__hv.setSkillLevel('Attack', 2);
    const dmgAt2 = window.__hv.playerWeaponDamage();
    return { dmgAt1, dmgAt2 };
  });
  const sword = { ...swordRes, ...dmg };
  check('sword cannot be crafted at Attack 1', sword.atk === 1 && sword.craftBefore === false, { sword });
  check('sword crafts at Attack 2', sword.craftAfter === true, { sword });
  check('sword equips at Attack 2', sword.equipAfter === true, { sword });
  check('sword damage is flat 6 at Attack 2 (no efficiency bonus)', sword.dmgAt2 === 6, { sword });
  // Woodcutting: a level 6 axe chop does the same 2 damage as
  // level 1 — levels never make the same action faster.
  const chop = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let r = 1; r <= 20; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = p.x + dx, y = p.y + dy;
          if (!window.__hv.isTree(x, y)) continue;
          window.__hv.teleport(x, y + 1);
          window.__hv.giveItem('woodAxe', 1);
          window.__hv.equipHand('right', 'woodAxe');
          window.__hv.setSkillLevel('Woodcutting', 1);
          window.__hv.setStamina(100);
          const hpBefore = window.__hv.treeHpAt(x, y);
          window.__hv.chopAt(x, y);
          const dmgAt1 = hpBefore - window.__hv.treeHpAt(x, y);
          window.__hv.setSkillLevel('Woodcutting', 6);
          window.__hv.setStamina(100);
          const hpMid = window.__hv.treeHpAt(x, y);
          window.__hv.chopAt(x, y);
          const dmgAt6 = hpMid - window.__hv.treeHpAt(x, y);
          return { dmgAt1, dmgAt6 };
        }
      }
    }
    return null;
  });
  check('an axe chop does 2 damage at Woodcutting 1', chop && chop.dmgAt1 === 2, { chop });
  check('an axe chop still does 2 damage at Woodcutting 6', chop && chop.dmgAt6 === 2, { chop });
  // Soup: Cooking 1 cannot cook it; Cooking 2 can. Bread needs 1.
  // Place a fresh table by the player first — the chop test above
  // teleported away from the first one.
  const cook = await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    window.__hv.placeTableAt(p.x + 2, p.y);
    window.__hv.giveItem('mushroom', 3);
    window.__hv.giveItem('woodBowl', 3);
    window.__hv.giveItem('wheat', 6);
    const soupBefore = window.__hv.craft('mushroomSoup');
    const breadAt1 = window.__hv.craft('bread');
    window.__hv.setSkillLevel('Cooking', 2);
    const soupAfter = window.__hv.craft('mushroomSoup');
    return { soupBefore, breadAt1, soupAfter };
  });
  check('mushroom soup cannot be cooked at Cooking 1', cook.soupBefore === false, { cook });
  check('bread bakes at Cooking 1', cook.breadAt1 === true, { cook });
  check('mushroom soup cooks at Cooking 2', cook.soupAfter === true, { cook });
  // The Skills tab states the rule.
  const note = await page.evaluate(() => {
    document.getElementById('hud')?.click();
    return document.querySelector('#menu-tab-content > div[data-content="skills"]')?.textContent ?? '';
  });
  check('the Skills tab says levels are requirements, not speed', note.includes('Levels are requirements, not speed'), { note: note.slice(0, 400) });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv121-requirements PASS' : `hv121-requirements FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
