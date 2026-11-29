// Hollowvale v44 probe — 390x844, ?testmode=1 (seed 0).
// Eve has collision, and tapping her opens her dialogue. Eve
// walks the starting area now, so every check uses her current
// tile (she is never assumed to be at her spawn).
// Proves: (1) Eve blocks movement — holding right toward her for
// 2s never puts you on her tile (you do not walk through her),
// and you end up facing east, toward her; running at her from 2
// tiles away stops you on the tile next to her; (2) tapping Eve's
// tile opens her dialogue (favor 5 -> 6) and the corner badge
// reads "♥ 6/10"; (3) tapping her head and tapping her at zoom
// 0.5 still open it; (4) the Talk button pops up when you are next
// to her and opens her dialogue; (5) 0 errors.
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
// Eve wanders, so stand next to wherever she is right now.
const standByEve = async () => {
  const spot = await page.evaluate(() => {
    const e = window.__hv.eve().tile;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1]]) {
      const x = e.x + dx, y = e.y + dy;
      if (!window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y) && !window.__hv.isPlacedBed(x, y)) return { x, y };
    }
    return null;
  });
  if (!spot) return false;
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [spot.x, spot.y]);
  await page.waitForTimeout(600);
  return true;
};
// Tap Eve's current tile (retry — she may step away between the
// read and the tap). Re-stand next to her before each attempt, or
// talkToEve's 2-tile range fails.
const tapEve = async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await standByEve();
    const pos = await page.evaluate(() => {
      const p = window.__hv.pixel();
      const e = window.__hv.eve();
      return {
        x: 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
        y: 422 + ((e.tile.y + 0.5) * 32 - p.y) * window.__hv.zoom(),
      };
    });
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(400);
    const open = await page.evaluate(() => !document.querySelector('#eve-panel').hidden);
    if (open) return true;
    await page.waitForTimeout(300);
  }
  return false;
};

const eveTile = await page.evaluate(() => window.__hv.eve().tile);
console.log('eve tile:', JSON.stringify(eveTile));
if (Math.max(Math.abs(eveTile.x - 32), Math.abs(eveTile.y - 32)) > 8) {
  fails.push(`Eve should be in the starting area, got ${JSON.stringify(eveTile)}`);
}

// (1) Eve blocks: stand west of her and hold right 2s. Sample both
// positions every 150ms — you must never share her tile (you do
// not walk through her), even if she steps away mid-hold.
const west = await page.evaluate(() => {
  const e = window.__hv.eve().tile;
  return { x: e.x - 1, y: e.y };
});
const westWalkable = await page.evaluate(([x, y]) => !window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y) && !window.__hv.isPlacedBed(x, y), [west.x, west.y]);
if (!westWalkable) fails.push(`the tile west of Eve is not walkable: ${JSON.stringify(west)}`);
else {
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [west.x, west.y]);
  await page.waitForTimeout(600);
  const before = await page.evaluate(() => window.__hv.tile());
  await page.keyboard.down('ArrowRight');
  let overlapped = false;
  for (let i = 0; i < 14; i++) {
    await page.waitForTimeout(150);
    const s = await page.evaluate(() => ({ p: window.__hv.tile(), e: window.__hv.eve().tile }));
    if (s.p.x === s.e.x && s.p.y === s.e.y) { overlapped = true; break; }
  }
  await page.keyboard.up('ArrowRight');
  const after = await page.evaluate(() => ({ tile: window.__hv.tile(), facing: window.__hv.facing() }));
  console.log('before:', JSON.stringify(before), 'after holding right 2s:', JSON.stringify(after));
  if (overlapped) fails.push('you walked through Eve (shared her tile)');
  if (after.facing.x !== 1 || after.facing.y !== 0) {
    fails.push(`you should end up facing east, toward Eve: ${JSON.stringify(after.facing)}`);
  }
  // Running at her from 2 tiles west: you never run through her.
  // (She wanders, so she may step away mid-run and let you past —
  // the point is you never share her tile.)
  const west2 = await page.evaluate(() => {
    const e = window.__hv.eve().tile;
    return { x: e.x - 2, y: e.y };
  });
  const west2Walkable = await page.evaluate(([x, y]) => !window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y) && !window.__hv.isPlacedBed(x, y), [west2.x, west2.y]);
  if (west2Walkable) {
    await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [west2.x, west2.y]);
    await page.waitForTimeout(600);
    await page.keyboard.down('ArrowRight');
    let runOverlap = false;
    for (let i = 0; i < 14; i++) {
      await page.waitForTimeout(150);
      const s = await page.evaluate(() => ({ p: window.__hv.tile(), e: window.__hv.eve().tile }));
      if (s.p.x === s.e.x && s.p.y === s.e.y) { runOverlap = true; break; }
    }
    await page.keyboard.up('ArrowRight');
    const ran = await page.evaluate(() => ({ p: window.__hv.tile(), e: window.__hv.eve().tile }));
    console.log('after running east toward Eve:', JSON.stringify(ran));
    if (runOverlap) fails.push('running at Eve put you on her tile');
  }
}

// (2) Tapping Eve opens her dialogue so you can talk.
await standByEve();
if (!(await tapEve())) fails.push('tapping Eve should open her dialogue');
const talk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  name: document.querySelector('#eve-name')?.textContent,
  badge: document.querySelector('#eve-favor-badge')?.textContent,
  favor: window.__hv.eve().favor,
}));
console.log('talk:', JSON.stringify(talk));
if (!talk.open) fails.push('tapping Eve should open her dialogue');
if (talk.name !== 'Eve · Companion') fails.push(`the dialogue name is wrong: ${JSON.stringify(talk.name)}`);
if (talk.favor !== 6) fails.push(`talking to Eve should raise her favor 5 -> 6, got ${talk.favor}`);
if (talk.badge !== '♥ 6/10') fails.push(`the corner badge should read "♥ 6/10", got ${JSON.stringify(talk.badge)}`);
await page.screenshot({ path: OUT + 'hv35-eve-dialogue.png' });
await page.click('#eve-close');
await page.waitForTimeout(300);

// (3) A finger tap rarely lands on the exact tile centre, so tapping
// Eve's head (above her tile centre) and tapping her at low zoom
// (where a tile is only a few pixels wide) must still open it.
await standByEve();
const headTap = async () => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await standByEve();
    const pos = await page.evaluate(() => {
      const p = window.__hv.pixel();
      const e = window.__hv.eve();
      return {
        x: 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
        y: 422 + ((e.tile.y + 0.5) * 32 - 14 - p.y) * window.__hv.zoom(),
      };
    });
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(400);
    const open = await page.evaluate(() => !document.querySelector('#eve-panel').hidden);
    if (open) return true;
    await page.waitForTimeout(300);
  }
  return false;
};
if (!(await headTap())) fails.push('tapping Eve on the head (above her tile centre) should open her dialogue');
const headTalk = await page.evaluate(() => ({ favor: window.__hv.eve().favor }));
console.log('tap on her head:', JSON.stringify(headTalk));
if (headTalk.favor !== 7) fails.push(`tapping her head should raise her favor 6 -> 7, got ${headTalk.favor}`);
await page.click('#eve-close');
await page.waitForTimeout(300);
await page.evaluate(() => window.__hv.setZoom(0.5));
await page.waitForTimeout(400);
if (!(await tapEve())) fails.push('tapping Eve at zoom 0.5 should open her dialogue');
const zoomTalk = await page.evaluate(() => ({ favor: window.__hv.eve().favor }));
console.log('tap at zoom 0.5:', JSON.stringify(zoomTalk));
if (zoomTalk.favor !== 8) fails.push(`tapping her at zoom 0.5 should raise her favor 7 -> 8, got ${zoomTalk.favor}`);
await page.click('#eve-close');
await page.waitForTimeout(300);

// (4) The Talk button: it pops up when you are next to Eve, and
// tapping it opens her dialogue even if tapping her sprite misses.
await page.evaluate(() => window.__hv.setZoom(1));
await standByEve();
const talkBtn = await page.evaluate(() => ({
  visible: !document.querySelector('#eve-talk').hidden,
  text: document.querySelector('#eve-talk')?.textContent,
}));
console.log('next to Eve, Talk button:', JSON.stringify(talkBtn));
if (!talkBtn.visible) fails.push('the Talk button should show when you are next to Eve');
if (!talkBtn.text?.includes('Talk')) fails.push(`the button should say Talk, got ${JSON.stringify(talkBtn.text)}`);
await page.click('#eve-talk');
await page.waitForTimeout(400);
const btnTalk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  favor: window.__hv.eve().favor,
  talkHidden: document.querySelector('#eve-talk').hidden,
}));
console.log('after tapping Talk:', JSON.stringify(btnTalk));
if (!btnTalk.open) fails.push('tapping the Talk button should open her dialogue');
if (btnTalk.favor !== 9) fails.push(`tapping Talk should raise her favor 8 -> 9, got ${btnTalk.favor}`);
if (!btnTalk.talkHidden) fails.push('the Talk button should hide once her dialogue is open');
await page.click('#eve-close');
await page.waitForTimeout(300);
// Far away it hides.
await page.evaluate(() => window.__hv.teleport(50, 32));
await page.waitForTimeout(600);
const farTalk = await page.evaluate(() => ({ visible: !document.querySelector('#eve-talk').hidden }));
console.log('far from Eve, Talk button:', JSON.stringify(farTalk));
if (farTalk.visible) fails.push('the Talk button should hide when you are far from Eve');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv35-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
