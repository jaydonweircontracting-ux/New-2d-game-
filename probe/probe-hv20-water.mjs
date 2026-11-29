// Hollowvale v20 probe — 390x844.
// Water: rivers and an ocean on the west side. All water blocks
// movement now (v23): the ocean is deep and rivers are real barriers
// (no swimming, no bridges or fords yet). Rivers run east-west, one
// every 64 tiles of latitude, so the land bands between them are wide.
// Proves: (1) the ocean is west — teleporting to (-20, 32) puts the
// player on water (blue canvas pixels, isOcean true); (2) spawn is dry
// land (grass, isWater false); (3) a river runs near spawn — the first
// water tile north of spawn at x=32 is a river, not ocean, and the
// ground there is blue; (4) the ocean blocks movement — holding west
// into it from the last land tile leaves the player in place, facing
// the water; (5) rivers block too — holding north into the river from
// just south of it stops the player at the bank, facing the river;
// (6) rivers are spread out — the land band between the river north
// of spawn and the river south of it is at least 45 tiles wide;
// (7) the minimap shows the ocean blue near the coast; (8) the world
// map shows water blue; (9) 0 errors.
//
// Water pixels: B > 150 and B - G > 40. Grass is G 120-175, B ~40.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = process.env.HV_URL || 'http://localhost:8902/';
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
const tile = () => page.evaluate(() => window.__hv.tile());
const isWater = (x, y) => page.evaluate(([xx, yy]) => window.__hv.isWater(xx, yy), [x, y]);
const isOcean = (x, y) => page.evaluate(([xx, yy]) => window.__hv.isOcean(xx, yy), [x, y]);
// Main-canvas pixel at a CSS offset from the player (sprite centre).
// The (-14,-14) corner of the player's own tile: clear of the sprite
// (head starts 7px left of centre) but still on the player's tile, so
// it reads the ground the player stands on even when the river is
// only 2 tiles wide.
const pxNear = (dx, dy) => page.evaluate(([ox, oy]) => {
  const c = document.querySelector('#game');
  const x = Math.floor(c.width / 2 + ox * 2), y = Math.floor(c.height / 2 + oy * 2);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [dx, dy]);
const isBlue = (p) => p[2] > 150 && p[2] - p[1] > 40;
const isGrass = (p) => p[1] > 110 && p[1] - p[0] > 40;

// (1) Ocean west.
await page.evaluate(() => window.__hv.teleport(-20, 32));
await page.waitForTimeout(600);
const oceanTile = await tile();
const oceanPx = await pxNear(-14, -14);
console.log('ocean: tile', JSON.stringify(oceanTile), 'pixel', JSON.stringify(oceanPx));
if (!(await isOcean(-20, 32))) fails.push('(-20, 32) is not ocean');
if (!(await isWater(-20, 32))) fails.push('(-20, 32) is not water');
if (!isBlue(oceanPx)) fails.push(`ground at (-20, 32) is not blue water: ${JSON.stringify(oceanPx)}`);
await page.screenshot({ path: OUT + 'hv20-ocean.png' });

// (2) Spawn is dry land. Sample a tile the game says is plain
// grass (no water, tree, bush, flower, boulder or tuft) a few
// tiles from the player — the old (-14,-14) sample lands on Eve's
// hair when she glides beside you, and she is a real character
// now, not ground.
await page.evaluate(() => window.__hv.teleport(32, 32));
await page.waitForTimeout(600);
const spawnTile = await page.evaluate(() => {
  for (let y = 28; y <= 36; y++) {
    for (let x = 28; x <= 36; x++) {
      if (Math.abs(x - 32) < 2 && Math.abs(y - 32) < 2) continue;
      if (window.__hv.isWater(x, y) || window.__hv.isTree(x, y) || window.__hv.isBoulder(x, y)
        || window.__hv.isBush(x, y) || window.__hv.isFlower(x, y) || window.__hv.isTuft(x, y)) continue;
      return { x, y };
    }
  }
  return null;
});
if (!spawnTile) fails.push('no plain grass tile near spawn to sample');
else {
  const spawnPx = await page.evaluate(([tx, ty]) => {
    const c = document.querySelector('#game');
    const p = window.__hv.pixel();
    const x = Math.floor(c.width / 2 + ((tx + 0.5) * 32 - p.x) * 2);
    const y = Math.floor(c.height / 2 + ((ty + 0.5) * 32 - p.y) * 2);
    const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
    return [d[0], d[1], d[2]];
  }, [spawnTile.x, spawnTile.y]);
  console.log('spawn grass tile:', JSON.stringify(spawnTile), 'pixel', JSON.stringify(spawnPx));
  if (await isWater(32, 32)) fails.push('spawn (32, 32) is water');
  if (!isGrass(spawnPx)) fails.push(`ground at spawn is not grass: ${JSON.stringify(spawnPx)}`);
}

// (3) A river runs near spawn (first water tile north at x=32).
const riverY = await page.evaluate(() => {
  for (let y = 31; y > 0; y--) {
    if (window.__hv.isWater(32, y) && !window.__hv.isOcean(32, y)) return y;
  }
  return null;
});
console.log('river band at x=32, first water tile north of spawn: y =', riverY);
if (riverY === null || riverY > 12 || riverY < 0) fails.push(`no river found near spawn (first water tile north: ${riverY})`);
if (riverY !== null) {
  await page.evaluate((y) => window.__hv.teleport(32, y), riverY);
  await page.waitForTimeout(600);
  const riverPx = await pxNear(-14, -14);
  console.log('river: pixel', JSON.stringify(riverPx));
  if (!isBlue(riverPx)) fails.push(`ground on the river is not blue water: ${JSON.stringify(riverPx)}`);
  await page.screenshot({ path: OUT + 'hv20-river.png' });
}

// (4) The ocean blocks movement: last land tile at y=32, hold west.
const coastLandX = await page.evaluate(() => {
  for (let x = 32; x > -40; x--) {
    if (window.__hv.isOcean(x, 32)) return x + 1;
  }
  return null;
});
console.log('last land tile west at y=32: x =', coastLandX);
if (coastLandX === null) fails.push('no coastline found west of spawn at y=32');
else {
  await page.evaluate((x) => window.__hv.teleport(x, 32), coastLandX);
  await page.waitForTimeout(500);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(1300);
  await page.keyboard.up('ArrowLeft');
  await page.waitForTimeout(300);
  const blocked = await tile();
  const facing = await page.evaluate(() => window.__hv.facing());
  console.log('blocked at coast:', JSON.stringify(blocked), 'facing:', JSON.stringify(facing));
  if (blocked.x !== coastLandX || blocked.y !== 32) fails.push(`ocean did not block: player moved to ${JSON.stringify(blocked)}`);
  if (facing.x !== -1 || facing.y !== 0) fails.push(`facing did not turn west at the coast: ${JSON.stringify(facing)}`);
}

// (5) Rivers block: holding north into the river from just south of
// it stops the player at the bank, facing the river.
if (riverY !== null) {
  await page.evaluate((y) => window.__hv.teleport(32, y + 2), riverY);
  await page.waitForTimeout(500);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(1300);
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  const blocked = await tile();
  const facing = await page.evaluate(() => window.__hv.facing());
  console.log('river blocking: start y =', riverY + 2, '-> end', JSON.stringify(blocked), 'facing:', JSON.stringify(facing));
  if (blocked.y !== riverY + 1) fails.push(`river did not block: player ended at ${JSON.stringify(blocked)}, river band at y=${riverY}`);
  if (facing.x !== 0 || facing.y !== -1) fails.push(`facing did not turn north at the river: ${JSON.stringify(facing)}`);
  if (await isWater(blocked.x, blocked.y)) fails.push(`player stopped ON water: ${JSON.stringify(blocked)}`);
}

// (6) Rivers are spread out: the land band between the river north
// of spawn and the river south of it is wide.
if (riverY !== null) {
  const riverSouth = await page.evaluate(() => {
    for (let y = 33; y < 200; y++) {
      if (window.__hv.isWater(32, y) && !window.__hv.isOcean(32, y)) return y;
    }
    return null;
  });
  console.log('river south of spawn at x=32: y =', riverSouth, '-> land band', riverSouth !== null ? riverSouth - riverY : null, 'tiles');
  if (riverSouth === null) fails.push('no river found south of spawn');
  else if (riverSouth - riverY < 45) fails.push(`rivers too close together: land band only ${riverSouth - riverY} tiles (expect >= 45)`);
}

// (6) Minimap shows the ocean blue near the coast.
await page.evaluate((x) => window.__hv.teleport(x, 32), coastLandX);
await page.waitForTimeout(800);
const minimapBlue = await page.evaluate(() => {
  const c = document.querySelector('#minimap');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i + 2] - d[i + 1] > 40) n++;
  return n;
});
console.log('minimap blue pixels near coast:', minimapBlue);
if (minimapBlue < 50) fails.push(`minimap shows only ${minimapBlue} blue pixels near the coast`);

// (7) World map shows water blue.
const btnBox = await page.evaluate(() => {
  const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.touchscreen.tap(btnBox.x, btnBox.y);
await page.waitForTimeout(300);
const mapBlue = await page.evaluate(() => {
  const c = document.querySelector('#worldmap-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 150 && d[i + 2] - d[i + 1] > 40) n++;
  return n;
});
console.log('world map blue pixels:', mapBlue);
if (mapBlue < 50) fails.push(`world map shows only ${mapBlue} blue pixels`);
await page.evaluate(() => document.querySelector('#worldmap-close').click());

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv20-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ riverY, coastLandX, minimapBlue, mapBlue, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
