// hv110-playtest: full gameplay, content, UI and features pass.
// Loads fresh, walks, chops, crafts, opens every menu tab and the
// world map, talks to Eve, hunts an animal, eats the meat, and
// saves + reloads. Captures every page/console/request error.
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
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(800);
  // --- GAMEPLAY: movement ---
  const start = await page.evaluate(() => window.__hv.tile());
  await page.touchscreen.tap(105, 675); // D-pad up
  await sleep(700);
  const moved = await page.evaluate(() => window.__hv.tile());
  check('D-pad moves the player (up one tile)', moved.y === start.y - 1 && moved.x === start.x, { start, moved });
  // --- GAMEPLAY: chop a tree for wood ---
  const tree = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let r = 1; r <= 8; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (window.__hv.isTree(p.x + dx, p.y + dy)) return { x: p.x + dx, y: p.y + dy };
        }
      }
    }
    return null;
  });
  let wood = 0;
  if (tree) {
    // Stand one tile SOUTH of the tree (tree is to the north) —
    // the player faces up after the D-pad move above, so the
    // tree is in front and attackTreeInFront can reach it.
    await page.evaluate((t) => window.__hv.teleport(t.x, t.y + 1), tree);
    await sleep(300);
    // A tree takes 6 chops (TREE_HP 6) before it falls and gives
    // wood. Bare hands work — attackTreeInFront swings at the
    // tree in front of you.
    for (let i = 0; i < 6; i++) {
      await page.evaluate(() => window.__hv.attackTreeInFront());
      await sleep(150);
    }
    wood = await page.evaluate(() => window.__hv.countOf('wood'));
  }
  check('chopping a tree gives wood', wood > 0, { wood, tree });
  // --- CONTENT: crafting a plank (basic recipe, no table needed) ---
  const plankBefore = await page.evaluate(() => window.__hv.countOf('plank'));
  const craftedPlank = await page.evaluate(() => window.__hv.craft('plank'));
  const plankAfter = await page.evaluate(() => window.__hv.countOf('plank'));
  check('crafting a plank works (1 wood -> 4 planks)', craftedPlank === true && plankAfter > plankBefore, { plankBefore, plankAfter });
  // --- UI: every menu tab opens and shows content ---
  await page.evaluate(() => { document.getElementById('hud')?.click(); });
  await sleep(400);
  const tabs = ['bag', 'equipment', 'skills', 'stats', 'body', 'logbook', 'crafting', 'options'];
  const tabResults = {};
  for (const tab of tabs) {
    await page.evaluate((t) => { document.querySelector(`button[data-tab="${t}"]`)?.click(); }, tab);
    await sleep(300);
    tabResults[tab] = await page.evaluate((t) => {
      const el = document.querySelector(`#menu-tab-content > div[data-content="${t}"]`);
      return el ? el.textContent.trim().length : -1;
    }, tab);
  }
  const allTabsHaveContent = tabs.every((t) => tabResults[t] > 0);
  check('all 8 menu tabs open and show content', allTabsHaveContent, tabResults);
  // Skills tab shows the corrected note (not the stale one).
  const skillsText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="skills"]')?.textContent ?? '');
  check('Skills tab says Woodcutting/Mining train (not "nothing trains")', skillsText.includes('Woodcutting') && !skillsText.includes('Nothing trains'), {});
  await page.evaluate(() => { document.getElementById('menu-resume')?.click(); });
  await sleep(400);
  // --- UI: world map opens, shows roads/settlements, closes ---
  await page.evaluate(() => { document.getElementById('worldmap-btn')?.click(); });
  await sleep(500);
  const mapVisible = await page.evaluate(() => { const el = document.getElementById('worldmap-panel'); return el ? !el.hidden : false; });
  check('world map opens', mapVisible, { mapVisible });
  await page.screenshot({ path: 'probe/hv110-worldmap.png' });
  await page.evaluate(() => { document.getElementById('worldmap-close')?.click(); });
  await sleep(400);
  // --- UI: minimap is visible ---
  const minimap = await page.evaluate(() => { const el = document.getElementById('minimap'); return el ? el.getBoundingClientRect().width > 0 : false; });
  check('minimap is visible', minimap, {});
  // --- FEATURES: Eve talks and the Give panel works ---
  const eveTile = await page.evaluate(() => window.__hv.eve().tile);
  await page.evaluate((et) => window.__hv.teleport(et.x + 1, et.y), eveTile);
  await sleep(300);
  const talked = await page.evaluate(() => window.__hv.talkToEve());
  check('talking to Eve opens her dialogue', talked === true, { talked });
  await page.waitForSelector('#eve-give-item', { state: 'visible', timeout: 5000 }).catch(() => {});
  const giveVisible = await page.evaluate(() => { const el = document.getElementById('eve-give-item'); return el ? el.offsetParent !== null : false; });
  check('Eve dialogue shows the Give button', giveVisible, {});
  await page.evaluate(() => { document.getElementById('eve-close')?.click(); });
  await sleep(300);
  // --- FEATURES: animals — punch a chicken, kill it, eat the meat ---
  await page.evaluate(() => { for (const a of window.__hv.animals()) window.__hv.removeAnimal(a.id); });
  const p = await page.evaluate(() => window.__hv.tile());
  await page.evaluate((pp) => { window.__hv.spawnAnimal('chicken', pp.x + 1, pp.y); }, p);
  await page.evaluate(() => { window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); });
  await page.touchscreen.tap(233, 799); // punch with empty L hand
  await sleep(400);
  const hp1 = await page.evaluate(() => window.__hv.animals()[0]?.hp);
  await page.touchscreen.tap(233, 799);
  await sleep(400);
  const dead = await page.evaluate(() => window.__hv.animals().length);
  const piles = await page.evaluate(() => window.__hv.groundItems());
  const meat = piles.find((g) => g.id === 'rawChicken');
  check('punching a chicken twice kills it and drops raw chicken', hp1 === 1 && dead === 0 && !!meat, { hp1, dead, meat });
  // Pick up the meat and eat it.
  if (meat) {
    await page.evaluate((mp) => window.__hv.teleport(mp.x, mp.y), meat);
    await sleep(900);
    await page.evaluate(() => window.__hv.setHunger(50));
    const h0 = await page.evaluate(() => window.__hv.hunger());
    const hands = await page.evaluate(() => window.__hv.hands());
    const handX = hands.left && hands.left.id === 'rawChicken' ? 233 : 320;
    await page.touchscreen.tap(handX, 799);
    await sleep(300);
    await page.touchscreen.tap(195, 300);
    await sleep(400);
    const h1 = await page.evaluate(() => window.__hv.hunger());
    check('eating the chicken meat raises hunger', h1 > h0, { h0, h1 });
  } else {
    check('eating the chicken meat raises hunger', false, {});
  }
  // --- FEATURES: wind is alive (sway changes over time) ---
  const s1 = await page.evaluate(() => window.__hv.windSwayAt(32, 32));
  await sleep(1200);
  const s2 = await page.evaluate(() => window.__hv.windSwayAt(32, 32));
  check('wind sways (value changes over time)', Math.abs(s2 - s1) > 0.05, { s1, s2 });
  // --- FEATURES: save and reload ---
  await page.evaluate(() => window.__hv.save());
  await sleep(400);
  // Reload on the PLAIN url (no ?testmode=1 — testmode boots a
  // fresh game and ignores the save), then Continue.
  await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('start-continue'), { timeout: 15000 });
  await page.evaluate(() => { document.getElementById('start-continue')?.click(); });
  await sleep(2000);
  const loaded = await page.evaluate(() => !!window.__hv && !!window.__hv.tile());
  // The 1 wood was spent crafting the plank, so the thing that
  // must survive the save is the 4 planks it became.
  const planksAfterLoad = await page.evaluate(() => window.__hv.countOf('plank'));
  check('save + Continue reloads the game with your planks kept', loaded === true && planksAfterLoad === 4, { loaded, planksAfterLoad });
  await page.screenshot({ path: 'probe/hv110-loaded.png' });
  // --- ERRORS ---
  check('no page/console/request errors during the whole playtest', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv110-playtest PASS' : `hv110-playtest FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
