// Hollowvale v19 probe — 390x844.
// Small World Map button under the minimap opens the world map.
// Proves: (1) the button sits directly below the minimap and is small
// (128 wide, ~28 tall); (2) tapping it opens the overlay with the
// world map panel (menu/options panels stay hidden); (3) the map
// canvas shows real generated grass, a white player dot, and a gold
// spawn marker — checked after teleporting east so the player dot and
// the spawn marker are apart; (4) the note names the explored chunk
// count and the current tile; (5) Close hides the overlay; (6) 0 errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#worldmap-btn'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];

// (1) Button sits directly below the minimap and is small.
const layout = await page.evaluate(() => {
  const m = document.querySelector('#minimap').getBoundingClientRect();
  const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
  const z = document.querySelector('#zoom').getBoundingClientRect();
  return { minimapBottom: m.bottom, btnTop: b.top, btnBottom: b.bottom, btnW: b.width, btnH: b.height, zoomTop: z.top };
});
console.log('layout:', JSON.stringify(layout));
if (layout.btnTop < layout.minimapBottom) fails.push('World Map button is not below the minimap');
if (layout.btnTop - layout.minimapBottom > 20) fails.push(`button is ${layout.btnTop - layout.minimapBottom}px below the minimap (expect ~12)`);
if (layout.btnBottom > layout.zoomTop) fails.push('World Map button overlaps the zoom buttons');
if (Math.abs(layout.btnW - 128) > 1) fails.push(`button width ${layout.btnW}, expected 128`);
if (layout.btnH > 36) fails.push(`button height ${layout.btnH}, expected a small button`);

// Walk east first so the player dot and the spawn marker are apart.
await page.evaluate(() => window.__hv.teleport(60, 32));
await page.waitForTimeout(800);

// (2) Tap the button: overlay opens with the world map panel.
const btnBox = await page.evaluate(() => {
  const b = document.querySelector('#worldmap-btn').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.touchscreen.tap(btnBox.x, btnBox.y);
await page.waitForTimeout(300);
const panels = await page.evaluate(() => ({
  overlayHidden: document.querySelector('#overlay').hidden,
  mapHidden: document.querySelector('#worldmap-panel').hidden,
  menuHidden: document.querySelector('#menu-panel').hidden,
  optionsHidden: document.querySelector('#options-panel').hidden,
}));
console.log('panels after tap:', JSON.stringify(panels));
if (panels.overlayHidden) fails.push('overlay did not open');
if (panels.mapHidden) fails.push('world map panel is hidden');
if (!panels.menuHidden) fails.push('menu panel also showing');
if (!panels.optionsHidden) fails.push('options panel also showing');

// (3) The map canvas: real grass, a white player dot, a gold spawn marker.
const scan = await page.evaluate(() => {
  const c = document.querySelector('#worldmap-canvas');
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let grass = 0, white = 0, gold = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    if (g > 110 && g - r > 40) grass++;
    else if (r > 240 && g > 240 && b > 240) white++;
    else if (r > 200 && g > 150 && g < 210 && b < 80) gold++;
  }
  return { grass, white, gold };
});
console.log('map scan:', JSON.stringify(scan));
if (scan.grass < 20000) fails.push(`only ${scan.grass} grass pixels on the world map (expect a mostly-grass map)`);
if (scan.white < 3) fails.push(`only ${scan.white} white pixels (expect a white player dot)`);
if (scan.gold < 3) fails.push(`only ${scan.gold} gold pixels (expect a gold spawn marker)`);

// (4) The note names the explored chunks and the current tile.
const note = await page.evaluate(() => document.querySelector('#worldmap-note').textContent);
console.log('note:', note);
if (!/chunks/.test(note)) fails.push(`note does not name the chunk count: "${note}"`);
if (!/\(60, 32\)/.test(note)) fails.push(`note does not show the current tile (60, 32): "${note}"`);

await page.screenshot({ path: OUT + 'hv19-worldmap.png' });

// (5) Close hides the overlay.
const closeBox = await page.evaluate(() => {
  const b = document.querySelector('#worldmap-close').getBoundingClientRect();
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
});
await page.touchscreen.tap(closeBox.x, closeBox.y);
await page.waitForTimeout(200);
const closed = await page.evaluate(() => document.querySelector('#overlay').hidden);
if (!closed) fails.push('Close did not hide the overlay');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv19-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ layout, panels, scan, note, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
