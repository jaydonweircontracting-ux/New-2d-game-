// hv112-sleep: Eve and kids sleep at night (20:00-05:00).
// With a bed they walk to it and sleep beside it; with no bed
// they sleep right where they stand — no moving, Zzz... overhead,
// until morning. Waiting is the player's sleep (fast-forward).
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  const setNight = () => page.evaluate(() => { window.__hv.setGameMinutes(21 * 60); });
  const setMorning = () => page.evaluate(() => { window.__hv.setGameMinutes(1440 + 6 * 60); });
  const runTicks = async (n) => {
    await page.evaluate(() => window.__hv.setTimeScale(10));
    await sleep(n * 60 + 500);
    await page.evaluate(() => window.__hv.setTimeScale(1));
  };
  // --- NO BED: Eve sleeps where she stands ---
  await setNight();
  const hourNight = await page.evaluate(() => window.__hv.hour());
  check('it is night (21:00)', hourNight === 21 && (await page.evaluate(() => window.__hv.isNight())), { hourNight });
  const eveTile0 = await page.evaluate(() => window.__hv.eve().tile);
  await runTicks(30);
  const noBed = await page.evaluate(() => ({ s: window.__hv.sleeping(), eveTile: window.__hv.eve().tile, thought: window.__hv.thoughtText('eve')?.text ?? null }));
  check('with no bed, Eve falls asleep at night', noBed.s.eve === true, { sleeping: noBed.s });
  check('sleeping Eve does not move', noBed.eveTile.x === eveTile0.x && noBed.eveTile.y === eveTile0.y, { before: eveTile0, after: noBed.eveTile });
  check('sleeping Eve shows Zzz...', noBed.thought === 'Zzz...', { thought: noBed.thought });
  await page.screenshot({ path: 'probe/hv112-sleeping-no-bed.png' });
  // --- MORNING: she wakes up ---
  await setMorning();
  await runTicks(10);
  const morning = await page.evaluate(() => window.__hv.sleeping());
  check('in the morning Eve wakes up', morning.eve === false, { sleeping: morning });
  // --- WITH A BED + A KID: both walk to the bed and sleep ---
  await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('bed', 1);
    window.__hv.equipHand('left', 'bed');
    window.__hv.placeBedAt(p.x + 2, p.y);
    // Max Eve's favor so a night together makes a kid.
    const et = window.__hv.eve().tile;
    window.__hv.teleport(et.x + 1, et.y);
    for (let i = 0; i < 12; i++) window.__hv.talkToEve();
    window.__hv.spendNightWithEve();
  });
  const kids = await page.evaluate(() => window.__hv.kids().length);
  check('a kid exists for the bed test', kids >= 1, { kids });
  // Close Eve's dialogue and the night scene — an open panel pins
  // her in place and she could never walk to the bed, and the
  // night scene covers the screen.
  await page.evaluate(() => { document.getElementById('eve-close')?.click(); document.getElementById('eve-night-close')?.click(); });
  await sleep(300);
  const bedAt = await page.evaluate(() => window.__hv.placedBeds()[0]);
  await setNight();
  // 30 fast ticks = 5 game hours (21:00 -> 02:00), still night.
  // 60 would jump past dawn.
  await runTicks(30);
  const withBed = await page.evaluate(() => ({
    s: window.__hv.sleeping(),
    eveTile: window.__hv.eve().tile,
    kidTile: window.__hv.kids()[0]?.tile,
    kidThought: window.__hv.thoughtText('kid')?.text ?? null,
  }));
  const eveNearBed = bedAt ? Math.max(Math.abs(withBed.eveTile.x - bedAt.x), Math.abs(withBed.eveTile.y - bedAt.y)) <= 1 : false;
  const kidNearBed = bedAt && withBed.kidTile ? Math.max(Math.abs(withBed.kidTile.x - bedAt.x), Math.abs(withBed.kidTile.y - bedAt.y)) <= 1 : false;
  check('with a bed, Eve sleeps beside it', withBed.s.eve === true && eveNearBed, { sleeping: withBed.s.eve, eveTile: withBed.eveTile, bedAt });
  check('with a bed, the kid sleeps beside it too', withBed.s.kids[0]?.sleeping === true && kidNearBed, { sleeping: withBed.s.kids, kidTile: withBed.kidTile, bedAt });
  check('the sleeping kid shows Zzz...', withBed.kidThought === 'Zzz...', { kidThought: withBed.kidThought });
  // They stay put while asleep.
  const t1 = await page.evaluate(() => ({ eve: window.__hv.eve().tile, kid: window.__hv.kids()[0]?.tile }));
  await runTicks(20);
  const t2 = await page.evaluate(() => ({ eve: window.__hv.eve().tile, kid: window.__hv.kids()[0]?.tile }));
  check('sleepers stay put over 20 ticks', t1.eve.x === t2.eve.x && t1.eve.y === t2.eve.y && t1.kid?.x === t2.kid?.x && t1.kid?.y === t2.kid?.y, { t1, t2 });
  await page.screenshot({ path: 'probe/hv112-sleeping-bed.png' });
  // Morning again: everyone wakes.
  await setMorning();
  await runTicks(10);
  const morning2 = await page.evaluate(() => window.__hv.sleeping());
  check('in the morning everyone wakes up', morning2.eve === false && morning2.kids.every((k) => !k.sleeping), { sleeping: morning2 });
  check('no page/console errors during the sleep test', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv112-sleep PASS' : `hv112-sleep FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
