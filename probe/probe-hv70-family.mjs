// Hollowvale v80 probe — 390x844, ?testmode=1 (seed 0).
// Family: 4 days to grow, grown kids reproduce, NPCs gather and
// make tools on their own near home and come back.
// Proves: (1) a kid is Child at birth, Teen at +2880 ticks (2
// days), Adult at +5760 (4 days); (2) two adult kids of the SAME
// gender cannot have a baby; (3) an adult son + daughter have a
// baby (via the hourly onTick check), and a second birth is
// blocked by the 2-day cooldown; (4) an NPC with 5 carried wood
// and no tool makes a wood axe; (5) the family home is the first
// bed (spawn when there is none) and nearHome is true within 12
// tiles, false beyond; (6) an idle Eve starts an autonomous gather
// on her own and stays within ~15 tiles of home; (7) 0 errors.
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
await page.evaluate(() => window.__hv.setTimeScale(0));

// Set up a family: favour 10 (golden apple), a bed, and two kids.
const setup = await page.evaluate(() => {
  window.__hv.giveItem('goldenApple', 1);
  window.__hv.giveEveGoldenApple();
  window.__hv.giveItem('bed', 1);
  window.__hv.equipHand('left', 'bed');
  const bedTile = { x: 34, y: 32 };
  const bedOk = window.__hv.placeItemAt('bed', bedTile.x, bedTile.y);
  const kid1 = window.__hv.spendNightWithEve();
  const kid2 = window.__hv.spendNightWithEve();
  return { bedOk, kid1, kid2, kids: window.__hv.kids().length };
});
console.log('setup:', JSON.stringify(setup));
if (!setup.bedOk || !setup.kid1 || !setup.kid2 || setup.kids !== 2) fails.push('setup failed: ' + JSON.stringify(setup));

// (5) The family home is the first bed; nearHome within 12.
const home = await page.evaluate(() => {
  const c = window.__hv.familyCenter();
  return {
    center: c,
    nearBed: window.__hv.nearHome(c.x, c.y),
    near11: window.__hv.nearHome(c.x + 11, c.y),
    near12: window.__hv.nearHome(c.x + 12, c.y),
    far13: window.__hv.nearHome(c.x + 13, c.y),
  };
});
console.log('home:', JSON.stringify(home));
if (home.center.x !== 34 || home.center.y !== 32) fails.push('familyCenter should be the first bed (34,32), got ' + JSON.stringify(home.center));
if (!home.nearBed || !home.near11 || !home.near12) fails.push('nearHome should be true within 12 tiles of home');
if (home.far13) fails.push('nearHome should be false 13 tiles from home');

// (1) Growth: 4 days to fully grown (2880 ticks per stage).
const growth = await page.evaluate(() => {
  const t0 = window.__hv.tick();
  const born = window.__hv.kids()[0].bornTick;
  const stageAt = (age) => {
    window.__hv.setTick(born + age);
    return window.__hv.kidStageAt(0);
  };
  return {
    atBirth: stageAt(0),
    at2879: stageAt(2879),
    at2880: stageAt(2880),
    at5759: stageAt(5759),
    at5760: stageAt(5760),
    born, t0,
  };
});
console.log('growth:', JSON.stringify(growth));
if (growth.atBirth !== 'Child') fails.push('a newborn should be a Child, got ' + growth.atBirth);
if (growth.at2879 !== 'Child') fails.push('at 2879 ticks a kid should still be a Child, got ' + growth.at2879);
if (growth.at2880 !== 'Teen') fails.push('at 2880 ticks (2 days) a kid should be a Teen, got ' + growth.at2880);
if (growth.at5759 !== 'Teen') fails.push('at 5759 ticks a kid should still be a Teen, got ' + growth.at5759);
if (growth.at5760 !== 'Adult') fails.push('at 5760 ticks (4 days) a kid should be an Adult, got ' + growth.at5760);

// (2) Same gender cannot reproduce. Make both kids adult males.
const pairing = await page.evaluate(() => {
  const t = window.__hv.tick();
  window.__hv.setKidBornTick(0, t - 6000);
  window.__hv.setKidBornTick(1, t - 6000);
  window.__hv.setKidGender(0, 'male');
  window.__hv.setKidGender(1, 'male');
  window.__hv.setNpcLastBirthTick(0);
  window.__hv.npcReproduce();
  return { kids: window.__hv.kids().length, s0: window.__hv.kidStageAt(0), s1: window.__hv.kidStageAt(1) };
});
console.log('pairing:', JSON.stringify(pairing));
if (pairing.kids !== 2) fails.push('two adult sons should NOT have a baby, kids went to ' + pairing.kids);
if (pairing.s0 !== 'Adult' || pairing.s1 !== 'Adult') fails.push('both kids should be Adult for the pairing test, got ' + pairing.s0 + '/' + pairing.s1);

// (3) An adult son + daughter have a baby via the hourly onTick
// check. Set the tick to just before a multiple of 60, run time,
// and wait for the birth.
const birth = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setKidGender(1, 'female');
  window.__hv.setNpcLastBirthTick(0);
  const t = window.__hv.tick();
  // Next multiple of 60, minus 1: the next tick lands on it.
  const next = Math.ceil((t + 1) / 60) * 60;
  window.__hv.setTick(next - 1);
  window.__hv.setTimeScale(1);
  // Wait for onTick to fire npcReproduce (up to ~4s).
  for (let i = 0; i < 40; i++) {
    await sleep2(100);
    if (window.__hv.kids().length >= 3) break;
  }
  window.__hv.setTimeScale(0);
  const kids = window.__hv.kids();
  return { count: kids.length, baby: kids[2] ? { name: kids[2].name, gender: kids[2].gender, stage: window.__hv.kidStageAt(2) } : null };
});
console.log('birth:', JSON.stringify(birth));
if (birth.count !== 3) fails.push('an adult son + daughter should have a baby, kids stayed at ' + birth.count);
if (birth.baby && birth.baby.stage !== 'Child') fails.push('the new baby should be a Child, got ' + birth.baby.stage);

// Cooldown: a second birth right away is blocked.
const cooldown = await page.evaluate(() => {
  window.__hv.npcReproduce();
  return window.__hv.kids().length;
});
if (cooldown !== 3) fails.push('a second birth right away should be blocked by the cooldown, kids went to ' + cooldown);

// (4) Tool-making: Eve with 5 carried wood and no tool makes an
// axe on her own.
const tool = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  // Make sure she has no tool and a chest exists so carried wood
  // is hers to keep (without a chest it goes straight to you).
  window.__hv.giveItem('chest', 1);
  window.__hv.equipHand('left', 'chest');
  const chestOk = window.__hv.placeItemAt('chest', 35, 32);
  const chestThere = window.__hv.isPlacedChest(35, 32);
  window.__hv.setNpcCarried('eve', 'wood', 5);
  const before = { tool: window.__hv.eveTool(), wood: (window.__hv.eveCarried().find((s) => s.id === 'wood') || { count: 0 }).count };
  window.__hv.setTimeScale(1);
  for (let i = 0; i < 20; i++) {
    await sleep2(100);
    if (window.__hv.eveTool() === 'woodAxe') break;
  }
  window.__hv.setTimeScale(0);
  const after = { tool: window.__hv.eveTool(), wood: (window.__hv.eveCarried().find((s) => s.id === 'wood') || { count: 0 }).count };
  return { before, after, chestOk, chestThere };
});
console.log('tool:', JSON.stringify(tool));
if (!tool.chestOk || !tool.chestThere) fails.push('the chest for the tool test should place at (35,32)');
if (tool.before.tool) fails.push('Eve should start this test with no tool, got ' + tool.before.tool);
if (tool.after.tool !== 'woodAxe') fails.push('Eve with 5 carried wood should make a wood axe, got ' + tool.after.tool);
if (tool.after.wood !== 0) fails.push('making the axe should use up the 5 wood, ' + tool.after.wood + ' left');

// (6) Autonomous gathering + staying near home: Eve idle, needs
// full, no assignment. Watch her for up to 60s: she should start
// an autonomous gather on her own, and never stray far. What she
// gathers goes into her carried load and then into the chest, so
// "gathered" is tracked by chest contents + her carried load, not
// just her carried load — she stores it quickly.
const roam = await page.evaluate(async () => {
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  window.__hv.setEveNeeds(100, 100, 100);
  window.__hv.stopWork('eve');
  const c = window.__hv.familyCenter();
  const totalStored = () => window.__hv.placedChests().reduce((n, ch) => n + ch.items.reduce((m, s) => m + s.count, 0), 0);
  const totalCarried = () => window.__hv.eveCarried().reduce((n, s) => n + s.count, 0);
  // Without a chest, what she gathers goes straight to you, so
  // your own wood/stone/berry count counts as gathered too.
  const totalYours = () => window.__hv.countOf('wood') + window.__hv.countOf('stone') + window.__hv.countOf('berry');
  const startStored = totalStored();
  const startCarried = totalCarried();
  const startYours = totalYours();
  let sawAuto = false;
  let maxDist = 0;
  let gathered = false;
  window.__hv.setTimeScale(1);
  for (let i = 0; i < 600; i++) {
    await sleep2(100);
    if (window.__hv.eveAutoWork()) sawAuto = true;
    const e = window.__hv.eve();
    const d = Math.max(Math.abs(e.tile.x - c.x), Math.abs(e.tile.y - c.y));
    if (d > maxDist) maxDist = d;
    if (totalStored() > startStored || totalCarried() > startCarried || totalYours() > startYours) gathered = true;
    if (sawAuto && gathered) break;
  }
  window.__hv.setTimeScale(0);
  return { sawAuto, maxDist, gathered };
});
console.log('roam:', JSON.stringify(roam));
if (!roam.sawAuto) fails.push('an idle Eve should start an autonomous gather on her own within 60s');
if (roam.maxDist > 15) fails.push('Eve should stay near home (max ~15 tiles), she got ' + roam.maxDist + ' away');
if (!roam.gathered) fails.push('Eve should have gathered something while out on her own');

await page.evaluate(() => window.__hv.setTimeScale(1));
await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv70-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
