// Hollowvale v53 probe — 390x844, ?testmode=1 (seed 0).
// The Pixel Village Pack is wired in: pack grass/dirt/water tiles
// on the main view, and pack PNG icons in the Bag, hands and
// Crafting tab.
// Proves: (1) the pack tiles finish loading; (2) a grass tile's
// centre pixel matches one of the pack's grass tiles (not the flat
// procedural green); (3) a water tile's pixel matches one of the
// pack's water frames; (4) a fully worn tile reads as the pack's
// dirt tile; (5) the Crafting tab and the Bag show <img> icons
// from the pack (no emoji); (6) 0 errors.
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

// (1) The pack tiles load.
await page.waitForFunction(() => window.__hv.tilesLoaded(), null, { timeout: 10000 }).catch(() => fails.push('the Pixel Village tiles never loaded'));

// Helper: read one pixel of a pack image at (8,8) — the centre of
// a 16px tile, which the game scales 2x to the 32px tile.
const tilePixel = (src) => page.evaluate(async (s) => {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = s; });
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  const d = x.getImageData(8, 8, 1, 1).data;
  return [d[0], d[1], d[2]];
}, src);
const close = (a, b, tol = 6) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;

// Helper: read the game canvas pixel at the centre of a world tile.
// The render transform is setTransform(dpr*zoom, 0, 0, dpr*zoom,
// -camX*dpr*zoom, -camY*dpr*zoom) with the camera centred on the
// player, so a tile centre maps to the canvas centre plus its
// world offset from the player, scaled by zoom and the device
// pixel ratio.
const gamePixelAt = (tx, ty) => page.evaluate(({ x, y }) => {
  const p = window.__hv.pixel(); // player tile centre, world px
  const z = window.__hv.zoom();
  const dpr = window.devicePixelRatio;
  const c = document.getElementById('game');
  const rect = c.getBoundingClientRect();
  const cx = (rect.width * dpr) / 2 + (x * 32 + 16 - p.x) * z * dpr;
  const cy = (rect.height * dpr) / 2 + (y * 32 + 16 - p.y) * z * dpr;
  const d = c.getContext('2d').getImageData(Math.round(cx), Math.round(cy), 1, 1).data;
  return [d[0], d[1], d[2]];
}, { x: tx, y: ty });

// (2) A grass tile reads as one of the pack's grass tiles.
const grassTile = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 2; d <= 8; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (!window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isFlower(x, y)) return { x, y };
    }
  }
  return null;
});
if (!grassTile) fails.push('no plain grass tile near spawn for the art check');
else {
  await sleep(300);
  const gp = await gamePixelAt(grassTile.x, grassTile.y);
  const grassSrcs = [0, 1, 2, 3, 4, 5].map((i) => `assets/pixel-village/tiles/grass_${i}.png`);
  const grassPx = [];
  for (const s of grassSrcs) grassPx.push(await tilePixel(s));
  console.log('grass tile', JSON.stringify(grassTile), 'game pixel', JSON.stringify(gp), 'pack grass centres', JSON.stringify(grassPx));
  if (!grassPx.some((q) => close(gp, q))) fails.push(`a grass tile should read as a pack grass tile, got ${JSON.stringify(gp)}`);
}

// (3) A water tile reads as one of the pack's water frames.
const waterTile = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 40; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isWater(x, y)) return { x, y };
    }
  }
  return null;
});
if (!waterTile) fails.push('no water tile near spawn for the art check');
else {
  await page.evaluate((w) => window.__hv.teleport(w.x, w.y - 3), waterTile);
  await sleep(700);
  const wp = await gamePixelAt(waterTile.x, waterTile.y);
  const waterPx = [];
  for (const s of [0, 1, 2].map((i) => `assets/pixel-village/tiles/water_${i}.png`)) waterPx.push(await tilePixel(s));
  console.log('water tile', JSON.stringify(waterTile), 'game pixel', JSON.stringify(wp), 'pack water centres', JSON.stringify(waterPx));
  if (!waterPx.some((q) => close(wp, q))) fails.push(`a water tile should read as a pack water frame, got ${JSON.stringify(wp)}`);
}

// (4) A fully worn tile reads as the pack's dirt tile.
const pathTile = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 10; d++) {
    const x = p.x + d, y = p.y;
    if (!window.__hv.isWater(x, y) && !window.__hv.isTree(x, y)) return { x, y };
  }
  return null;
});
if (!pathTile) fails.push('no clear tile east of the player to wear into a path');
else {
  await page.evaluate((t) => window.__hv.teleport(t.x - 1, t.y), pathTile);
  await sleep(700);
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('ArrowRight'); await sleep(150);
    await page.keyboard.press('ArrowLeft'); await sleep(150);
  }
  await page.evaluate((t) => window.__hv.teleport(t.x, t.y - 3), pathTile);
  await sleep(700);
  const dp = await gamePixelAt(pathTile.x, pathTile.y);
  const dirtPx = [];
  for (const s of [0, 1, 2, 3].map((i) => `assets/pixel-village/tiles/dirt_${i}.png`)) dirtPx.push(await tilePixel(s));
  console.log('worn tile', JSON.stringify(pathTile), 'game pixel', JSON.stringify(dp), 'pack dirt centres', JSON.stringify(dirtPx));
  if (!dirtPx.some((q) => close(dp, q, 10))) fails.push(`a fully worn tile should read as a pack dirt tile, got ${JSON.stringify(dp)}`);
}

// (5) The Crafting tab and the Bag show pack PNG icons, not emoji.
await page.click('#hud');
await sleep(400);
await page.click('#menu-tabs button[data-tab="crafting"]');
await sleep(300);
const craftIcons = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('#menu-tab-content [data-content="crafting"] img.item-icon')];
  return imgs.map((i) => i.getAttribute('src'));
});
console.log('crafting icons:', JSON.stringify(craftIcons));
if (craftIcons.length === 0) fails.push('the Crafting tab shows no pack item icons');
if (craftIcons.some((s) => !s.includes('pixel-village'))) fails.push('a Crafting icon is not from the Pixel Village Pack');
// Chop a tree for wood, then check the Bag row icon.
await page.click('#menu-tabs button[data-tab="bag"]');
await sleep(200);
// Close the menu and chop a tree.
await page.keyboard.press('Escape');
await page.evaluate(() => document.querySelector('#menu-panel').closest('#overlay').hidden = true).catch(() => {});
const tree = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 25; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
if (tree) {
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(650);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
  await page.click('#hud');
  await sleep(400);
  const bagIcons = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('#menu-tab-content [data-content="bag"] img.item-icon')];
    return imgs.map((i) => i.getAttribute('src'));
  });
  console.log('bag icons:', JSON.stringify(bagIcons));
  if (bagIcons.length === 0) fails.push('the Bag shows no pack item icon after chopping wood');
  if (bagIcons.some((s) => !s.includes('pixel-village'))) fails.push('a Bag icon is not from the Pixel Village Pack');
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv48-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
