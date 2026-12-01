// hv95 debug: inspect the stuck founding journey's next tile.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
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
    window.__hv.setKidGen(0, 2);
    window.__hv.setKidGen(1, 2);
    window.__hv.npcPairUp();
    window.__hv.npcPairUp();
    window.__hv.checkSettlements();
  });
  await sleep(1000);
  const s = await page.evaluate(() => {
    const kids = window.__hv.kids();
    const eve = window.__hv.eve();
    const me = window.__hv.tile();
    const j = window.__hv.kidJourneyFull(0);
    const next = j?.next;
    return {
      me, eveTile: eve.tile,
      k0Tile: kids[0].tile, k1Tile: kids[1].tile,
      journey: j,
      nextWalkable: next ? { isTree: window.__hv.isTree(next.x, next.y), isWater: window.__hv.isWater(next.x, next.y), isBoulder: window.__hv.isBoulder(next.x, next.y), isBed: window.__hv.isPlacedBed(next.x, next.y), isTable: window.__hv.isPlacedTable(next.x, next.y) } : null,
      beds: window.__hv.placedBeds(), tables: window.__hv.placedTables(),
      // What is on each neighbor of k0?
      neighbors: [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => {
        const x = kids[0].tile.x + dx, y = kids[0].tile.y + dy;
        return { x, y, tree: window.__hv.isTree(x, y), water: window.__hv.isWater(x, y), boulder: window.__hv.isBoulder(x, y), bed: window.__hv.isPlacedBed(x, y), table: window.__hv.isPlacedTable(x, y) };
      }),
    };
  });
  console.log(JSON.stringify(s, null, 2));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
