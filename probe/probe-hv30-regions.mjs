// Hollowvale v31 probe — 390x844, ?testmode=1&seed=N.
// Named regions + biomes.
// Proves: (1) the region you start in is Hollowvale, a meadow, on
// every seed; (2) every other region has a random two-part name plus
// its biome word, and the names AND the biomes differ between seed 0
// and seed 12345 for the same region coords — a new seed renames
// and re-biomes the world; (3) the readout above the minimap shows
// the current region's name (HOLLOWVALE at spawn, the region's name
// after teleporting into another region); (4) a biome changes the
// land — a forest region is dark ground with far more trees than a
// meadow region, a dry region is sandy ground with more boulders;
// (5) the same seed reproduces the same region names and biomes on
// reload; (6) 0 errors.
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import { writeFileSync } from 'fs';

const BASE = 'http://localhost:8902/?testmode=1&seed=';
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
const readouts = {};

async function loadSeed(seed) {
  await page.goto(BASE + seed, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const regions = await page.evaluate(() => {
    const out = {};
    for (let ry = -2; ry <= 2; ry++) {
      for (let rx = -2; rx <= 2; rx++) {
        out[rx + ',' + ry] = {
          name: window.__hv.regionNameAt(rx * 64 + 32, ry * 64 + 32),
          biome: window.__hv.regionBiomeAt(rx * 64 + 32, ry * 64 + 32),
        };
      }
    }
    return out;
  });
  console.log(`seed ${seed}: spawn region ${JSON.stringify(regions['0,0'])}, (1,0) ${JSON.stringify(regions['1,0'])}, (0,1) ${JSON.stringify(regions['0,1'])}`);
  return regions;
}

const r0 = await loadSeed(0);
const r1 = await loadSeed(12345);

// (1) Spawn region is Hollowvale, a meadow, on every seed.
for (const [seed, r] of [[0, r0], [12345, r1]]) {
  if (r['0,0'].name !== 'Hollowvale') fails.push(`seed ${seed} spawn region is not Hollowvale: ${r['0,0'].name}`);
  if (r['0,0'].biome !== 'meadow') fails.push(`seed ${seed} spawn region is not a meadow: ${r['0,0'].biome}`);
}

// (2) Names and biomes differ per seed.
let nameDiff = 0, biomeDiff = 0;
for (const k of Object.keys(r0)) {
  if (k === '0,0') continue;
  if (!r0[k].name || r0[k].name.length < 3) fails.push(`region ${k} has no name: ${JSON.stringify(r0[k].name)}`);
  if (r0[k].name !== r1[k].name) nameDiff++;
  if (r0[k].biome !== r1[k].biome) biomeDiff++;
}
console.log(`names differ in ${nameDiff}/24 regions, biomes differ in ${biomeDiff}/24 regions`);
if (nameDiff < 5) fails.push(`only ${nameDiff}/24 region names differ between seeds`);
if (biomeDiff < 2) fails.push(`only ${biomeDiff}/24 region biomes differ between seeds`);

// (3) The readout shows the current region's name.
await page.goto(BASE + '0', { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(300);
const readoutSpawn = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
console.log('readout at spawn:', JSON.stringify(readoutSpawn));
if (readoutSpawn !== 'HOLLOWVALE · tile (32, 32)') fails.push(`readout at spawn wrong: ${JSON.stringify(readoutSpawn)}`);
const target = r0['1,0'];
await page.evaluate(() => window.__hv.teleport(70, 32));
await page.waitForTimeout(400);
const readoutOther = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
console.log('readout in region (1,0):', JSON.stringify(readoutOther), 'expected:', target.name.toUpperCase());
if (!readoutOther.startsWith(target.name.toUpperCase() + ' · tile (70, 32)')) {
  fails.push(`readout did not change to the region name: ${JSON.stringify(readoutOther)} (expected ${target.name.toUpperCase()})`);
}
readouts.spawn = readoutSpawn;
readouts.other = readoutOther;

// (4) A biome changes the land: find one forest region and one dry
// region near spawn (seed 0), and compare them to a meadow region.
const biomeLand = await page.evaluate(() => {
  const find = (biome) => {
    // Only regions on land: the ocean covers everything west of
    // about x = -12, so a region there has no trees or boulders to
    // count (its biome is invisible under the water).
    for (let ry = -4; ry <= 4; ry++) {
      for (let rx = 0; rx <= 4; rx++) {
        if (window.__hv.regionBiomeAt(rx * 64 + 32, ry * 64 + 32) === biome) return { rx, ry };
      }
    }
    return null;
  };
  const count = (region, kind) => {
    let n = 0;
    for (let y = region.ry * 64 + 20; y < region.ry * 64 + 40; y++) {
      for (let x = region.rx * 64 + 20; x < region.rx * 64 + 40; x++) {
        if (kind === 'tree' && window.__hv.isTree(x, y)) n++;
        if (kind === 'boulder' && window.__hv.isBoulder(x, y)) n++;
      }
    }
    return n;
  };
  const forest = find('forest');
  const dry = find('dry');
  const meadow = { rx: 0, ry: 0 };
  return {
    forest, dry,
    forestTrees: forest ? count(forest, 'tree') : null,
    meadowTrees: count(meadow, 'tree'),
    dryBoulders: dry ? count(dry, 'boulder') : null,
    meadowBoulders: count(meadow, 'boulder'),
  };
});
console.log('biome land:', JSON.stringify(biomeLand));
if (!biomeLand.forest) fails.push('no forest region within 4 regions of spawn (seed 0)');
else if (!(biomeLand.forestTrees > biomeLand.meadowTrees * 2)) {
  fails.push(`a forest region should have far more trees than a meadow: forest ${biomeLand.forestTrees}, meadow ${biomeLand.meadowTrees}`);
}
if (!biomeLand.dry) fails.push('no dry region within 4 regions of spawn (seed 0)');
else if (!(biomeLand.dryBoulders > biomeLand.meadowBoulders)) {
  fails.push(`a dry region should have more boulders than a meadow: dry ${biomeLand.dryBoulders}, meadow ${biomeLand.meadowBoulders}`);
}

// (5) Same seed => same region names and biomes on reload.
const r1again = await loadSeed(12345);
for (const k of Object.keys(r1)) {
  if (r1again[k].name !== r1[k].name) fails.push(`seed 12345 region ${k} name changed on reload: ${r1[k].name} -> ${r1again[k].name}`);
  if (r1again[k].biome !== r1[k].biome) fails.push(`seed 12345 region ${k} biome changed on reload: ${r1[k].biome} -> ${r1again[k].biome}`);
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv30-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ nameDiff, biomeDiff, readouts, biomeLand, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
