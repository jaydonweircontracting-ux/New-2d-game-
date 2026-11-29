// Hollowvale v36 probe — 390x844, ?testmode=1 (seed 0).
// Eve has collision, and tapping her opens her dialogue.
// Proves: (1) Eve blocks movement — standing west of her and
// holding right for 2s leaves you on the same tile (you do not
// walk through her), and you end up facing east, toward her;
// running at her from 2 tiles away stops you on the tile next to
// her; (2) tapping Eve's tile opens her dialogue (favor 5 -> 6)
// and the corner badge reads "♥ 6/10"; (3) 0 errors.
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
const eveTile = await page.evaluate(() => window.__hv.eve().tile);
console.log('eve tile:', JSON.stringify(eveTile));
if (eveTile.x !== 33 || eveTile.y !== 33) fails.push(`Eve should spawn at (33, 33), got ${JSON.stringify(eveTile)}`);

// (1) Eve blocks: stand west of her (32, 33), hold right 2s.
await page.evaluate(() => window.__hv.teleport(32, 33));
await page.waitForTimeout(600);
const before = await page.evaluate(() => window.__hv.tile());
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(2000);
await page.keyboard.up('ArrowRight');
const after = await page.evaluate(() => ({ tile: window.__hv.tile(), facing: window.__hv.facing() }));
console.log('before:', JSON.stringify(before), 'after holding right 2s:', JSON.stringify(after));
if (after.tile.x !== before.x || after.tile.y !== before.y) {
  fails.push(`Eve should block you — you moved from ${JSON.stringify(before)} to ${JSON.stringify(after.tile)}`);
}
if (after.facing.x !== 1 || after.facing.y !== 0) {
  fails.push(`you should end up facing east, toward Eve: ${JSON.stringify(after.facing)}`);
}

// Running at her from 2 tiles away stops on the tile next to her.
await page.evaluate(() => window.__hv.teleport(31, 33));
await page.waitForTimeout(600);
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(2000);
await page.keyboard.up('ArrowRight');
const ran = await page.evaluate(() => window.__hv.tile());
console.log('after running east from (31, 33):', JSON.stringify(ran));
if (ran.x !== 32 || ran.y !== 33) {
  fails.push(`running at Eve should stop you on the tile next to her (32, 33), got ${JSON.stringify(ran)}`);
}

// (2) Tapping Eve opens her dialogue so you can talk.
const evePos = await page.evaluate(() => {
  const p = window.__hv.pixel();
  const e = window.__hv.eve();
  return {
    x: 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((e.tile.y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
});
await page.touchscreen.tap(evePos.x, evePos.y);
await page.waitForTimeout(400);
const talk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  name: document.querySelector('#eve-name')?.textContent,
  badge: document.querySelector('#eve-favor-badge')?.textContent,
  favor: window.__hv.eve().favor,
}));
console.log('talk:', JSON.stringify(talk));
if (!talk.open) fails.push('tapping Eve should open her dialogue');
if (talk.name !== 'Eve · Companion') fails.push(`the dialogue name is wrong: ${JSON.stringify(talk.name)}`);
if (talk.favor !== 6) fails.push(`talking to Eve should raise her favor 5 -> 6, got ${talk.favor}`);
if (talk.badge !== '♥ 6/10') fails.push(`the corner badge should read "♥ 6/10", got ${JSON.stringify(talk.badge)}`);
await page.screenshot({ path: OUT + 'hv35-eve-dialogue.png' });
await page.click('#eve-close');
await page.waitForTimeout(300);

// (3) A finger tap rarely lands on the exact tile centre, so tapping
// Eve's head (above her tile centre) and tapping her at low zoom
// (where a tile is only a few pixels wide) must still open it.
const eveHead = await page.evaluate(() => {
  const p = window.__hv.pixel();
  const e = window.__hv.eve();
  return {
    x: 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((e.tile.y + 0.5) * 32 - 14 - p.y) * window.__hv.zoom(),
  };
});
await page.touchscreen.tap(eveHead.x, eveHead.y);
await page.waitForTimeout(400);
const headTalk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  favor: window.__hv.eve().favor,
}));
console.log('tap on her head:', JSON.stringify(headTalk));
if (!headTalk.open) fails.push('tapping Eve on the head (above her tile centre) should open her dialogue');
if (headTalk.favor !== 7) fails.push(`tapping her head should raise her favor 6 -> 7, got ${headTalk.favor}`);
await page.click('#eve-close');
await page.waitForTimeout(300);
await page.evaluate(() => window.__hv.setZoom(0.5));
await page.waitForTimeout(400);
const eveZoomed = await page.evaluate(() => {
  const p = window.__hv.pixel();
  const e = window.__hv.eve();
  return {
    x: 195 + ((e.tile.x + 0.5) * 32 - p.x) * window.__hv.zoom(),
    y: 422 + ((e.tile.y + 0.5) * 32 - p.y) * window.__hv.zoom(),
  };
});
await page.touchscreen.tap(eveZoomed.x, eveZoomed.y);
await page.waitForTimeout(400);
const zoomTalk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  favor: window.__hv.eve().favor,
}));
console.log('tap at zoom 0.5:', JSON.stringify(zoomTalk));
if (!zoomTalk.open) fails.push('tapping Eve at zoom 0.5 should open her dialogue');
if (zoomTalk.favor !== 8) fails.push(`tapping her at zoom 0.5 should raise her favor 7 -> 8, got ${zoomTalk.favor}`);
await page.click('#eve-close');
await page.waitForTimeout(300);

// (4) The Talk button: it pops up when you are next to Eve, and
// tapping it opens her dialogue even if tapping her sprite misses.
await page.evaluate(() => window.__hv.setZoom(1));
await page.evaluate(() => window.__hv.teleport(32, 33));
await page.waitForTimeout(600);
const talkBtn = await page.evaluate(() => ({
  visible: !document.querySelector('#eve-talk').hidden,
  text: document.querySelector('#eve-talk')?.textContent,
}));
console.log('next to Eve, Talk button:', JSON.stringify(talkBtn));
if (!talkBtn.visible) fails.push('the Talk button should show when you are next to Eve');
if (!talkBtn.text?.includes('Talk')) fails.push(`the button should say Talk, got ${JSON.stringify(talkBtn.text)}`);
await page.click('#eve-talk');
await page.waitForTimeout(400);
const btnTalk = await page.evaluate(() => ({
  open: !document.querySelector('#eve-panel').hidden,
  favor: window.__hv.eve().favor,
  talkHidden: document.querySelector('#eve-talk').hidden,
}));
console.log('after tapping Talk:', JSON.stringify(btnTalk));
if (!btnTalk.open) fails.push('tapping the Talk button should open her dialogue');
if (btnTalk.favor !== 9) fails.push(`tapping Talk should raise her favor 8 -> 9, got ${btnTalk.favor}`);
if (!btnTalk.talkHidden) fails.push('the Talk button should hide once her dialogue is open');
await page.click('#eve-close');
await page.waitForTimeout(300);
// Far away it hides.
await page.evaluate(() => window.__hv.teleport(50, 32));
await page.waitForTimeout(600);
const farTalk = await page.evaluate(() => ({ visible: !document.querySelector('#eve-talk').hidden }));
console.log('far from Eve, Talk button:', JSON.stringify(farTalk));
if (farTalk.visible) fails.push('the Talk button should hide when you are far from Eve');

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv35-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
