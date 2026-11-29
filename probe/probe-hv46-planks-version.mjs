// Hollowvale v51 probe — 390x844, ?testmode=1 (seed 0).
// Wood crafts into planks (no table), and the menu shows the
// build number + latest update, top right, in white.
// Proves: (1) the Wood Plank recipe (1 wood -> 4 planks) is listed
// and crafts without a table nearby; (2) opening the menu shows
// "v51" and the update note, top right of the menu panel, in
// white; (3) 0 errors.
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
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await sleep(500);

// (1) The Wood Plank recipe (1 wood -> 4 planks), no table needed.
const recipes = await page.evaluate(() => window.__hv.recipes());
console.log('recipes:', JSON.stringify(recipes));
const plankRecipe = recipes.find((r) => r.id === 'plank');
if (!plankRecipe) fails.push('no Wood Plank recipe in the Crafting tab');
else {
  if (plankRecipe.needs.length !== 1 || plankRecipe.needs[0].id !== 'wood' || plankRecipe.needs[0].count !== 1) {
    fails.push(`a plank should need 1 wood, got ${JSON.stringify(plankRecipe.needs)}`);
  }
  if (plankRecipe.makes.id !== 'plank' || plankRecipe.makes.count !== 4) {
    fails.push(`1 wood should make 4 planks, got ${JSON.stringify(plankRecipe.makes)}`);
  }
}
// Chop a tree for 1 wood, then craft planks (no table placed).
const findTree = async () => page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 25; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
const tree = await findTree();
if (!tree) fails.push('no tree near spawn to chop for a plank');
else {
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(650);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
  const tables = await page.evaluate(() => window.__hv.placedTables().length);
  if (tables > 0) fails.push('a table is placed — the plank test needs no table nearby');
  await page.evaluate(() => window.__hv.craft('plank'));
  const planks = await page.evaluate(() => window.__hv.countOf('plank'));
  const woodLeft = await page.evaluate(() => window.__hv.wood());
  console.log('planks after crafting:', planks, 'wood left:', woodLeft);
  if (planks < 4) fails.push(`crafting a plank from 1 wood should give 4 planks, got ${planks}`);
  if (woodLeft !== 0) fails.push(`crafting should spend the 1 wood, ${woodLeft} left`);
}

// (2) The menu shows the build number + latest update, top right,
// in white. Open the menu by tapping the HUD.
await page.click('#hud');
await sleep(400);
const ver = await page.evaluate(() => {
  const panel = document.getElementById('menu-panel');
  const num = document.getElementById('menu-version-num');
  const note = document.getElementById('menu-version-note');
  if (!panel || !num || !note) return null;
  const pr = panel.getBoundingClientRect();
  const nr = num.getBoundingClientRect();
  const cs = getComputedStyle(num);
  const ns = getComputedStyle(note);
  return {
    num: num.textContent,
    note: note.textContent,
    color: cs.color,
    noteColor: ns.color,
    // Top right: the version block's right edge is near the panel's
    // right edge, and its top is near the panel's top.
    rightGap: pr.right - nr.right,
    topGap: nr.top - pr.top,
    panelVisible: !panel.hidden,
  };
});
console.log('menu version:', JSON.stringify(ver));
if (!ver) fails.push('the menu version block (#menu-version-num / #menu-version-note) is missing');
else {
  if (ver.num !== 'v51') fails.push(`the menu should show build "v51", got ${JSON.stringify(ver.num)}`);
  if (!ver.note || !ver.note.toLowerCase().includes('plank')) fails.push(`the menu should describe the latest update (planks), got ${JSON.stringify(ver.note)}`);
  if (ver.color !== 'rgb(255, 255, 255)') fails.push(`the version should be white, got ${ver.color}`);
  if (ver.noteColor !== 'rgb(255, 255, 255)') fails.push(`the update note should be white, got ${ver.noteColor}`);
  if (ver.rightGap > 30) fails.push(`the version should sit at the top right (right gap ${ver.rightGap}px)`);
  if (ver.topGap > 40) fails.push(`the version should sit at the top (top gap ${ver.topGap}px)`);
  if (!ver.panelVisible) fails.push('the menu panel should be visible after tapping the HUD');
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv46-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
