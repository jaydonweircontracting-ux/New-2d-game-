// Hollowvale v46 probe — 390x844, ?testmode=1 (seed 0).
// Eve and your child have hunger, thirst and energy (tiredness).
// Proves: (1) Eve starts at hunger/thirst/energy 100; (2) when
// thirsty she walks to water and drinks (thirst rises 20); (3)
// when hungry she walks to a bush and eats a berry (hunger rises
// 15); (4) when tired she stops and rests until her energy
// recovers; (5) her dialogue shows hunger/thirst/energy bars and
// a needs status; (6) giving her a berry (from the bag) feeds her
// +15 hunger; (7) your child has the same needs and rests when
// tired; (8) 0 errors.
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

// (1) Eve starts full.
let n = await page.evaluate(() => window.__hv.eveNeeds());
console.log('eve needs at start:', JSON.stringify(n));
if (n.hunger !== 100 || n.thirst !== 100 || n.energy !== 100) fails.push(`Eve should start at 100/100/100, got ${n.hunger}/${n.thirst}/${n.energy}`);

// (2) Thirsty: she walks to water and drinks (thirst +20).
await page.evaluate(() => window.__hv.setEveNeeds(100, 10, 100));
let drank = false;
for (let i = 0; i < 180; i++) { // up to ~90s
  n = await page.evaluate(() => window.__hv.eveNeeds());
  if (n.thirst >= 30) { drank = true; break; }
  await sleep(500);
}
console.log('after thirst test:', JSON.stringify(n));
if (!drank) fails.push(`Eve did not drink: thirst still ${n.thirst} after ~90s (seekKind ${n.seekKind})`);
else if (n.seekKind !== null) fails.push(`after drinking Eve should resume wandering, seekKind is ${n.seekKind}`);

// (3) Hungry: she walks to a bush and eats a berry (hunger +15).
await page.evaluate(() => window.__hv.setEveNeeds(10, 100, 100));
let ate = false;
for (let i = 0; i < 60; i++) {
  n = await page.evaluate(() => window.__hv.eveNeeds());
  if (n.hunger >= 25) { ate = true; break; }
  await sleep(500);
}
console.log('after hunger test:', JSON.stringify(n));
if (!ate) fails.push(`Eve did not eat: hunger still ${n.hunger} after ~30s (seekKind ${n.seekKind})`);

// (4) Tired: she stops and rests until her energy recovers.
await page.evaluate(() => window.__hv.setEveNeeds(100, 100, 5));
let rested = false;
let restTile = null;
for (let i = 0; i < 60; i++) {
  n = await page.evaluate(() => window.__hv.eveNeeds());
  const t = await page.evaluate(() => window.__hv.eve().tile);
  if (i === 0) restTile = t;
  if (n.energy >= 50 && n.seekKind === null) { rested = true; break; }
  await sleep(500);
}
console.log('after rest test:', JSON.stringify(n));
if (!rested) fails.push(`Eve did not rest back to 50 energy: ${JSON.stringify(n)} after ~30s`);

// (5) Her dialogue shows the needs bars and a status line.
await page.evaluate(() => window.__hv.setEveNeeds(60, 70, 80));
await page.evaluate(() => {
  const e = window.__hv.eve();
  window.__hv.teleport(e.tile.x, e.tile.y - 1);
});
await sleep(700);
await page.evaluate(() => window.__hv.talkToEve());
await sleep(300);
const bars = await page.evaluate(() => ({
  hunger: document.getElementById('eve-hunger-fill')?.style.width,
  thirst: document.getElementById('eve-thirst-fill')?.style.width,
  energy: document.getElementById('eve-energy-fill')?.style.width,
  text: document.getElementById('eve-needs-text')?.textContent,
  berryHidden: document.getElementById('eve-berry')?.hidden,
}));
console.log('eve dialogue needs:', JSON.stringify(bars));
if (bars.hunger !== '60%') fails.push(`Eve hunger bar should read 60%, got ${bars.hunger}`);
if (bars.thirst !== '70%') fails.push(`Eve thirst bar should read 70%, got ${bars.thirst}`);
// Energy recovers while she stands still, so it may have ticked up
// a point between setting it and reading the bar.
if (!bars.energy || !(bars.energy === '80%' || bars.energy === '81%')) fails.push(`Eve energy bar should read 80-81%, got ${bars.energy}`);
if (!bars.text || !bars.text.length) fails.push('Eve needs status line is empty');
await page.click('#eve-close');
await sleep(300);

// (6) Giving her a berry feeds her +15 hunger.
await page.evaluate(() => window.__hv.setEveNeeds(40, 100, 100));
// Gather a berry: find a bush near the player and gather from it.
const got = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 6; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isBush(x, y)) { window.__hv.teleport(x, y - 1); return { x, y }; }
    }
  }
  return null;
});
if (!got) fails.push('could not find a bush near the player to gather a berry');
else {
  await sleep(700);
  const gathered = await page.evaluate((b) => window.__hv.gatherBerry(b.x, b.y), got);
  console.log('gathered berry:', gathered, 'berries now:', await page.evaluate(() => window.__hv.countOf('berry')));
  if (!gathered) fails.push('gatherBerry failed');
  else {
    await page.evaluate(() => {
      const e = window.__hv.eve();
      window.__hv.teleport(e.tile.x, e.tile.y - 1);
    });
    await sleep(700);
    await page.evaluate(() => window.__hv.talkToEve());
    await sleep(300);
    const berryVisible = await page.evaluate(() => !document.getElementById('eve-berry')?.hidden);
    if (!berryVisible) fails.push('Give a berry button should show when you carry a berry');
    const fed = await page.evaluate(() => window.__hv.giveBerryToEve());
    const after = await page.evaluate(() => window.__hv.eveNeeds());
    console.log('gave berry:', fed, 'eve hunger now:', after.hunger, 'berries left:', await page.evaluate(() => window.__hv.countOf('berry')));
    if (!fed) fails.push('giveBerryToEve returned false');
    else if (after.hunger !== 55 && after.hunger !== 54) fails.push(`Eve hunger should be 55 after a berry (40+15), got ${after.hunger}`);
    await page.click('#eve-close');
    await sleep(300);
  }
}

// (7) Your child has the same needs. Build one (chop 5 trees,
// craft a bed, place it, favor 10, spend the night), then check
// the kid rests when tired and shows needs bars.
const findTree = async () => page.evaluate(() => {
  const p = window.__hv.tile();
  for (let d = 1; d <= 20; d++) {
    for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
      if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
      if (window.__hv.isTree(x, y)) return { x, y };
    }
  }
  return null;
});
for (let t = 0; t < 5; t++) {
  const tree = await findTree();
  if (!tree) { fails.push('could not find a tree to chop for the bed'); break; }
  await page.evaluate((tr) => window.__hv.teleport(tr.x, tr.y - 1), tree);
  await sleep(700);
  for (let h = 0; h < 3; h++) { await page.evaluate((tr) => window.__hv.chopAt(tr.x, tr.y), tree); await sleep(100); }
}
const wood = await page.evaluate(() => window.__hv.countOf('wood'));
console.log('wood for bed:', wood);
if (wood >= 5) {
  await page.evaluate(() => window.__hv.craft('bed'));
  await page.evaluate(() => window.__hv.equipHand('left', 'bed'));
  // Place the bed on a free tile near the player.
  const placed = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let d = 1; d <= 5; d++) {
      for (let y = p.y - d; y <= p.y + d; y++) for (let x = p.x - d; x <= p.x + d; x++) {
        if (Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) !== d) continue;
        if (window.__hv.canPlaceBedAt(x, y)) return window.__hv.placeBedAt(x, y);
      }
    }
    return false;
  });
  console.log('bed placed:', placed);
  if (placed) {
    await page.evaluate(() => window.__hv.setEveNeeds(100, 100, 100));
    // Favor 10: talk to Eve 5 times (favor 5 -> 10) — stand by her first.
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        const e = window.__hv.eve();
        window.__hv.teleport(e.tile.x, e.tile.y - 1);
      });
      await sleep(700);
      await page.evaluate(() => window.__hv.talkToEve());
      await sleep(200);
      await page.click('#eve-close');
      await sleep(200);
    }
    const favor = await page.evaluate(() => window.__hv.eve().favor);
    console.log('eve favor:', favor);
    if (favor >= 10) {
      await page.evaluate(() => window.__hv.spendNightWithEve());
      await sleep(500);
      const kid = await page.evaluate(() => window.__hv.kid());
      console.log('kid born:', kid ? kid.name : null);
      if (!kid) fails.push('no kid was born');
      else {
        let kn = await page.evaluate(() => window.__hv.kidNeeds());
        console.log('kid needs at birth:', JSON.stringify(kn));
        // (Thirst drains every 10 ticks, so it may have ticked down
        // a point between birth and reading.)
        if (kn.hunger < 99 || kn.thirst < 99 || kn.energy < 99) fails.push(`kid should start near 100/100/100, got ${JSON.stringify(kn)}`);
        // Tired kid rests.
        await page.evaluate(() => window.__hv.setKidNeeds(100, 100, 5));
        let kidRested = false;
        for (let i = 0; i < 60; i++) {
          kn = await page.evaluate(() => window.__hv.kidNeeds());
          if (kn.energy >= 50 && kn.seekKind === null) { kidRested = true; break; }
          await sleep(500);
        }
        console.log('kid after rest test:', JSON.stringify(kn));
        if (!kidRested) fails.push(`kid did not rest back to 50 energy: ${JSON.stringify(kn)}`);
        // Kid dialogue shows needs bars.
        await page.evaluate(() => {
          const k = window.__hv.kid();
          if (k) window.__hv.teleport(k.tile.x, k.tile.y - 1);
        });
        await sleep(700);
        await page.evaluate(() => window.__hv.talkToKid());
        await sleep(300);
        const kbars = await page.evaluate(() => ({
          hunger: document.getElementById('kid-hunger-fill')?.style.width,
          text: document.getElementById('kid-needs-text')?.textContent,
        }));
        console.log('kid dialogue needs:', JSON.stringify(kbars));
        if (!kbars.hunger) fails.push('kid hunger bar is missing');
        if (!kbars.text || !kbars.text.length) fails.push('kid needs status line is empty');
        await page.click('#kid-close');
      }
    } else fails.push(`eve favor only ${favor}, need 10 for the night`);
  } else fails.push('could not place a bed for the kid test');
} else fails.push(`only ${wood} wood, need 5 for the bed`);

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv41-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
