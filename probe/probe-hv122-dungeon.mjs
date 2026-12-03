// hv122-dungeon: Stone Soup — the staircase by the spawn leads
// down into a separate underground chunk area. Enter by walking
// onto it, walk the stone grid, fight monsters, pick up gold,
// climb back up, and have it all survive save/load.
import { chromium } from 'playwright-core';
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });

  // The staircase sits by the spawn, on dry walkable ground.
  const stairs = await page.evaluate(() => window.__hv.dungeonStairs());
  const stairsOk = await page.evaluate((s) => {
    const d = Math.max(Math.abs(s.x - 32), Math.abs(s.y - 32));
    return { d, water: window.__hv.isWater(s.x, s.y), tree: window.__hv.isTree(s.x, s.y) };
  }, stairs);
  check('staircase is by the spawn on dry ground', stairsOk.d <= 10 && !stairsOk.water && !stairsOk.tree, { stairs, stairsOk });

  // Walk onto the staircase for real: stand beside it, press the
  // D-pad toward it, and you are in the dungeon.
  const dirToStairs = await page.evaluate((s) => {
    const p = window.__hv.tile();
    const dx = s.x - p.x, dy = s.y - p.y;
    // Stand one tile west of the stairs (or north if that is water).
    const stand = { x: s.x - 1, y: s.y };
    if (window.__hv.isWater(stand.x, stand.y) || window.__hv.isTree(stand.x, stand.y)) stand.x = s.x, stand.y = s.y - 1;
    window.__hv.teleport(stand.x, stand.y);
    return { stand, dx: s.x - stand.x, dy: s.y - stand.y };
  }, stairs);
  const dpad = dirToStairs.dx === 1 ? [167, 737] : dirToStairs.dx === -1 ? [43, 737] : dirToStairs.dy === 1 ? [105, 799] : [105, 675];
  await page.touchscreen.tap(dpad[0], dpad[1]);
  await sleep(900);
  const entered = await page.evaluate(() => ({ inside: window.__hv.insideDungeon(), dt: window.__hv.dungeonTile(), layout: window.__hv.dungeonLayout() }));
  check('walking onto the staircase enters the dungeon', entered.inside === true && entered.dt.x === entered.layout.stairs.x && entered.dt.y === entered.layout.stairs.y, { entered });

  // The dungeon is a real place: rooms, monsters, gold.
  const contents = await page.evaluate(() => ({
    w: window.__hv.dungeonLayout().w,
    h: window.__hv.dungeonLayout().h,
    monsters: window.__hv.dungeonMonsters(),
    loot: window.__hv.dungeonLoot(),
  }));
  const kinds = [...new Set(contents.monsters.map((m) => m.kind))];
  check('dungeon has monsters and gold', contents.w === 40 && contents.h === 28 && contents.monsters.length >= 5 && contents.loot.filter((g) => g.id === 'gold').length >= 3, { monsters: contents.monsters.length, kinds, goldPiles: contents.loot.filter((g) => g.id === 'gold').length });

  // Movement: a floor step moves you, a wall step does not. The
  // stairs sit mid-room, so first move to a floor tile beside a
  // wall, then step into the wall.
  const wallSpot = await page.evaluate(() => {
    const layout = window.__hv.dungeonLayout();
    for (let y = 1; y < layout.h - 1; y++) {
      for (let x = 1; x < layout.w - 1; x++) {
        if (!window.__hv.dungeonWalkable(x, y)) continue;
        const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
        const wallDir = dirs.find((d) => !window.__hv.dungeonWalkable(x + d.dx, y + d.dy));
        if (!wallDir) continue;
        const floorDir = dirs.find((d) => d !== wallDir && window.__hv.dungeonWalkable(x + d.dx, y + d.dy));
        if (!floorDir) continue;
        window.__hv.setDungeonTile(x, y);
        return { t: { x, y }, wallDir, floorDir };
      }
    }
    return null;
  });
  if (wallSpot) {
    const dpad2 = wallSpot.floorDir.dx === 1 ? [167, 737] : wallSpot.floorDir.dx === -1 ? [43, 737] : wallSpot.floorDir.dy === 1 ? [105, 799] : [105, 675];
    await page.touchscreen.tap(dpad2[0], dpad2[1]);
    await sleep(900);
    const after = await page.evaluate(() => window.__hv.dungeonTile());
    check('a floor step moves you in the dungeon', after.x === wallSpot.t.x + wallSpot.floorDir.dx && after.y === wallSpot.t.y + wallSpot.floorDir.dy, { before: wallSpot.t, after });
    // Step back, then into the wall.
    const dpadBack = wallSpot.floorDir.dx === 1 ? [43, 737] : wallSpot.floorDir.dx === -1 ? [167, 737] : wallSpot.floorDir.dy === 1 ? [105, 675] : [105, 799];
    await page.touchscreen.tap(dpadBack[0], dpadBack[1]);
    await sleep(900);
    const back = await page.evaluate(() => window.__hv.dungeonTile());
    const dpad3 = wallSpot.wallDir.dx === 1 ? [167, 737] : wallSpot.wallDir.dx === -1 ? [43, 737] : wallSpot.wallDir.dy === 1 ? [105, 799] : [105, 675];
    await page.touchscreen.tap(dpad3[0], dpad3[1]);
    await sleep(900);
    const afterWall = await page.evaluate(() => window.__hv.dungeonTile());
    check('a wall step does not move you', afterWall.x === back.x && afterWall.y === back.y, { before: back, after: afterWall });
  } else {
    check('a floor step moves you in the dungeon', false, { wallSpot });
    check('a wall step does not move you', false, { wallSpot });
  }

  // Combat: stand next to a slime, swing a sword, it takes damage
  // and dies, and its loot drops on the dungeon floor.
  const fight = await page.evaluate(() => {
    const monsters = window.__hv.dungeonMonsters();
    const m = monsters.find((x) => x.kind === 'slime') ?? monsters[0];
    // Stand on a walkable floor tile next to it.
    const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
    const spot = dirs.map((d) => ({ x: m.x + d.dx, y: m.y + d.dy })).find((s) => window.__hv.dungeonWalkable(s.x, s.y));
    window.__hv.setDungeonTile(spot.x, spot.y);
    window.__hv.setSkillLevel('Attack', 2);
    window.__hv.giveItem('woodSword', 1);
    window.__hv.equipHand('right', 'woodSword');
    return { m, spot };
  });
  await page.touchscreen.tap(320, 799); // select the right hand and swing
  await sleep(400);
  const afterHit = await page.evaluate((id) => {
    const m = window.__hv.dungeonMonsters().find((x) => x.id === id);
    return m ? { hp: m.hp } : null;
  }, fight.m.id);
  check('a sword swing hurts a dungeon monster', afterHit && afterHit.hp < fight.m.hp, { before: fight.m.hp, afterHit });
  // Finish it off with the attack hook (the right hand is selected).
  await page.evaluate((id) => {
    let guard = 0;
    while (window.__hv.dungeonMonsters().some((x) => x.id === id) && guard++ < 10) {
      const m = window.__hv.dungeonMonsters().find((x) => x.id === id);
      window.__hv.attackAnimal(m.x, m.y);
    }
  }, fight.m.id);
  const monsterGone = await page.evaluate((id) => !window.__hv.dungeonMonsters().some((x) => x.id === id), fight.m.id);
  const lootCount = await page.evaluate(() => window.__hv.dungeonLoot().length);
  check('killing a dungeon monster drops loot on the dungeon floor', monsterGone && lootCount > 0, { monsterGone, lootCount });

  // Gold: walk onto a gold pile and your purse grows.
  const goldBefore = await page.evaluate(() => window.__hv.gold());
  const goldPile = await page.evaluate(() => {
    const pile = window.__hv.dungeonLoot().find((g) => g.id === 'gold');
    if (!pile) return null;
    window.__hv.setDungeonTile(pile.x, pile.y);
    return pile;
  });
  await sleep(900); // a tick picks the pile up
  const goldAfter = await page.evaluate(() => window.__hv.gold());
  check('walking onto a gold pile adds it to your purse', !!goldPile && goldAfter === goldBefore + goldPile.count, { goldBefore, goldAfter, pile: goldPile });

  // Climb back up: stand beside the stairs, step onto them.
  const exit = await page.evaluate(() => {
    const layout = window.__hv.dungeonLayout();
    const s = layout.stairs;
    const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
    const spot = dirs.map((d) => ({ x: s.x + d.dx, y: s.y + d.dy })).find((t) => window.__hv.dungeonWalkable(t.x, t.y));
    window.__hv.setDungeonTile(spot.x, spot.y);
    return { s, spot, dx: s.x - spot.x, dy: s.y - spot.y };
  });
  const dpadExit = exit.dx === 1 ? [167, 737] : exit.dx === -1 ? [43, 737] : exit.dy === 1 ? [105, 799] : [105, 675];
  await page.touchscreen.tap(dpadExit[0], dpadExit[1]);
  await sleep(900);
  const exited = await page.evaluate(() => {
    const s = window.__hv.dungeonStairs();
    const t = window.__hv.tile();
    const d = Math.max(Math.abs(t.x - s.x), Math.abs(t.y - s.y));
    return { inside: window.__hv.insideDungeon(), tile: t, adjacent: d === 1, stairs: s };
  });
  check('stepping on the stairs climbs back to the surface', exited.inside === false && exited.adjacent, { exited });

  // Save/load: go back down, save, reload, and you are still down
  // there with the dungeon as you left it.
  await page.evaluate(() => window.__hv.enterDungeon());
  await page.evaluate(() => window.__hv.save());
  await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#start-continue'), { timeout: 15000 });
  await page.click('#start-continue');
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  const reloaded = await page.evaluate(() => ({
    inside: window.__hv.insideDungeon(),
    dt: window.__hv.dungeonTile(),
    monsters: window.__hv.dungeonMonsters().length,
    stairs: window.__hv.dungeonStairs(),
  }));
  check('save/load keeps you in the dungeon with its monsters', reloaded.inside === true && reloaded.monsters >= 4, { reloaded });

  check('no page errors', errors.length === 0, { errors });
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'HV122 ALL PASS' : `HV122 ${failed} FAILURES`);
  await browser.close();
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error('PROBE ERROR', e); process.exit(2); });
