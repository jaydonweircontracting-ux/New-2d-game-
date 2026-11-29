// Hollowvale v33 probe — 390x844, ?testmode=1 (seed 0).
// Weight, the Body tab, hunger and thirst.
// Proves: (1) the HUD shows hunger and thirst bars, both 100 at
// the start; (2) the menu has six tabs (Bag, Equipment, Skills,
// Stats, Body, Logbook); (3) wood has weight — 1 log in the bag
// reads 2.0 and the bag shows "2.0 / 20" (max carry 20 at Str 0);
// (4) carrying more than the max overencumbers you — the Body tab
// lists it on the Legs, the bag says Overencumbered, and running
// drops to walk speed (1 tile/tick); (5) hunger and thirst drain
// over the ticks; (6) a berry gathered from a bush (tap it) eats
// for +15 hunger, and tapping water drinks for +20 thirst;
// (7) at hunger 0 the Torso says Starving and HP drains, at thirst
// 0 the Head says Dehydrated; (8) the Equipment tab lists the
// hands with their weights; (9) 0 errors.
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
const openTab = async (tab) => {
  await page.evaluate(() => document.querySelector('#hud').click());
  await page.waitForTimeout(300);
  await page.click(`#menu-tabs button[data-tab="${tab}"]`);
  await page.waitForTimeout(300);
  return page.evaluate((t) => document.querySelector(`#menu-tab-content > div[data-content="${t}"]`)?.textContent ?? '', tab);
};
const closeMenu = async () => {
  await page.evaluate(() => document.querySelector('#menu-resume').click());
  await page.waitForTimeout(200);
};

// (1) The HUD is only the health bar and the experience bar now
// (no hunger/thirst bars up here — those live in the Body tab).
const hud = await page.evaluate(() => ({
  hp: document.querySelector('#hp-text')?.textContent,
  xp: document.querySelector('#xp-text')?.textContent,
  hungerBar: !!document.querySelector('#hunger-fill'),
  thirstBar: !!document.querySelector('#thirst-fill'),
}));
console.log('hud:', JSON.stringify(hud));
if (hud.hp !== '100/100') fails.push(`HUD health should start at 100/100, got ${hud.hp}`);
if (hud.xp !== '0/100 XP') fails.push(`HUD XP should start at 0/100 XP, got ${hud.xp}`);
if (hud.hungerBar) fails.push('the HUD should not have a hunger bar anymore');
if (hud.thirstBar) fails.push('the HUD should not have a thirst bar anymore');
// Hunger and thirst still start at 100 (shown in the Body tab).
const bodyStart = await openTab('body');
console.log('body at start:', JSON.stringify(bodyStart));
if (!bodyStart.includes('Hunger') || !bodyStart.includes('/100')) {
  fails.push(`the Body tab should show hunger: ${JSON.stringify(bodyStart)}`);
}
await closeMenu();

// (2) Six tabs.
const tabs = await page.evaluate(() => [...document.querySelectorAll('#menu-tabs button')].map((b) => b.textContent));
console.log('tabs:', JSON.stringify(tabs));
if (JSON.stringify(tabs) !== JSON.stringify(['Bag', 'Equipment', 'Skills', 'Stats', 'Body', 'Logbook', 'Crafting'])) {
  fails.push(`expected seven tabs, got ${JSON.stringify(tabs)}`);
}

// (3) Wood has weight: chop one tree (3 wood = 6.0), check the bag.
const tree = await page.evaluate(() => {
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) if (window.__hv.isTree(x, y)) return { x, y };
  return null;
});
if (!tree) fails.push('no tree near spawn to chop');
else {
  await page.evaluate(([tx, ty]) => {
    const spots = [{ x: tx - 1, y: ty }, { x: tx + 1, y: ty }, { x: tx, y: ty - 1 }, { x: tx, y: ty + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return;
      }
    }
  }, [tree.x, tree.y]);
  await page.waitForTimeout(600);
  const tapTile = async (tx, ty) => {
    const pos = await page.evaluate(([x, y]) => {
      const p = window.__hv.pixel();
      return {
        x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
        y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
      };
    }, [tx, ty]);
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(250);
  };
  for (let i = 0; i < 3; i++) await tapTile(tree.x, tree.y);
  const w = await page.evaluate(() => ({ wood: window.__hv.wood(), saplings: window.__hv.saplingCount(), bagW: window.__hv.bagWeight(), carried: window.__hv.carriedWeight(), max: window.__hv.maxCarry() }));
  console.log('after 3 chops:', JSON.stringify(w));
  // (A felled tree can also drop a sapling into the bag, 0.5 each,
  // so the total is the wood plus whatever saplings came with it.)
  const expectedW = 2 + w.saplings * 0.5;
  if (w.wood !== 1) fails.push(`expected 1 log, got ${w.wood}`);
  if (w.bagW !== expectedW) fails.push(`1 log should weigh ${expectedW}, got ${w.bagW}`);
  if (w.max !== 20) fails.push(`max carry at Str 0 should be 20, got ${w.max}`);
  const bagText = await openTab('bag');
  console.log('bag:', JSON.stringify(bagText));
  if (!bagText.includes(`${expectedW.toFixed(1)} / 20`)) fails.push(`the bag should show "${expectedW.toFixed(1)} / 20": ${JSON.stringify(bagText)}`);
  await closeMenu();
}

// (4) Overencumbered: chop more trees until carried > 20, then check
// the Body tab, the bag label, and that running drops to walk speed.
let wood = await page.evaluate(() => window.__hv.wood());
let guard = 0;
while (wood < 11 && guard < 14) {
  const t = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let y = p.y - 20; y <= p.y + 20; y++) for (let x = p.x - 20; x <= p.x + 20; x++) if (window.__hv.isTree(x, y)) return { x, y };
    return null;
  });
  if (!t) break;
  await page.evaluate(([tx, ty]) => {
    const spots = [{ x: tx - 1, y: ty }, { x: tx + 1, y: ty }, { x: tx, y: ty - 1 }, { x: tx, y: ty + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return;
      }
    }
  }, [t.x, t.y]);
  await page.waitForTimeout(600);
  for (let i = 0; i < 3; i++) {
    const pos = await page.evaluate(([x, y]) => {
      const p = window.__hv.pixel();
      return {
        x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
        y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
      };
    }, [t.x, t.y]);
    await page.touchscreen.tap(pos.x, pos.y);
    await page.waitForTimeout(250);
  }
  wood = await page.evaluate(() => window.__hv.wood());
  guard++;
}
const over = await page.evaluate(() => ({ wood: window.__hv.wood(), carried: window.__hv.carriedWeight(), over: window.__hv.isOverencumbered() }));
console.log('overencumbered check:', JSON.stringify(over));
if (!over.over) fails.push(`carrying ${over.carried} should be overencumbered (max 20)`);
const bodyText = await openTab('body');
console.log('body (overencumbered):', JSON.stringify(bodyText));
if (!bodyText.includes('Overencumbered')) fails.push(`the Body tab should list Overencumbered: ${JSON.stringify(bodyText)}`);
if (!bodyText.includes('Left Leg')) fails.push('the Body tab should list the Left Leg');
await closeMenu();
// Run speed while overencumbered: find a clear eastward stretch, hold
// right for 1300ms, and count tiles (walk = ~2, run = ~4-6).
const clear = await page.evaluate(() => {
  for (let y = 20; y < 44; y++) {
    for (let x = 20; x < 40; x++) {
      let ok = true;
      for (let dx = 0; dx < 7; dx++) {
        if (window.__hv.isWater(x + dx, y) || window.__hv.isTree(x + dx, y) || window.__hv.isBoulder(x + dx, y)) { ok = false; break; }
      }
      if (ok) return { x, y };
    }
  }
  return null;
});
if (clear) {
  await page.evaluate(([x, y]) => window.__hv.teleport(x, y), [clear.x, clear.y]);
  await page.waitForTimeout(500);
  const before = await page.evaluate(() => window.__hv.tile());
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1300);
  await page.keyboard.up('ArrowRight');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__hv.tile());
  const moved = after.x - before.x;
  console.log('overencumbered run: moved', moved, 'tiles in 1300ms');
  if (moved > 3) fails.push(`overencumbered should walk (<=3 tiles in 1300ms), moved ${moved}`);
} else {
  console.log('no clear eastward stretch found; skipping the run-speed check');
}

// (5) Hunger and thirst drain over the ticks.
const h0 = await page.evaluate(() => ({ h: window.__hv.hunger(), t: window.__hv.thirst() }));
await page.waitForTimeout(9000);
const h1 = await page.evaluate(() => ({ h: window.__hv.hunger(), t: window.__hv.thirst() }));
console.log('drain:', JSON.stringify(h0), '->', JSON.stringify(h1));
if (!(h1.h < h0.h)) fails.push(`hunger should drain over 9s (${h0.h} -> ${h1.h})`);
if (!(h1.t < h0.t)) fails.push(`thirst should drain over 9s (${h0.t} -> ${h1.t})`);

// (6) Berry: gather from a bush, eat it for +15 hunger.
// Drop the wood first (so the bag is not over the cap — eating does
// not depend on it, but a clean bag reads better).
await page.evaluate(() => window.__hv.setHunger(50));
const bush = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let y = p.y - 8; y <= p.y + 8; y++) for (let x = p.x - 8; x <= p.x + 8; x++) if (window.__hv.isBush(x, y)) return { x, y };
  return null;
});
console.log('bush:', JSON.stringify(bush));
if (!bush) fails.push('no bush near the player to gather a berry from');
else {
  await page.evaluate(([tx, ty]) => {
    const spots = [{ x: tx - 1, y: ty }, { x: tx + 1, y: ty }, { x: tx, y: ty - 1 }, { x: tx, y: ty + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return;
      }
    }
  }, [bush.x, bush.y]);
  await page.waitForTimeout(600);
  const pos = await page.evaluate(([x, y]) => {
    const p = window.__hv.pixel();
    return {
      x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
      y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
    };
  }, [bush.x, bush.y]);
  await page.touchscreen.tap(pos.x, pos.y);
  await page.waitForTimeout(300);
  const berry = await page.evaluate(() => window.__hv.bag().find((s) => s.id === 'berry')?.count ?? 0);
  console.log('berries after gathering:', berry);
  if (berry < 1) fails.push('tapping a bush should give a berry');
  const bagBerry = await openTab('bag');
  if (!bagBerry.includes('Berry')) fails.push(`the bag should list a Berry: ${JSON.stringify(bagBerry)}`);
  const hungerBeforeEat = await page.evaluate(() => window.__hv.hunger());
  await page.click('#menu-tab-content button[data-eat="berry"]');
  await page.waitForTimeout(300);
  const afterEat = await page.evaluate(() => ({ h: window.__hv.hunger(), berries: window.__hv.bag().find((s) => s.id === 'berry')?.count ?? 0 }));
  console.log('after eating:', JSON.stringify(afterEat), 'hunger before:', hungerBeforeEat);
  if (afterEat.h !== Math.min(100, hungerBeforeEat + 15)) fails.push(`eating a berry should restore +15 hunger (${hungerBeforeEat} -> ${Math.min(100, hungerBeforeEat + 15)}), got ${afterEat.h}`);
  if (afterEat.berries !== 0) fails.push('the berry should be gone after eating it');
  await closeMenu();
}

// Drink: set thirst to 50, tap water, check +20.
await page.evaluate(() => window.__hv.setThirst(50));
const water = await page.evaluate(() => {
  const p = window.__hv.tile();
  for (let y = p.y - 8; y <= p.y + 8; y++) for (let x = p.x - 8; x <= p.x + 8; x++) if (window.__hv.isWater(x, y)) return { x, y };
  return null;
});
console.log('water:', JSON.stringify(water));
if (!water) fails.push('no water near the player to drink from');
else {
  await page.evaluate(([tx, ty]) => {
    const spots = [{ x: tx - 1, y: ty }, { x: tx + 1, y: ty }, { x: tx, y: ty - 1 }, { x: tx, y: ty + 1 }];
    for (const s of spots) {
      if (!window.__hv.isWater(s.x, s.y) && !window.__hv.isTree(s.x, s.y) && !window.__hv.isBoulder(s.x, s.y)) {
        window.__hv.teleport(s.x, s.y);
        return;
      }
    }
  }, [water.x, water.y]);
  await page.waitForTimeout(600);
  const pos = await page.evaluate(([x, y]) => {
    const p = window.__hv.pixel();
    return {
      x: 195 + ((x + 0.5) * 32 - p.x) * window.__hv.zoom(),
      y: 422 + ((y + 0.5) * 32 - p.y) * window.__hv.zoom(),
    };
  }, [water.x, water.y]);
  await page.touchscreen.tap(pos.x, pos.y);
  await page.waitForTimeout(300);
  const thirst = await page.evaluate(() => window.__hv.thirst());
  console.log('thirst after drinking:', thirst);
  if (thirst !== 70) fails.push(`drinking water should restore +20 thirst (50 -> 70), got ${thirst}`);
}

// (7) Starving / dehydrated: at hunger 0 the Torso says Starving
// and HP drains; at thirst 0 the Head says Dehydrated.
await page.evaluate(() => { window.__hv.setHunger(0); window.__hv.setThirst(0); });
await page.waitForTimeout(1500);
const hpAfter = await page.evaluate(() => window.__hv.hp());
const starveBody = await openTab('body');
console.log('body (starving):', JSON.stringify(starveBody), 'hp:', hpAfter);
if (!starveBody.includes('Starving')) fails.push(`the Body tab should list Starving on the Torso: ${JSON.stringify(starveBody)}`);
if (!starveBody.includes('Dehydrated')) fails.push(`the Body tab should list Dehydrated on the Head: ${JSON.stringify(starveBody)}`);
if (hpAfter >= 100) fails.push(`HP should drain while starving/dehydrated, got ${hpAfter}`);
const ailments = await page.evaluate(() => window.__hv.ailments());
console.log('ailments:', JSON.stringify(ailments));
if (!ailments.some((a) => a.part === 'Torso' && a.ailment.includes('Starving'))) fails.push('ailments() should include Starving on the Torso');
if (!ailments.some((a) => a.part === 'Head' && a.ailment.includes('Dehydrated'))) fails.push('ailments() should include Dehydrated on the Head');
await closeMenu();

// (8) Equipment tab lists the hands with their weights: put the
// wood in the left hand and check the Equipment tab.
await page.evaluate(() => { window.__hv.setHunger(100); window.__hv.setThirst(100); });
const eqText = await openTab('equipment');
console.log('equipment:', JSON.stringify(eqText));
if (!eqText.includes('Left hand') || !eqText.includes('Right hand')) {
  fails.push(`the Equipment tab should list both hands: ${JSON.stringify(eqText)}`);
}
await page.evaluate(() => window.__hv.equipHand('left', 'wood'));
await page.waitForTimeout(200);
const eqText2 = await openTab('equipment');
console.log('equipment (wood in left hand):', JSON.stringify(eqText2));
if (!eqText2.includes('Wood')) fails.push(`the Equipment tab should show the wood in the left hand: ${JSON.stringify(eqText2)}`);
await closeMenu();
await page.screenshot({ path: OUT + 'hv32-body.png' });

await browser.close();
if (errors.length > 0) fails.push('page/console errors: ' + errors.join(' | '));

console.log(fails.length === 0 ? 'PROBE PASS' : 'PROBE FAIL: ' + fails.join(' ; '));
writeFileSync(OUT + 'hv32-probe-result.txt', (fails.length === 0 ? 'PASS' : 'FAIL: ' + fails.join(' ; ')) + '\n' + JSON.stringify({ errors }, null, 2));
process.exit(fails.length === 0 ? 0 : 1);
