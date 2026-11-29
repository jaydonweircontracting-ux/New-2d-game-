// Hollowvale v28 probe — 390x844, ?testmode=1 (seed 0).
// Trees that look like trees + the logbook tab (Eve is in it).
// Proves: (1) the logbook tab exists in the menu and lists Eve —
// your companion, met from the start at Favor 5/10; there is no
// NPC dialogue panel for invented NPCs and no toast element in
// the DOM; (2) both tree shapes render — a leafy tree's canopy
// and a pine's triangle both read dark green 2px above the tile
// centre, and a trunk pixel reads brown 11px below the centre
// (the canopy overhangs the trunk's top, so the trunk only shows
// near the bottom of the tile); (3) 0 errors.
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

await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

const fails = [];
const worldPixel = (wx, wy) => page.evaluate(([wwx, wwy]) => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const dpr = window.devicePixelRatio || 1;
  const x = Math.floor(c.width / 2 + (wwx - p.x) * dpr);
  const y = Math.floor(c.height / 2 + (wwy - p.y) * dpr);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [wx, wy]);

// (1) The logbook tab exists and is empty; no NPC UI exists.
const noNpcUi = await page.evaluate(() => ({
  npcPanel: !!document.querySelector('#npc-panel'),
  toast: !!document.querySelector('#toast'),
  npcsHook: typeof window.__hv.npcs,
  talkHook: typeof window.__hv.talkTo,
}));
console.log('no NPC UI:', JSON.stringify(noNpcUi));
if (noNpcUi.npcPanel) fails.push('the NPC dialogue panel still exists');
if (noNpcUi.toast) fails.push('the toast element still exists');
if (noNpcUi.npcsHook !== 'undefined') fails.push('the __hv.npcs hook still exists');
if (noNpcUi.talkHook !== 'undefined') fails.push('the __hv.talkTo hook still exists');
await page.evaluate(() => document.querySelector('#hud').click());
await page.waitForTimeout(300);
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '');
console.log('logbook:', JSON.stringify(logText));
if (!logText.includes('Eve') || !logText.includes('Favor 5/10')) {
  fails.push(`the logbook should list Eve at Favor 5/10: ${JSON.stringify(logText)}`);
}
await page.evaluate(() => document.querySelector('#menu-resume').click());
await page.waitForTimeout(200);

// (2) Both tree shapes render: find a leafy tree and a pine near
// spawn, and check the canopy (dark green, 2px above the tile
// centre) and the trunk (brown, 11px below the centre).
const trees = await page.evaluate(() => {
  const out = { leafy: null, pine: null };
  for (let y = 20; y < 44; y++) {
    for (let x = 12; x < 52; x++) {
      if (!window.__hv.isTree(x, y)) continue;
      if (window.__hv.isPine(x, y)) { if (!out.pine) out.pine = { x, y }; }
      else if (!out.leafy) out.leafy = { x, y };
      if (out.leafy && out.pine) return out;
    }
  }
  return out;
});
console.log('trees:', JSON.stringify(trees));
if (!trees.leafy) fails.push('no leafy tree found near spawn');
if (!trees.pine) fails.push('no pine found near spawn');
for (const [kind, t] of [['leafy', trees.leafy], ['pine', trees.pine]]) {
  if (!t) continue;
  await page.evaluate(([x, y]) => window.__hv.teleport(x - 1, y), [t.x, t.y]);
  await page.waitForTimeout(400);
  const canopy = await worldPixel(t.x * 32 + 16, t.y * 32 + 16 - 2);
  const trunk = await worldPixel(t.x * 32 + 16, t.y * 32 + 16 + 11);
  console.log(kind, 'canopy:', JSON.stringify(canopy), 'trunk:', JSON.stringify(trunk));
  if (!(canopy[1] >= 70 && canopy[1] <= 130 && canopy[1] - canopy[0] > 30)) {
    fails.push(`${kind} canopy is not dark green: ${JSON.stringify(canopy)}`);
  }
  // Trunk: brown hsl(25,55%,28%) ≈ rgb(111,71,32) — R > G > B.
  if (!(trunk[0] >= 80 && trunk[0] <= 140 && trunk[0] > trunk[1] + 20 && trunk[1] > trunk[2])) {
    fails.push(`${kind} trunk is not brown: ${JSON.stringify(trunk)}`);
  }
}
await page.screenshot({ path: OUT + 'hv28-trees.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv28-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ noNpcUi, trees, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
