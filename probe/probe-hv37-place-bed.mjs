// Hollowvale v42 probe — 390x844, ?testmode=1 (seed 0).
// Drag a bed from the bag to a hand, then hold-to-place it.
// Proves: (1) a crafted bed drags from the bag row onto a hand
// slot (the hand holds Bed x1, the bag empties); (2) with a bed in
// hand, pressing and holding the canvas for 250ms starts placing
// (the target tile highlights yellow, placingBed true); (3) moving
// the finger moves the highlight; (4) releasing places the bed on
// the highlighted tile (hand empty, placedBeds has it, and the bed
// renders there); (5) a placed bed blocks movement (walking into
// it stops you next to it); (6) the placed bed survives a save +
// Continue; (7) 0 errors.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const OUT = new URL('./', import.meta.url).pathname;

const errors = [];
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});
const fails = [];
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

// Chop 5 trees for 5 wood (teleport next to each one first).
for (let i = 0; i < 5; i++) {
  const tree = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let y = p.y - 20; y <= p.y + 20; y++) {
      for (let x = p.x - 20; x <= p.x + 20; x++) {
        if (window.__hv.isTree(x, y) && window.__hv.treeHpAt(x, y) > 0) return { x, y };
      }
    }
    return null;
  });
  if (!tree) { fails.push(`could not find tree ${i + 1}`); break; }
  const stand = await page.evaluate(([tx, ty]) => {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const sx = tx + dx, sy = ty + dy;
      if (!window.__hv.isWater(sx, sy) && !window.__hv.isTree(sx, sy) && !window.__hv.isBoulder(sx, sy)) return { x: sx, y: sy };
    }
    return null;
  }, [tree.x, tree.y]);
  if (!stand) { fails.push(`no walkable tile next to tree ${i + 1}`); break; }
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [stand.x, stand.y]);
  await page.waitForTimeout(300);
  await page.evaluate(([x, y]) => { window.__hv.chopAt(x, y); window.__hv.chopAt(x, y); window.__hv.chopAt(x, y); }, [tree.x, tree.y]);
}
const wood = await page.evaluate(() => window.__hv.wood());
console.log('wood:', wood);
if (wood !== 5) fails.push(`expected 5 wood, got ${wood}`);

// Craft the bed (via the hook, then check the bag).
const crafted = await page.evaluate(() => window.__hv.craft('bed'));
if (!crafted) fails.push('crafting the bed should succeed with 5 wood');
const bedInBag = await page.evaluate(() => window.__hv.bag().find((s) => s.id === 'bed')?.count ?? 0);
console.log('bed in bag:', bedInBag);
if (bedInBag !== 1) fails.push(`the bed should be in the bag, got ${bedInBag}`);

// (1) Drag the bed from the bag row onto the right hand slot.
await page.click('#hud');
await page.waitForTimeout(300);
await page.click('#menu-tabs button[data-tab="bag"]');
await page.waitForTimeout(300);
const rowBox = await page.locator('.tab-row[data-drag-item="bed"]').boundingBox();
const handBox = await page.locator('#hand-right').boundingBox();
console.log('bed row:', JSON.stringify(rowBox), 'right hand:', JSON.stringify(handBox));
if (!rowBox || !handBox) fails.push('could not find the bed row or the right hand slot');
else {
  const from = { x: rowBox.x + rowBox.width / 2, y: rowBox.y + rowBox.height / 2 };
  const to = { x: handBox.x + handBox.width / 2, y: handBox.y + handBox.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let s = 0; s <= 10; s++) {
    await page.mouse.move(from.x + ((to.x - from.x) * s) / 10, from.y + ((to.y - from.y) * s) / 10);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await page.waitForTimeout(400);
}
const afterDrag = await page.evaluate(() => ({
  hands: window.__hv.hands(),
  bedInBag: window.__hv.bag().find((s) => s.id === 'bed')?.count ?? 0,
}));
console.log('after drag:', JSON.stringify(afterDrag));
if (!afterDrag.hands.right || afterDrag.hands.right.id !== 'bed') fails.push(`the right hand should hold the bed after dragging: ${JSON.stringify(afterDrag.hands.right)}`);
if (afterDrag.bedInBag !== 0) fails.push(`the bag should be empty of beds after dragging, got ${afterDrag.bedInBag}`);
await page.click('#menu-resume');
await page.waitForTimeout(300);

// (2) Hold-to-place: press and hold on a tile the bed can go on
// (a clear grass tile a couple of tiles east of the player).
const placeTile = await page.evaluate(() => {
  const t = window.__hv.tile();
  for (let dx = 1; dx <= 4; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (window.__hv.canPlaceBedAt(t.x + dx, t.y + dy)) return { x: t.x + dx, y: t.y + dy };
    }
  }
  return null;
});
if (!placeTile) fails.push('no clear tile near the player to place the bed on');
const screenPos = await page.evaluate(([tx, ty]) => {
  const p = window.__hv.pixel();
  return {
    x: 195 + ((tx + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((ty + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
}, [placeTile.x, placeTile.y]);
console.log('placing on tile:', JSON.stringify(placeTile), 'screen:', JSON.stringify(screenPos));
await page.mouse.move(screenPos.x, screenPos.y);
await page.mouse.down();
await page.waitForTimeout(400);
const placing = await page.evaluate(() => ({
  placing: window.__hv.placingBed(),
  target: window.__hv.placeTarget(),
  held: window.__hv.heldBedHand(),
}));
console.log('while holding:', JSON.stringify(placing));
if (!placing.placing) fails.push('holding the canvas with a bed in hand should start placing (after 250ms)');
if (!placing.target || placing.target.x !== placeTile.x || placing.target.y !== placeTile.y) {
  fails.push(`the highlight should be on the held tile ${JSON.stringify(placeTile)}, got ${JSON.stringify(placing.target)}`);
}
if (placing.held !== 'right') fails.push(`the right hand should hold the bed while placing, got ${placing.held}`);

// (3) Drag the finger to a neighbouring clear tile — the
// highlight follows.
const dragTile = await page.evaluate(([px, py]) => {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (window.__hv.canPlaceBedAt(px + dx, py + dy)) return { x: px + dx, y: py + dy };
  }
  return null;
}, [placeTile.x, placeTile.y]);
if (!dragTile) fails.push('no clear tile next to the first to drag the highlight to');
const screenPos2 = await page.evaluate(([tx, ty]) => {
  const p = window.__hv.pixel();
  return {
    x: 195 + ((tx + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((ty + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
}, [dragTile.x, dragTile.y]);
await page.mouse.move(screenPos2.x, screenPos2.y);
await page.waitForTimeout(300);
const moved = await page.evaluate(() => window.__hv.placeTarget());
console.log('highlight after dragging:', JSON.stringify(moved));
if (!moved || moved.x !== dragTile.x || moved.y !== dragTile.y) {
  fails.push(`the highlight should follow the finger to ${JSON.stringify(dragTile)}, got ${JSON.stringify(moved)}`);
}

// (4) Release: the bed lands on the highlighted tile.
await page.mouse.up();
await page.waitForTimeout(400);
const placed = await page.evaluate(() => ({
  beds: window.__hv.placedBeds(),
  hands: window.__hv.hands(),
  placing: window.__hv.placingBed(),
}));
console.log('after release:', JSON.stringify(placed));
if (placed.beds.length !== 1 || placed.beds[0].x !== dragTile.x || placed.beds[0].y !== dragTile.y) {
  fails.push(`the bed should be placed on ${JSON.stringify(dragTile)}: ${JSON.stringify(placed.beds)}`);
}
if (placed.hands.right) fails.push(`the right hand should be empty after placing, got ${JSON.stringify(placed.hands.right)}`);
if (placed.placing) fails.push('placing should end on release');
await page.screenshot({ path: OUT + 'hv37-placed-bed.png' });

// (5) The placed bed blocks movement: walk east into it.
const bedTile = placed.beds[0];
await page.evaluate(([bx, by]) => window.__hv.teleport(bx - 2, by), [bedTile.x, bedTile.y]);
await page.waitForTimeout(500);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(2000);
await page.keyboard.up('ArrowRight');
const stopped = await page.evaluate(() => window.__hv.tile());
console.log('after walking east into the bed:', JSON.stringify(stopped));
if (stopped.x !== bedTile.x - 1 || stopped.y !== bedTile.y) {
  fails.push(`walking into the placed bed should stop you next to it (${bedTile.x - 1}, ${bedTile.y}), got ${JSON.stringify(stopped)}`);
}

// (6) The placed bed survives a save + Continue.
await page.click('#hud');
await page.waitForTimeout(300);
await page.click('#menu-options');
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#opt-save').click());
await page.waitForTimeout(400);
const saved = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hollowvale-save-v1') || 'null');
  return s ? s.placedBeds : null;
});
console.log('saved placedBeds:', JSON.stringify(saved));
if (!saved || saved.length !== 1) fails.push(`the save should hold the placed bed: ${JSON.stringify(saved)}`);
await page.goto(BASE.replace('?testmode=1', ''), { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(800);
const restored = await page.evaluate(() => window.__hv.placedBeds());
console.log('restored placedBeds:', JSON.stringify(restored));
if (restored.length !== 1 || restored[0].x !== bedTile.x || restored[0].y !== bedTile.y) {
  fails.push(`Continue should restore the placed bed: ${JSON.stringify(restored)}`);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv37-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
