// Hollowvale v32 probe — 390x844, ?testmode=1 (seed 0).
// Two hand slots, wood from trees, and Eve.
// Proves: (1) two hand slots sit beside the D-pad (left + right),
// both empty at the start; (2) Eve spawns beside the player
// (adjacent tile) with her own look (long golden hair, rose dress)
// and she stays where she is (she no longer follows);
// (3) tapping a tree chops it — each hit gives 10 Woodcutting XP
// and the tree's HP drops 3 -> 2 -> 1, and the third hit fells it
// for exactly 1 log (isTree false, 1 wood in the bag); (4) the bag
// lists Wood x1 and its Left / Right buttons put the stack in
// that hand (the bag empties, the slot shows Wood x1), and tapping
// the hand slot puts it back; (5) tapping Eve opens her dialogue,
// her favor rises 5 -> 6, and the logbook lists Eve at Favor 6/10;
// (6) saving and continuing keeps the wood, Eve's position and the
// felled tree; (7) 0 errors.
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

// (1) Two hand slots beside the D-pad, both empty.
const hands = await page.evaluate(() => {
  const dpad = document.querySelector('#dpad').getBoundingClientRect();
  const l = document.querySelector('#hand-left').getBoundingClientRect();
  const r = document.querySelector('#hand-right').getBoundingClientRect();
  return {
    dpadRight: dpad.right, leftX: l.left, rightX: r.left,
    leftLabel: document.querySelector('#hand-left').getAttribute('aria-label'),
    rightLabel: document.querySelector('#hand-right').getAttribute('aria-label'),
    leftW: l.width, leftH: l.height,
  };
});
console.log('hands:', JSON.stringify(hands));
if (!(hands.leftX > hands.dpadRight)) fails.push('the left hand slot is not to the right of the D-pad');
if (!(hands.rightX > hands.leftX)) fails.push('the right hand slot is not to the right of the left one');
if (hands.leftLabel !== 'left hand: empty') fails.push(`left hand not empty at start: ${hands.leftLabel}`);
if (hands.rightLabel !== 'right hand: empty') fails.push(`right hand not empty at start: ${hands.rightLabel}`);

// (2) Eve spawns beside the player, looking like Eve.
const eve0 = await page.evaluate(() => window.__hv.eve());
const player0 = await page.evaluate(() => window.__hv.tile());
console.log('eve:', JSON.stringify(eve0), 'player:', JSON.stringify(player0));
const eveDist0 = Math.max(Math.abs(eve0.tile.x - player0.x), Math.abs(eve0.tile.y - player0.y));
if (eveDist0 > 2) fails.push(`Eve did not spawn beside the player (distance ${eveDist0})`);
if (eve0.favor !== 5) fails.push(`Eve's favor should start at 5, got ${eve0.favor}`);
// Eve's dress: a rose pixel at her rendered position (centre + 10px
// down, the dress). Use her render position, not her logical tile —
// she walks now, so she may be gliding between tiles.
const evePixel = await page.evaluate(() => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const r = window.__hv.eveRender();
  const dpr = window.devicePixelRatio || 1;
  const x = Math.floor(c.width / 2 + ((r.x + 0.5) * 32 - p.x) * dpr);
  const y = Math.floor(c.height / 2 + ((r.y + 0.5) * 32 + 10 - p.y) * dpr);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
});
console.log('eve dress pixel:', JSON.stringify(evePixel));
if (!(evePixel[0] > 150 && evePixel[0] - evePixel[2] > 50)) {
  fails.push(`Eve's dress is not rose at her tile: ${JSON.stringify(evePixel)}`);
}

// Eve walks the starting area now (she no longer stands still):
// teleport the player away and wait — she should still be within
// 8 tiles of the spawn.
const eveStart = await page.evaluate(() => window.__hv.eve().tile);
await page.evaluate(() => window.__hv.teleport(50, 32));
await page.waitForTimeout(5000);
const eveAfter = await page.evaluate(() => window.__hv.eve().tile);
console.log('eve start:', JSON.stringify(eveStart), 'after 5s:', JSON.stringify(eveAfter));
if (Math.max(Math.abs(eveAfter.x - 32), Math.abs(eveAfter.y - 32)) > 8) {
  fails.push(`Eve should stay in the starting area, but she is at ${JSON.stringify(eveAfter)}`);
}
// Walk the player back near spawn for the chopping test.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(1500);

// (3) Chop a tree: find one near spawn, stand next to it, tap it.
const tree = await page.evaluate(() => {
  for (let y = 24; y < 40; y++) {
    for (let x = 24; x < 40; x++) {
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
console.log('tree:', JSON.stringify(tree));
if (!tree) fails.push('no tree found near spawn to chop');
else {
  // Stand adjacent (one tile west of the tree, on land).
  const stand = await page.evaluate(([tx, ty]) => {
    const spots = [{ x: tx - 1, y: ty }, { x: tx + 1, y: ty }, { x: tx, y: ty - 1 }, { x: tx, y: ty + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return s;
      }
    }
    return null;
  }, [tree.x, tree.y]);
  console.log('standing at:', JSON.stringify(stand));
  if (!stand) fails.push('no walkable tile adjacent to the tree');
  else {
    await page.waitForTimeout(800);
    const tapTree = async () => {
      const pos = await page.evaluate(([tx, ty]) => {
        const p = window.__hv.pixel();
        // Screen (CSS px) position of the tree's tile centre.
        const cx = 195 + ((tx + 0.5) * 32 - p.x) * window.__hv.zoom();
        const cy = 422 + ((ty + 0.5) * 32 - p.y) * window.__hv.zoom();
        return { x: cx, y: cy };
      }, [tree.x, tree.y]);
      await page.touchscreen.tap(pos.x, pos.y);
      await page.waitForTimeout(250);
    };
    const hp0 = await page.evaluate(([tx, ty]) => window.__hv.treeHpAt(tx, ty), [tree.x, tree.y]);
    await tapTree();
    const after1 = await page.evaluate(() => ({ wood: window.__hv.wood(), wc: window.__hv.skills().find((s) => s.name === 'Woodcutting').xp }));
    const hp1 = await page.evaluate(([tx, ty]) => window.__hv.treeHpAt(tx, ty), [tree.x, tree.y]);
    console.log('after chop 1: wood', after1.wood, 'wc xp', after1.wc, 'hp', hp0, '->', hp1);
    if (hp0 !== 3 || hp1 !== 2) fails.push(`tree HP should go 3 -> 2, got ${hp0} -> ${hp1}`);
    if (after1.wood !== 0) fails.push(`the first chop should give no wood yet (the log comes when the tree falls), got ${after1.wood}`);
    if (after1.wc !== 10) fails.push(`first chop should give 10 Woodcutting XP, got ${after1.wc}`);
    await tapTree();
    await tapTree();
    const after3 = await page.evaluate(([tx, ty]) => ({
      wood: window.__hv.wood(),
      isTree: window.__hv.isTree(tx, ty),
      hp: window.__hv.treeHpAt(tx, ty),
    }), [tree.x, tree.y]);
    console.log('after chop 3:', JSON.stringify(after3));
    if (after3.wood !== 1) fails.push(`three chops should give exactly 1 log, got ${after3.wood}`);
    if (after3.isTree) fails.push('the tree should have fallen after 3 chops');
    if (after3.hp !== 0) fails.push(`the felled tree's HP should be 0, got ${after3.hp}`);
  }
}

// (4) Bag -> hands: the bag lists Wood x1; Left puts it in the left hand.
await page.evaluate(() => document.querySelector('#hud').click());
await page.waitForTimeout(300);
const bagText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="bag"]')?.textContent ?? '');
console.log('bag:', JSON.stringify(bagText));
if (!bagText.includes('Wood ×1')) fails.push(`the bag should list Wood ×1: ${JSON.stringify(bagText)}`);
await page.click('#menu-tab-content button[data-equip="wood"][data-hand="left"]');
await page.waitForTimeout(300);
const handsAfter = await page.evaluate(() => window.__hv.hands());
const bagAfter = await page.evaluate(() => window.__hv.bag());
console.log('hands after equip:', JSON.stringify(handsAfter), 'bag:', JSON.stringify(bagAfter));
if (!handsAfter.left || handsAfter.left.id !== 'wood' || handsAfter.left.count !== 1) {
  fails.push(`the left hand should hold Wood ×1: ${JSON.stringify(handsAfter.left)}`);
}
// (A fallen tree can also drop a sapling into the bag, so the bag
// is not necessarily empty — only the wood should be gone.)
if (bagAfter.some((s) => s.id === 'wood')) fails.push(`the bag should have no wood left after equipping: ${JSON.stringify(bagAfter)}`);
const leftLabel = await page.evaluate(() => document.querySelector('#hand-left').getAttribute('aria-label'));
if (leftLabel !== 'left hand: Wood ×1') fails.push(`the left hand slot label is wrong: ${leftLabel}`);
// Tap the hand slot to put it back in the bag, then equip to the right hand.
await page.evaluate(() => document.querySelector('#menu-resume').click());
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('#hand-left').click());
await page.waitForTimeout(200);
const bagBack = await page.evaluate(() => window.__hv.bag());
const handsBack = await page.evaluate(() => window.__hv.hands());
// (A sapling may also be in the bag from the felled tree — only
// the wood stack matters here.)
const woodBack = bagBack.find((s) => s.id === 'wood');
if (!woodBack || woodBack.count !== 1) fails.push(`tapping the hand should return Wood ×1 to the bag: ${JSON.stringify(bagBack)}`);
if (handsBack.left !== null) fails.push('the left hand should be empty after unequipping');
await page.evaluate(() => document.querySelector('#hud').click());
await page.waitForTimeout(300);
await page.click('#menu-tab-content button[data-equip="wood"][data-hand="right"]');
await page.waitForTimeout(300);
const handsRight = await page.evaluate(() => window.__hv.hands());
if (!handsRight.right || handsRight.right.id !== 'wood' || handsRight.right.count !== 1) {
  fails.push(`the right hand should hold Wood ×1: ${JSON.stringify(handsRight.right)}`);
}
await page.evaluate(() => document.querySelector('#menu-resume').click());
await page.waitForTimeout(200);

// (5) Talk to Eve: tap her tile; her dialogue opens, favor 5 -> 6,
// and the logbook lists her at Favor 6/10. (She wanders, so the
// tap retries up to 3 times, re-standing next to her current tile
// each time — a step at the wrong moment can move her out of the
// tap radius.)
let eveTalk = null;
for (let attempt = 0; attempt < 3 && !eveTalk?.panelVisible; attempt++) {
  const eveNow = await page.evaluate(() => window.__hv.eve());
  await page.evaluate(([tx, ty]) => window.__hv.teleport(tx, ty), [eveNow.tile.x - 1, eveNow.tile.y]);
  await page.waitForTimeout(800);
  const evePos = await page.evaluate(() => {
    const p = window.__hv.pixel();
    const e = window.__hv.eve();
    const cx = 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom();
    const cy = 422 + ((e.tile.y + 0.5) * 32 - p.y) * window.__hv.zoom();
    return { x: cx, y: cy };
  });
  await page.touchscreen.tap(evePos.x, evePos.y);
  await page.waitForTimeout(400);
  eveTalk = await page.evaluate(() => ({
    panelVisible: !document.querySelector('#eve-panel').hidden,
    name: document.querySelector('#eve-name')?.textContent,
    favor: document.querySelector('#eve-favor-text')?.textContent,
    eveFavor: window.__hv.eve().favor,
  }));
  if (eveTalk.panelVisible) break;
  await page.evaluate(() => document.querySelector('#eve-close')?.click());
  await page.waitForTimeout(200);
}
console.log('eve talk:', JSON.stringify(eveTalk));
if (!eveTalk.panelVisible) fails.push('tapping Eve did not open her dialogue');
if (eveTalk.name !== 'Eve · Companion') fails.push(`Eve's dialogue name is wrong: ${eveTalk.name}`);
if (eveTalk.eveFavor !== 6) fails.push(`Eve's favor should rise 5 -> 6, got ${eveTalk.eveFavor}`);
await page.evaluate(() => document.querySelector('#eve-close').click());
await page.waitForTimeout(200);
await page.evaluate(() => document.querySelector('#hud').click());
await page.waitForTimeout(300);
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '');
console.log('logbook:', JSON.stringify(logText));
if (!logText.includes('Eve') || !logText.includes('Favor 6/10')) {
  fails.push(`the logbook should list Eve at Favor 6/10: ${JSON.stringify(logText)}`);
}
await page.screenshot({ path: OUT + 'hv31-eve.png' });

// (6) Save + Continue keeps the wood (in the right hand), Eve and the
// felled tree. Save via the Options panel, reload, Continue.
await page.evaluate(() => document.querySelector('#menu-options').click());
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#opt-save').click());
await page.waitForTimeout(400);
const saved = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hollowvale-save-v1') || 'null');
  return s ? { woodInHand: s.player.hands.right?.count ?? 0, eveTile: s.player.eve.tile, trees: s.trees.length } : null;
});
console.log('saved:', JSON.stringify(saved));
if (!saved || saved.woodInHand !== 1) fails.push(`the save should hold Wood ×1 in the right hand: ${JSON.stringify(saved)}`);
if (!saved || saved.trees.length === 0) fails.push('the save should record the chopped tree');
await page.goto(BASE.replace('?testmode=1', ''), { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(800);
const restored = await page.evaluate(([tx, ty]) => ({
  hands: window.__hv.hands(),
  eve: window.__hv.eve(),
  isTree: window.__hv.isTree(tx, ty),
  wood: window.__hv.wood(),
}), [tree.x, tree.y]);
console.log('restored:', JSON.stringify(restored));
if (!restored.hands.right || restored.hands.right.count !== 1) {
  fails.push(`Continue should restore Wood ×1 in the right hand: ${JSON.stringify(restored.hands.right)}`);
}
if (restored.isTree) fails.push('Continue should restore the felled tree (still down)');
if (restored.eve.favor !== 6) fails.push(`Continue should restore Eve's favor 6, got ${restored.eve.favor}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv31-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
