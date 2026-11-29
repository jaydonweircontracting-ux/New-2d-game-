// Hollowvale v28 probe — 390x844, ?testmode=1 (seed 0).
// Trees that look like trees + the NPC logbook.
// Proves: (1) the valley has 4 NPCs, each with a name, title and a
// tile, all standing on walkable land near spawn; (2) the logbook tab
// starts empty ("No one met yet"); (3) walking up to an NPC meets
// them — the toast appears and the logbook lists them at Favor 5/10
// with the detail they tell you; (4) tapping the NPC opens their
// dialogue (name, title, greeting, detail, favor) and talking raises
// their favor by 1; (5) the logbook then shows the raised favor;
// (6) an NPC blocks movement (you stop adjacent, you cannot step
// onto their tile); (7) both tree shapes render — a leafy tree's
// canopy and a pine's triangle both read dark green above the tile
// centre, and a trunk pixel reads brown below the centre;
// (8) 0 errors.
//
// NPC sprites are ~24x28px, front view, standing on their tile
// centre. Tapping an NPC means tapping their tile on the canvas:
// the probe computes the screen point from the NPC tile via the
// player's render position (zoom 1, dpr 2).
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
const tile = () => page.evaluate(() => window.__hv.tile());
// Screen (CSS) point of a world tile's centre, from the player's
// current render position (zoom 1).
const screenOf = (tx, ty) => page.evaluate(([ttx, tty]) => {
  const p = window.__hv.pixel();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return {
    x: vw / 2 + (ttx * 32 + 16 - p.x),
    y: vh / 2 + (tty * 32 + 16 - p.y),
  };
}, [tx, ty]);
const worldPixel = (wx, wy) => page.evaluate(([wwx, wwy]) => {
  const c = document.querySelector('#game');
  const p = window.__hv.pixel();
  const dpr = window.devicePixelRatio || 1;
  const x = Math.floor(c.width / 2 + (wwx - p.x) * dpr);
  const y = Math.floor(c.height / 2 + (wwy - p.y) * dpr);
  const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
  return [d[0], d[1], d[2]];
}, [wx, wy]);
const openMenu = async () => {
  await page.evaluate(() => document.querySelector('#hud').click());
  await page.waitForTimeout(300);
};
const closeMenu = async () => {
  await page.evaluate(() => document.querySelector('#menu-resume').click());
  await page.waitForTimeout(200);
};

// (1) Four NPCs, all on walkable land near spawn.
const npcs = await page.evaluate(() => window.__hv.npcs());
console.log('npcs:', JSON.stringify(npcs));
if (npcs.length !== 4) fails.push(`expected 4 NPCs, got ${npcs.length}`);
for (const n of npcs) {
  if (!n.name || !n.title || !n.tile) fails.push(`NPC missing name/title/tile: ${JSON.stringify(n)}`);
  const walkable = await page.evaluate(([x, y]) =>
    !window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y), [n.tile.x, n.tile.y]);
  if (!walkable) fails.push(`NPC ${n.name} stands on unwalkable land: ${JSON.stringify(n.tile)}`);
  if (Math.abs(n.tile.x - 32) > 20 || Math.abs(n.tile.y - 32) > 20) fails.push(`NPC ${n.name} is too far from spawn: ${JSON.stringify(n.tile)}`);
  if (n.met) fails.push(`NPC ${n.name} should start unmet`);
  if (n.favor !== 5) fails.push(`NPC ${n.name} should start at favor 5, got ${n.favor}`);
}

// (2) The logbook starts empty.
await openMenu();
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logEmpty = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '');
console.log('logbook at start:', JSON.stringify(logEmpty));
if (!logEmpty.includes('No one met yet')) fails.push(`logbook should start empty: ${JSON.stringify(logEmpty)}`);
await closeMenu();

// (3) Walk up to the first NPC (Mira): stand adjacent, wait a tick,
// and she should be met (toast + logbook at Favor 5/10 + her detail).
const mira = npcs.find((n) => n.id === 'mira') || npcs[0];
console.log('meeting', mira.name, 'at', JSON.stringify(mira.tile));
await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [mira.tile.x - 1, mira.tile.y]);
await page.waitForTimeout(800);
const toast = await page.evaluate(() => {
  const el = document.getElementById('toast');
  return el && !el.hidden ? el.textContent : null;
});
console.log('toast after meeting:', JSON.stringify(toast));
if (!toast || !toast.includes(mira.name)) fails.push(`meeting toast should name ${mira.name}: ${JSON.stringify(toast)}`);
await openMenu();
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logAfterMeet = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '');
console.log('logbook after meeting:', JSON.stringify(logAfterMeet));
if (!logAfterMeet.includes(mira.name)) fails.push(`logbook should list ${mira.name} after meeting`);
if (!logAfterMeet.includes('Favor 5/10')) fails.push(`logbook should show Favor 5/10: ${JSON.stringify(logAfterMeet)}`);
if (!logAfterMeet.includes('moonpetal') && !logAfterMeet.includes('river')) fails.push(`logbook should show what ${mira.name} told you: ${JSON.stringify(logAfterMeet)}`);
await closeMenu();

// (4) Tap the NPC to talk: the dialogue opens and favor rises to 6.
const pt = await screenOf(mira.tile.x, mira.tile.y);
console.log('tapping', mira.name, 'at screen', JSON.stringify(pt));
await page.touchscreen.tap(pt.x, pt.y);
await page.waitForTimeout(400);
const npcPanelOpen = await page.evaluate(() => !document.querySelector('#npc-panel').hidden);
const npcName = await page.evaluate(() => document.getElementById('npc-name')?.textContent);
const npcGreeting = await page.evaluate(() => document.getElementById('npc-greeting')?.textContent);
const npcFavor = await page.evaluate(() => document.getElementById('npc-favor-text')?.textContent);
console.log('dialogue open =', npcPanelOpen, '|', JSON.stringify(npcName), '|', JSON.stringify(npcGreeting), '|', JSON.stringify(npcFavor));
if (!npcPanelOpen) fails.push('tapping the NPC did not open their dialogue');
if (!npcName || !npcName.includes(mira.name) || !npcName.includes(mira.title)) fails.push(`dialogue should name ${mira.name} the ${mira.title}: ${JSON.stringify(npcName)}`);
if (!npcGreeting) fails.push('dialogue should show a greeting');
if (npcFavor !== 'Favor 6/10') fails.push(`talking should raise favor to 6/10: ${JSON.stringify(npcFavor)}`);
await page.evaluate(() => document.querySelector('#npc-close').click());
await page.waitForTimeout(200);

// (5) The logbook now shows the raised favor.
await openMenu();
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logAfterTalk = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '');
console.log('logbook after talking:', JSON.stringify(logAfterTalk));
if (!logAfterTalk.includes('Favor 6/10')) fails.push(`logbook should show Favor 6/10 after talking: ${JSON.stringify(logAfterTalk)}`);
await closeMenu();

// (6) An NPC blocks movement: hold into them from the adjacent tile.
const end = await (async () => {
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [mira.tile.x - 1, mira.tile.y]);
  await page.waitForTimeout(400);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1300);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(300);
  return tile();
})();
console.log('npc blocking: ended at', JSON.stringify(end), 'npc at', JSON.stringify(mira.tile));
if (end.x !== mira.tile.x - 1 || end.y !== mira.tile.y) fails.push(`NPC did not block: player ended at ${JSON.stringify(end)}, NPC at ${JSON.stringify(mira.tile)}`);

// (7) Both tree shapes render: find a leafy tree and a pine near
// spawn, and check the canopy (dark green, 2px above the tile
// centre) and the trunk (brown, 11px below the centre — the canopy
// overhangs the trunk's top, so the trunk only shows near the
// bottom of the tile).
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
await page.screenshot({ path: OUT + 'hv28-npcs.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv28-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ npcs, mira, trees, errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
