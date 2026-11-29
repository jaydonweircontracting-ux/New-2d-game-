// Hollowvale v3 cycle probe — 390x844.
// RuneScape-style 4-tick cycle: the shown tick cycles 0,1,2,3,0,1,2,3...
// Proves: (1) cycle() follows tick % 4 over ~4s; (2) a 3 -> 0 wrap happens;
// (3) the readout text shows the cycle value, not the absolute tick;
// (4) the absolute tick still advances underneath; (5) 0 page errors.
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
await page.waitForFunction(() => window.__hv && document.querySelector('#tick-readout'), null, { timeout: 10000 });

const state = () => page.evaluate(() => ({
  tick: window.__hv.tick(),
  cycle: window.__hv.cycle(),
  readout: document.querySelector('#tick-readout').textContent,
}));

// Sample every 200ms for ~4.2s (about 7 ticks).
const samples = [];
for (let i = 0; i < 21; i++) {
  samples.push(await state());
  await page.waitForTimeout(200);
}
await browser.close();

const fails = [];
// (1) cycle always equals tick % 4
for (const s of samples) {
  if (s.cycle !== s.tick % 4) fails.push(`cycle ${s.cycle} != tick ${s.tick} % 4`);
  const m = s.readout.match(/tick (\d+)/);
  if (!m || Number(m[1]) !== s.cycle) fails.push(`readout "${s.readout}" does not show cycle ${s.cycle}`);
}
// (2) a 3 -> 0 wrap happened
const cycles = samples.map((s) => s.cycle);
let wrapped = false;
for (let i = 1; i < cycles.length; i++) {
  if (cycles[i - 1] === 3 && cycles[i] === 0) wrapped = true;
  if (cycles[i] !== (cycles[i - 1] + 1) % 4 && cycles[i] !== cycles[i - 1]) {
    fails.push(`cycle jumped ${cycles[i - 1]} -> ${cycles[i]}`);
  }
}
if (!wrapped) fails.push(`no 3 -> 0 wrap in 4.2s: ${cycles.join(',')}`);
// (3) absolute tick advanced and never resets
const ticks = samples.map((s) => s.tick);
if (ticks[ticks.length - 1] - ticks[0] < 5) fails.push(`absolute tick barely advanced: ${ticks[0]} -> ${ticks[ticks.length - 1]}`);
for (let i = 1; i < ticks.length; i++) {
  if (ticks[i] < ticks[i - 1]) fails.push(`absolute tick went backwards: ${ticks[i - 1]} -> ${ticks[i]}`);
}
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log('cycles seen:', cycles.join(','));
console.log('absolute ticks:', ticks[0], '->', ticks[ticks.length - 1]);
console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv3-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ samples, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
