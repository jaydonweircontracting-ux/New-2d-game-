// Hollowvale v54 probe — 390x844.
// The character sprite turns to face the direction walked (the new
// player sprite: front / side / back).
// Proves: (1) facing down shows the front (skin face, dark eyes,
// grey tank); (2) facing up shows the back of the head (all hair);
// (3) facing right shows a profile (hair on the back/left, skin on
// the front/right); (4) facing left is the mirror; (5) __hv.facing()
// matches the last walked direction each time; (6) 0 page errors.
//
// Sampling: the sprite is 44px tall with its feet at cy+12, so its
// head is ~32px above the player centre and its chest ~10px above
// it. Zoom 1, dpr 2, the player sits at canvas centre (390, 844)
// in backing pixels. Exact pixel offsets are fragile on a 20px-wide
// sprite, so each direction scans a small grid and checks that the
// expected feature appears somewhere in the right region.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];
const CX = 390; const CY = 844; // player centre, backing pixels
// Read a grid of pixels. x0..x1 and y0..y1 are backing-pixel offsets
// from the player centre; step is the spacing between samples.
const grid = (x0, x1, y0, y1, step) => page.evaluate(([cx, cy, a, b, c, d, s]) => {
  const ctx = document.querySelector('#game').getContext('2d');
  const out = [];
  for (let y = c; y <= d; y += s) for (let x = a; x <= b; x += s) {
    const px = ctx.getImageData(cx + x, cy + y, 1, 1).data;
    out.push([px[0], px[1], px[2]]);
  }
  return out;
}, [CX, CY, x0, x1, y0, y1, step]);
const isDark = (p) => p[0] < 60 && p[1] < 60 && p[2] < 60;
const isSkin = (p) => p[0] > 200 && p[1] >= 150 && p[1] <= 215 && p[2] >= 100 && p[2] <= 180;
const isHair = (p) => p[0] >= 70 && p[0] <= 175 && p[1] >= 40 && p[1] <= 115 && p[2] <= 85 && p[0] > p[1] + 15;
const isGrey = (p) => Math.abs(p[0] - p[1]) < 25 && Math.abs(p[1] - p[2]) < 25 && p[0] > 100 && p[0] < 200;
// Head region: 64..36 backing px above the centre (32..18 world px).
// Chest region: 24..8 backing px above the centre. The sprite's
// eyes are only a couple of backing pixels wide, so the head grid
// steps by 2 — a 4px step skips right over them.
const head = () => grid(-20, 20, -64, -36, 2);
const headLeft = () => grid(-20, -2, -64, -36, 2);
const headRight = () => grid(2, 20, -64, -36, 2);
// The centre of the head (where the face would be) — the ears at
// the sides can show a little skin even from behind, so the back
// check uses the centre only. The y-range starts at -56, not -64:
// the very top of the head is the dark hair outline, which the
// eye check would mistake for eyes.
const headCenter = () => grid(-8, 8, -56, -36, 2);
const chest = () => grid(-12, 12, -24, -8, 4);
const walk = async (key) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(1300);
  await page.keyboard.up(key);
  await page.waitForTimeout(800); // let the glide finish and the bob settle
};

const cases = [
  { key: 'ArrowDown', name: 'down', facing: { x: 0, y: 1 },
    check: async () => {
      const h = await head(); const c = await chest();
      if (!h.some(isSkin)) return 'face has no skin';
      if (!h.some(isDark)) return 'face has no dark eyes';
      if (!c.some(isGrey)) return 'chest is not the grey tank';
      return null;
    } },
  { key: 'ArrowUp', name: 'up', facing: { x: 0, y: -1 },
    check: async () => {
      const h = await headCenter();
      if (!h.some(isHair)) return 'head centre has no hair';
      // The face's eyes are the reliable marker — from behind the
      // head is all hair, so no dark eye pixels in the centre.
      if (h.some(isDark)) return 'back of head shows dark eyes (should be all hair)';
      return null;
    } },
  { key: 'ArrowRight', name: 'right', facing: { x: 1, y: 0 },
    check: async () => {
      const hl = await headLeft(); const hr = await headRight();
      if (!hl.some(isHair)) return 'back of head (left) has no hair';
      if (!hr.some(isSkin)) return 'front of head (right) has no skin';
      return null;
    } },
  { key: 'ArrowLeft', name: 'left', facing: { x: -1, y: 0 },
    check: async () => {
      const hl = await headLeft(); const hr = await headRight();
      if (!hl.some(isSkin)) return 'front of head (left) has no skin';
      if (!hr.some(isHair)) return 'back of head (right) has no hair';
      return null;
    } },
];

const results = {};
for (const c of cases) {
  await walk(c.key);
  const f = await page.evaluate(() => window.__hv.facing());
  results[c.name] = { facing: f };
  console.log(c.name, 'facing:', JSON.stringify(f));
  if (f.x !== c.facing.x || f.y !== c.facing.y) fails.push(`facing ${c.name} wrong: ${JSON.stringify(f)}`);
  const err = await c.check();
  if (err) fails.push(`${c.name}: ${err}`);
}
await page.screenshot({ path: OUT + 'hv16-facing.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv16-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ results, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
