// hv75: v85 farming + food — mushrooms, scythe, hoe, wheat, bread,
// water bottle, well, Craft button, NPC autonomy.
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

  // (1) Mushrooms: one exists near spawn, and picking it gives a mushroom.
  const mush = await page.evaluate(() => {
    for (let r = 1; r <= 16; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = 32 + dx, y = 32 + dy;
          if (window.__hv.isMushroom(x, y)) return { x, y };
        }
      }
    }
    return null;
  });
  check('mushroom near spawn', !!mush, mush);
  if (mush) {
    const picked = await page.evaluate((m) => {
      window.__hv.teleport(m.x, m.y);
      return { ok: window.__hv.gatherMushroom(m.x, m.y), count: window.__hv.countOf('mushroom'), still: window.__hv.isMushroom(m.x, m.y) };
    }, mush);
    check('pick a mushroom', picked.ok && picked.count >= 1 && !picked.still, picked);
    // Eating a mushroom restores hunger.
    const ate = await page.evaluate(() => {
      window.__hv.setHunger(50);
      const before = window.__hv.hunger();
      window.__hv.eatItem('mushroom');
      return { before, after: window.__hv.hunger(), count: window.__hv.countOf('mushroom') };
    });
    check('eat a mushroom (+10 hunger)', ate.after === ate.before + 10, ate);
  }

  // (1b) Put a crafting table by the player first — the scythe,
  // the hoe, the bread and the well are all table-only recipes.
  const table0 = await page.evaluate(() => {
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    const t = window.__hv.tile();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (window.__hv.canPlaceTableAt(t.x + dx, t.y + dy)) return { placed: window.__hv.placeTableAt(t.x + dx, t.y + dy), at: { x: t.x + dx, y: t.y + dy } };
    }
    return { placed: false };
  });
  check('crafting table placed for the table-only recipes', table0.placed, table0);
  const tableAt = table0.at;

  // (2) Scythe: craft (3 sticks + 3 stone), cut a tuft -> grass seed + wheat seed.
  const scythe = await page.evaluate(() => {
    window.__hv.giveItem('stick', 3);
    window.__hv.giveItem('stone', 3);
    const crafted = window.__hv.craft('scythe');
    window.__hv.equipHand('left', 'scythe');
    // Find a grass tuft near the player.
    const t = window.__hv.tile();
    let tuft = null;
    for (let r = 1; r <= 12 && !tuft; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (window.__hv.isTuft(t.x + dx, t.y + dy)) { tuft = { x: t.x + dx, y: t.y + dy }; break; }
        }
      }
    }
    if (!tuft) return { crafted, tuft: null };
    window.__hv.teleport(tuft.x, tuft.y);
    const cut = window.__hv.cutGrassAt(tuft.x, tuft.y);
    return { crafted, tuft, cut, grassSeed: window.__hv.countOf('grassSeed'), wheatSeed: window.__hv.countOf('wheatSeed'), tuftGone: !window.__hv.isTuft(tuft.x, tuft.y) };
  });
  check('scythe cuts grass -> seeds', scythe.crafted && scythe.cut && scythe.grassSeed >= 1 && scythe.wheatSeed >= 1 && scythe.tuftGone, scythe);

  // (3) Stone hoe + hold-to-till: craft the hoe, then hold on a grass
  // tile (real pointer events) — the tile turns into a dirt patch.
  const hoe = await page.evaluate(() => {
    window.__hv.giveItem('stone', 2);
    window.__hv.giveItem('stick', 3);
    const crafted = window.__hv.craft('stoneHoe');
    window.__hv.equipHand('left', 'stoneHoe');
    return { crafted };
  });
  check('craft a stone hoe', hoe.crafted, hoe);
  // Pick a tillable grass tile next to the player and hold on it.
  const tillTarget = await page.evaluate(() => {
    const t = window.__hv.tile();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      if (window.__hv.canTillAt(t.x + dx, t.y + dy)) return { x: t.x + dx, y: t.y + dy };
    }
    return null;
  });
  check('a tillable grass tile is next to the player', !!tillTarget, tillTarget);
  if (tillTarget) {
    // Screen position of the tile: clientX = viewW/2 +
    // ((tile+0.5)*32 - playerWorldPx) * zoom (the inverse of the
    // game's own tileAt). The canvas is 390x844 CSS px.
    const pos = await page.evaluate((tt) => {
      const px = window.__hv.pixel();
      const z = window.__hv.zoom();
      return { x: 195 + ((tt.x + 0.5) * 32 - px.x) * z, y: 422 + ((tt.y + 0.5) * 32 - px.y) * z };
    }, tillTarget);
    const canvas = await page.locator('#game').boundingBox();
    const sx = (canvas ? canvas.x : 0) + pos.x;
    const sy = (canvas ? canvas.y : 0) + pos.y;
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await sleep(400); // hold past the 250ms till timer
    await page.mouse.up();
    await sleep(300);
    const tilled = await page.evaluate((tt) => ({
      patch: window.__hv.dirtPatchAt(tt.x, tt.y),
      patches: window.__hv.dirtPatches().length,
    }), tillTarget);
    check('hold-to-till makes a dirt patch', !!tilled.patch, tilled);
  }

  // (4) Wheat: plant seeds on the patch, fast-forward 2 days, harvest.
  const wheat = await page.evaluate(() => {
    const patches = window.__hv.dirtPatches();
    if (patches.length === 0) return { patch: null };
    const p = patches[0];
    const planted = window.__hv.plantWheatAt(p.x, p.y);
    const stage0 = window.__hv.dirtPatchAt(p.x, p.y)?.stage;
    // Fast-forward 2 game days (2880 ticks) so the wheat ripens.
    const tick = window.__hv.tick();
    window.__hv.setTick(tick + 2880);
    const stage2 = window.__hv.dirtPatchAt(p.x, p.y)?.stage;
    // Harvest with the scythe in hand.
    const before = window.__hv.countOf('wheat');
    const harvested = window.__hv.harvestWheatAt(p.x, p.y);
    return { planted, stage0, stage2, harvested, wheat: window.__hv.countOf('wheat') - before };
  });
  check('wheat grows in 2 days and harvests (stage 0 -> 2, +2 wheat)', wheat.planted && wheat.stage0 === 0 && wheat.stage2 === 2 && wheat.harvested && wheat.wheat === 2, wheat);

  // (5) Bread: 3 wheat at a crafting table -> 1 bread.
  const bread = await page.evaluate(() => {
    // Put a table by the player so the table-only recipe is allowed.
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    const t = window.__hv.tile();
    let placed = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (window.__hv.canPlaceTableAt(t.x + dx, t.y + dy)) { placed = window.__hv.placeTableAt(t.x + dx, t.y + dy); if (placed) break; }
    }
    window.__hv.giveItem('wheat', 3);
    const crafted = window.__hv.craft('bread');
    return { placed, crafted, bread: window.__hv.countOf('bread'), nearTable: window.__hv.nearCraftingTable() };
  });
  check('bread bakes at a table (3 wheat -> 1 bread)', bread.placed && bread.crafted && bread.bread >= 1, bread);

  // (6) Water bottle: craft (2 wood), fill from a river, drink.
  const bottle = await page.evaluate(() => {
    window.__hv.giveItem('wood', 2);
    const crafted = window.__hv.craft('waterBottle');
    window.__hv.equipHand('left', 'waterBottle');
    // Find river water near the player (the tributary runs to (15,15)).
    let water = null;
    for (let r = 1; r <= 40 && !water; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (window.__hv.isWater(32 + dx, 32 + dy)) { water = { x: 32 + dx, y: 32 + dy }; break; }
        }
      }
    }
    if (!water) return { crafted, water: null };
    window.__hv.teleport(water.x, water.y);
    const filled = window.__hv.fillBottleAt(water.x, water.y);
    const full = window.__hv.countOf('waterBottleFull');
    window.__hv.setThirst(50);
    const before = window.__hv.thirst();
    const drank = window.__hv.drinkBottle();
    return { crafted, water, filled, full, drank, thirst: window.__hv.thirst() - before };
  });
  check('water bottle fills from a river and drinks (+20 thirst)', bottle.crafted && bottle.filled && bottle.full >= 1 && bottle.drank && bottle.thirst === 20, bottle);

  // (7) Well: craft (10 stone + 5 wood), place it, drink from it.
  // Come back by the table first — the well is a table-only recipe.
  const well = await page.evaluate((ta) => {
    if (ta) window.__hv.teleport(ta.x, ta.y);
    window.__hv.giveItem('stone', 10);
    window.__hv.giveItem('wood', 5);
    const crafted = window.__hv.craft('waterWell');
    window.__hv.equipHand('left', 'waterWell');
    const t = window.__hv.tile();
    let placed = false, spot = null;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, 2]]) {
      if (window.__hv.canPlaceWellAt(t.x + dx, t.y + dy)) { placed = window.__hv.placeWellAt(t.x + dx, t.y + dy); if (placed) { spot = { x: t.x + dx, y: t.y + dy }; break; } }
    }
    window.__hv.setThirst(50);
    const before = window.__hv.thirst();
    const drank = spot ? window.__hv.drinkFromWell(spot.x, spot.y) : false;
    return { crafted, placed, spot, drank, thirst: window.__hv.thirst() - before, wells: window.__hv.placedWells().length };
  }, tableAt);
  check('well places and drinks (+20 thirst)', well.crafted && well.placed && well.drank && well.thirst === 20, well);

  // (8) Craft button: near a table it shows; tapping it opens the
  // menu on the Crafting tab. (The player is by the table from the
  // well test.)
  const craftBtn = await page.evaluate(() => {
    const btn = document.getElementById('craft-btn');
    return { hidden: btn ? btn.hidden : null, nearTable: window.__hv.nearCraftingTable() };
  });
  check('Craft button shows near a table', !craftBtn.hidden && craftBtn.nearTable, craftBtn);
  if (!craftBtn.hidden) {
    await page.tap('#craft-btn');
    await sleep(400);
    const opened = await page.evaluate(() => {
      const overlay = document.getElementById('overlay');
      const crafting = document.querySelector('#menu-tab-content > div[data-content="crafting"]');
      return { overlayOpen: overlay ? !overlay.hidden : null, craftingVisible: crafting ? !crafting.hidden : null, tab: window.__hv.menuTab() };
    });
    check('Craft button opens the menu on the Crafting tab', opened.overlayOpen && opened.craftingVisible && opened.tab === 'crafting', opened);
    // Close the menu.
    await page.evaluate(() => { const o = document.getElementById('overlay'); if (o) o.hidden = true; });
  }

  // (9) NPC autonomy: Eve crafts a scythe from carried materials,
  // makes a water bottle, and eats a mushroom when hungry.
  const npc = await page.evaluate(() => {
    // Scythe: 3 stone + 2 wood (the wood becomes the 3 sticks).
    window.__hv.setNpcCarried('eve', 'stone', 3);
    window.__hv.setNpcCarried('eve', 'wood', 2);
    const madeScythe = window.__hv.npcCraftTool('eve', 'scythe');
    const tool = window.__hv.eveTool();
    // Bottle: 2 wood.
    window.__hv.setNpcCarried('eve', 'wood', 2);
    const madeBottle = window.__hv.npcMaybeMakeBottle('eve');
    const bottle = window.__hv.eveBottle();
    return { madeScythe, tool, madeBottle, bottle };
  });
  check('Eve crafts a scythe and a water bottle from what she carries', npc.madeScythe && npc.tool === 'scythe' && npc.madeBottle && npc.bottle === 'empty', npc);

  // Eve eats a mushroom when hungry: put a mushroom beside her, set
  // her hunger low, and watch her hunger rise as she goes and eats it.
  const eveEat = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const eve = window.__hv.eve();
    // Find a mushroom within 20 of Eve (or clear one by planting via hook is not possible — scan).
    let mush = null;
    for (let r = 1; r <= 20 && !mush; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (window.__hv.isMushroom(eve.tile.x + dx, eve.tile.y + dy)) { mush = { x: eve.tile.x + dx, y: eve.tile.y + dy }; break; }
        }
      }
    }
    if (!mush) return { mushroom: null };
    window.__hv.setEveNeeds(20, 100, 100);
    const before = window.__hv.eveNeeds().hunger;
    // Wait up to 60s for her to walk there and eat (she walks 1 tile/tick).
    for (let i = 0; i < 40; i++) {
      await sleep(1500);
      const n = window.__hv.eveNeeds();
      if (n.hunger > before) return { mushroom: mush, before, after: n.hunger, ticks: i };
    }
    return { mushroom: mush, before, after: window.__hv.eveNeeds().hunger, timeout: true };
  });
  check('Eve walks to a mushroom and eats it when hungry', !!eveEat.mushroom && eveEat.after > eveEat.before, eveEat);

  // (10) Recipes are gated: the scythe/hoe/bread/well need a table.
  const gating = await page.evaluate(() => {
    // Walk far from any table, then try the table-only recipes.
    window.__hv.teleport(100, 100);
    const nearTable = window.__hv.nearCraftingTable();
    window.__hv.giveItem('stick', 3);
    window.__hv.giveItem('stone', 3);
    window.__hv.giveItem('wood', 2);
    const scytheOk = window.__hv.craft('scythe');
    const bottleOk = window.__hv.craft('waterBottle');
    return { nearTable, scytheOk, bottleOk };
  });
  check('table-only recipes refuse away from a table (bottle is basic)', !gating.nearTable && !gating.scytheOk && gating.bottleOk, gating);

  await browser.close();
  writeFileSync('probe/probe-hv75-probe-result.txt', fails.length === 0 ? 'PROBE PASS\n' : `PROBE FAIL: ${fails.join(' | ')}\n`);
  console.log(fails.length === 0 ? 'PROBE PASS' : `PROBE FAIL: ${fails.join(' | ')}`);
  process.exit(fails.length === 0 ? 0 : 1);
})().catch((e) => {
  console.error('PROBE ERROR', e);
  writeFileSync('probe/probe-hv75-probe-result.txt', `PROBE ERROR: ${e.message}\n`);
  process.exit(1);
});
