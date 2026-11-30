// hv80 — the night scene with Eve: spending the night together
// shows the scene image full screen with a close button, and the
// baby is still born. Proves: (1) the scene is hidden at first;
// (2) tapping "Spend the night together" shows it (image loaded,
// right file); (3) the close button hides it; (4) a baby was born.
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
  // (1) Hidden at first.
  const hidden0 = await page.evaluate(() => window.__hv.eveNightSceneVisible());
  check('night scene hidden at first', hidden0 === false, { visible: hidden0 });
  // Set up: favor 10 (golden apple) + a placed bed. The bed needs
  // a crafting table nearby, so place a table first.
  const setup = await page.evaluate(() => {
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 20);
    window.__hv.craft('craftingTable');
    let tablePlaced = false;
    for (let r = 1; r <= 4 && !tablePlaced; r++) for (let dy = -r; dy <= r && !tablePlaced; dy++) for (let dx = -r; dx <= r && !tablePlaced; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (!window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) continue;
      window.__hv.equipHand('right', 'craftingTable');
      tablePlaced = window.__hv.placeTableAt(me.x + dx, me.y + dy);
    }
    window.__hv.craft('bed');
    let placed = false;
    for (let r = 1; r <= 4 && !placed; r++) for (let dy = -r; dy <= r && !placed; dy++) for (let dx = -r; dx <= r && !placed; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (!window.__hv.canPlaceBedAt(me.x + dx, me.y + dy)) continue;
      window.__hv.equipHand('right', 'bed');
      placed = window.__hv.placeBedAt(me.x + dx, me.y + dy);
    }
    return { favor: window.__hv.eve().favor, beds: window.__hv.placedBeds().length, kids0: window.__hv.kids().length };
  });
  check('favor 10 and a bed placed', setup.favor === 10 && setup.beds >= 1, setup);
  // Open Eve's dialogue and tap the real "Spend the night" button.
  await page.evaluate(() => window.__hv.talkToEve());
  await sleep(400);
  const btnVisible = await page.evaluate(() => {
    const b = document.getElementById('eve-night');
    return b ? !b.hidden : null;
  });
  check('Spend the night button shows at favor 10 with a bed', btnVisible === true, { btnVisible });
  await page.evaluate(() => { document.getElementById('eve-night')?.click(); });
  await sleep(400);
  // (2) The scene shows, with the image loaded.
  const shown = await page.evaluate(() => {
    const el = document.getElementById('eve-night-scene');
    const img = el?.querySelector('img');
    return { visible: window.__hv.eveNightSceneVisible(), src: img?.getAttribute('src'), loaded: img ? img.complete && img.naturalWidth > 0 : false, w: img?.naturalWidth, h: img?.naturalHeight };
  });
  check('night scene shows after spending the night', shown.visible === true && shown.loaded && shown.src === 'assets/eve/eve-night.jpg', shown);
  // (3) The close button hides it.
  await page.evaluate(() => { document.getElementById('eve-night-close')?.click(); });
  await sleep(300);
  const hidden1 = await page.evaluate(() => window.__hv.eveNightSceneVisible());
  check('close button hides the night scene', hidden1 === false, { visible: hidden1 });
  // (4) A baby was still born.
  const kids = await page.evaluate(() => window.__hv.kids().length);
  check('a baby was still born', kids === setup.kids0 + 1, { before: setup.kids0, after: kids });
  console.log(fails.length ? `HV80 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV80 PASS');
  writeFileSync('probe/probe-hv80-result.txt', fails.length ? `HV80 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV80 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
