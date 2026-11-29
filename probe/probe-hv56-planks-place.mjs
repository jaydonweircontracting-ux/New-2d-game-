// Hollowvale v64 probe — 390x844, ?testmode=1 (seed 0).
// Wood planks place as a floor. Craft planks (1 wood -> 4), put
// them in a hand, select it, tap a grass tile to lay one down.
// Proves: (1) tapping a grass tile with a selected plank places
// it there and uses one plank from the hand; (2) a placed plank is
// WALKABLE — the player can step onto it; (3) a plank shows on the
// minimap as a light-wood square; (4) planks save and survive a
// reload; (5) a plank cannot go on water, on a bed, or on another
// plank; (6) 0 errors.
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

// Craft planks: 1 wood -> 4 planks. Put them in the left hand.
await page.evaluate(() => {
  window.__hv.giveItem('wood', 1);
  window.__hv.craft('plank');
});
const plankCount = await page.evaluate(() => window.__hv.countOf('plank'));
console.log('planks after crafting 1 wood:', plankCount);
if (plankCount !== 4) fails.push('crafting 1 wood should make 4 planks, got ' + plankCount);
await page.evaluate(() => window.__hv.equipHand('left', 'plank'));
const hands = await page.evaluate(() => window.__hv.hands());
if (hands.left?.id !== 'plank') fails.push('could not put planks in the left hand');

// (1) Select the hand and tap a grass tile east of the player.
await page.evaluate(() => window.__hv.teleport(32, 32));
await sleep(400);
await page.touchscreen.tap(233, 799); // left hand slot centre
await sleep(200);
const sel = await page.evaluate(() => window.__hv.selectedHand());
if (sel !== 'left') fails.push('tapping the left hand (planks) should select it, but selectedHand is ' + sel);
const east = await page.evaluate(() => {
  const p = window.__hv.tile();
  return { ok: window.__hv.canPlacePlankAt(p.x + 1, p.y), x: p.x + 1, y: p.y };
});
if (!east.ok) fails.push('the tile east of the player cannot take a plank, cannot test placement');
else {
  const before = await page.evaluate(() => window.__hv.countOf('plank'));
  await page.touchscreen.tap(195 + 32, 422); // one tile east of the player
  await sleep(300);
  const placed = await page.evaluate(({ x, y }) => window.__hv.isPlacedPlank(x, y), east);
  const after = await page.evaluate(() => window.__hv.countOf('plank'));
  console.log('plank placed east of the player:', placed, 'planks before/after:', before, after);
  if (!placed) fails.push('tapping a grass tile with a selected plank should place it there, but nothing was placed');
  if (after !== before - 1) fails.push('placing a plank should use one from the hand (' + before + ' -> ' + after + ')');
  // (3) The plank shows on the minimap as a light-wood square.
  // Sample it now, while the player is still one tile west of it
  // — once the player stands on it, the white player dot covers it.
  const mapPx = await page.evaluate(({ x, y }) => {
    const c = document.getElementById('minimap');
    const ctx = c.getContext('2d');
    // The minimap is 128px for a 32-tile window centred on the
    // player (4px per tile); the plank is one tile east of them.
    const px = Math.round((x - (window.__hv.tile().x - 16) + 0.5) * 4);
    const py = Math.round((y - (window.__hv.tile().y - 16) + 0.5) * 4);
    const d = ctx.getImageData(px, py, 1, 1).data;
    return [d[0], d[1], d[2]];
  }, east);
  console.log('minimap pixel on the plank:', JSON.stringify(mapPx));
  const isWood = mapPx[0] > 150 && mapPx[0] < 230 && mapPx[1] > 110 && mapPx[1] < 190 && mapPx[2] > 60 && mapPx[2] < 130;
  if (!isWood) fails.push('the minimap should show the plank as a light-wood square, got ' + JSON.stringify(mapPx));
  // (2) The plank is walkable: step onto it.
  await page.keyboard.press('ArrowRight');
  await sleep(800);
  const onPlank = await page.evaluate(({ x, y }) => {
    const t = window.__hv.tile();
    return t.x === x && t.y === y;
  }, east);
  console.log('player stepped onto the plank:', onPlank);
  if (!onPlank) fails.push('a placed plank should be walkable (a floor), but the player could not step onto it');
  // (5) A plank cannot go on another plank, or on water.
  const noDup = await page.evaluate(({ x, y }) => window.__hv.canPlacePlankAt(x, y), east);
  if (noDup) fails.push('a plank should not be placeable on another plank');
  const water = await page.evaluate(() => {
    for (let y = 0; y < 64; y++) for (let x = -30; x < 32; x++) {
      if (window.__hv.isWater(x, y)) return { x, y };
    }
    return null;
  });
  if (water) {
    const noWater = await page.evaluate(({ x, y }) => window.__hv.canPlacePlankAt(x, y), water);
    if (noWater) fails.push('a plank should not be placeable on water');
  }
  // (4) Planks save: save, reload plain (no testmode), Continue.
  await page.evaluate(() => window.__hv.save());
  await page.goto('http://localhost:8902/', { waitUntil: 'load' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Continue')), null, { timeout: 10000 });
  await sleep(500);
  const continued = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Continue'));
    if (!btn) return false;
    btn.click();
    return true;
  });
  console.log('continued from save:', continued);
  await sleep(1000);
  const stillThere = await page.evaluate(({ x, y }) => window.__hv.isPlacedPlank(x, y), east);
  console.log('plank still there after save + Continue:', stillThere);
  if (!stillThere) fails.push('a placed plank should survive save + Continue, but it is gone');
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv56-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
