// hv95 debug: why does a grown kid assigned 'wood' not gather?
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
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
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
    window.__hv.spendNightWithEve();
    window.__hv.hideEveNightScene();
  });
  await sleep(300);
  // Where is the bed, and are there trees within 8 of it?
  const survey = await page.evaluate(() => {
    const beds = window.__hv.placedBeds ? window.__hv.placedBeds() : null;
    const me = window.__hv.tile();
    const trees = [];
    for (let dy = -12; dy <= 12; dy++) for (let dx = -12; dx <= 12; dx++) {
      if (window.__hv.isTree(me.x + dx, me.y + dy)) trees.push({ x: me.x + dx, y: me.y + dy });
    }
    return { beds, me, treesNearSpawn: trees.slice(0, 20), treeCount: trees.length, familyCenter: window.__hv.familyCenter() };
  });
  console.log('survey:', JSON.stringify(survey));
  // Age to Adult, assign wood, close panel, watch the kid.
  await page.evaluate(() => {
    const t = window.__hv.tick();
    window.__hv.setKidBornTick(0, t - 6000);
    const kid = window.__hv.kids()[0];
    window.__hv.teleport(kid.tile.x, kid.tile.y + 1);
    window.__hv.talkToKid(0);
    window.__hv.assignWork('kid', 'wood');
    document.getElementById('kid-close')?.click();
  });
  for (let i = 0; i < 12; i++) {
    await sleep(5000);
    const s = await page.evaluate(() => {
      const k = window.__hv.kids()[0];
      return { tick: window.__hv.tick(), tile: k.tile, work: k.work, workTarget: k.workTarget, wanderTarget: k.wanderTarget, seekKind: k.seekKind, energy: k.energy, hunger: k.hunger, thirst: k.thirst, carried: k.carried, autoWork: k.autoWork };
    });
    console.log(`t+${(i + 1) * 5}s:`, JSON.stringify(s));
    if ((s.carried.find((c) => c.id === 'wood')?.count ?? 0) >= 1) { console.log('GATHERED'); break; }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
