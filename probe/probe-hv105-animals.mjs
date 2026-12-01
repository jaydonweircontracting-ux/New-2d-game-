// hv105: animals — spawn, hunt, flee, loot, NPC reactions.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
function tileScreen(page, tx, ty) {
  return page.evaluate(([tx, ty]) => {
    const c = document.getElementById('game');
    const r = c.getBoundingClientRect();
    const z = window.__hv.zoom();
    const p = window.__hv.pixel();
    const visW = r.width / z, visH = r.height / z;
    const camX = p.x - visW / 2, camY = p.y - visH / 2;
    const wx = (tx + 0.5) * 32, wy = (ty + 0.5) * 32;
    return { x: r.left + (wx - camX) * z, y: r.top + (wy - camY) * z };
  }, [tx, ty]);
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(600);
  // 1. Starting animals spawned (all kinds present, correct HP).
  const start = await page.evaluate(() => window.__hv.animals());
  console.log('starting animals:', JSON.stringify(start.map((a) => `${a.kind}(${a.hp})`).join(', ')));
  check('animals spawn at game start (8+ animals, several kinds)', start.length >= 8 && new Set(start.map((a) => a.kind)).size >= 5, { n: start.length, kinds: [...new Set(start.map((a) => a.kind))] });
  const chicken0 = start.find((a) => a.kind === 'chicken');
  check('a chicken has 3 HP', chicken0?.hp === 3, chicken0);
  const wolf0 = start.find((a) => a.kind === 'wolf');
  check('a wolf has 20 HP', wolf0?.hp === 20, wolf0);
  // 2. Hunt a chicken by TAPPING it: teleport next to it, then
  // re-read its tile and tap it immediately (it flees, so the
  // tap has to land on where it IS, not where it was).
  const chicken = await page.evaluate(() => window.__hv.animals().find((a) => a.kind === 'chicken'));
  await page.evaluate((c) => { window.__hv.teleport(c.x + 1, c.y); window.__hv.unequipHand('left'); window.__hv.unequipHand('right'); }, chicken);
  await sleep(150);
  let cNow = await page.evaluate(() => window.__hv.animals().find((a) => a.kind === 'chicken'));
  let pt = await tileScreen(page, cNow.x, cNow.y);
  await page.touchscreen.tap(pt.x, pt.y);
  await sleep(300);
  let afterHit = await page.evaluate(() => window.__hv.animals().find((a) => a.kind === 'chicken'));
  check('tapping a chicken hits it (3 HP -> 1 HP)', afterHit?.hp === 1, afterHit);
  cNow = await page.evaluate(() => window.__hv.animals().find((a) => a.kind === 'chicken'));
  if (cNow) {
    // Chase it: teleport next to where it is now, then tap it
    // at once (it flees, so the tap has to be quick).
    await page.evaluate((c) => window.__hv.teleport(c.x + 1, c.y), cNow);
    await sleep(120);
    cNow = await page.evaluate(() => window.__hv.animals().find((a) => a.kind === 'chicken'));
    pt = await tileScreen(page, cNow.x, cNow.y);
    await page.touchscreen.tap(pt.x, pt.y);
    await sleep(400);
  }
  const afterKill = await page.evaluate(() => ({ chickens: window.__hv.animals().filter((a) => a.kind === 'chicken'), piles: window.__hv.groundItems() }));
  check('a second tap kills it and drops loot (raw chicken + feather)', afterKill.piles.some((g) => g.id === 'rawChicken') && afterKill.piles.some((g) => g.id === 'feather'), afterKill);
  // 3. A passive animal flees when the player gets close.
  const frog = await page.evaluate(() => window.__hv.spawnAnimal('frog', 40, 40));
  await page.evaluate(() => window.__hv.teleport(40, 40));
  await sleep(1500);
  const frogAfter = await page.evaluate((id) => window.__hv.animals().find((a) => a.id === id), frog.id);
  const frogDist = Math.max(Math.abs(frogAfter.x - 40), Math.abs(frogAfter.y - 40));
  check('a frog flees when the player stands on it (it moved away)', frogDist >= 1 && frogAfter.state === 'flee', { before: { x: 40, y: 40 }, after: frogAfter });
  // 4. A wolf chases the player and attacks. Find dry land near
  // home first (the wild has rivers — a wolf cannot reach a
  // player standing in water), then spawn the wolf 2 tiles away
  // so the player is the nearest person.
  const dry = await page.evaluate(() => {
    for (let r = 4; r <= 20; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          const x = 32 + dx, y = 32 + dy;
          if (window.__hv.isWater(x, y) || window.__hv.isTree(x, y) || window.__hv.isBoulder(x, y)) continue;
          if (window.__hv.isWater(x, y + 2) || window.__hv.isTree(x, y + 2)) continue;
          return { x, y };
        }
      }
    }
    return { x: 32, y: 32 };
  });
  await page.evaluate((d) => window.__hv.teleport(d.x, d.y), dry);
  await sleep(300);
  const hpBefore = await page.evaluate(() => window.__hv.hp());
  const wolf = await page.evaluate((d) => window.__hv.spawnAnimal('wolf', d.x, d.y + 2), dry);
  await sleep(3000);
  const wolfAfter = await page.evaluate((id) => window.__hv.animals().find((a) => a.id === id), wolf.id);
  const hpAfter = await page.evaluate(() => window.__hv.hp());
  const wolfDist = wolfAfter ? Math.max(Math.abs(wolfAfter.x - dry.x), Math.abs(wolfAfter.y - dry.y)) : 99;
  console.log('wolf chase:', JSON.stringify({ wolf: wolfAfter, hpBefore, hpAfter, dist: wolfDist, dry }));
  check('a wolf chases the player (it closed to within 1 tile)', wolfAfter && wolfDist <= 1, { wolf: wolfAfter, dist: wolfDist });
  check('the wolf attacked but the player survives (HP dropped, still above 25)', hpAfter < hpBefore && hpAfter >= 25, { hpBefore, hpAfter });
  // 5. Eve flees a wolf (she moves away from it).
  const eveBefore = await page.evaluate(() => window.__hv.eve());
  await page.evaluate((t) => window.__hv.spawnAnimal('wolf', t.x + 1, t.y), eveBefore.tile);
  await sleep(1800);
  const eveAfter = await page.evaluate(() => window.__hv.eve());
  const eveMoved = Math.max(Math.abs(eveAfter.tile.x - eveBefore.tile.x), Math.abs(eveAfter.tile.y - eveBefore.tile.y));
  console.log('eve flee:', JSON.stringify({ before: eveBefore.tile, after: eveAfter.tile }));
  check('Eve flees a wolf next to her (she moved away)', eveMoved >= 1, { before: eveBefore.tile, after: eveAfter.tile });
  // 6. A hungry Eve hunts a chicken (she moves toward it and it
  // takes damage, or she eats it and her hunger rises). Clear
  // the wolves first — a wolf nearby makes her flee, not hunt.
  await page.evaluate(() => { window.__hv.removeAnimalsOfKind('wolf'); window.__hv.removeAnimalsOfKind('slime'); window.__hv.removeAnimalsOfKind('bat'); });
  await sleep(300);
  const evePos = await page.evaluate(() => window.__hv.eve());
  const prey = await page.evaluate((t) => window.__hv.spawnAnimal('chicken', t.x + 1, t.y), evePos.tile);
  await page.evaluate(() => { window.__hv.setEveHunger(10); });
  await sleep(3500);
  const preyAfter = await page.evaluate((id) => window.__hv.animals().find((a) => a.id === id), prey.id);
  const eveHunger = await page.evaluate(() => window.__hv.eveNeeds().hunger);
  console.log('eve hunt:', JSON.stringify({ prey: preyAfter, eveHunger }));
  check('a hungry Eve hunts a chicken (it took damage or died, her hunger rose)', (preyAfter === undefined || preyAfter.hp < 3) || eveHunger > 10, { prey: preyAfter, eveHunger });
  // 7. Loot works in the inventory: raw chicken is food (eatable).
  const raw = await page.evaluate(() => ({ count: window.__hv.countOf('rawChicken'), hunger: window.__hv.hunger() }));
  await page.evaluate(() => { window.__hv.giveItem('rawChicken', 1); window.__hv.setHunger(50); });
  await sleep(200);
  const ate = await page.evaluate(() => { window.__hv.eatItem('rawChicken'); return { count: window.__hv.countOf('rawChicken'), hunger: window.__hv.hunger() }; });
  check('raw chicken is food: eating it raises hunger and consumes it', ate.hunger > 50 && ate.count === raw.count, { before: raw, after: ate });
  // 8. Save/load keeps the animals.
  await page.evaluate(() => window.__hv.save());
  await sleep(300);
  const beforeReload = await page.evaluate(() => window.__hv.animals().length);
  await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('start-continue') && !document.getElementById('start-continue').disabled, { timeout: 15000 });
  await page.click('#start-continue');
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(600);
  const afterReload = await page.evaluate(() => window.__hv.animals().length);
  check('animals survive save/load', afterReload === beforeReload && afterReload > 0, { before: beforeReload, after: afterReload });
  await page.screenshot({ path: 'probe/hv105-animals.png' });
  console.log('screenshot: probe/hv105-animals.png');
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv105 PASS' : `hv105 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
