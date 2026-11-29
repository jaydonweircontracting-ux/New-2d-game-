// Hollowvale v26 probe — 390x844.
// Start menu + character creator + save + seeded world generation.
// Proves: (1) a plain load shows the start menu (New Game enabled,
// Continue disabled with no save) and the game UI is hidden; (2) New
// Game opens the creator: name input, 6 stat rows all 0, 15 points,
// a seed field; (3) assigning stats updates the values and the
// points left, the + buttons disable at 0 points, and − refunds a
// point and re-enables them; (4) Begin boots the game with the chosen
// name, stats and seed (HUD name, __hv.stats(), __hv.seed());
// (5) Save Game in Options writes a save (localStorage) and shows
// "Saved ✓"; (6) reloading shows Continue enabled with the saved
// name, and continuing restores the name, stats, seed, position and
// dirt-path wear; (7) a different seed grows a different world (the
// tree layout differs between seed 0 and seed 12345); (8) 0 errors.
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
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push('console: ' + m.text());
});

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('#start-menu'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];
const statVal = (key) => page.evaluate((k) => {
  const el = document.querySelector(`#creator-stats .stat-row[data-stat="${k}"] .stat-val`);
  return el ? el.textContent : null;
}, key);
const pointsLeft = () => page.evaluate(() => document.getElementById('creator-points')?.textContent ?? '');
const plusDisabled = (key) => page.evaluate((k) => {
  const b = document.querySelector(`#creator-stats .stat-row[data-stat="${k}"] button[data-inc]`);
  return b ? b.disabled : null;
}, key);

// (1) Start menu on a plain load, no save yet.
const playing0 = await page.evaluate(() => document.body.classList.contains('playing'));
const startVisible = await page.evaluate(() => !document.querySelector('#start-menu').hidden);
const continueDisabled = await page.evaluate(() => document.querySelector('#start-continue').disabled);
console.log('plain load: playing =', playing0, 'start menu visible =', startVisible, 'continue disabled =', continueDisabled);
if (playing0) fails.push('game booted without a menu choice');
if (!startVisible) fails.push('start menu not visible on a plain load');
if (!continueDisabled) fails.push('Continue should be disabled with no save');

// (2) New Game opens the creator.
await page.click('#start-new');
await page.waitForTimeout(300);
const creatorVisible = await page.evaluate(() => !document.querySelector('#creator').hidden);
const seedVal = await page.evaluate(() => document.querySelector('#creator-seed').value);
console.log('creator visible =', creatorVisible, 'seed =', seedVal);
if (!creatorVisible) fails.push('creator did not open');
if (!seedVal || Number(seedVal) <= 0) fails.push(`creator seed is not a positive number: ${seedVal}`);
for (const key of ['str', 'dex', 'con', 'int', 'wis', 'luck']) {
  if ((await statVal(key)) !== '0') fails.push(`creator stat ${key} is not 0 at start`);
}
if (!(await pointsLeft()).includes('15')) fails.push(`creator points should be 15: ${await pointsLeft()}`);

// (3) Assign stats: Str +3, Dex +2, then Str −1 (refund), then Con
// +11 to spend the rest — + buttons must disable at 0 points, and
// a − must refund and re-enable them.
const clickPlus = async (key, n) => {
  for (let i = 0; i < n; i++) await page.click(`#creator-stats .stat-row[data-stat="${key}"] button[data-inc]`);
};
const clickMinus = async (key, n) => {
  for (let i = 0; i < n; i++) await page.click(`#creator-stats .stat-row[data-stat="${key}"] button[data-dec]`);
};
await clickPlus('str', 3);
await clickPlus('dex', 2);
await clickMinus('str', 1);
await clickPlus('con', 11);
console.log('after assigning: str', await statVal('str'), 'dex', await statVal('dex'), 'con', await statVal('con'), '|', await pointsLeft());
if ((await statVal('str')) !== '2') fails.push(`Strength should be 2 after +3/−1: ${await statVal('str')}`);
if ((await statVal('dex')) !== '2') fails.push(`Dexterity should be 2: ${await statVal('dex')}`);
if ((await statVal('con')) !== '11') fails.push(`Constitution should be 11: ${await statVal('con')}`);
if (!(await pointsLeft()).includes('0')) fails.push(`points should be 0 after spending all 15: ${await pointsLeft()}`);
if ((await plusDisabled('str')) !== true) fails.push('the + button should be disabled at 0 points left');
await clickMinus('con', 1);
if (!(await pointsLeft()).includes('1')) fails.push(`a − should refund a point: ${await pointsLeft()}`);
if ((await plusDisabled('str')) !== false) fails.push('the + button should re-enable after a refund');

// (4) Name + seed, then Begin.
await page.fill('#creator-name', 'TestHero');
await page.fill('#creator-seed', '12345');
await page.click('#creator-begin');
await page.waitForFunction(() => window.__hv, null, { timeout: 10000 });
await page.waitForTimeout(500);
const playing = await page.evaluate(() => document.body.classList.contains('playing'));
const hudName = await page.evaluate(() => document.getElementById('hud-name-text')?.textContent);
const seed = await page.evaluate(() => window.__hv.seed());
const stats = await page.evaluate(() => window.__hv.stats());
const pts = await page.evaluate(() => window.__hv.pointsLeft());
console.log('after Begin: playing =', playing, 'name =', hudName, 'seed =', seed, 'stats =', JSON.stringify(stats), 'pointsLeft =', pts);
if (!playing) fails.push('game did not boot after Begin');
if (hudName !== 'TestHero') fails.push(`HUD name should be TestHero: ${hudName}`);
if (seed !== 12345) fails.push(`seed should be 12345: ${seed}`);
if (JSON.stringify(stats) !== JSON.stringify({ str: 2, dex: 2, con: 10, int: 0, wis: 0, luck: 0 })) {
  fails.push(`stats wrong after Begin: ${JSON.stringify(stats)}`);
}
if (pts !== 1) fails.push(`pointsLeft should be 1: ${pts}`);

// (5) Walk to make wear + discover chunks, then save from Options.
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(300);
const savedTile = await page.evaluate(() => window.__hv.tile());
const wearBefore = await page.evaluate(() => window.__hv.wearAt(35, 32));
console.log('walked to', JSON.stringify(savedTile), 'wear(35,32) =', wearBefore);
await page.evaluate(() => document.querySelector('#hud').click());
await page.waitForTimeout(300);
await page.click('#menu-options');
await page.waitForTimeout(300);
await page.click('#opt-save');
await page.waitForTimeout(300);
const saveStatus = await page.evaluate(() => {
  const el = document.getElementById('save-status');
  return el && !el.hidden ? el.textContent : null;
});
const saved = await page.evaluate(() => {
  const raw = localStorage.getItem('hollowvale-save-v1');
  return raw ? JSON.parse(raw) : null;
});
console.log('save status:', JSON.stringify(saveStatus), '| save seed:', saved?.seed, 'name:', saved?.player?.name, 'tile:', JSON.stringify(saved?.player?.tile));
if (saveStatus !== 'Saved ✓') fails.push(`save did not confirm: ${JSON.stringify(saveStatus)}`);
if (!saved || saved.seed !== 12345 || saved.player.name !== 'TestHero') fails.push('localStorage save is missing or wrong');
if (JSON.stringify(saved?.player?.tile) !== JSON.stringify(savedTile)) fails.push('save tile does not match the player tile');

// (6) Reload: Continue is enabled with the saved name, and
// continuing restores name, stats, seed, position and wear.
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelector('#start-menu'), null, { timeout: 10000 });
await page.waitForTimeout(500);
const contLabel = await page.evaluate(() => document.querySelector('#start-continue').textContent);
const contEnabled = await page.evaluate(() => !document.querySelector('#start-continue').disabled);
console.log('after reload: continue =', JSON.stringify(contLabel), 'enabled =', contEnabled);
if (!contEnabled) fails.push('Continue should be enabled after saving');
if (!contLabel.includes('TestHero')) fails.push(`Continue label should name the saved character: ${JSON.stringify(contLabel)}`);
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv, null, { timeout: 10000 });
await page.waitForTimeout(500);
const backName = await page.evaluate(() => window.__hv.name());
const backSeed = await page.evaluate(() => window.__hv.seed());
const backStats = await page.evaluate(() => window.__hv.stats());
const backTile = await page.evaluate(() => window.__hv.tile());
const backWear = await page.evaluate(() => window.__hv.wearAt(35, 32));
console.log('continued: name =', backName, 'seed =', backSeed, 'stats =', JSON.stringify(backStats), 'tile =', JSON.stringify(backTile), 'wear(35,32) =', backWear);
if (backName !== 'TestHero') fails.push(`continued name wrong: ${backName}`);
if (backSeed !== 12345) fails.push(`continued seed wrong: ${backSeed}`);
if (JSON.stringify(backStats) !== JSON.stringify({ str: 2, dex: 2, con: 10, int: 0, wis: 0, luck: 0 })) {
  fails.push(`continued stats wrong: ${JSON.stringify(backStats)}`);
}
if (JSON.stringify(backTile) !== JSON.stringify(savedTile)) fails.push(`continued tile wrong: ${JSON.stringify(backTile)} vs ${JSON.stringify(savedTile)}`);
if (backWear !== wearBefore || backWear < 1) fails.push(`continued wear wrong: ${backWear} (was ${wearBefore})`);

// (7) A different seed grows a different world: compare the tree
// layout between seed 0 and seed 12345 (fresh testmode pages).
async function treeLayout(seedN) {
  const p2 = await ctx.newPage();
  p2.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p2.goto(`${BASE}?testmode=1&seed=${seedN}`, { waitUntil: 'load' });
  await p2.waitForFunction(() => window.__hv, null, { timeout: 10000 });
  await p2.waitForTimeout(300);
  const layout = await p2.evaluate(() => {
    let count = 0;
    const tiles = [];
    for (let y = 20; y < 44; y++) for (let x = 12; x < 52; x++) {
      if (window.__hv.isTree(x, y)) count++;
    }
    for (const [x, y] of [[40, 40], [45, 35], [20, 20], [50, 40], [30, 25]]) {
      tiles.push(window.__hv.isTree(x, y));
    }
    return { count, tiles };
  });
  await p2.close();
  return layout;
}
const layout0 = await treeLayout(0);
const layout12345 = await treeLayout(12345);
console.log('seed 0 trees:', JSON.stringify(layout0), '| seed 12345 trees:', JSON.stringify(layout12345));
if (layout0.count === layout12345.count && JSON.stringify(layout0.tiles) === JSON.stringify(layout12345.tiles)) {
  fails.push('seed 12345 grew the same tree layout as seed 0');
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv26-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ savedTile, wearBefore, backTile, backWear, layout0, layout12345, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
