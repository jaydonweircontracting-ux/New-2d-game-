// hv76: v86 — hammer removal, table->berry fix, tap-to-eat, slower
// trees, planks as a floor, recipe cost display.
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

  // Helper: dispatch a pointerup on the canvas at a world tile, the
  // way a finger tap does (the tap handler reads pointerup).
  async function tapTile(tx, ty) {
    await page.evaluate(({ tx, ty }) => {
      const c = document.getElementById('game');
      const r = c.getBoundingClientRect();
      const z = window.__hv.zoom();
      const p = window.__hv.pixel();
      const visW = r.width / z, visH = r.height / z;
      const camX = p.x - visW / 2, camY = p.y - visH / 2;
      const wx = (tx + 0.5) * 32, wy = (ty + 0.5) * 32;
      const clientX = r.left + (wx - camX) * z;
      const clientY = r.top + (wy - camY) * z;
      c.dispatchEvent(new PointerEvent('pointerup', { clientX, clientY, bubbles: true, pointerId: 1, pointerType: 'touch' }));
    }, { tx, ty });
    await sleep(120);
  }

  // A free clean tile near the player (no water/tree/boulder/bush/
  // tuft/flower/mushroom, no placed thing) for placing furniture.
  const free = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 8; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx, y = me.y + dy;
        if (window.__hv.isWater(x, y) || window.__hv.isTree(x, y) || window.__hv.isBoulder(x, y)) continue;
        if (window.__hv.isBush(x, y) || window.__hv.isTuft(x, y) || window.__hv.isFlower(x, y) || window.__hv.isMushroom(x, y)) continue;
        if (window.__hv.isPlacedTable(x, y) || window.__hv.isPlacedBed(x, y) || window.__hv.isPlacedChest(x, y) || window.__hv.isPlacedWall(x, y) || window.__hv.isPlacedPlank(x, y) || window.__hv.isPlacedWell(x, y)) continue;
        return { x, y };
      }
    }
    return null;
  });
  check('free tile near player', !!free, free);
  const T = free;

  // (1) Hammer removal, the real tap way: place a table, select a
  // hammer, tap the table — it comes back into the inventory.
  const hammer = await page.evaluate((T) => {
    window.__hv.teleport(T.x, T.y - 1);
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    const placed = window.__hv.placeTableAt(T.x, T.y);
    const before = window.__hv.countOf('craftingTable');
    window.__hv.giveItem('woodHammer', 1);
    window.__hv.equipHand('right', 'woodHammer');
    return { placed, before, tableThere: window.__hv.isPlacedTable(T.x, T.y) };
  }, T);
  check('table placed for hammer test', hammer.placed && hammer.tableThere, hammer);
  // Select the hammer hand (tap the right hand slot), then tap the table.
  await page.evaluate(() => {
    const el = document.getElementById('hand-right');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
  });
  await sleep(120);
  const selHammer = await page.evaluate(() => window.__hv.selectedHand());
  check('hammer hand selected', selHammer === 'right', selHammer);
  await tapTile(T.x, T.y);
  const afterHammer = await page.evaluate((T) => ({
    tableThere: window.__hv.isPlacedTable(T.x, T.y),
    back: window.__hv.countOf('craftingTable'),
  }), T);
  check('hammer tap removes table, item back', !afterHammer.tableThere && afterHammer.back >= 1, afterHammer);

  // (2) Hammer on a chest and a plank, via the hook (same path).
  const chestPlank = await page.evaluate((T) => {
    window.__hv.giveItem('chest', 1);
    window.__hv.equipHand('left', 'chest');
    const chestPlaced = window.__hv.placeChestAt(T.x, T.y);
    const chestRemoved = window.__hv.removePlacedAt(T.x, T.y);
    const chestBack = window.__hv.countOf('chest');
    window.__hv.giveItem('plank', 1);
    window.__hv.equipHand('left', 'plank');
    const plankPlaced = window.__hv.placePlankAt(T.x, T.y);
    const plankRemoved = window.__hv.removePlacedAt(T.x, T.y);
    const plankBack = window.__hv.countOf('plank');
    return { chestPlaced, chestRemoved, chestBack, chestThere: window.__hv.isPlacedChest(T.x, T.y), plankPlaced, plankRemoved, plankBack, plankThere: window.__hv.isPlacedPlank(T.x, T.y) };
  }, T);
  check('hammer removes chest, item back', chestPlank.chestPlaced && chestPlank.chestRemoved && chestPlank.chestBack >= 1 && !chestPlank.chestThere, chestPlank);
  check('hammer removes plank, item back', chestPlank.plankPlaced && chestPlank.plankRemoved && chestPlank.plankBack >= 1 && !chestPlank.plankThere, chestPlank);

  // (3) Table -> berry bug: a table cannot be placed on a bush, and
  // tapping a placed table (no hammer) gives no berry.
  const bush = await page.evaluate(() => {
    for (let r = 1; r <= 16; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = 32 + dx, y = 32 + dy;
        if (window.__hv.isBush(x, y)) return { x, y };
      }
    }
    return null;
  });
  check('bush near spawn', !!bush, bush);
  const noBerry = await page.evaluate(({ T, bush }) => {
    const tableOnBush = window.__hv.canPlaceTableAt(bush.x, bush.y);
    window.__hv.teleport(T.x, T.y - 1);
    window.__hv.giveItem('craftingTable', 1);
    window.__hv.equipHand('left', 'craftingTable');
    const placed = window.__hv.placeTableAt(T.x, T.y);
    const berriesBefore = window.__hv.countOf('berry');
    return { tableOnBush, placed, berriesBefore, tableThere: window.__hv.isPlacedTable(T.x, T.y) };
  }, { T, bush });
  check('table cannot go on a bush', noBerry.tableOnBush === false, noBerry);
  check('table placed on clean grass', noBerry.placed && noBerry.tableThere, noBerry);
  // Deselect (tap the empty right hand is not reliable — clear via a
  // tap on the selected hand again), then tap the table with no tool.
  await page.evaluate(() => {
    const el = document.getElementById('hand-left');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
  });
  await sleep(120);
  await tapTile(T.x, T.y);
  const berriesAfter = await page.evaluate((T) => ({
    berries: window.__hv.countOf('berry'),
    tableThere: window.__hv.isPlacedTable(T.x, T.y),
  }), T);
  check('tapping a table gives no berry', berriesAfter.berries === noBerry.berriesBefore && berriesAfter.tableThere, berriesAfter);
  // Clean up: remove the table with the hammer hook so later checks
  // see a clean tile.
  await page.evaluate((T) => window.__hv.removePlacedAt(T.x, T.y), T);

  // (4) Eat from hand: a berry selected, tap empty grass, hunger rises.
  const eat = await page.evaluate((T) => {
    window.__hv.setHunger(50);
    window.__hv.giveItem('berry', 2);
    window.__hv.equipHand('left', 'berry');
    return { hunger: window.__hv.hunger(), berries: window.__hv.countOf('berry') };
  }, T);
  await page.evaluate(() => {
    const el = document.getElementById('hand-left');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'touch' }));
  });
  await sleep(120);
  const selBerry = await page.evaluate(() => window.__hv.selectedHand());
  check('berry hand selected', selBerry === 'left', selBerry);
  // Tap a free tile away from the table (one tile east of T).
  await tapTile(T.x + 1, T.y);
  const ate = await page.evaluate(() => ({ hunger: window.__hv.hunger(), berries: window.__hv.countOf('berry') }));
  check('tap-to-eat: hunger +15, one berry gone', ate.hunger === 65 && ate.berries === eat.berries - 1, { before: eat, after: ate });

  // (5) Trees are slower: axe 3 hits, bare hands 6.
  const tree = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx, y = me.y + dy;
        if (window.__hv.isTree(x, y)) return { x, y };
      }
    }
    return null;
  });
  check('tree near player', !!tree, tree);
  const axeChop = await page.evaluate((tree) => {
    window.__hv.teleport(tree.x, tree.y - 1);
    window.__hv.giveItem('woodAxe', 1);
    window.__hv.equipHand('left', 'woodAxe');
    window.__hv.setStamina(100);
    const hp0 = window.__hv.treeHpAt(tree.x, tree.y);
    window.__hv.chopAt(tree.x, tree.y);
    const hp1 = window.__hv.treeHpAt(tree.x, tree.y);
    window.__hv.chopAt(tree.x, tree.y);
    const hp2 = window.__hv.treeHpAt(tree.x, tree.y);
    window.__hv.chopAt(tree.x, tree.y);
    const hp3 = window.__hv.treeHpAt(tree.x, tree.y);
    return { hp0, hp1, hp2, hp3, wood: window.__hv.countOf('wood'), still: window.__hv.isTree(tree.x, tree.y) };
  }, tree);
  check('axe: 3 hits fells a tree (6->4->2->0)', axeChop.hp0 === 6 && axeChop.hp1 === 4 && axeChop.hp2 === 2 && axeChop.hp3 <= 0 && !axeChop.still && axeChop.wood >= 1, axeChop);
  const tree2 = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 10; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx, y = me.y + dy;
        if (window.__hv.isTree(x, y)) return { x, y };
      }
    }
    return null;
  });
  check('second tree near player', !!tree2, tree2);
  const bareChop = await page.evaluate((tree) => {
    window.__hv.teleport(tree.x, tree.y - 1);
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
    window.__hv.setStamina(100);
    const hp0 = window.__hv.treeHpAt(tree.x, tree.y);
    const hps = [hp0];
    for (let i = 0; i < 6; i++) { window.__hv.chopAt(tree.x, tree.y); hps.push(window.__hv.treeHpAt(tree.x, tree.y)); }
    return { hps, wood: window.__hv.countOf('wood'), still: window.__hv.isTree(tree.x, tree.y) };
  }, tree2);
  check('bare hands: 6 hits fells a tree', bareChop.hps[0] === 6 && bareChop.hps[6] <= 0 && !bareChop.still, bareChop);

  // (6) Planks are a floor: a chest, a wall, and a well can stand on one.
  const floor = await page.evaluate((T) => {
    window.__hv.giveItem('plank', 1);
    window.__hv.equipHand('left', 'plank');
    const plankPlaced = window.__hv.placePlankAt(T.x, T.y);
    const chestOk = window.__hv.canPlaceChestAt(T.x, T.y);
    const wallOk = window.__hv.canPlaceWallAt(T.x, T.y);
    const wellOk = window.__hv.canPlaceWellAt(T.x, T.y);
    window.__hv.giveItem('chest', 1);
    window.__hv.equipHand('left', 'chest');
    const chestOnPlank = window.__hv.placeChestAt(T.x, T.y);
    const chestThere = window.__hv.isPlacedChest(T.x, T.y);
    return { plankPlaced, chestOk, wallOk, wellOk, chestOnPlank, chestThere, plankThere: window.__hv.isPlacedPlank(T.x, T.y) };
  }, T);
  check('chest/wall/well can go on a plank', floor.plankPlaced && floor.chestOk && floor.wallOk && floor.wellOk, floor);
  check('chest actually placed on the plank', floor.chestOnPlank && floor.chestThere && floor.plankThere, floor);

  // (7) Bed recipe reads clearly: "Wood N of 5", not "Wood N/5".
  // The bed only shows near a crafting table, so place one first.
  const bedSetup = await page.evaluate(() => {
    // Clear the hands first: earlier checks leave tools and food in
    // them, and a selected hand can shadow the table equip.
    window.__hv.unequipHand('left');
    window.__hv.unequipHand('right');
    const me = window.__hv.tile();
    for (let r = 1; r <= 4; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = me.x + dx, y = me.y + dy;
        if (window.__hv.canPlaceTableAt(x, y)) {
          window.__hv.giveItem('craftingTable', 1);
          window.__hv.equipHand('right', 'craftingTable');
          const placed = window.__hv.placeTableAt(x, y);
          return { placed, at: { x, y }, near: window.__hv.nearCraftingTable(), me };
        }
      }
    }
    return { placed: false, near: window.__hv.nearCraftingTable(), me };
  });
  check('table placed near player for bed check', bedSetup.placed && bedSetup.near, bedSetup);
  await page.evaluate(() => { document.querySelector('#hud')?.click(); });
  await sleep(400);
  await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="crafting"]')?.click(); });
  await sleep(300);
  const bedText = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#menu-tab-content > div[data-content="crafting"] .tab-row')];
    const bedRow = rows.find((r) => r.textContent.includes('Bed'));
    const note = bedRow?.nextElementSibling?.textContent ?? '';
    return { bedRow: bedRow?.textContent ?? null, note };
  });
  check('bed cost reads "Wood N of 5"', bedText.note.includes('Wood') && bedText.note.includes(' of 5') && !bedText.note.includes('/5'), bedText);

  console.log(fails.length === 0 ? 'HV76 PASS' : `HV76 FAIL (${fails.length})`);
  for (const f of fails) console.log('  FAIL:', f);
  writeFileSync('probe/probe-hv76-result.txt', (fails.length === 0 ? 'HV76 PASS' : `HV76 FAIL\n${fails.join('\n')}`) + '\n');
  await browser.close();
  process.exit(fails.length === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
