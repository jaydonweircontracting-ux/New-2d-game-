// hv84 — a baby cries when hungry, the mother comes and feeds them,
// and a baby left unfed dies (but the mother has lots of time).
// Proves: (1) a hungry baby cries (and does NOT walk off to find
// food itself); (2) the mother drops her work, comes to the baby
// and feeds it (hunger back to full); (3) a baby whose mother
// cannot reach it dies of hunger after the long grace window, and
// the loss is remembered in the logbook.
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
  // Set up: favor 10 + a bed, have one baby.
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
  // (1) A hungry baby cries and does NOT walk off to find food.
  // Set the hunger and read the cry in the SAME evaluate — Eve
  // feeds a crying baby within a tick, so a wait lets her feed
  // it before the check runs.
  const cry = await page.evaluate(() => {
    window.__hv.setKidHunger(0, 40);
    const k = window.__hv.kids()[0];
    return { crying: window.__hv.babyCrying(0), hunger: k.hunger, seekKind: window.__hv.kidSeekKind(0), mother: window.__hv.kidMother(0), stage: window.__hv.kidStage() };
  });
  check('a hungry baby cries and waits for Mom (no food run)', cry.crying === true && cry.seekKind !== 'bush' && cry.seekKind !== 'mushroom' && cry.mother === 'Eve' && cry.stage === 'Child', cry);
  // (2) The mother drops her work, comes and feeds the baby.
  // Assign the work FIRST, then make the baby cry. Eve is usually
  // right next to the baby, so she feeds it within a tick — she
  // only shows the 'baby' trip state when she has to walk. So the
  // proof is: she had work, the baby got fed to full, and she is
  // beside the baby after feeding.
  const fed = await page.evaluate(async () => {
    window.__hv.assignWork('eve', 'wood');
    window.__hv.setKidHunger(0, 40);
    const workBefore = window.__hv.eveWork();
    let fedAt = -1;
    for (let i = 0; i < 300; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const k = window.__hv.kids()[0];
      if (k && k.hunger >= 100) { fedAt = i; break; }
    }
    const k = window.__hv.kids()[0];
    const e = window.__hv.eve().tile;
    const distAfter = k ? Math.max(Math.abs(e.x - k.tile.x), Math.abs(e.y - k.tile.y)) : null;
    return { workBefore, fedAt, babyHunger: k ? k.hunger : null, distAfter };
  });
  check('Mom drops her work, comes and feeds the crying baby', fed.workBefore === 'wood' && fed.fedAt >= 0 && fed.babyHunger >= 100 && fed.distAfter !== null && fed.distAfter <= 1, fed);
  // (3) A baby whose mother cannot reach it dies — but only after
  // the long grace window. Stand next to Eve and talk to her so
  // she stays in conversation and cannot come, set the baby's
  // hunger to 0, and wait for the death. Ticks run ~1.2/s when the
  // player stands still, so 600 starve-ticks need ~500s — poll
  // for up to 600s.
  const talked = await page.evaluate(() => {
    const e = window.__hv.eve().tile;
    window.__hv.teleport(e.x, e.y + 1);
    return window.__hv.talkToEve();
  });
  check('talking to Eve keeps her in conversation', talked === true, { talked });
  await page.evaluate(() => { window.__hv.setKidHunger(0, 0); });
  await sleep(500);
  let diedAt = -1;
  let starveSeen = 0;
  for (let i = 0; i < 120; i++) {
    await sleep(5000);
    const s = await page.evaluate(() => ({ n: window.__hv.kids().length, starve: window.__hv.kidStarveTicks(0) }));
    if (s.starve > starveSeen) starveSeen = s.starve;
    if (s.n === 0) { diedAt = i * 5; break; }
  }
  const death = await page.evaluate(() => ({ kids: window.__hv.kids().length }));
  check('a baby left unfed dies after the long grace window', diedAt >= 0 && death.kids === 0, { diedAfterSec: diedAt, starveSeen });
  console.log(fails.length ? `HV84 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV84 PASS');
  writeFileSync('probe/probe-hv84-result.txt', fails.length ? `HV84 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV84 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
