// Hollowvale v30 probe — 390x844, ?testmode=1&seed=N.
// Multi-seed world-generation verification.
// Proves: (1) different seeds grow genuinely different worlds — the
// river map, the tree layout, the forest layout and the resource
// layout all differ pairwise across seeds 0, 1, 12345 and 999, and
// the river offset is not the same for every seed (the rivers sit
// at different latitudes); (2) every seed has tributaries (water
// tiles that are tributaries, not river or ocean); (3) the same
// seed reproduces the same world — seed 12345 loaded twice gives
// byte-identical river, tree and forest layouts; (4) 0 errors.
// The world stays flat: this probe does not test elevation (there
// is none — the world has no height anywhere).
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
const layouts = {};

async function loadSeed(seed) {
  await page.goto(BASE + seed, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
  await page.waitForTimeout(300);
  const layout = await page.evaluate(() => {
    const water = [];
    const trib = [];
    const trees = [];
    const forest = [];
    const resources = [];
    // The river map: every water tile in the band around spawn.
    for (let y = -10; y <= 80; y++) {
      for (let x = 0; x <= 64; x++) {
        if (window.__hv.isWater(x, y)) water.push(x + ',' + y);
        if (window.__hv.isTributary(x, y)) trib.push(x + ',' + y);
      }
    }
    // The forest / tree / resource layout in the patch around spawn.
    // Forests are regions now (a whole 64x64 area is a forest), so
    // the forest layout is the set of forest REGION coords in
    // rx -2..2, ry -2..2 — the patch itself sits inside the spawn
    // region, which is always a meadow, so sampling forest tiles
    // there would be empty on every seed.
    for (let y = 20; y < 44; y++) {
      for (let x = 12; x < 52; x++) {
        if (window.__hv.isTree(x, y)) trees.push(x + ',' + y);
        if (window.__hv.isBoulder(x, y) || window.__hv.isRock(x, y) || window.__hv.isFlower(x, y)) resources.push(x + ',' + y);
      }
    }
    for (let ry = -2; ry <= 2; ry++) {
      for (let rx = -2; rx <= 2; rx++) {
        if (window.__hv.regionBiomeAt(rx * 64 + 32, ry * 64 + 32) === 'forest') forest.push(rx + ',' + ry);
      }
    }
    return {
      seed: window.__hv.seed(),
      riverOffset: window.__hv.riverOffset(),
      water: water.join(';'),
      trib: trib.join(';'),
      trees: trees.join(';'),
      forest: forest.join(';'),
      resources: resources.join(';'),
      counts: { water: water.length, trib: trib.length, trees: trees.length, forest: forest.length, resources: resources.length },
    };
  });
  console.log(`seed ${seed}: offset ${layout.riverOffset}, water ${layout.counts.water}, trib ${layout.counts.trib}, trees ${layout.counts.trees}, forest ${layout.counts.forest}, resources ${layout.counts.resources}`);
  return layout;
}

for (const seed of [0, 1, 12345, 999]) {
  layouts[seed] = await loadSeed(seed);
}

// (1) Different seeds => different worlds (pairwise).
const seeds = [0, 1, 12345, 999];
for (let i = 0; i < seeds.length; i++) {
  for (let j = i + 1; j < seeds.length; j++) {
    const a = layouts[seeds[i]];
    const b = layouts[seeds[j]];
    if (a.water === b.water) fails.push(`seeds ${seeds[i]} and ${seeds[j]} have the SAME river map`);
    if (a.trees === b.trees) fails.push(`seeds ${seeds[i]} and ${seeds[j]} have the SAME tree layout`);
    if (a.forest === b.forest) fails.push(`seeds ${seeds[i]} and ${seeds[j]} have the SAME forest layout`);
    if (a.resources === b.resources) fails.push(`seeds ${seeds[i]} and ${seeds[j]} have the SAME resource layout`);
  }
}
const offsets = new Set(seeds.map((s) => layouts[s].riverOffset));
if (offsets.size < 2) fails.push(`river offset is the same for all seeds: ${[...offsets]}`);

// (2) Every seed has tributaries.
for (const s of seeds) {
  if (layouts[s].counts.trib === 0) fails.push(`seed ${s} has no tributary water`);
}

// (3) Same seed => same world (determinism): reload 12345.
const again = await loadSeed(12345);
if (again.water !== layouts[12345].water) fails.push('seed 12345 river map changed on reload');
if (again.trees !== layouts[12345].trees) fails.push('seed 12345 tree layout changed on reload');
if (again.forest !== layouts[12345].forest) fails.push('seed 12345 forest layout changed on reload');
if (again.resources !== layouts[12345].resources) fails.push('seed 12345 resource layout changed on reload');
if (again.riverOffset !== layouts[12345].riverOffset) fails.push('seed 12345 river offset changed on reload');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv29-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ offsets: [...offsets], counts: Object.fromEntries(seeds.map((s) => [s, layouts[s].counts])), errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
