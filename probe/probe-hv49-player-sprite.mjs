// Hollowvale v54 probe — 390x844, ?testmode=1 (seed 0).
// The new player sprite (front / side / back) is drawn instead of
// the procedural chibi.
// Proves: (1) the player sprite loads; (2) facing down draws the
// front pose (brown hair + grey tank, not the old blue tunic);
// (3) facing up draws the back pose (hair covers the whole head);
// (4) facing left draws the side pose flipped (the profile faces
// left); (5) 0 errors.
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

// (1) The player sprite loads.
await page.waitForFunction(() => window.__hv.playerLoaded(), null, { timeout: 10000 }).catch(() => fails.push('the player sprite never loaded'));
await sleep(800);

// Read a pixel of the player sprite at a world offset from the
// player's tile centre. The sprite is 44px tall with its feet at
// cy+12, so its head is ~32px above the tile centre and its chest
// ~12px above it. The canvas transform centres the player, so the
// offset in screen px is (dx, dy) * zoom * dpr.
const playerPixelAt = (dx, dy) => page.evaluate(({ x, y }) => {
  const c = document.getElementById('game');
  const rect = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio;
  const z = window.__hv.zoom();
  const cx = (rect.width * dpr) / 2 + x * z * dpr;
  const cy = (rect.height * dpr) / 2 + y * z * dpr;
  const d = c.getContext('2d').getImageData(Math.round(cx), Math.round(cy), 1, 1).data;
  return [d[0], d[1], d[2]];
}, { x: dx, y: dy });

// The sprite's hair is brown (~100-140 R, ~60-80 G, ~30-50 B) and
// its tank top is grey (~140-170 all channels). The old procedural
// player had a BLUE tunic (47,111,178) and dark brown hair
// (90,58,26) on a 14px head. A grey chest pixel proves the new
// sprite; a blue chest pixel proves the old drawing survived.
const isGrey = (p) => Math.abs(p[0] - p[1]) < 25 && Math.abs(p[1] - p[2]) < 25 && p[0] > 100 && p[0] < 200;
const isBlue = (p) => p[2] > 130 && p[2] > p[0] + 60;

// (2) Facing down (the default) draws the front pose: grey tank.
const chestDown = await playerPixelAt(0, -10);
console.log('facing down, chest pixel:', JSON.stringify(chestDown));
if (!isGrey(chestDown)) fails.push(`facing down, the chest should be the new sprite's grey tank, got ${JSON.stringify(chestDown)}`);
if (isBlue(chestDown)) fails.push('facing down, the chest is still the old blue tunic');

// (3) Facing up draws the back pose: hair covers the whole head,
// so a pixel where the face would be is brown hair, not skin.
await page.keyboard.press('ArrowUp');
await sleep(700);
const faceUp = await playerPixelAt(0, -22);
console.log('facing up, head pixel:', JSON.stringify(faceUp));
const isBrownHair = (p) => p[0] > 70 && p[0] < 170 && p[1] > 40 && p[1] < 110 && p[2] < 80 && p[0] > p[1] + 20;
if (!isBrownHair(faceUp)) fails.push(`facing up, the head should be brown hair (back pose), got ${JSON.stringify(faceUp)}`);

// (4) Facing left draws the side pose flipped. The side sprite is
// narrower than the front/back (16px vs 20px wide), so exact pixel
// offsets are fragile — scan a small grid around the player instead:
// brown hair somewhere on the LEFT of the head (the flipped profile
// puts the hair at the back), and the grey tank somewhere in the
// body.
await page.keyboard.press('ArrowLeft');
await sleep(900);
const scan = await page.evaluate(() => {
  const c = document.getElementById('game');
  const rect = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio;
  const z = window.__hv.zoom();
  const ctx = c.getContext('2d');
  const read = (dx, dy) => {
    const cx = (rect.width * dpr) / 2 + dx * z * dpr;
    const cy = (rect.height * dpr) / 2 + dy * z * dpr;
    const d = ctx.getImageData(Math.round(cx), Math.round(cy), 1, 1).data;
    return [d[0], d[1], d[2]];
  };
  const hair = [];
  const grey = [];
  for (let dx = -7; dx <= -1; dx++) for (let dy = -30; dy <= -18; dy += 3) hair.push(read(dx, dy));
  for (let dx = -4; dx <= 4; dx++) for (let dy = -14; dy <= -4; dy += 3) grey.push(read(dx, dy));
  return { hair, grey };
});
console.log('facing left, hair samples:', JSON.stringify(scan.hair), 'grey samples:', JSON.stringify(scan.grey));
if (!scan.hair.some(isBrownHair)) fails.push('facing left, no brown hair found on the left of the head (flipped profile)');
if (!scan.grey.some(isGrey)) fails.push('facing left, no grey tank found in the body');

await page.screenshot({ path: OUT + 'hv54-player-sprite.png' });
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv49-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
