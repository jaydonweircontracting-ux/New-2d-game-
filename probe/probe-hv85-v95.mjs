// hv85 — v95: planks (save cleanup + rejection), grown-kid work,
// kids stay near Mom, idle stillness, and the hunger rework
// (HP floor 10%, a full belly heals, hunger drains slower).
// Proves: (1) a plank cannot be placed on a flower or under a
// table; (2) a save holding a bad plank (from before the rule)
// loads clean — the plank is gone and the flower is back; (3) a
// young kid's dialogue hides the work buttons and says they are
// too young, while a grown kid's shows them; (4) a grown kid
// given a wood job actually gathers wood; (5) Eve and a kid
// stand still when idle (no floating bob); (6) starving drops HP
// only to 10% of max, never to 1; (7) a full belly heals HP;
// (8) hunger drains once per 60 ticks, not once per 30.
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

  // (1) Plank on a flower / under a table is rejected.
  const plank = await page.evaluate(() => {
    const me = window.__hv.tile();
    let flower = null;
    outer: for (let r = 1; r <= 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isFlower(me.x + dx, me.y + dy)) { flower = { x: me.x + dx, y: me.y + dy }; break outer; }
    }
    if (!flower) return { flower: null };
    // A table to test against.
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    let table = null;
    outer2: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { table = { x: me.x + dx, y: me.y + dy }; break outer2; }
    }
    if (table) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(table.x, table.y); }
    const onFlower = window.__hv.canPlacePlankAt(flower.x, flower.y);
    const placedFlower = window.__hv.placePlankAt(flower.x, flower.y);
    const onTable = table ? window.__hv.canPlacePlankAt(table.x, table.y) : null;
    const placedTable = table ? window.__hv.placePlankAt(table.x, table.y) : null;
    return { flower, onFlower, placedFlower, flowerStillThere: window.__hv.isFlower(flower.x, flower.y), table, onTable, placedTable, tableStillThere: table ? window.__hv.isPlacedTable(table.x, table.y) : null };
  });
  check('plank on a flower is rejected', plank.flower && plank.onFlower === false && plank.placedFlower === false && plank.flowerStillThere === true, plank);
  check('plank under a table is rejected', plank.table && plank.onTable === false && plank.placedTable === false && plank.tableStillThere === true, plank);

  // (2) A save holding a bad plank (from before the rule) loads
  // clean: the plank is gone and the flower is back. Write the
  // bad plank into the save, reload the plain URL, Continue.
  const bad = await page.evaluate(() => {
    window.__hv.save();
    const raw = localStorage.getItem('hollowvale-save-v1');
    if (!raw) return { saved: false };
    const save = JSON.parse(raw);
    const me = window.__hv.tile();
    let flower = null;
    outer: for (let r = 1; r <= 10; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isFlower(me.x + dx, me.y + dy)) { flower = { x: me.x + dx, y: me.y + dy }; break outer; }
    }
    if (!flower) return { saved: true, flower: null };
    save.placedPlanks = save.placedPlanks || [];
    save.placedPlanks.push([flower.x, flower.y]);
    localStorage.setItem('hollowvale-save-v1', JSON.stringify(save));
    return { saved: true, flower };
  });
  let cleaned = { skipped: true };
  if (bad.flower) {
    await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#start-continue', { timeout: 10000 });
    await page.click('#start-continue');
    await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
    await sleep(400);
    cleaned = await page.evaluate((f) => {
      const planks = window.__hv.placedPlanks();
      return { badPlankGone: !planks.some((p) => p.x === f.x && p.y === f.y), flowerBack: window.__hv.isFlower(f.x, f.y) };
    }, bad.flower);
  }
  check('a bad plank from an old save is cleaned on load, flower back', cleaned.badPlankGone === true && cleaned.flowerBack === true, cleaned);

  // Back to a fresh testmode world for the rest.
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);

  // Set up: favor 10 + a bed + a table, have one baby.
  await page.evaluate(() => {
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
    window.__hv.giveItem('wood', 3);
    window.__hv.craft('bed');
    outer2: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceBedAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'bed'); window.__hv.placeBedAt(me.x + dx, me.y + dy); break outer2; }
    }
    window.__hv.spendNightWithEve();
    window.__hv.hideEveNightScene();
  });
  await sleep(300);

  // (3) A young kid's dialogue hides the work buttons.
  const young = await page.evaluate(() => {
    const kid = window.__hv.kids()[0];
    window.__hv.teleport(kid.tile.x, kid.tile.y + 1);
    const ok = window.__hv.talkToKid(0);
    const woodBtn = document.getElementById('kid-work-wood');
    const text = document.getElementById('kid-work-text')?.textContent ?? '';
    const assigned = window.__hv.assignWork('kid', 'wood');
    return { ok, stage: window.__hv.kidStageAt(0), woodHidden: woodBtn ? woodBtn.hidden : null, text, assigned };
  });
  check('a young kid cannot be given work (buttons hidden, assign refused)', young.ok === true && young.stage === 'Child' && young.woodHidden === true && /Too young/.test(young.text) && young.assigned === false, young);

  // (4) A grown kid shows the work buttons and actually gathers.
  const grown = await page.evaluate(async () => {
    const t = window.__hv.tick();
    window.__hv.setKidBornTick(0, t - 6000);
    const ok = window.__hv.talkToKid(0);
    const woodBtn = document.getElementById('kid-work-wood');
    const assigned = window.__hv.assignWork('kid', 'wood');
    // Close the panel — a kid does not walk away mid-conversation.
    document.getElementById('kid-close')?.click();
    let wood = 0;
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const k = window.__hv.kids()[0];
      wood = (k.carried.find((c) => c.id === 'wood')?.count ?? 0);
      if (wood >= 1) break;
    }
    const end = window.__hv.kids()[0];
    return { ok, stage: window.__hv.kidStageAt(0), woodHidden: woodBtn ? woodBtn.hidden : null, assigned, wood, work: end.work, tile: end.tile };
  });
  check('a grown kid shows work buttons and gathers wood when assigned', grown.stage === 'Adult' && grown.woodHidden === false && grown.assigned === true && grown.wood >= 1, grown);

  // (5) Idle stillness: Eve and the kid do not bob while idle.
  // Opening their dialogue pins them in place, so teleport
  // beside each one first — then wait a tick, so the pin has
  // taken effect and any step in progress has settled, before
  // sampling the drawn top twice.
  const still = await page.evaluate(async () => {
    const eve = window.__hv.eve();
    window.__hv.teleport(eve.tile.x, eve.tile.y + 1);
    const talked = window.__hv.talkToEve();
    await new Promise((r) => setTimeout(r, 800));
    const e1 = window.__hv.eveDrawTop();
    await new Promise((r) => setTimeout(r, 400));
    const e2 = window.__hv.eveDrawTop();
    const kid = window.__hv.kids()[0];
    window.__hv.teleport(kid.tile.x, kid.tile.y + 1);
    const talkedKid = window.__hv.talkToKid(0);
    await new Promise((r) => setTimeout(r, 800));
    const k1 = window.__hv.kidDrawTop(0);
    await new Promise((r) => setTimeout(r, 400));
    const k2 = window.__hv.kidDrawTop(0);
    return { talked, e1, e2, talkedKid, k1, k2 };
  });
  check('Eve and a kid stand still when idle (draw top unchanged)', still.talked === true && still.e1 === still.e2 && still.talkedKid === true && still.k1 === still.k2 && still.e1 !== 0 && still.k1 !== null, still);

  // (6) Starving drops HP only to 10% of max, never to 1.
  const floor = await page.evaluate(async () => {
    window.__hv.damage(85); // HP 100 -> 15
    window.__hv.setHunger(0);
    window.__hv.setThirst(100);
    let hp = window.__hv.hp();
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 200));
      hp = window.__hv.hp();
      if (hp <= 10) break;
    }
    const atFloor = hp;
    await new Promise((r) => setTimeout(r, 10000));
    return { atFloor, stillThere: window.__hv.hp() };
  });
  check('starving stops HP at 10 (10% of max), not 1', floor.atFloor === 10 && floor.stillThere === 10, floor);

  // (7) A full belly heals HP back.
  const heal = await page.evaluate(async () => {
    const before = window.__hv.hp();
    window.__hv.setHunger(100);
    await new Promise((r) => setTimeout(r, 30000));
    return { before, after: window.__hv.hp(), hunger: window.__hv.hunger() };
  });
  check('a full belly heals HP', heal.before === 10 && heal.after > 10 && heal.hunger >= 90, heal);

  // (8) Hunger drains once per 60 ticks, not once per 30: at tick
  // 60 it drops one, at tick 90 it does not drop (the old rate
  // would have dropped at 90 too).
  const drain = await page.evaluate(async () => {
    window.__hv.setHunger(100);
    const waitTick = async (target) => {
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (window.__hv.tick() >= target) return window.__hv.tick();
      }
      return window.__hv.tick();
    };
    window.__hv.setTick(59);
    await waitTick(61);
    const after60 = window.__hv.hunger();
    window.__hv.setTick(89);
    await waitTick(91);
    const after90 = window.__hv.hunger();
    return { after60, after90 };
  });
  check('hunger drains at tick 60 but not at tick 90 (once per 60 ticks)', drain.after60 === 99 && drain.after90 === 99, drain);

  writeFileSync('probe/probe-hv85-result.txt', fails.length === 0 ? 'hv85 PASS\n' : `hv85 FAIL\n${fails.join('\n')}\n`);
  console.log(fails.length === 0 ? 'hv85 PASS' : `hv85 FAIL (${fails.length})`);
  await browser.close();
  process.exit(fails.length === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
