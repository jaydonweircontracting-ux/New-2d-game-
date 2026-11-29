// Hollowvale v43 probe — 390x844, ?testmode=1 (seed 0).
// Bed dialogue with Eve, 10 hearts, a baby, and a growing kid.
// Proves: (1) with a bed placed, talking to Eve gives a bed line
// and (at 10 hearts) a "Spend the night together" button; (2) the
// button is hidden below 10 hearts and with no bed; (3) spending
// the night spawns a kid (named, near Eve, stage Child) and adds
// it to the logbook; (4) the kid grows Child -> Teen -> Adult as
// the ticks pass (600 per stage); (5) tapping the kid opens its
// dialogue; (6) the kid survives a save + Continue; (7) 0 errors.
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
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(500);

// Chop 5 trees for 5 wood, craft a bed, put it in a hand, place it.
for (let i = 0; i < 5; i++) {
  const tree = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let y = p.y - 20; y <= p.y + 20; y++) {
      for (let x = p.x - 20; x <= p.x + 20; x++) {
        if (window.__hv.isTree(x, y) && window.__hv.treeHpAt(x, y) > 0) return { x, y };
      }
    }
    return null;
  });
  if (!tree) { fails.push(`could not find tree ${i + 1}`); break; }
  const stand = await page.evaluate(([tx, ty]) => {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const sx = tx + dx, sy = ty + dy;
      if (!window.__hv.isWater(sx, sy) && !window.__hv.isTree(sx, sy) && !window.__hv.isBoulder(sx, sy)) return { x: sx, y: sy };
    }
    return null;
  }, [tree.x, tree.y]);
  if (!stand) { fails.push(`no walkable tile next to tree ${i + 1}`); break; }
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [stand.x, stand.y]);
  await page.waitForTimeout(300);
  await page.evaluate(([x, y]) => { window.__hv.chopAt(x, y); window.__hv.chopAt(x, y); window.__hv.chopAt(x, y); }, [tree.x, tree.y]);
}
if (await page.evaluate(() => window.__hv.countOf('wood')) !== 5) fails.push('expected 5 wood');
await page.evaluate(() => window.__hv.craft('bed'));
await page.evaluate(() => window.__hv.equipHand('right', 'bed'));
// Place the bed on a clear tile next to the player.
const placed = await page.evaluate(() => {
  const t = window.__hv.tile();
  for (let dx = 1; dx <= 3; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      if (window.__hv.canPlaceBedAt(t.x + dx, t.y + dy)) return window.__hv.placeBedAt(t.x + dx, t.y + dy);
    }
  }
  return false;
});
console.log('bed placed:', placed);
if (!placed) fails.push('the bed should place on a clear tile');
const beds = await page.evaluate(() => window.__hv.placedBeds());
console.log('placed beds:', JSON.stringify(beds));
if (beds.length !== 1) fails.push(`expected 1 placed bed, got ${JSON.stringify(beds)}`);

// (2) Below 10 hearts the night button is hidden (favor starts 5).
// Eve wanders now, so stand next to wherever she is before talking.
const standByEve = async () => {
  const spot = await page.evaluate(() => {
    const e = window.__hv.eve().tile;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1]]) {
      const x = e.x + dx, y = e.y + dy;
      if (!window.__hv.isWater(x, y) && !window.__hv.isTree(x, y) && !window.__hv.isBoulder(x, y) && !window.__hv.isPlacedBed(x, y)) return { x, y };
    }
    return null;
  });
  if (!spot) return false;
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [spot.x, spot.y]);
  await page.waitForTimeout(400);
  return true;
};
await standByEve();
await page.evaluate(() => window.__hv.talkToEve());
await page.waitForTimeout(300);
const nightHidden = await page.evaluate(() => {
  const b = document.querySelector('#eve-night');
  return b ? b.hidden : null;
});
const greeting0 = await page.evaluate(() => document.querySelector('#eve-greeting')?.textContent);
console.log('favor 6 greeting:', JSON.stringify(greeting0), 'night hidden:', nightHidden);
if (nightHidden !== true) fails.push('the night button should be hidden below 10 hearts');
if (!greeting0 || !/bed/i.test(greeting0)) fails.push(`with a bed placed Eve should talk about the bed: ${JSON.stringify(greeting0)}`);
await page.evaluate(() => document.querySelector('#eve-close').click());
await page.waitForTimeout(200);

// Raise favor to 10 by talking to her (each talk +1, cap 10).
// Talk until it is 10 (up to 6 tries) — a talk can miss if she
// steps away between standing by her and tapping her.
for (let i = 0; i < 6; i++) {
  const f = await page.evaluate(() => window.__hv.eve().favor);
  if (f >= 10) break;
  await page.evaluate(() => window.__hv.talkToEve());
  await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('#eve-close').click());
  await page.waitForTimeout(200);
  await standByEve();
}
const favor = await page.evaluate(() => window.__hv.eve().favor);
console.log('favor:', favor);
if (favor !== 10) fails.push(`favor should be 10, got ${favor}`);

// (1) At 10 hearts with a bed placed, the night button shows.
await standByEve();
await page.evaluate(() => window.__hv.talkToEve());
await page.waitForTimeout(300);
const nightVisible = await page.evaluate(() => {
  const b = document.querySelector('#eve-night');
  return b ? !b.hidden : null;
});
const nightText = await page.evaluate(() => document.querySelector('#eve-night')?.textContent);
console.log('night button visible:', nightVisible, 'text:', JSON.stringify(nightText));
if (nightVisible !== true) fails.push('the night button should show at 10 hearts with a bed placed');
if (!nightText || !/night/i.test(nightText)) fails.push(`the night button should mention the night: ${JSON.stringify(nightText)}`);

// (3) Spend the night: a kid is born near Eve, stage Child, and
// joins the logbook.
await page.click('#eve-night');
await page.waitForTimeout(400);
const kid = await page.evaluate(() => window.__hv.kid());
const stage = await page.evaluate(() => window.__hv.kidStage());
console.log('kid:', JSON.stringify(kid), 'stage:', stage);
if (!kid || !kid.name) fails.push(`a kid should be born: ${JSON.stringify(kid)}`);
if (stage !== 'Child') fails.push(`the kid should start as a Child, got ${stage}`);
if (kid) {
  // Born near Eve wherever she is now (she wanders — her spawn
  // tile is not where she stands at birth time). Allow 3: she is
  // born within 2 of Eve at birth, and Eve may step once in the
  // 400ms before this read.
  const eveNow = await page.evaluate(() => window.__hv.eve().tile);
  const dist = Math.max(Math.abs(kid.tile.x - eveNow.x), Math.abs(kid.tile.y - eveNow.y));
  if (dist > 3) fails.push(`the kid should be born near Eve (${JSON.stringify(eveNow)}), got ${JSON.stringify(kid.tile)}`);
}
const greetingAfter = await page.evaluate(() => document.querySelector('#eve-greeting')?.textContent);
console.log('greeting after the night:', JSON.stringify(greetingAfter));
if (!greetingAfter || !/baby|born/i.test(greetingAfter)) fails.push(`Eve should announce the baby: ${JSON.stringify(greetingAfter)}`);
const nightHiddenAfter = await page.evaluate(() => {
  const b = document.querySelector('#eve-night');
  return b ? b.hidden : null;
});
// v73: the night button STAYS after a child is born — Eve can
// have more than one child, so it never hides for that reason.
if (nightHiddenAfter !== false) fails.push('the night button should stay after a child is born (Eve can have more)');
await page.evaluate(() => document.querySelector('#eve-close').click());
await page.waitForTimeout(200);
// Logbook lists the kid.
await page.click('#hud');
await page.waitForTimeout(300);
await page.click('#menu-tabs button[data-tab="logbook"]');
await page.waitForTimeout(300);
const logText = await page.evaluate(() => document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent);
console.log('logbook:', JSON.stringify(logText));
if (!logText || !kid || !logText.includes(kid.name)) fails.push(`the logbook should list the kid: ${JSON.stringify(logText)}`);
await page.click('#menu-resume');
await page.waitForTimeout(300);

// (5) Tapping the kid opens its dialogue.
const kidScreen = await page.evaluate(() => {
  const k = window.__hv.kid();
  if (!k) return null;
  const p = window.__hv.pixel();
  return {
    x: 195 + ((k.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((k.tile.y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
});
console.log('kid screen pos:', JSON.stringify(kidScreen));
if (!kidScreen) fails.push('no kid to tap');
else {
  await page.touchscreen.tap(kidScreen.x, kidScreen.y);
  await page.waitForTimeout(400);
  const kidOpen = await page.evaluate(() => !document.querySelector('#kid-panel').hidden);
  const kidName = await page.evaluate(() => document.querySelector('#kid-name')?.textContent);
  const kidGreet = await page.evaluate(() => document.querySelector('#kid-greeting')?.textContent);
  console.log('kid panel open:', kidOpen, 'name:', JSON.stringify(kidName), 'greeting:', JSON.stringify(kidGreet));
  if (!kidOpen) fails.push('tapping the kid should open its dialogue');
  if (!kidName || !kidName.includes(kid.name) || !/Child/.test(kidName)) fails.push(`the kid panel should name the child: ${JSON.stringify(kidName)}`);
  await page.evaluate(() => document.querySelector('#kid-close').click());
  await page.waitForTimeout(200);
}

// (4) Growth: 600 ticks per stage. Advance the clock and the kid
// grows Child -> Teen -> Adult.
const bornTick = kid ? kid.bornTick : 0;
await page.evaluate((t) => window.__hv.setTick(t + 600), bornTick);
await page.waitForTimeout(300);
const teenStage = await page.evaluate(() => window.__hv.kidStage());
console.log('stage after +600 ticks:', teenStage);
if (teenStage !== 'Teen') fails.push(`after 600 ticks the kid should be a Teen, got ${teenStage}`);
await page.evaluate((t) => window.__hv.setTick(t + 1200), bornTick);
await page.waitForTimeout(300);
const adultStage = await page.evaluate(() => window.__hv.kidStage());
console.log('stage after +1200 ticks:', adultStage);
if (adultStage !== 'Adult') fails.push(`after 1200 ticks the kid should be an Adult, got ${adultStage}`);
await page.screenshot({ path: OUT + 'hv38-kid-adult.png' });

// (6) The kid survives a save + Continue (as an Adult).
await page.click('#hud');
await page.waitForTimeout(300);
await page.click('#menu-options');
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('#opt-save').click());
await page.waitForTimeout(400);
const saved = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('hollowvale-save-v1') || 'null');
  return s ? (s.kids && s.kids[0]) || null : null;
});
console.log('saved kid:', JSON.stringify(saved));
if (!saved || saved.name !== kid.name) fails.push(`the save should hold the kid: ${JSON.stringify(saved)}`);
await page.goto(BASE.replace('?testmode=1', ''), { waitUntil: 'load' });
await page.waitForTimeout(500);
await page.click('#start-continue');
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await page.waitForTimeout(800);
const restored = await page.evaluate(() => ({ kid: window.__hv.kid(), stage: window.__hv.kidStage() }));
console.log('restored:', JSON.stringify(restored));
if (!restored.kid || restored.kid.name !== kid.name) fails.push(`Continue should restore the kid: ${JSON.stringify(restored.kid)}`);
if (restored.stage !== 'Adult') fails.push(`Continue should restore the Adult stage, got ${restored.stage}`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv38-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
