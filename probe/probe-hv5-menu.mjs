// Hollowvale v5 probe — 390x844.
// Minimap + menu button + options button.
// Proves: (1) minimap canvas exists (128x128) with a white player dot at
// the player's position, and the dot moves when the player moves;
// (2) menu button opens the menu, Resume closes it; (3) options button
// opens options; the speed toggle switches run (2/tick) to walk (1/tick)
// and movement follows; minimap/readout toggles hide and show their
// elements; (4) 0 page errors.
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
await page.waitForTimeout(500);

const state = () => page.evaluate(() => ({
  tile: window.__hv.tile(),
  speed: window.__hv.speed(),
  runMode: window.__hv.runMode(),
}));
const minimapPixel = (x, y) => page.evaluate(([px, py]) => {
  const c = document.querySelector('#minimap');
  const g = c.getContext('2d');
  const d = g.getImageData(px, py, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}, [x, y]);
const isWhite = (p) => p[0] > 230 && p[1] > 230 && p[2] > 230;

const fails = [];
// --- (1) Minimap: size, dot at spawn, dot moves after teleport ---
const mm = await page.evaluate(() => {
  const c = document.querySelector('#minimap');
  return { w: c.width, h: c.height, shown: c.style.display !== 'none' };
});
console.log('minimap:', JSON.stringify(mm));
if (mm.w !== 128 || mm.h !== 128) fails.push(`minimap not 128x128: ${mm.w}x${mm.h}`);
if (!mm.shown) fails.push('minimap hidden on load');
await page.waitForTimeout(300); // let a frame draw the dot
const dotSpawn = await minimapPixel(65, 65); // tile (32,32) -> (32.5*2, 32.5*2)
console.log('dot at spawn (65,65):', JSON.stringify(dotSpawn));
if (!isWhite(dotSpawn)) fails.push(`no white player dot at spawn on minimap: ${JSON.stringify(dotSpawn)}`);
await page.evaluate(() => window.__hv.teleport(10, 10));
await page.waitForTimeout(300);
const dotNew = await minimapPixel(21, 21); // tile (10,10) -> (10.5*2, 10.5*2)
const dotOld = await minimapPixel(65, 65);
console.log('dot after teleport to (10,10): new (21,21):', JSON.stringify(dotNew), 'old (65,65):', JSON.stringify(dotOld));
if (!isWhite(dotNew)) fails.push(`no white player dot at new position: ${JSON.stringify(dotNew)}`);
if (isWhite(dotOld)) fails.push(`stale white dot left at old position: ${JSON.stringify(dotOld)}`);
await page.screenshot({ path: OUT + 'hv5-minimap.png' });

// --- (2) Menu button opens menu, Resume closes it ---
await page.click('#menubtns button[data-panel="menu"]');
const menuOpen = await page.evaluate(() => ({
  overlay: !document.querySelector('#overlay').hidden,
  menu: !document.querySelector('#menu-panel').hidden,
  options: !document.querySelector('#options-panel').hidden,
}));
console.log('after menu button:', JSON.stringify(menuOpen));
if (!menuOpen.overlay || !menuOpen.menu || menuOpen.options) fails.push(`menu did not open correctly: ${JSON.stringify(menuOpen)}`);
await page.click('#menu-resume');
const menuClosed = await page.evaluate(() => document.querySelector('#overlay').hidden);
if (!menuClosed) fails.push('menu did not close on Resume');

// --- (3) Options button opens options; speed toggle run -> walk -> run ---
await page.click('#menubtns button[data-panel="options"]');
const optOpen = await page.evaluate(() => ({
  overlay: !document.querySelector('#overlay').hidden,
  menu: !document.querySelector('#menu-panel').hidden,
  options: !document.querySelector('#options-panel').hidden,
}));
console.log('after options button:', JSON.stringify(optOpen));
if (!optOpen.overlay || optOpen.menu || !optOpen.options) fails.push(`options did not open correctly: ${JSON.stringify(optOpen)}`);

await page.evaluate(() => window.__hv.teleport(32, 32));
const sRun = await state();
await page.click('#opt-speed'); // -> walk
const sWalk = await state();
console.log('speed toggle: run', sRun.speed, '-> walk', sWalk.speed, '| label:', await page.evaluate(() => document.querySelector('#opt-speed').textContent));
if (sRun.speed !== 2 || sWalk.speed !== 1) fails.push(`speed toggle did not switch 2 -> 1: ${sRun.speed} -> ${sWalk.speed}`);
// Walk: hold right 1300ms -> +2..+3 tiles at 1/tick. (Overlay covers the
// D-pad but keyboard still reaches the game, so close the overlay first.)
await page.click('#opt-back');
await page.click('#menu-resume');
const beforeWalk = await state();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const afterWalk = await state();
const walkDx = afterWalk.tile.x - beforeWalk.tile.x;
console.log('walk 1300ms:', JSON.stringify(beforeWalk.tile), '->', JSON.stringify(afterWalk.tile));
if (walkDx < 2 || walkDx > 3) fails.push(`walk moved ${walkDx} tiles in 1300ms (expect 2-3 at 1/tick)`);

// --- Minimap + readout toggles ---
await page.click('#menubtns button[data-panel="options"]');
await page.click('#opt-minimap');
const mmHidden = await page.evaluate(() => document.querySelector('#minimap').style.display === 'none');
await page.click('#opt-minimap');
const mmShown = await page.evaluate(() => document.querySelector('#minimap').style.display !== 'none');
await page.click('#opt-readout');
const roHidden = await page.evaluate(() => document.querySelector('#tick-readout').style.display === 'none');
await page.click('#opt-readout');
const roShown = await page.evaluate(() => document.querySelector('#tick-readout').style.display !== 'none');
console.log('toggles: minimap hidden', mmHidden, 'shown again', mmShown, '| readout hidden', roHidden, 'shown again', roShown);
if (!mmHidden || !mmShown) fails.push('minimap toggle did not hide/show');
if (!roHidden || !roShown) fails.push('readout toggle did not hide/show');
// Back to run for the final state.
await page.click('#opt-speed');
const sFinal = await state();
if (sFinal.speed !== 2) fails.push(`speed not back to run: ${sFinal.speed}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv5-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ mm, dotSpawn, dotNew, dotOld, menuOpen, optOpen, sRun, sWalk, walkDx, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
