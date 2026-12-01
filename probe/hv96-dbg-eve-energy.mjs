// hv96 debug: why does Eve's energy crash to ~5% after spending the night when she has kids?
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
  });
  const sample = () => page.evaluate(() => {
    const e = window.__hv.eveNeeds();
    const kids = window.__hv.kids();
    return { tick: window.__hv.tick(), day: window.__hv.day(), time: window.__hv.timeString(), eve: { ...e, tile: window.__hv.eve().tile }, kids: kids.map((k, i) => ({ name: k.name, stage: window.__hv.kidStageAt(i), hunger: k.hunger, thirst: k.thirst, energy: k.energy, seek: window.__hv.kidSeekKind(i), tile: k.tile })) };
  });
  console.log('baseline:', JSON.stringify(await sample()));
  for (let n = 0; n < 3; n++) {
    const before = await sample();
    await page.evaluate(() => { window.__hv.spendNightWithEve(); window.__hv.hideEveNightScene(); });
    await sleep(500);
    const after = await sample();
    console.log(`night ${n + 1}: eve energy ${before.eve.energy} -> ${after.eve.energy} (hunger ${before.eve.hunger}->${after.eve.hunger}, thirst ${before.eve.thirst}->${after.eve.thirst}, seek ${before.eve.seekKind}->${after.eve.seekKind}) tick ${before.tick}->${after.tick} kids ${after.kids.length}`);
  }
  // Watch her for 60s: what drains her?
  for (let i = 0; i < 12; i++) {
    await sleep(5000);
    const s = await sample();
    console.log(`t+${(i + 1) * 5}s: eve e=${s.eve.energy} h=${s.eve.hunger} t=${s.eve.thirst} seek=${s.eve.seekKind} tile=${JSON.stringify(s.eve.tile)} | kids: ${s.kids.map((k) => `${k.name}(${k.stage}) e=${k.energy} h=${k.hunger} seek=${k.seek}`).join(' ')}`);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
