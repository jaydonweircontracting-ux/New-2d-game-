// Hollowvale v13 probe — 390x844.
// Tapping the health UI (HUD) opens the menu; the menu button is gone.
// Proves: (1) no menu button exists on screen (#menubtns is gone, no
// button with aria-label "Menu"); (2) tapping the HUD opens the menu
// overlay (menu panel shown, options hidden); (3) Menu -> Options
// works from the HUD tap and Resume closes the overlay; (4) the
// top-right column is now readout -> minimap -> zoom, with no menu
// button in between; (5) zoom + still works; (6) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#hud'), null, { timeout: 10000 });
await page.waitForTimeout(300);

const fails = [];
// (1) Menu button gone.
const menuBtn = await page.evaluate(() => ({
  menubtns: !!document.querySelector('#menubtns'),
  menuAria: !!document.querySelector('button[aria-label="Menu"]'),
  buttonsInControls: [...document.querySelectorAll('#controls button')].map((b) => b.textContent),
}));
console.log('menu button check:', JSON.stringify(menuBtn));
if (menuBtn.menubtns) fails.push('#menubtns still in the DOM');
if (menuBtn.menuAria) fails.push('a button with aria-label "Menu" still exists');
if (menuBtn.buttonsInControls.some((t) => t.includes('☰'))) fails.push('a ☰ button still exists in #controls');

// (4) Top-right column order: readout -> minimap -> zoom.
const rects = await page.evaluate(() => {
  const r = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: b.top, bottom: b.bottom, right: b.right };
  };
  return {
    vw: window.innerWidth,
    readout: r('#tick-readout'),
    minimap: r('#minimap'),
    zoomIn: r('#zoom button[data-zoom="in"]'),
  };
});
console.log('rects:', JSON.stringify(rects));
if (!rects.readout || !rects.minimap || !rects.zoomIn) fails.push('missing readout/minimap/zoom');
else {
  if (rects.readout.bottom > rects.minimap.top) fails.push('minimap is not below the readout');
  if (rects.minimap.bottom > rects.zoomIn.top) fails.push('zoom is not below the minimap');
}

// (2) Tap the HUD -> menu opens.
await page.click('#hud');
const menuOpen = await page.evaluate(() => ({
  overlay: !document.querySelector('#overlay').hidden,
  menu: !document.querySelector('#menu-panel').hidden,
  options: !document.querySelector('#options-panel').hidden,
}));
console.log('after HUD tap:', JSON.stringify(menuOpen));
if (!menuOpen.overlay || !menuOpen.menu || menuOpen.options) fails.push(`HUD tap did not open the menu: ${JSON.stringify(menuOpen)}`);

// (3) Menu -> Options works; Resume closes.
await page.click('#menu-options');
const optOpen = await page.evaluate(() => !document.querySelector('#options-panel').hidden);
if (!optOpen) fails.push('Options did not open from the menu after the HUD tap');
await page.click('#opt-back');
await page.click('#menu-resume');
const closed = await page.evaluate(() => document.querySelector('#overlay').hidden);
if (!closed) fails.push('menu did not close on Resume');

// (5) Zoom + still works.
const z0 = await page.evaluate(() => window.__hv.zoom());
await page.click('#zoom button[data-zoom="in"]');
const z1 = await page.evaluate(() => window.__hv.zoom());
console.log('zoom after + :', z0, '->', z1);
if (Math.abs(z1 - z0 * 1.25) > 0.001) fails.push(`zoom + did not step x1.25: ${z0} -> ${z1}`);
await page.screenshot({ path: OUT + 'hv13-layout.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv13-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ menuBtn, rects, menuOpen, optOpen, closed, z0, z1, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
