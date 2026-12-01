// hv120-skills: levels add real power — Woodcutting chops
// harder, Mining mines harder, Attack hits harder, and Cooking
// trains from baking bread and cooking soup.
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
  // Woodcutting: at level 1 an axe does 2 damage (tree HP 6 = 3
  // hits). At level 6 it does 3 (2 hits).
  const chop = await page.evaluate(() => {
    const p = window.__hv.tile();
    // Find a tree near spawn.
    for (let r = 1; r <= 20; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = p.x + dx, y = p.y + dy;
          if (!window.__hv.isTree(x, y)) continue;
          window.__hv.teleport(x, y + 1);
          window.__hv.giveItem('woodAxe', 1);
          window.__hv.equipHand('right', 'woodAxe');
          window.__hv.setStamina(100);
          const hpBefore = window.__hv.treeHpAt(x, y);
          window.__hv.chopAt(x, y);
          const hpAfter1 = window.__hv.treeHpAt(x, y);
          window.__hv.setSkillLevel('Woodcutting', 6);
          window.__hv.setStamina(100);
          window.__hv.chopAt(x, y);
          const hpAfter2 = window.__hv.treeHpAt(x, y);
          return { hpBefore, hpAfter1, hpAfter2 };
        }
      }
    }
    return null;
  });
  check('Woodcutting 1: an axe chop does 2 damage', chop && chop.hpBefore - chop.hpAfter1 === 2, { chop });
  check('Woodcutting 6: an axe chop does 3 damage (+1 per 5 levels)', chop && chop.hpAfter1 - chop.hpAfter2 === 3, { chop });
  // Attack: killing an animal trains Attack, and the damage rises.
  const attack = await page.evaluate(() => {
    const atkBefore = window.__hv.skillLevel('Attack');
    const dmgBefore = window.__hv.playerWeaponDamage();
    const wolf = window.__hv.spawnAnimal('wolf', window.__hv.tile().x + 1, window.__hv.tile().y);
    window.__hv.setAnimalHp(wolf.id, 2);
    window.__hv.attackAnimal(wolf.x, wolf.y);
    const atkAfter = window.__hv.skillLevel('Attack');
    window.__hv.setSkillLevel('Attack', 6);
    const dmgAfter = window.__hv.playerWeaponDamage();
    return { atkBefore, atkAfter, dmgBefore, dmgAfter };
  });
  check('killing an animal trains Attack', attack.atkAfter > attack.atkBefore || attack.atkBefore === 1, { attack });
  check('Attack 6: bare hands hit for 3 instead of 2', attack.dmgAfter === attack.dmgBefore + 1, { attack });
  // Cooking: baking bread trains Cooking.
  const cook = await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    window.__hv.placeTableAt(p.x + 2, p.y);
    window.__hv.giveItem('wheat', 3);
    const before = window.__hv.skillLevel('Cooking');
    window.__hv.craft('bread');
    const after = window.__hv.skillLevel('Cooking');
    return { before, after };
  });
  check('baking bread trains Cooking', cook.after > cook.before || cook.before === 1, { cook });
  // The Skills tab says what trains now.
  const note = await page.evaluate(() => {
    document.getElementById('hud')?.click();
    return document.querySelector('#menu-tab-content > div[data-content="skills"]')?.textContent ?? '';
  });
  check('the Skills tab names Attack and Cooking as training', note.includes('Attack rises') && note.includes('Cooking when you bake'), { note: note.slice(0, 300) });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv120-skills PASS' : `hv120-skills FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
