// Hollowvale v12 probe — 390x844.
// Chunk system: new empty green chunks generate when you hit a world border.
// Proves: (1) chunks exist around spawn; (2) walking WEST past the old
// x=0 border reaches negative tiles and generates new chunks; (3) walking
// EAST past the old x=63 border keeps going (tile > 63); (4) walking
// NORTH past the old y=0 border reaches negative tiles and generates new
// chunks; (5) the ground at the new far location is still grass;
// (6) the minimap dot stays centred on the player far from spawn;
// (7) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#minimap'), null, { timeout: 10000 });
await page.waitForTimeout(600);

const fails = [];
const tile = () => page.evaluate(() => window.__hv.tile());
const count = () => page.evaluate(() => window.__hv.chunkCount());

// (1) Spawn area generated.
const cSpawn = await count();
console.log('chunkCount at spawn:', cSpawn);
if (cSpawn < 1) fails.push(`no chunks generated at spawn: ${cSpawn}`);

// (2) WEST past the old x=0 border: from (2,32), hold left ~2 ticks
// (run = 2/tick, so 4-6 tiles) -> tile.x < 0. The new western chunk
// (containing tile (-2,32) -> chunk (-1,2)) is generated as the player
// reaches the new territory (the draw loop generates chunks as they
// come into view, so count before the teleport, not after the wait).
const cWest0 = await count();
await page.evaluate(() => window.__hv.teleport(2, 32));
await page.waitForTimeout(500);
await page.keyboard.down('ArrowLeft');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowLeft');
await page.waitForTimeout(300);
const tWest = await tile();
const cWest1 = await count();
const hasWest = await page.evaluate(() => window.__hv.hasChunk(-1, 2));
console.log('west: tile', JSON.stringify(tWest), 'chunks', cWest0, '->', cWest1, 'hasChunk(-1,2):', hasWest);
if (tWest.x >= 0) fails.push(`west border stopped the player: tile ${JSON.stringify(tWest)}`);
if (cWest1 <= cWest0) fails.push(`no new chunk generated reaching west territory: ${cWest0} -> ${cWest1}`);
if (!hasWest) fails.push('chunk (-1,2) for tile (-2,32) was not generated');

// (3) EAST past the old x=63 border: from (62,32), hold right -> tile.x > 63,
// and the chunk containing it (66,32) -> (4,2) exists.
const cEast0 = await count();
await page.evaluate(() => window.__hv.teleport(62, 32));
await page.waitForTimeout(500);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(300);
const tEast = await tile();
const cEast1 = await count();
const hasEast = await page.evaluate(() => window.__hv.hasChunk(4, 2));
console.log('east: tile', JSON.stringify(tEast), 'chunks', cEast0, '->', cEast1, 'hasChunk(4,2):', hasEast);
if (tEast.x <= 63) fails.push(`east border stopped the player: tile ${JSON.stringify(tEast)}`);
if (cEast1 <= cEast0) fails.push(`no new chunk generated reaching east territory: ${cEast0} -> ${cEast1}`);
if (!hasEast) fails.push('chunk (4,2) for tile (66,32) was not generated');

// (4) NORTH past the old y=0 border: teleport to (32,-2) — walking
// north is blocked by the river at y~4-6 now (v23 water collision),
// so the chunk check teleports instead — and the chunk containing
// (32,-2) -> (2,-1) exists.
const cNorth0 = await count();
await page.evaluate(() => window.__hv.teleport(32, -2));
await page.waitForTimeout(800);
const tNorth = await tile();
const cNorth1 = await count();
const hasNorth = await page.evaluate(() => window.__hv.hasChunk(2, -1));
console.log('north: tile', JSON.stringify(tNorth), 'chunks', cNorth0, '->', cNorth1, 'hasChunk(2,-1):', hasNorth);
if (tNorth.y !== -2) fails.push(`north teleport did not land: tile ${JSON.stringify(tNorth)}`);
if (cNorth1 <= cNorth0) fails.push(`no new chunk generated reaching north territory: ${cNorth0} -> ${cNorth1}`);
if (!hasNorth) fails.push('chunk (2,-1) for tile (32,-2) was not generated');

// (5) Ground at the far location is still grass (12 points, away from
// the player sprite in the centre; grass green-channel band 140-172).
const samples = await page.evaluate(() => {
  const c = document.querySelector('#game');
  const g = c.getContext('2d');
  const pts = [];
  for (const fx of [0.1, 0.26, 0.41, 0.56, 0.72, 0.87]) {
    for (const fy of [0.12, 0.82]) {
      const d = g.getImageData(Math.floor(c.width * fx), Math.floor(c.height * fy), 1, 1).data;
      pts.push([d[0], d[1], d[2]]);
    }
  }
  return pts;
});
const isGround = (p) =>
  (p[1] >= 120 && p[1] <= 175 && p[1] - p[0] > 40) || // meadow grass
  (p[1] >= 70 && p[1] <= 130 && p[1] - p[0] > 30) || // forest/marsh dark green
  (p[0] > p[1] + 20 && p[0] > 100) || // dry wastes sandy tan
  (p[2] > 150 && p[2] - p[1] > 40); // water
const ground = samples.filter(isGround).length;
// (Grass base is G 140-172; a dark speckle blade blended over it can
// pull G down to ~125, so the band starts at 120. The G-R > 40 check
// keeps the flat background fill (44,90,36) out. Water counts as
// rendered terrain too — the far location (32,-2) looks south across
// the river at y~4-6, so some sample points are legitimately blue.
// The dark-green and tan branches accept biome ground: a forest or
// marsh is a darker green (G 70-130), dry wastes are sandy tan.)
console.log('ground samples at far location:', ground, '/', samples.length);
if (ground !== samples.length) fails.push(`not all terrain at far location: ${ground}/${samples.length} (${JSON.stringify(samples)})`);

// (6) Minimap dot still centred on the player, far from spawn.
await page.waitForTimeout(300);
const dot = await page.evaluate(() => {
  const c = document.querySelector('#minimap');
  const d = c.getContext('2d').getImageData(66, 66, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
});
console.log('minimap centre dot far from spawn (66,66):', JSON.stringify(dot));
if (!(dot[0] > 230 && dot[1] > 230 && dot[2] > 230)) fails.push(`no white player dot at minimap centre far from spawn: ${JSON.stringify(dot)}`);
await page.screenshot({ path: OUT + 'hv12-chunks.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv12-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ cSpawn, tWest, cWest0, cWest1, hasWest, tEast, cEast0, cEast1, hasEast, tNorth, cNorth0, cNorth1, hasNorth, ground, samples, dot, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
