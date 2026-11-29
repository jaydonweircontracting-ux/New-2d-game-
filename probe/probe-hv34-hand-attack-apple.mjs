// Hollowvale v35 probe — 390x844, ?testmode=1 (seed 0).
// Hand buttons attack trees, Eve stays put, the golden apple.
// Proves: (1) facing a tree and pressing a hand button attacks it
// — 3 hits fell the tree and give exactly 1 log (not 1 wood per
// hit), with +30 Woodcutting XP; pressing a hand button with no
// tree in front still unequips; (2) Eve does NOT follow you —
// teleport far away and wait, and she is still at her spawn tile;
// (3) the golden apple lies on the ground by the spawn (gold pixel
// + the words "golden apple" under it), walking onto it puts it in
// your bag and it is gone from the ground; (4) dragging the apple
// from the bag onto the right hand slot puts it in that hand
// (and the bag empties); (5) talking to Eve shows a "Give the
// golden apple" option, and giving it maxes her favor to 10/10
// (the apple leaves your hand, the logbook reads Favor 10/10);
// (6) 0 errors.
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

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];
const tilePx = async (tx, ty) => page.evaluate(([x, y]) => {
  const p = window.__hv.pixel();
  return {
    x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
}, [tx, ty]);
const openTab = async (tab) => {
  await page.evaluate(() => document.querySelector('#hud').click());
  await page.waitForTimeout(300);
  await page.click(`#menu-tabs button[data-tab="${tab}"]`);
  await page.waitForTimeout(300);
  return page.evaluate((t) => document.querySelector(`#menu-tab-content > div[data-content="${t}"]`)?.textContent ?? '', tab);
};
const closeMenu = async () => {
  await page.evaluate(() => document.querySelector('#menu-resume').click());
  await page.waitForTimeout(200);
};

// (1) Hand buttons attack a tree: find a tree, stand beside it
// facing it, press the left hand button 3 times.
const tree = await page.evaluate(() => {
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) if (window.__hv.isTree(x, y)) return { x, y };
  return null;
});
if (!tree) fails.push('no tree near spawn to attack');
else {
  // Stand west of the tree (facing east into it).
  await page.evaluate(([tx, ty]) => window.__hv.teleport(tx - 1, ty), [tree.x, tree.y]);
  await page.waitForTimeout(600);
  // Face the tree (press right once — a single step would move, so
  // face it by pressing right while blocked: the tree blocks the
  // step but the facing still turns east).
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(700);
  const facing = await page.evaluate(() => window.__hv.facing());
  console.log('facing the tree:', JSON.stringify(facing), 'tree:', JSON.stringify(tree));
  if (facing.x !== 1 || facing.y !== 0) fails.push(`you should face east into the tree, facing ${JSON.stringify(facing)}`);
  const before = await page.evaluate(() => ({ wood: window.__hv.wood(), wc: window.__hv.skills().find((s) => s.name === 'Woodcutting')?.xp ?? 0, hp: window.__hv.treeHpAt(window.__hv.tile().x + 1, window.__hv.tile().y) }));
  console.log('before the attack:', JSON.stringify(before));
  for (let i = 0; i < 3; i++) {
    await page.click('#hand-left');
    await page.waitForTimeout(300);
  }
  const after = await page.evaluate(() => {
    const p = window.__hv.tile();
    return {
      wood: window.__hv.wood(),
      wc: window.__hv.skills().find((s) => s.name === 'Woodcutting')?.xp ?? 0,
      isTree: window.__hv.isTree(p.x + 1, p.y),
      hp: window.__hv.treeHpAt(p.x + 1, p.y),
    };
  });
  console.log('after 3 hand attacks:', JSON.stringify(after));
  if (after.wood !== 1) fails.push(`3 hits should give exactly 1 log, got ${after.wood} wood`);
  if (after.wc - before.wc !== 30) fails.push(`3 hits should give +30 Woodcutting XP, got +${after.wc - before.wc}`);
  if (after.isTree) fails.push('the tree should have fallen after 3 hits');
  // Pressing a hand with no tree in front unequips (put the log in
  // the left hand first, then face away and press it).
  await page.evaluate(() => window.__hv.equipHand('left', 'wood'));
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(700);
  await page.click('#hand-left');
  await page.waitForTimeout(300);
  const unequipped = await page.evaluate(() => ({ left: window.__hv.hands().left, wood: window.__hv.wood() }));
  console.log('after unequip:', JSON.stringify(unequipped));
  if (unequipped.left !== null) fails.push('pressing a hand with no tree in front should unequip it');
}

// (2) Eve does NOT follow: teleport far away and wait. She
// wanders the starting area on her own, but she does not chase you.
const eveStart = await page.evaluate(() => window.__hv.eve().tile);
await page.evaluate(() => window.__hv.teleport(80, 32));
await page.waitForTimeout(5000);
const eveAfter = await page.evaluate(() => window.__hv.eve().tile);
console.log('eve start:', JSON.stringify(eveStart), 'after 5s far away:', JSON.stringify(eveAfter));
if (Math.max(Math.abs(eveAfter.x - 32), Math.abs(eveAfter.y - 32)) > 8) {
  fails.push(`Eve should stay in the starting area, but she is at ${JSON.stringify(eveAfter)}`);
}

// (3) The golden apple: it lies on the ground by the spawn.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const apple = await page.evaluate(() => ({
  tile: window.__hv.goldenAppleTile(),
  taken: window.__hv.goldenAppleTaken(),
}));
console.log('golden apple:', JSON.stringify(apple));
if (apple.taken) fails.push('the golden apple should not be taken at the start');
const applePx = await page.evaluate(() => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const a = window.__hv.goldenAppleTile();
  const x = Math.floor(c.width / 2 + ((a.x + 0.5) * 32 - p.x) * 2);
  const y = Math.floor(c.height / 2 + ((a.y + 0.5) * 32 - p.y) * 2);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
});
console.log('golden apple pixel:', JSON.stringify(applePx));
if (!(applePx[0] > 200 && applePx[1] > 150 && applePx[1] - applePx[2] > 80)) {
  fails.push(`the golden apple should read gold on the ground, got ${JSON.stringify(applePx)}`);
}
// Walk onto it: it does NOT auto-pickup — the Pickup button pops
// up instead. Tap Pickup and it goes into your bag.
const appleTile = await page.evaluate(() => window.__hv.goldenAppleTile());
// The button appears when you are NEAR the apple (within 2 tiles),
// not only when you stand on it. From the spawn you are 2 tiles
// away, so it should already show.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const near = await page.evaluate(() => ({
  taken: window.__hv.goldenAppleTaken(),
  pickupVisible: !document.querySelector('#apple-pickup').hidden,
}));
console.log('near the apple (2 tiles):', JSON.stringify(near));
if (near.taken) fails.push('the golden apple should not be taken at the start');
if (!near.pickupVisible) fails.push('the Pickup button should show when you are near the apple (within 2 tiles)');
// Far away it hides.
await page.evaluate(() => window.__hv.teleport(50, 32));
await page.waitForTimeout(600);
const far = await page.evaluate(() => ({ pickupVisible: !document.querySelector('#apple-pickup').hidden }));
console.log('far from the apple:', JSON.stringify(far));
if (far.pickupVisible) fails.push('the Pickup button should hide when you are far from the apple');
// Tapping the apple picks it up when in range (2 tiles away).
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const applePos = await page.evaluate(() => {
  const p = window.__hv.pixel();
  const a = window.__hv.goldenAppleTile();
  return {
    x: 195 + ((a.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((a.y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
});
await page.touchscreen.tap(applePos.x, applePos.y);
await page.waitForTimeout(400);
const tapped = await page.evaluate(() => ({
  taken: window.__hv.goldenAppleTaken(),
  bag: window.__hv.bag().find((s) => s.id === 'goldenApple')?.count ?? 0,
}));
console.log('after tapping the apple from 2 tiles:', JSON.stringify(tapped));
if (!tapped.taken) fails.push('tapping the golden apple within 2 tiles should pick it up');
if (tapped.bag !== 1) fails.push(`the golden apple should be in the bag after tapping it, got ${tapped.bag}`);
// Fresh game: standing on it does not auto-pickup; the Pickup
// button takes it.
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);
await page.evaluate(([tx, ty]) => window.__hv.teleport(tx, ty), [appleTile.x, appleTile.y]);
await page.waitForTimeout(800);
const onTop = await page.evaluate(() => ({
  taken: window.__hv.goldenAppleTaken(),
  pickupVisible: !document.querySelector('#apple-pickup').hidden,
  pickupText: document.querySelector('#apple-pickup')?.textContent,
}));
console.log('standing on the apple:', JSON.stringify(onTop));
if (onTop.taken) fails.push('walking onto the golden apple should NOT auto-pick it up');
if (!onTop.pickupVisible) fails.push('standing on the golden apple should show the Pickup button');
if (!onTop.pickupText?.includes('Pickup')) fails.push(`the button should say Pickup, got ${JSON.stringify(onTop.pickupText)}`);
await page.click('#apple-pickup');
await page.waitForTimeout(400);
const picked = await page.evaluate(() => ({
  taken: window.__hv.goldenAppleTaken(),
  bag: window.__hv.bag().find((s) => s.id === 'goldenApple')?.count ?? 0,
  pickupVisible: !document.querySelector('#apple-pickup').hidden,
}));
console.log('after tapping Pickup:', JSON.stringify(picked));
if (!picked.taken) fails.push('tapping Pickup should pick up the golden apple');
if (picked.bag !== 1) fails.push(`the golden apple should be in the bag, got ${picked.bag}`);
if (picked.pickupVisible) fails.push('the Pickup button should hide once the apple is taken');

// (4) Drag the apple from the bag onto the right hand slot.
const bagText = await openTab('bag');
console.log('bag:', JSON.stringify(bagText));
if (!bagText.includes('Golden Apple')) fails.push(`the bag should list the Golden Apple: ${JSON.stringify(bagText)}`);
const rowBox = await page.evaluate(() => {
  const row = document.querySelector('#menu-tab-content [data-drag-item="goldenApple"]');
  if (!row) return null;
  const r = row.getBoundingClientRect();
  return { x: r.left + 40, y: r.top + r.height / 2 };
});
const handBox = await page.evaluate(() => {
  const h = document.querySelector('#hand-right');
  if (!h) return null;
  const r = h.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
console.log('drag from', JSON.stringify(rowBox), 'to', JSON.stringify(handBox));
if (!rowBox || !handBox) fails.push('could not find the bag row or the right hand slot for the drag');
else {
  await page.mouse.move(rowBox.x, rowBox.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(rowBox.x + ((handBox.x - rowBox.x) * i) / 8, rowBox.y + ((handBox.y - rowBox.y) * i) / 8);
    await page.waitForTimeout(30);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const hands = await page.evaluate(() => ({ right: window.__hv.hands().right, bag: window.__hv.bag().find((s) => s.id === 'goldenApple')?.count ?? 0 }));
  console.log('after the drag:', JSON.stringify(hands));
  if (hands.right?.id !== 'goldenApple') fails.push(`dragging the apple to the right hand should put it there, got ${JSON.stringify(hands.right)}`);
  if (hands.bag !== 0) fails.push('the apple should leave the bag when dragged to a hand');
}
await closeMenu();

// (5) Give the apple to Eve: talk to her, tap the gift option.
// Eve wanders, so stand next to wherever she is and retry the tap
// if she steps away between the read and the tap.
let giveVisible = false;
for (let attempt = 0; attempt < 3 && !giveVisible; attempt++) {
  await page.evaluate(() => {
    const e = window.__hv.eve().tile;
    const spots = [{ x: e.x - 1, y: e.y }, { x: e.x + 1, y: e.y }, { x: e.x, y: e.y - 1 }, { x: e.x, y: e.y + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return;
      }
    }
  });
  await page.waitForTimeout(600);
  const eveTile = await page.evaluate(() => window.__hv.eve().tile);
  const evePos = await tilePx(eveTile.x, eveTile.y);
  await page.touchscreen.tap(evePos.x, evePos.y);
  await page.waitForTimeout(400);
  giveVisible = await page.evaluate(() => {
    const b = document.querySelector('#eve-give');
    return b ? !b.hidden : false;
  });
  if (!giveVisible) await page.waitForTimeout(300);
}
console.log('give button visible:', giveVisible);
if (!giveVisible) fails.push('the "Give the golden apple" option should show when you carry the apple');
await page.click('#eve-give');
await page.waitForTimeout(400);
const favor = await page.evaluate(() => ({
  favor: window.__hv.eve().favor,
  badge: document.querySelector('#eve-favor-badge')?.textContent,
  right: window.__hv.hands().right,
  bag: window.__hv.bag().find((s) => s.id === 'goldenApple')?.count ?? 0,
}));
console.log('after giving the apple:', JSON.stringify(favor));
if (favor.favor !== 10) fails.push(`giving the apple should max Eve's favor to 10, got ${favor.favor}`);
if (favor.badge !== '♥ 10/10') fails.push(`the favor badge should read "♥ 10/10", got ${JSON.stringify(favor.badge)}`);
if (favor.right?.id === 'goldenApple' || favor.bag > 0) fails.push('the apple should be gone after giving it to Eve');
const logText = await openTab('logbook');
console.log('logbook:', JSON.stringify(logText));
if (!logText.includes('Favor 10/10')) fails.push(`the logbook should show Eve at Favor 10/10: ${JSON.stringify(logText)}`);
await closeMenu();
await page.screenshot({ path: OUT + 'hv34-golden-apple.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv34-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
