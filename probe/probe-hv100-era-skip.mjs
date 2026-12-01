// hv100: skip 1000 years — towns, cities, roads, buildings.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Start with a family so home has people: Eve + 2 adult kids.
  await page.evaluate(() => {
    window.__hv.setKidBornTick(0, 0);
    window.__hv.setKidBornTick(1, 0);
  });
  const before = await page.evaluate(() => ({ tick: window.__hv.tick(), all: window.__hv.allSettlements() }));
  console.log('before:', JSON.stringify(before));
  // 1. Skip 1000 years.
  const r = await page.evaluate(() => window.__hv.skipYears(1000));
  console.log('skip result:', JSON.stringify(r));
  const after = await page.evaluate(() => ({
    tick: window.__hv.tick(),
    gameMinutes: window.__hv.gameMinutes(),
    all: window.__hv.allSettlements(),
    roads: window.__hv.roadCount(),
    buildings: window.__hv.placedBuildings().length,
  }));
  console.log('after:', JSON.stringify(after));
  check('the clock jumped 1000 years (525,600,000 ticks)', Math.abs((after.tick - before.tick) - 1000 * 525600) <= 2 && Math.abs((after.gameMinutes - 360) - 1000 * 525600) <= 2, { dTick: after.tick - before.tick, dMins: after.gameMinutes - 360 });
  check('at least one city grew', r.cities >= 1, { cities: r.cities });
  check('multiple towns and cities exist', r.cities + r.towns >= 3, { cities: r.cities, towns: r.towns });
  check('a mix of tiers, not all cities (late splits stay towns/villages)', r.cities >= 1 && (r.towns + r.villages + r.hamlets) >= 1, { cities: r.cities, towns: r.towns, villages: r.villages, hamlets: r.hamlets });
  check('new settlements split off (up to 40 founded)', r.newSettlements.length >= 1 && after.all.length <= 41, { newSettlements: r.newSettlements, total: after.all.length });
  check('home (Hollowvale) grew into a town or city', after.all.find((s) => s.id === 'home')?.kind === 'town' || after.all.find((s) => s.id === 'home')?.kind === 'city', { home: after.all.find((s) => s.id === 'home') });
  check('roads exist (hundreds of tiles)', after.roads >= 100, { roads: after.roads });
  // 2. Every settlement centre sits on a road (the network joins them).
  const centres = await page.evaluate(() => window.__hv.allSettlements().map((s) => ({ name: s.name, onRoad: window.__hv.isRoad(s.x, s.y) })));
  check('every settlement centre is on a road', centres.every((c) => c.onRoad), centres);
  // 3. Buildings were placed for the tiers (cottages near centres).
  const cottages = await page.evaluate(() => {
    const all = window.__hv.allSettlements();
    const placed = window.__hv.placedBuildings();
    return all.map((s) => ({ name: s.name, kind: s.kind, cottages: placed.filter((b) => b.id === 'cottage' && Math.max(Math.abs(b.x - s.x), Math.abs(b.y - s.y)) <= 12).length }));
  });
  check('each settlement has cottages for its tier', cottages.every((c) => c.cottages >= 3), cottages);
  check('a city has ~20 cottages', cottages.filter((c) => c.kind === 'city').every((c) => c.cottages >= 15), cottages.filter((c) => c.kind === 'city'));
  // 4. The world map shows the settlements and roads — screenshot it.
  await page.evaluate(() => { window.__hv.save(); });
  await sleep(300);
  await page.click('#worldmap-btn');
  await sleep(600);
  await page.screenshot({ path: 'probe/hv100-worldmap.png' });
  console.log('world map screenshot: probe/hv100-worldmap.png');
  // 5. A save/load round-trip keeps the settlements and roads.
  // Reload on the PLAIN url and Continue — testmode starts a
  // fresh game, so it would never see the save.
  await page.evaluate(() => window.__hv.save());
  await sleep(300);
  await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.getElementById('start-continue'), { timeout: 15000 });
  await page.click('#start-continue');
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  const reloaded = await page.evaluate(() => ({ all: window.__hv.allSettlements(), roads: window.__hv.roadCount(), buildings: window.__hv.placedBuildings().length }));
  check('settlements, roads and buildings survive save/load', reloaded.all.length === after.all.length && reloaded.roads === after.roads && reloaded.buildings === after.buildings, { reloaded, after: { n: after.all.length, roads: after.roads, buildings: after.buildings } });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv100 PASS' : `hv100 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
