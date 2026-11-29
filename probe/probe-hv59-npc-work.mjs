// Hollowvale v67 probe — 390x844, ?testmode=1 (seed 0).
// Talk to an NPC to see their needs and growth, and assign work.
// Proves: (1) Eve's dialogue shows her needs bars and the work
// buttons; (2) assigning Eve wood work makes her walk to a tree,
// chop it, and the log goes to you; (3) stopping work clears the
// assignment and she goes back to wandering; (4) your child shows
// a growth stage and progress in their dialogue, and can be given
// work too; (5) 0 errors.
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

// Stand next to Eve and open her dialogue.
const eve = await page.evaluate(() => window.__hv.eve());
await page.evaluate(({ x, y }) => window.__hv.teleport(x, y), { x: eve.tile.x, y: eve.tile.y + 1 });
await sleep(400);
const talked = await page.evaluate(() => window.__hv.talkToEve());
if (!talked) fails.push('could not talk to Eve (she may have wandered off)');
// (1) Her dialogue shows needs bars and the work buttons.
const evePanel = await page.evaluate(() => {
  const panel = document.getElementById('eve-panel');
  const visible = panel && !panel.hidden && !document.getElementById('overlay').hidden;
  return {
    visible,
    workText: document.getElementById('eve-work-text')?.textContent ?? '',
    woodBtn: !!document.getElementById('eve-work-wood'),
    berriesBtn: !!document.getElementById('eve-work-berries'),
    stopBtn: !!document.getElementById('eve-work-stop'),
    hungerBar: document.getElementById('eve-hunger-fill')?.style.width ?? '',
  };
});
console.log('Eve panel:', JSON.stringify(evePanel));
if (!evePanel.visible) fails.push("Eve's dialogue panel should be open");
if (!evePanel.woodBtn || !evePanel.berriesBtn || !evePanel.stopBtn) fails.push("Eve's dialogue should have the work buttons (wood, berries, stop)");
if (!evePanel.workText.includes('No work')) fails.push("Eve's work line should start at 'No work assigned', got: " + evePanel.workText);
if (!evePanel.hungerBar) fails.push("Eve's dialogue should show her hunger bar");
await page.evaluate(() => {
  document.getElementById('eve-close')?.click();
});
await sleep(300);

// (2) Assign Eve wood work. She should walk to a tree, chop it,
// and the log should come to you.
const woodBefore = await page.evaluate(() => window.__hv.countOf('wood'));
const assigned = await page.evaluate(() => window.__hv.assignWork('eve', 'wood'));
console.log('assigned Eve wood work:', assigned, 'wood before:', woodBefore);
if (!assigned) fails.push('assignWork(eve, wood) should return true');
let woodAfter = woodBefore;
let eveMoved = false;
const eveStart = await page.evaluate(() => window.__hv.eve().tile);
for (let i = 0; i < 120; i++) {
  await sleep(500);
  woodAfter = await page.evaluate(() => window.__hv.countOf('wood'));
  const now = await page.evaluate(() => window.__hv.eve().tile);
  if (now.x !== eveStart.x || now.y !== eveStart.y) eveMoved = true;
  if (woodAfter > woodBefore) break;
}
console.log('wood after Eve worked:', woodAfter, 'Eve moved:', eveMoved);
if (!eveMoved) fails.push('Eve should walk toward a tree when assigned wood work, but she never moved');
if (woodAfter <= woodBefore) fails.push('Eve should have chopped a tree and the log should have come to you (wood ' + woodBefore + ' -> ' + woodAfter + ')');
const workStill = await page.evaluate(() => window.__hv.eveWork());
if (workStill !== 'wood') fails.push('Eve should still have her wood assignment after one tree, got ' + workStill);
// (3) Stop her work — she goes back to wandering.
const stopped = await page.evaluate(() => window.__hv.stopWork('eve'));
const workAfterStop = await page.evaluate(() => window.__hv.eveWork());
console.log('stopped Eve work:', stopped, 'work now:', workAfterStop);
if (!stopped || workAfterStop !== null) fails.push('stopWork should clear Eve\'s assignment, got ' + workAfterStop);
const stopTile = await page.evaluate(() => window.__hv.eve().tile);
await sleep(6000);
const stopTile2 = await page.evaluate(() => window.__hv.eve().tile);
if (stopTile.x === stopTile2.x && stopTile.y === stopTile2.y) fails.push('after stopping work, Eve should resume wandering, but she stayed on one tile for 6s');

// (4) Your child: growth stage + progress, and work assignment.
// (Make a child the hv38 way: apple -> favor 10, bed, night.)
await page.evaluate(() => {
  window.__hv.giveItem('goldenApple', 1);
  window.__hv.giveEveGoldenApple();
  window.__hv.giveItem('bed', 1);
  window.__hv.equipHand('left', 'bed');
});
const bedSpot = await page.evaluate(() => {
  const e = window.__hv.eve();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
    if (window.__hv.canPlaceBedAt(e.tile.x + dx, e.tile.y + dy)) return { x: e.tile.x + dx, y: e.tile.y + dy };
  }
  return null;
});
if (!bedSpot) fails.push('no free tile near Eve to place a bed for the kid test');
else {
  await page.evaluate(({ x, y }) => window.__hv.placeBedAt(x, y), bedSpot);
  const night = await page.evaluate(() => window.__hv.spendNightWithEve());
  console.log('spent the night, kid born:', night);
  if (!night) fails.push('spendNightWithEve should work (favor 10 + bed placed)');
  else {
    const growth = await page.evaluate(() => window.__hv.kidGrowth());
    console.log('kid growth:', JSON.stringify(growth));
    if (!growth || growth.stage !== 'Child') fails.push('the newborn should be a Child, got ' + JSON.stringify(growth));
    if (!growth || typeof growth.pct !== 'number' || growth.pct < 0 || growth.pct > 100) fails.push('kidGrowth should give a 0-100 progress pct, got ' + JSON.stringify(growth));
    // Open the kid's dialogue and read the growth line.
    const kid = await page.evaluate(() => window.__hv.kid());
    await page.evaluate(({ x, y }) => window.__hv.teleport(x, y + 1), kid.tile);
    await sleep(400);
    const kidTalked = await page.evaluate(() => window.__hv.talkToKid());
    const kidPanel = await page.evaluate(() => ({
      visible: !document.getElementById('kid-panel').hidden && !document.getElementById('overlay').hidden,
      growthText: document.getElementById('kid-growth-text')?.textContent ?? '',
      workText: document.getElementById('kid-work-text')?.textContent ?? '',
      woodBtn: !!document.getElementById('kid-work-wood'),
      needsText: document.getElementById('kid-needs-text')?.textContent ?? '',
    }));
    console.log('kid panel:', JSON.stringify(kidPanel));
    if (!kidTalked || !kidPanel.visible) fails.push("the kid's dialogue should open");
    if (!kidPanel.growthText.includes('Child')) fails.push("the kid's dialogue should show their growth stage, got: " + kidPanel.growthText);
    if (!kidPanel.workText.includes('No work')) fails.push("the kid's work line should start at 'No work assigned', got: " + kidPanel.workText);
    if (!kidPanel.woodBtn) fails.push("the kid's dialogue should have the work buttons");
    if (!kidPanel.needsText) fails.push("the kid's dialogue should show their needs status");
    await page.evaluate(() => { document.getElementById('kid-close')?.click(); });
    await sleep(300);
    // Assign the kid berries work, then stop it.
    const kidAssigned = await page.evaluate(() => window.__hv.assignWork('kid', 'berries'));
    const kidWork = await page.evaluate(() => window.__hv.kidWork());
    console.log('assigned kid berries work:', kidAssigned, 'kidWork:', kidWork);
    if (!kidAssigned || kidWork !== 'berries') fails.push('assignWork(kid, berries) should set the kid\'s work to berries, got ' + kidWork);
    const kidStopped = await page.evaluate(() => window.__hv.stopWork('kid'));
    const kidWorkAfter = await page.evaluate(() => window.__hv.kidWork());
    if (!kidStopped || kidWorkAfter !== null) fails.push('stopWork(kid) should clear the kid\'s work, got ' + kidWorkAfter);
  }
}

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv59-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
