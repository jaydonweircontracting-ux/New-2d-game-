// hv86 — v95 settlements: a grown grandchild couple splits off,
// founds a settlement (bed + table + cottage), wears a road on
// the way, and traders carry wood between home and the settlement.
// Proves: (1) checkSettlements sends a gen-2 couple on a founding
// journey; (2) on arrival a settlement exists, both partners live
// there, and a bed, a table and a cottage stand near its centre;
// (3) the road is worn (wear along the route); (4) a trade trip
// carries wood to the other place and the trader walks back.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, ok, got) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(got)}`);
  if (!ok) fails.push(`${name} — got ${JSON.stringify(got)}`);
};
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => fails.push(`page error: ${e.message}`));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Set up: a table, then a bed, then 4 grown kids — a gen-2 couple among them.
  await page.evaluate(() => {
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
    window.__hv.giveItem('wood', 3);
    window.__hv.craft('bed');
    outer2: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceBedAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'bed'); window.__hv.placeBedAt(me.x + dx, me.y + dy); break outer2; }
    }
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    for (let n = 0; n < 4; n++) { window.__hv.spendNightWithEve(); window.__hv.hideEveNightScene(); }
    const t = window.__hv.tick();
    for (let i = 0; i < 4; i++) window.__hv.setKidBornTick(i, t - 6000);
    window.__hv.setKidGender(0, 'male');
    window.__hv.setKidGender(1, 'female');
    window.__hv.setKidGender(2, 'male');
    window.__hv.setKidGender(3, 'female');
    // The first pair are grandchildren (gen 2); the others are gen 1.
    window.__hv.setKidGen(0, 2);
    window.__hv.setKidGen(1, 2);
    window.__hv.setKidGen(2, 1);
    window.__hv.setKidGen(3, 1);
    window.__hv.npcPairUp();
    window.__hv.npcPairUp();
  });
  await sleep(300);
  const setup = await page.evaluate(() => {
    const kids = window.__hv.kids();
    return kids.map((k, i) => ({ i, name: k.name, gender: k.gender, gen: window.__hv.kidGen(i), partner: k.partner, stage: window.__hv.kidStageAt(i) }));
  });
  console.log('setup:', JSON.stringify(setup));
  const couple = setup.find((k) => k.gen === 2 && k.partner);
  check('a gen-2 couple exists to split off', !!couple && setup.filter((k) => k.stage === 'Adult').length >= 4, setup);
  // (1) The split: a founding journey starts.
  const split = await page.evaluate(async () => {
    window.__hv.checkSettlements();
    await new Promise((r) => setTimeout(r, 500));
    const kids = window.__hv.kids();
    return kids.map((k, i) => ({ i, journey: window.__hv.kidJourney(i) }));
  });
  const founders = split.filter((s) => s.journey && s.journey.kind === 'found');
  check('a gen-2 couple sets out to found a settlement', founders.length === 2, split);
  // (2) Wait for the founding to complete (a 30-45 tile walk).
  let founded = null;
  for (let i = 0; i < 24; i++) {
    await sleep(5000);
    founded = await page.evaluate(() => {
      const ss = window.__hv.settlements();
      const kids = window.__hv.kids();
      return {
        settlements: ss,
        bothSettled: ss.length > 0 && kids.filter((k, idx) => window.__hv.kidSettlement(idx) === ss[0].id).length >= 2,
        beds: window.__hv.placedBeds(),
        tables: window.__hv.placedTables(),
        buildings: window.__hv.placedBuildings(),
      };
    });
    if (founded.settlements.length > 0 && founded.bothSettled) break;
  }
  const s = founded.settlements[0];
  const near = (arr, cx, cy, r) => arr.filter((b) => Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) <= r).length;
  check('the settlement is founded with both partners living there', !!s && founded.bothSettled, { settlements: founded.settlements, bothSettled: founded.bothSettled });
  check('a bed, a table and a cottage stand near the new settlement', !!s && near(founded.beds, s.x, s.y, 4) >= 1 && near(founded.tables, s.x, s.y, 4) >= 1 && near(founded.buildings, s.x, s.y, 12) >= 1, { s, beds: near(founded.beds, s.x, s.y, 4), tables: near(founded.tables, s.x, s.y, 4), buildings: near(founded.buildings, s.x, s.y, 12) });
  // (3) The road is worn: wear along the line from home to the site.
  const road = await page.evaluate((s) => {
    const home = window.__hv.familyCenter();
    let worn = 0;
    let checked = 0;
    for (let f = 0.1; f < 1; f += 0.1) {
      const x = Math.round(home.x + (s.x - home.x) * f);
      const y = Math.round(home.y + (s.y - home.y) * f);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        checked++;
        if (window.__hv.wearAt(x + dx, y + dy) > 0) worn++;
      }
    }
    return { worn, checked, siteWear: window.__hv.wearAt(s.x, s.y) };
  }, s);
  check('the founders wore a road on the way (wear along the route)', road.worn > 0, road);
  // (4) Trade: give a settler wood, start a trip, and watch it
  // deliver and return. First wait a little for the second
  // founder to arrive — the first arrival sets both partners'
  // settlement, so the other may still be on the road. Keep it
  // short (15s): the automatic trade check runs every 60 ticks,
  // and a long wait lets it start a trip of its own first.
  const trade = await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const kids = window.__hv.kids();
      if (!kids.some((k, idx) => window.__hv.kidJourney(idx))) break;
    }
    const kids = window.__hv.kids();
    const s = window.__hv.settlements()[0];
    const settlerIdx = kids.findIndex((k, i) => window.__hv.kidSettlement(i) === s.id);
    window.__hv.setKidCarried(settlerIdx, 'wood', 5);
    const started = window.__hv.forceTrade();
    const home = window.__hv.familyCenter();
    let delivered = false;
    let returned = false;
    for (let i = 0; i < 48; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const k = window.__hv.kids()[settlerIdx];
      const j = window.__hv.kidJourney(settlerIdx);
      const piles = window.__hv.groundItems().filter((g) => g.id === 'wood' && Math.max(Math.abs(g.x - home.x), Math.abs(g.y - home.y)) <= 12);
      if (piles.length > 0) delivered = true;
      if (!j && delivered) { returned = true; break; }
      if (!j && i > 20 && !delivered) break;
    }
    const k = window.__hv.kids()[settlerIdx];
    return { started, settlerIdx, delivered, returned, carriedWood: (k.carried.find((c) => c.id === 'wood')?.count ?? 0), journey: window.__hv.kidJourney(settlerIdx) };
  });
  check('a trader carries wood to the other place and walks back', trade.delivered === true && trade.returned === true, trade);
  writeFileSync('probe/probe-hv86-result.txt', fails.length === 0 ? 'hv86 PASS\n' : `hv86 FAIL\n${fails.join('\n')}\n`);
  console.log(fails.length === 0 ? 'hv86 PASS' : `hv86 FAIL (${fails.length})`);
  await browser.close();
  process.exit(fails.length === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
