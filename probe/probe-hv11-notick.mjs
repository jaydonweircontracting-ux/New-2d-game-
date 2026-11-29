// Hollowvale v11 probe — 390x844.
// Visible tick counter removed; the tick clock itself keeps running.
// Proves: (1) the readout shows "HOLLOWVALE · tile (x, y)" with no
// "tick" anywhere in it; (2) the internal tick still advances and the
// 0-3 cycle still turns underneath; (3) coords still update on
// movement; (4) 0 page errors.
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
await page.waitForTimeout(300);

const fails = [];
const text0 = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
console.log('readout:', JSON.stringify(text0));
if (/tick/i.test(text0)) fails.push(`tick counter still visible: "${text0}"`);
if (!/^HOLLOWVALE · tile \(\d+, \d+\)$/.test(text0)) fails.push(`readout format wrong: "${text0}"`);

// Internal clock still runs: sample tick + cycle over ~1.5s.
const samples = [];
for (let i = 0; i < 8; i++) {
  samples.push(await page.evaluate(() => ({ tick: window.__hv.tick(), cycle: window.__hv.cycle() })));
  await page.waitForTimeout(200);
}
const ticks = samples.map((s) => s.tick);
const cycles = samples.map((s) => s.cycle);
console.log('internal ticks:', ticks[0], '->', ticks[ticks.length - 1], '| cycles:', cycles.join(','));
if (ticks[ticks.length - 1] - ticks[0] < 2) fails.push(`internal tick stalled: ${ticks[0]} -> ${ticks[ticks.length - 1]}`);
for (const s of samples) {
  if (s.cycle !== s.tick % 4) fails.push(`cycle ${s.cycle} != tick ${s.tick} % 4`);
}

// Coords still update on movement.
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(1300);
await page.keyboard.up('ArrowRight');
await page.waitForTimeout(200);
const text1 = await page.evaluate(() => document.querySelector('#tick-readout').textContent);
console.log('readout after move:', JSON.stringify(text1));
if (/tick/i.test(text1)) fails.push(`tick counter reappeared after move: "${text1}"`);
if (!/^HOLLOWVALE · tile \(\d+, \d+\)$/.test(text1)) fails.push(`readout format wrong after move: "${text1}"`);
const m0 = text0.match(/tile \((\d+), (\d+)\)/);
const m1 = text1.match(/tile \((\d+), (\d+)\)/);
if (m0 && m1 && m1[1] === m0[1]) fails.push(`coords did not update on movement: ${text0} -> ${text1}`);
await page.screenshot({ path: OUT + 'hv11-layout.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv11-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ text0, text1, samples, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
