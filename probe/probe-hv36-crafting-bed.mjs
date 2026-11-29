// Hollowvale v41 probe — 390x844, ?testmode=1 (seed 0).
// Crafting tab + a bed from 5 wood.
// Proves: (1) the menu has seven tabs (Crafting is the seventh);
// (2) the Crafting tab lists the Bed recipe (5 Wood, have 0/5, the
// Craft button disabled); (3) chopping 5 trees gives 5 wood, and
// the recipe then shows Wood 5/5 with Craft enabled; (4) tapping
// Craft takes 5 wood and puts a Bed in the bag (wood 0, Bed x1);
// (5) with 0 wood the Craft button is disabled again (no free bed);
// (6) the bed survives a save + Continue; (7) 0 errors.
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

const tabText = (t) => page.evaluate((tab) => {
  const el = document.querySelector(`#menu-tab-content > div[data-content="${tab}"]`);
  return el ? el.textContent : null;
}, t);

// (1) Seven tabs.
const tabs = await page.evaluate(() => [...document.querySelectorAll('#menu-tabs button')].map((b) => b.textContent));
console.log('tabs:', JSON.stringify(tabs));
if (JSON.stringify(tabs) !== JSON.stringify(['Bag', 'Equipment', 'Skills', 'Stats', 'Body', 'Logbook', 'Crafting'])) {
  fails.push(`expected seven tabs with Crafting last, got ${JSON.stringify(tabs)}`);
}

// Open the menu via the HUD tap.
await page.click('#hud');
const menuOpen = await page.evaluate(() => !document.querySelector('#menu-panel').hidden);
if (!menuOpen) fails.push('menu did not open on HUD tap');

// (2) Crafting tab: the Bed recipe, 5 Wood, have 0/5, Craft disabled.
await page.click('#menu-tabs button[data-tab="crafting"]');
const craftText0 = await tabText('crafting');
const craftBtn0 = await page.evaluate(() => {
  const b = document.querySelector('button[data-craft="bed"]');
  return b ? { disabled: b.disabled, text: b.textContent } : null;
});
console.log('crafting at start:', JSON.stringify(craftText0), JSON.stringify(craftBtn0));
if (!craftText0 || !craftText0.includes('Bed')) fails.push(`crafting tab should list a Bed: ${JSON.stringify(craftText0)}`);
if (!craftText0 || !craftText0.includes('Wood 0/5')) fails.push(`crafting should show Wood 0/5: ${JSON.stringify(craftText0)}`);
if (!craftBtn0) fails.push('the Bed recipe should have a Craft button');
else if (!craftBtn0.disabled) fails.push('the Craft button should be disabled with 0 wood');
await page.click('#menu-resume');
await page.waitForTimeout(300);

// (3) Chop 5 trees for 5 wood (teleport next to each one first —
// chopping only works within 2 tiles).
let chopped = 0;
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
  if (!tree) { fails.push(`could not find tree ${i + 1} to chop`); break; }
  // Stand on a walkable tile next to the tree (west if clear).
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
  chopped++;
}
const wood = await page.evaluate(() => window.__hv.wood());
console.log('chopped', chopped, 'trees, wood:', wood);
if (wood !== 5) fails.push(`chopping 5 trees should give 5 wood, got ${wood}`);

// The recipe now shows Wood 5/5 with Craft enabled.
await page.click('#hud');
await page.click('#menu-tabs button[data-tab="crafting"]');
const craftText5 = await tabText('crafting');
const craftBtn5 = await page.evaluate(() => {
  const b = document.querySelector('button[data-craft="bed"]');
  return b ? { disabled: b.disabled } : null;
});
console.log('crafting with 5 wood:', JSON.stringify(craftText5), JSON.stringify(craftBtn5));
if (!craftText5 || !craftText5.includes('Wood 5/5')) fails.push(`crafting should show Wood 5/5: ${JSON.stringify(craftText5)}`);
if (!craftBtn5) fails.push('the Bed recipe should have a Craft button');
else if (craftBtn5.disabled) fails.push('the Craft button should be enabled with 5 wood');

// (4) Tap Craft: 5 wood goes, a Bed lands in the bag.
await page.click('button[data-craft="bed"]');
await page.waitForTimeout(300);
const after = await page.evaluate(() => ({
  wood: window.__hv.wood(),
  bed: window.__hv.bag().find((s) => s.id === 'bed')?.count ?? 0,
  crafting: document.querySelector('#menu-tab-content > div[data-content="crafting"]')?.textContent,
}));
console.log('after crafting:', JSON.stringify(after));
if (after.wood !== 0) fails.push(`crafting a bed should take 5 wood (wood 0), got ${after.wood}`);
if (after.bed !== 1) fails.push(`crafting a bed should put Bed x1 in the bag, got ${after.bed}`);
if (!after.crafting || !after.crafting.includes('Wood 0/5')) fails.push(`crafting should show Wood 0/5 after: ${JSON.stringify(after.crafting)}`);

// (5) With 0 wood the Craft button is disabled again (no free bed).
const craftBtnAfter = await page.evaluate(() => {
  const b = document.querySelector('button[data-craft="bed"]');
  return b ? b.disabled : null;
});
if (craftBtnAfter !== true) fails.push('the Craft button should be disabled again with 0 wood');
const craftAgain = await page.evaluate(() => window.__hv.craft('bed'));
if (craftAgain) fails.push('crafting a bed with 0 wood should fail');
const bedAfter = await page.evaluate(() => window.__hv.bag().find((s) => s.id === 'bed')?.count ?? 0);
if (bedAfter !== 1) fails.push(`no free bed should appear, got ${bedAfter}`);

// The bag lists the Bed.
await page.click('#menu-tabs button[data-tab="bag"]');
const bagText = await tabText('bag');
console.log('bag:', JSON.stringify(bagText));
if (!bagText || !bagText.includes('Bed')) fails.push(`the bag should list the Bed: ${JSON.stringify(bagText)}`);

// (6) The bed survives a save + Continue (save via Options, reload
// on the plain URL, Continue).
await page.click('#menu-options');
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#opt-save').click());
await page.waitForTimeout(400);
const saved = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hollowvale-save-v1') || 'null');
  return s ? { bed: s.player.items.find((i) => i.id === 'bed')?.count ?? 0, wood: s.player.items.find((i) => i.id === 'wood')?.count ?? 0 } : null;
});
console.log('saved:', JSON.stringify(saved));
if (!saved || saved.bed !== 1) fails.push(`the save should hold Bed x1: ${JSON.stringify(saved)}`);
if (!saved || saved.wood !== 0) fails.push(`the save should hold Wood x0: ${JSON.stringify(saved)}`);
await page.goto(BASE.replace('?testmode=1', ''), { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(800);
const restored = await page.evaluate(() => ({
  bed: window.__hv.bag().find((s) => s.id === 'bed')?.count ?? 0,
  wood: window.__hv.wood(),
}));
console.log('after reload:', JSON.stringify(restored));
if (restored.bed !== 1) fails.push(`the bed should survive a save + reload, got ${restored.bed}`);
if (restored.wood !== 0) fails.push(`the wood should stay spent (0), got ${restored.wood}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv36-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
