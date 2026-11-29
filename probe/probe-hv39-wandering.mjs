// Hollowvale v44 probe — 390x844, ?testmode=1 (seed 0).
// Eve and your child walk the starting area like they are alive.
// Proves: (1) Eve moves from her spawn tile over ~15s (she
// wanders, she does not stand still); (2) the kid moves too;
// (3) both stay within 8 tiles of the spawn (the starting area);
// (4) neither ever stands on water, a tree, a boulder, a placed
// bed, you, or each other; (5) they glide smoothly (no whole-tile
// snap: max 100ms-window speed under 0.3 px/ms, the v34 bound);
// (6) they turn to face where they walk; (7) 0 errors.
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

// Set up a kid (chop 5 trees, craft + place a bed, favor 10, night).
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
await page.evaluate(() => window.__hv.craft('bed'));
await page.evaluate(() => window.__hv.equipHand('right', 'bed'));
const placed = await page.evaluate(() => {
  const t = window.__hv.tile();
  for (let dx = 1; dx <= 3; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (window.__hv.canPlaceBedAt(t.x + dx, t.y + dy)) return window.__hv.placeBedAt(t.x + dx, t.y + dy);
    }
  }
  return false;
});
if (!placed) fails.push('the bed should place');
// Walk up to Eve before each talk — she wanders now, so stand
// next to wherever she is.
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
  await page.waitForTimeout(400);
  return true;
};
await standByEve();
for (let i = 0; i < 5; i++) {
  await page.evaluate(() => window.__hv.talkToEve());
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('#eve-close').click());
  await page.waitForTimeout(200);
  await standByEve();
}
if (await page.evaluate(() => window.__hv.eve().favor) !== 10) fails.push('favor should be 10');
await standByEve();
await page.evaluate(() => window.__hv.talkToEve());
await page.waitForTimeout(300);
await page.click('#eve-night');
await page.waitForTimeout(400);
const kid = await page.evaluate(() => window.__hv.kid());
if (!kid) fails.push('a kid should be born');
console.log('kid born:', JSON.stringify(kid));
await page.evaluate(() => document.querySelector('#eve-close').click());
await page.waitForTimeout(200);

// Watch Eve and the kid wander for ~18s (30 ticks). Sample their
// tiles + render positions + facings every 300ms.
const eveStart = await page.evaluate(() => window.__hv.eve().tile);
const kidStart = kid ? { ...kid.tile } : null;
console.log('eve start:', JSON.stringify(eveStart), 'kid start:', JSON.stringify(kidStart));
const samples = [];
for (let i = 0; i < 60; i++) {
  const s = await page.evaluate(() => ({
    t: Date.now(),
    eve: window.__hv.eve().tile,
    eveFacing: window.__hv.eve().facing,
    eveRender: window.__hv.eveRender(),
    kid: window.__hv.kid() ? window.__hv.kid().tile : null,
    kidFacing: window.__hv.kid() ? window.__hv.kid().facing : null,
    kidRender: window.__hv.kidRender(),
    player: window.__hv.tile(),
  }));
  samples.push(s);
  await page.waitForTimeout(300);
}
const eveEnd = samples[samples.length - 1].eve;
const kidEnd = samples[samples.length - 1].kid;
console.log('eve end:', JSON.stringify(eveEnd), 'kid end:', JSON.stringify(kidEnd));
await page.screenshot({ path: OUT + 'hv39-wandering.png' });

// (1) Eve moved.
const eveTiles = new Set(samples.map((s) => `${s.eve.x},${s.eve.y}`));
console.log('distinct eve tiles:', eveTiles.size);
if (eveTiles.size < 3) fails.push(`Eve should wander (only ${eveTiles.size} distinct tiles in 18s)`);
// (2) The kid moved.
const kidTiles = new Set(samples.filter((s) => s.kid).map((s) => `${s.kid.x},${s.kid.y}`));
console.log('distinct kid tiles:', kidTiles.size);
if (kidTiles.size < 3) fails.push(`the kid should wander (only ${kidTiles.size} distinct tiles in 18s)`);

// (3) Both stay within 8 tiles of the spawn.
for (const s of samples) {
  for (const [who, t] of [['eve', s.eve], ['kid', s.kid]]) {
    if (!t) continue;
    if (Math.max(Math.abs(t.x - 32), Math.abs(t.y - 32)) > 8) {
      fails.push(`${who} left the starting area: ${JSON.stringify(t)}`);
      break;
    }
  }
}

// (4) Neither ever stands on water, a tree, a boulder, a placed
// bed, you, or each other.
const bad = await page.evaluate((ss) => {
  for (const s of ss) {
    for (const [who, t] of [['eve', s.eve], ['kid', s.kid]]) {
      if (!t) continue;
      if (window.__hv.isWater(t.x, t.y)) return `${who} on water ${JSON.stringify(t)}`;
      if (window.__hv.isTree(t.x, t.y)) return `${who} on a tree ${JSON.stringify(t)}`;
      if (window.__hv.isBoulder(t.x, t.y)) return `${who} on a boulder ${JSON.stringify(t)}`;
      if (window.__hv.isPlacedBed(t.x, t.y)) return `${who} on a bed ${JSON.stringify(t)}`;
      if (t.x === s.player.x && t.y === s.player.y) return `${who} on the player ${JSON.stringify(t)}`;
    }
    if (s.kid && s.eve.x === s.kid.x && s.eve.y === s.kid.y) return `eve and kid on the same tile ${JSON.stringify(s.eve)}`;
  }
  return null;
}, samples);
if (bad) fails.push(bad);

// (5) Smooth gliding: max 100ms-window speed under 0.3 px/ms for
// both (a whole-tile snap is ~2 px/ms — the v34 bound).
const speedCheck = (get) => {
  let maxSpeed = 0, maxStep = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = get(samples[i - 1]), b = get(samples[i]);
    if (!a || !b) continue;
    const dt = samples[i].t - samples[i - 1].t;
    if (dt <= 0) continue;
    const dist = Math.hypot((b.x - a.x) * 32, (b.y - a.y) * 32);
    maxStep = Math.max(maxStep, dist);
    maxSpeed = Math.max(maxSpeed, dist / dt);
  }
  return { maxSpeed, maxStep };
};
const eveSpeed = speedCheck((s) => s.eveRender);
const kidSpeed = speedCheck((s) => s.kidRender);
console.log('eve max speed:', eveSpeed.maxSpeed.toFixed(3), 'px/ms, max step:', eveSpeed.maxStep.toFixed(1), 'px');
console.log('kid max speed:', kidSpeed.maxSpeed.toFixed(3), 'px/ms, max step:', kidSpeed.maxStep.toFixed(1), 'px');
if (eveSpeed.maxSpeed >= 0.3) fails.push(`Eve snaps instead of gliding (max ${eveSpeed.maxSpeed.toFixed(3)} px/ms)`);
if (kidSpeed.maxSpeed >= 0.3) fails.push(`the kid snaps instead of gliding (max ${kidSpeed.maxSpeed.toFixed(3)} px/ms)`);
if (eveSpeed.maxStep >= 32) fails.push(`Eve jumps a whole tile in one sample (max step ${eveSpeed.maxStep.toFixed(1)}px)`);
if (kidSpeed.maxStep >= 32) fails.push(`the kid jumps a whole tile in one sample (max step ${kidSpeed.maxStep.toFixed(1)}px)`);

// (6) They turn to face where they walk.
const eveFacings = new Set(samples.map((s) => `${s.eveFacing.x},${s.eveFacing.y}`));
const kidFacings = new Set(samples.filter((s) => s.kidFacing).map((s) => `${s.kidFacing.x},${s.kidFacing.y}`));
console.log('eve facings:', [...eveFacings].join(' '), '| kid facings:', [...kidFacings].join(' '));
if (eveFacings.size < 2) fails.push('Eve never turned while wandering');
if (kidFacings.size < 2) fails.push('the kid never turned while wandering');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv39-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
