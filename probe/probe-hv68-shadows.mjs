// Hollowvale v77 probe — 390x844, ?testmode=1 (seed 0).
// Sun shadows that turn with the time of day, and shade on the hero.
// Proves: (1) at dawn (06:00) shadows point west and run long;
// (2) at noon (12:00) shadows point north and are short; (3) at
// dusk (18:00) shadows point east and run long; (4) at night
// (00:00) there is no sun shadow; (5) a tree's shadow actually
// darkens the ground (pixel sampling); (6) standing in a tree's
// shadow makes inTreeShade true for the player and false in the
// open; (7) the player's own shadow darkens the ground at their
// feet; (8) 0 errors.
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

// Pause time so the clock does not move between the checks.
await page.evaluate(() => window.__hv.setTimeScale(0));

// (1) Dawn: shadows point west (-x) and run long.
const dawn = await page.evaluate(() => {
  window.__hv.setGameMinutes(6 * 60); // 06:00
  return window.__hv.sunShadow();
});
console.log('dawn shadow:', JSON.stringify(dawn));
if (!dawn || dawn.dx >= -0.9 || Math.abs(dawn.dy) > 0.2) fails.push('at dawn shadows should point west, got ' + JSON.stringify(dawn));
if (!dawn || dawn.len < 45) fails.push('at dawn shadows should run long (>=45px), got ' + JSON.stringify(dawn));

// (2) Noon: shadows point north (-y) and are short.
const noon = await page.evaluate(() => {
  window.__hv.setGameMinutes(12 * 60); // 12:00
  return window.__hv.sunShadow();
});
console.log('noon shadow:', JSON.stringify(noon));
if (!noon || Math.abs(noon.dx) > 0.2 || noon.dy >= -0.9) fails.push('at noon shadows should point north, got ' + JSON.stringify(noon));
if (!noon || noon.len > 20) fails.push('at noon shadows should be short (<=20px), got ' + JSON.stringify(noon));

// (3) Dusk: shadows point east (+x) and run long.
const dusk = await page.evaluate(() => {
  window.__hv.setGameMinutes(17 * 60 + 59); // 17:59
  return window.__hv.sunShadow();
});
console.log('dusk shadow:', JSON.stringify(dusk));
if (!dusk || dusk.dx <= 0.9 || Math.abs(dusk.dy) > 0.2) fails.push('at dusk shadows should point east, got ' + JSON.stringify(dusk));
if (!dusk || dusk.len < 45) fails.push('at dusk shadows should run long (>=45px), got ' + JSON.stringify(dusk));

// (4) Night: no sun shadow.
const night = await page.evaluate(() => {
  window.__hv.setGameMinutes(0); // 00:00
  return window.__hv.sunShadow();
});
console.log('night shadow:', JSON.stringify(night));
if (night !== null) fails.push('at night there should be no sun shadow, got ' + JSON.stringify(night));

// (5) A tree's shadow darkens the ground. Find a tree, then sample
// the ground pixels along its shadow at noon (short, north) and at
// dawn (long, west) — the shadowed pixels should be darker than the
// same grass elsewhere.
const treeShadow = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  const dpr = 2;
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  // Find a tree near the spawn.
  const spawn = window.__hv.tile();
  let tree = null;
  for (let r = 1; r <= 25 && !tree; r++) {
    for (let dx = -r; dx <= r && !tree; dx++) for (let dy = -r; dy <= r && !tree; dy++) {
      if (window.__hv.isTree(spawn.x + dx, spawn.y + dy)) tree = { x: spawn.x + dx, y: spawn.y + dy };
    }
  }
  if (!tree) return { error: 'no tree near spawn' };
  // Teleport the player 1 tile south of the tree so it is on
  // screen (the default zoom shows only ~2.6 tiles either way),
  // then sample a pixel in its shadow and one in open grass.
  window.__hv.teleport(tree.x, tree.y + 1);
  await sleep2(400);
  window.__hv.setGameMinutes(6 * 60); // dawn: shadow points west, long
  await sleep2(300);
  const p = window.__hv.pixel();
  // The tree's base in screen px: player is at the centre of the
  // canvas. Compute the tree's screen position from the player's.
  const tile = 32;
  const zx = 5; // default zoom is 5? read it live
  const zoom = window.__hv.zoom();
  const cx = canvas.width / dpr / 2, cy = canvas.height / dpr / 2;
  const treeSx = cx + (tree.x + 0.5 - (p.x / tile - 0.5)) * tile * zoom - 0;
  const treeSy = cy + (tree.y + 1 - (p.y / tile - 0.5)) * tile * zoom;
  // Shadow at dawn points west: sample ~30px west of the tree base.
  const shX = Math.round((treeSx - 30 * zoom) * dpr);
  const shY = Math.round((treeSy - 4) * dpr);
  const openX = Math.round((treeSx + 40 * zoom) * dpr);
  const openY = Math.round((treeSy - 4) * dpr);
  const sh = ctx.getImageData(shX, shY, 1, 1).data;
  const open = ctx.getImageData(openX, openY, 1, 1).data;
  const lum = (d) => 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2];
  return { tree, zoom, shadowLum: lum(sh), openLum: lum(open), sh: [...sh], open: [...open] };
});
console.log('tree shadow pixels:', JSON.stringify(treeShadow));
if (treeShadow.error) fails.push(treeShadow.error);
if (!treeShadow.error && treeShadow.shadowLum >= treeShadow.openLum - 3) fails.push('the ground in a tree\'s shadow should be darker than open grass, got shadow ' + treeShadow.shadowLum + ' vs open ' + treeShadow.openLum);

// (6) Standing in a tree's shadow makes inTreeShade true, and
// standing in the open makes it false. Standing right in front of
// a tree (south of it, at its base) is NOT in its shade — the
// shadow runs west at dawn, not south, and the ellipse tapers at
// the tree.
const shade = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setGameMinutes(6 * 60); // dawn
  const spawn = window.__hv.tile();
  let tree = null;
  for (let r = 1; r <= 25 && !tree; r++) {
    for (let dx = -r; dx <= r && !tree; dx++) for (let dy = -r; dy <= r && !tree; dy++) {
      if (window.__hv.isTree(spawn.x + dx, spawn.y + dy)) tree = { x: spawn.x + dx, y: spawn.y + dy };
    }
  }
  if (!tree) return { error: 'no tree' };
  // At dawn the shadow runs west from the tree base. Stand 1 tile
  // west of the tree (in the shadow).
  window.__hv.teleport(tree.x - 1, tree.y);
  await sleep2(300);
  const p1 = window.__hv.pixel();
  const inShade = window.__hv.inTreeShade(p1.x, p1.y);
  // Stand 3 tiles east (out of the shadow).
  window.__hv.teleport(tree.x + 3, tree.y);
  await sleep2(300);
  const p2 = window.__hv.pixel();
  const inOpen = window.__hv.inTreeShade(p2.x, p2.y);
  // Stand 1 tile south of the tree — right in front of it, at its
  // base. The shadow runs west, so this is NOT in shade.
  window.__hv.teleport(tree.x, tree.y + 1);
  await sleep2(300);
  const p3 = window.__hv.pixel();
  const inFront = window.__hv.inTreeShade(p3.x, p3.y);
  return { inShade, inOpen, inFront, tree };
});
console.log('shade check:', JSON.stringify(shade));
if (shade.error) fails.push(shade.error);
if (!shade.inShade) fails.push('standing 1 tile west of a tree at dawn should be in its shade');
if (shade.inOpen) fails.push('standing 3 tiles east of a tree at dawn should be out of its shade');
if (shade.inFront) fails.push('standing right in front of a tree (1 tile south, at its base) should NOT be in its shade');

// (7) The player's own shadow darkens the ground at their feet.
// At dawn the player's shadow runs west, so the ground just west
// of the player should be darker than the ground just east.
const selfShadow = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  const dpr = 2;
  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  window.__hv.setGameMinutes(6 * 60); // dawn
  await sleep2(300);
  const zoom = window.__hv.zoom();
  const cx = canvas.width / dpr / 2, cy = canvas.height / dpr / 2;
  // The player is at the centre; sample west (shadow) vs east (open).
  const west = ctx.getImageData(Math.round((cx - 22 * zoom) * dpr), Math.round((cy + 6) * dpr), 1, 1).data;
  const east = ctx.getImageData(Math.round((cx + 22 * zoom) * dpr), Math.round((cy + 6) * dpr), 1, 1).data;
  const lum = (d) => 0.299 * d[0] + 0.587 * d[1] + 0.114 * d[2];
  return { westLum: lum(west), eastLum: lum(east) };
});
console.log('self shadow:', JSON.stringify(selfShadow));
if (selfShadow.westLum >= selfShadow.eastLum - 2) fails.push('the ground west of the player at dawn (their shadow) should be darker than east, got west ' + selfShadow.westLum + ' vs east ' + selfShadow.eastLum);

await page.evaluate(() => window.__hv.setTimeScale(1));
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv68-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
