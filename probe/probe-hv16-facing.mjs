// Hollowvale v16 probe — 390x844.
// The character sprite turns to face the direction walked.
// Proves: (1) facing down shows the front (two dark eyes, skin face);
// (2) facing up shows the back of the head (all hair, no eyes/skin);
// (3) facing right shows a profile (one dark eye on the right, hair
// on the back/left half, skin on the front/right half); (4) facing
// left is the mirror; (5) __hv.facing() matches the last walked
// direction each time; (6) 0 page errors.
//
// Sampling: zoom 1, dpr 2, the player sits at canvas centre
// (390, 844) in backing pixels; head points are offsets from there.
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
const px = (x, y) => page.evaluate(([px, py]) => {
  const c = document.querySelector('#game');
  const d = c.getContext('2d').getImageData(px, py, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [x, y]);
const isDark = (p) => p[0] < 60 && p[1] < 60 && p[2] < 60;
const isSkin = (p) => p[0] > 200 && p[1] >= 150 && p[1] <= 210 && p[2] >= 100 && p[2] <= 170;
const isHair = (p) => p[0] >= 70 && p[0] <= 110 && p[1] >= 40 && p[1] <= 75 && p[2] >= 15 && p[2] <= 40;
const head = async () => ({
  eyeL: await px(CX - 6, CY - 19),
  eyeR: await px(CX + 6, CY - 19),
  headL: await px(CX - 10, CY - 20),
  headR: await px(CX + 8, CY - 20),
  headC: await px(CX, CY - 20),
});
const walk = async (key) => {
  await page.keyboard.down(key);
  await page.waitForTimeout(1300);
  await page.keyboard.up(key);
  await page.waitForTimeout(800); // let the glide finish and the bob settle
};

const cases = [
  { key: 'ArrowDown', name: 'down', facing: { x: 0, y: 1 },
    check: (h) => {
      if (!isDark(h.eyeL)) return `left eye not dark: ${JSON.stringify(h.eyeL)}`;
      if (!isDark(h.eyeR)) return `right eye not dark: ${JSON.stringify(h.eyeR)}`;
      if (!isSkin(h.headC)) return `face centre not skin: ${JSON.stringify(h.headC)}`;
      return null;
    } },
  { key: 'ArrowUp', name: 'up', facing: { x: 0, y: -1 },
    check: (h) => {
      if (!isHair(h.eyeL)) return `left eye area not hair: ${JSON.stringify(h.eyeL)}`;
      if (!isHair(h.eyeR)) return `right eye area not hair: ${JSON.stringify(h.eyeR)}`;
      if (!isHair(h.headC)) return `head centre not hair: ${JSON.stringify(h.headC)}`;
      return null;
    } },
  { key: 'ArrowRight', name: 'right', facing: { x: 1, y: 0 },
    check: (h) => {
      if (!isDark(h.eyeR)) return `right eye not dark: ${JSON.stringify(h.eyeR)}`;
      if (!isHair(h.eyeL)) return `left eye area not hair: ${JSON.stringify(h.eyeL)}`;
      if (!isHair(h.headL)) return `back of head (left) not hair: ${JSON.stringify(h.headL)}`;
      if (!isSkin(h.headR)) return `front of head (right) not skin: ${JSON.stringify(h.headR)}`;
      return null;
    } },
  { key: 'ArrowLeft', name: 'left', facing: { x: -1, y: 0 },
    check: (h) => {
      if (!isDark(h.eyeL)) return `left eye not dark: ${JSON.stringify(h.eyeL)}`;
      if (!isHair(h.eyeR)) return `right eye area not hair: ${JSON.stringify(h.eyeR)}`;
      if (!isSkin(h.headL)) return `front of head (left) not skin: ${JSON.stringify(h.headL)}`;
      if (!isHair(h.headR)) return `back of head (right) not hair: ${JSON.stringify(h.headR)}`;
      return null;
    } },
];

const results = {};
for (const c of cases) {
  await walk(c.key);
  const f = await page.evaluate(() => window.__hv.facing());
  const h = await head();
  results[c.name] = { facing: f, head: h };
  console.log(c.name, 'facing:', JSON.stringify(f), 'head:', JSON.stringify(h));
  if (f.x !== c.facing.x || f.y !== c.facing.y) fails.push(`facing ${c.name} wrong: ${JSON.stringify(f)}`);
  const err = c.check(h);
  if (err) fails.push(`${c.name}: ${err}`);
}
await page.screenshot({ path: OUT + 'hv16-facing.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv16-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ results, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
