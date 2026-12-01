// hv95 debug: a founding journey to a west site (0,24) never arrives.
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
  });
  await sleep(300);
  // Force a west site by calling checkSettlements repeatedly until a
  // journey starts, then watch the founders.
  let dest = null;
  for (let i = 0; i < 10; i++) {
    const r = await page.evaluate(() => {
      window.__hv.checkSettlements();
      const j0 = window.__hv.kidJourney(0);
      const j1 = window.__hv.kidJourney(1);
      return { j0, j1 };
    });
    if (r.j0 && r.j0.kind === 'found') { dest = r.j0.dest; break; }
    await sleep(200);
  }
  console.log('dest:', JSON.stringify(dest));
  if (!dest) { console.log('no founding journey started'); await browser.close(); return; }
  for (let i = 0; i < 24; i++) {
    await sleep(5000);
    const s = await page.evaluate(() => {
      const kids = window.__hv.kids();
      return {
        tick: window.__hv.tick(),
        k0: { tile: kids[0].tile, j: window.__hv.kidJourney(0), seek: kids[0].seekKind, energy: kids[0].energy },
        k1: { tile: kids[1].tile, j: window.__hv.kidJourney(1), seek: kids[1].seekKind, energy: kids[1].energy },
        settlements: window.__hv.settlements().length,
      };
    });
    console.log(`t+${(i + 1) * 5}s:`, JSON.stringify(s));
    if (s.settlements > 0) { console.log('FOUNDED'); break; }
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
