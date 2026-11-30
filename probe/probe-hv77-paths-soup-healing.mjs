// hv77: v87 — dirt paths, mushroom pickup button, bowls + soup,
// hunger/healing (Minecraft-style), Craft button removed.
// Run with HV_URL='http://localhost:8902/?testmode=1'.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';

const URL = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const fails = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, ok, detail) {
  console.log(`${name}: ${JSON.stringify(detail ?? ok)}`);
  if (!ok) fails.push(`${name} — got ${JSON.stringify(detail ?? ok)}`);
}

(async () => {
  const browser = await chromium.launch({
    executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
    args: ['--no-sandbox'],
  });
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(500);

  // (1) Paths form slower: wear 10 is only 0.4 of a full path now
  // (it used to be fully formed at 10); wear 25 is a full path.
  const wearF = await page.evaluate(() => {
    const me = window.__hv.tile();
    window.__hv.setWear(me.x, me.y, 10);
    const f10 = window.__hv.wearFraction(me.x, me.y);
    window.__hv.setWear(me.x, me.y, 25);
    const f25 = window.__hv.wearFraction(me.x, me.y);
    window.__hv.setWear(me.x, me.y, 0);
    return { f10, f25 };
  });
  check('wear 10 is 0.4 of a path, wear 25 is full', Math.abs(wearF.f10 - 0.4) < 0.01 && wearF.f25 === 1, wearF);

  // (2) Decay: a faint trail (wear 2) is gone fast; a worn path
  // (wear 25) and a road (wear 50) hold for a long time.
  const decay = await page.evaluate(() => {
    const me = window.__hv.tile();
    const x = me.x, y = me.y;
    window.__hv.setWear(x, y, 2);
    for (let i = 0; i < 100; i++) window.__hv.decayWear();
    const faint = window.__hv.wearAt(x, y);
    window.__hv.setWear(x, y, 25);
    for (let i = 0; i < 100; i++) window.__hv.decayWear();
    const path = window.__hv.wearAt(x, y);
    window.__hv.setWear(x, y, 50);
    for (let i = 0; i < 100; i++) window.__hv.decayWear();
    const road = window.__hv.wearAt(x, y);
    window.__hv.setWear(x, y, 0);
    return { faint, path, road };
  });
  check('faint trail (wear 2) fades in 100 passes', decay.faint === 0, decay);
  check('worn path (wear 25) still holds after 100 passes', decay.path >= 15, decay);
  check('road (wear 50) still holds after 100 passes', decay.road >= 45, decay);

  // (3) Mushroom Pickup button: standing on a mushroom shows it;
  // tapping it picks the mushroom into a hand or the bag.
  const mush = await page.evaluate(() => {
    for (let r = 1; r <= 16; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = 32 + dx, y = 32 + dy;
        if (window.__hv.isMushroom(x, y)) return { x, y };
      }
    }
    return null;
  });
  check('mushroom near spawn', !!mush, mush);
  const mushBtn = await page.evaluate((m) => {
    window.__hv.teleport(m.x, m.y);
    return { hidden: document.getElementById('mushroom-pickup')?.hidden };
  }, mush);
  await sleep(300);
  const mushBtn2 = await page.evaluate(() => ({ hidden: document.getElementById('mushroom-pickup')?.hidden }));
  check('mushroom Pickup button shows on the mushroom', mushBtn2.hidden === false, mushBtn2);
  const picked = await page.evaluate((m) => {
    const before = window.__hv.countOf('mushroom');
    document.getElementById('mushroom-pickup')?.click();
    return { before, after: window.__hv.countOf('mushroom'), still: window.__hv.isMushroom(m.x, m.y), hidden: document.getElementById('mushroom-pickup')?.hidden };
  }, mush);
  check('Pickup button picks the mushroom', picked.after === picked.before + 1 && !picked.still, picked);
  check('button hides once the mushroom is gone', picked.hidden === true, picked);

  // (4) Wooden bowl + mushroom soup.
  const bowl = await page.evaluate(() => {
    window.__hv.giveItem('wood', 2);
    const ok = window.__hv.craft('woodBowl');
    return { ok, bowls: window.__hv.countOf('woodBowl') };
  });
  check('bowl crafts from 1 wood (basic, no table)', bowl.ok && bowl.bowls >= 1, bowl);
  const soup = await page.evaluate((m) => {
    // Place a table on a free tile next to the player so soup
    // (table-only) can cook.
    const me = window.__hv.tile();
    let placed = false;
    for (let r = 1; r <= 4 && !placed; r++) {
      for (let dy = -r; dy <= r && !placed; dy++) for (let dx = -r; dx <= r && !placed; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx, y = me.y + dy;
        if (!window.__hv.canPlaceTableAt(x, y)) continue;
        window.__hv.giveItem('craftingTable', 1);
        window.__hv.equipHand('right', 'craftingTable');
        placed = window.__hv.placeTableAt(x, y);
      }
    }
    const near = window.__hv.nearCraftingTable();
    // Get a mushroom: pick the one by spawn if it is still there,
    // else use a granted one (the recipe is what is under test).
    if (!window.__hv.isMushroom(m.x, m.y)) window.__hv.giveItem('mushroom', 1);
    else { window.__hv.teleport(m.x, m.y); window.__hv.gatherMushroom(m.x, m.y); window.__hv.teleport(me.x, me.y); }
    const ok = window.__hv.craft('mushroomSoup');
    return { placed, near, ok, soup: window.__hv.countOf('mushroomSoup'), bowls: window.__hv.countOf('woodBowl') };
  }, mush);
  check('soup cooks at a table (mushroom + bowl)', soup.placed && soup.near && soup.ok && soup.soup >= 1 && soup.bowls === 0, soup);

  // (5) Eating soup restores 30 hunger and gives the bowl back.
  const eatSoup = await page.evaluate(() => {
    window.__hv.setHunger(50);
    window.__hv.setStamina(100);
    const ok = window.__hv.eatItem('mushroomSoup');
    return { ok, hunger: window.__hv.hunger(), soup: window.__hv.countOf('mushroomSoup'), bowls: window.__hv.countOf('woodBowl') };
  });
  check('soup eats for +30 and returns the bowl', eatSoup.ok && eatSoup.hunger === 80 && eatSoup.soup === 0 && eatSoup.bowls >= 1, eatSoup);

  // (6) Eating at full hunger heals HP instead of wasting the food.
  const overflow = await page.evaluate(() => {
    window.__hv.setHunger(100);
    window.__hv.damage(20);
    const hpBefore = window.__hv.hp();
    window.__hv.giveItem('berry', 1);
    const ok = window.__hv.eatItem('berry');
    return { ok, hpBefore, hpAfter: window.__hv.hp(), hunger: window.__hv.hunger() };
  });
  check('berry at full hunger heals +15 HP', overflow.ok && overflow.hpAfter === overflow.hpBefore + 15 && overflow.hunger === 100, overflow);

  // (7) A full belly slowly heals you (and drains hunger faster
  // while it does). Ticks run at 600ms when you stand still, so
  // this waits in real time: ~33 ticks for +2 HP and -3 hunger.
  const regen = await page.evaluate(async () => {
    window.__hv.setHunger(100);
    window.__hv.damage(10);
    const hp0 = window.__hv.hp(), h0 = window.__hv.hunger();
    await new Promise((r) => setTimeout(r, 20000));
    return { hp0, h0, hp: window.__hv.hp(), hunger: window.__hv.hunger() };
  });
  check('full belly heals HP and drains hunger faster', regen.hp > regen.hp0 && regen.hunger < regen.h0, regen);
  // Heal back up so later checks are not starving.
  await page.evaluate(() => { window.__hv.heal(100); window.__hv.setHunger(100); });

  // (8) Hunger drains slowly now: 30 ticks per point, not 12.
  // After ~20 ticks (12s) the bar is still 100 (the old rate
  // would already have dropped it to 99).
  const drain = await page.evaluate(async () => {
    window.__hv.setHunger(100);
    const h0 = window.__hv.hunger();
    await new Promise((r) => setTimeout(r, 12000));
    return { h0, h: window.__hv.hunger() };
  });
  check('hunger still 100 after ~20 ticks (slow drain)', drain.h === 100, drain);

  // (9) The Craft button popup is gone.
  const craftBtn = await page.evaluate(() => document.getElementById('craft-btn'));
  check('no Craft button in the page', craftBtn === null, craftBtn !== null ? 'still there' : 'gone');

  // (10) NPCs eat soup first (best food) when hungry.
  const npcSoup = await page.evaluate(async () => {
    window.__hv.setNpcCarried('eve', 'mushroomSoup', 1);
    window.__hv.setNpcCarried('eve', 'berry', 1);
    window.__hv.setEveNeeds(20, 100, 100);
    await new Promise((r) => setTimeout(r, 1500));
    const needs = window.__hv.eveNeeds();
    return { hunger: needs.hunger, carried: window.__hv.eveCarried() };
  });
  const soupEaten = npcSoup.carried.find((s) => s.id === 'mushroomSoup');
  const berryLeft = npcSoup.carried.find((s) => s.id === 'berry');
  check('Eve eats the soup first (hunger +30), berry stays', npcSoup.hunger >= 50 && !soupEaten && !!berryLeft, npcSoup);

  console.log(fails.length === 0 ? 'HV77 PASS' : `HV77 FAIL (${fails.length})`);
  for (const f of fails) console.log('  FAIL:', f);
  writeFileSync('probe/probe-hv77-result.txt', (fails.length === 0 ? 'HV77 PASS' : `HV77 FAIL\n${fails.join('\n')}`) + '\n');
  await browser.close();
  process.exit(fails.length === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
