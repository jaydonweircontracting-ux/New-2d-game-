// Hollowvale v5 probe — 390x844.
// Minimap + menu button + options button.
// Proves: (1) minimap canvas exists (128x128) with a white player dot at
// the CENTER of the map (the minimap is a 32x32-tile window around the
// player), and the dot stays centred when the player moves far away;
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
const isGrass = (p) => p[1] >= 140 && p[1] <= 172; // grass green-channel band (hv7)
// Minimap ground: grass, water blue, tree/bush dark green, boulder/
// rock grey, a wild flower's colour, or worn dirt — anything the
// minimap paints for a tile (a flower can sit on the corner tile).
const isMinimapGround = (p) => isGrass(p)
  || (p[2] > 150 && p[2] - p[0] > 80) // water #2a5aaa
  || (p[1] >= 70 && p[1] <= 130 && p[1] - p[0] > 25) // tree/bush dark green
  || (Math.abs(p[0] - p[1]) <= 12 && Math.abs(p[1] - p[2]) <= 12 && p[0] >= 90 && p[0] <= 170) // boulder/rock grey
  || (p[0] > 180 && p[0] - p[1] > 100) // red flower
  || (p[0] > 200 && p[1] > 180 && p[2] < 120) // yellow flower
  || (p[0] > 220 && p[1] > 220 && p[2] > 220) // white flower
  || (p[2] > 120 && p[2] - p[1] > 40) // purple flower
  || (p[0] > p[1] + 20 && p[0] > 100); // worn dirt

const fails = [];
// --- (1) Minimap: size, dot centred at spawn, dot still centred after teleport ---
const dotCenter = { x: 66, y: 66 }; // 32-tile window at 4px/tile: player at the centre
const mm = await page.evaluate(() => {
  const c = document.querySelector('#minimap');
  return { w: c.width, h: c.height, shown: c.style.display !== 'none' };
});
console.log('minimap:', JSON.stringify(mm));
if (mm.w !== 128 || mm.h !== 128) fails.push(`minimap not 128x128: ${mm.w}x${mm.h}`);
if (!mm.shown) fails.push('minimap hidden on load');
await page.waitForTimeout(300); // let a frame draw the dot
const dotSpawn = await minimapPixel(dotCenter.x, dotCenter.y);
console.log('dot at spawn (66,66):', JSON.stringify(dotSpawn));
if (!isWhite(dotSpawn)) fails.push(`no white player dot at minimap centre on spawn: ${JSON.stringify(dotSpawn)}`);
const cornerSpawn = await minimapPixel(4, 4); // window corner should be ground
console.log('corner ground (4,4):', JSON.stringify(cornerSpawn));
if (!isMinimapGround(cornerSpawn)) fails.push(`minimap corner is not ground: ${JSON.stringify(cornerSpawn)}`);

// Teleport far away: the dot stays at the centre (the window follows
// the player), and the corner is still grass.
await page.evaluate(() => window.__hv.teleport(10, 10));
await page.waitForTimeout(300);
const dotNew = await minimapPixel(dotCenter.x, dotCenter.y);
const cornerNew = await minimapPixel(4, 4);
console.log('dot after teleport to (10,10): centre (66,66):', JSON.stringify(dotNew), 'corner (4,4):', JSON.stringify(cornerNew));
if (!isWhite(dotNew)) fails.push(`no white player dot at minimap centre after teleport: ${JSON.stringify(dotNew)}`);
if (!isMinimapGround(cornerNew)) fails.push(`minimap corner is not ground after teleport: ${JSON.stringify(cornerNew)}`);
await page.screenshot({ path: OUT + 'hv5-minimap.png' });

// --- (2) Menu button opens menu, Resume closes it ---
await page.click('#hud'); // HUD tap opens the menu (menu button removed v13)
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

// --- (3) Menu -> Options opens options; speed toggle run -> walk -> run ---
// (The standalone gear button was removed in v8; Options lives in the menu.)
await page.click('#hud'); // HUD tap opens the menu (menu button removed v13)
await page.click('#menu-options');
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
await page.click('#hud'); // HUD tap opens the menu (menu button removed v13)
await page.click('#menu-options');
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
writeFileSync(OUT + 'hv5-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ mm, dotSpawn, dotNew, cornerSpawn, cornerNew, menuOpen, optOpen, sRun, sWalk, walkDx, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
