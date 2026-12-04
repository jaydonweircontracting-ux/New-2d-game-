// hv123-simulation (rewritten): The Long Run — a detailed 2D LIVE
// world off the start menu. Three render modes (ground / map /
// globe), a settlement that visibly grows from tents to castle
// towers, the Burning every 60 years, the calendar discovery,
// discoveries, guns, and a chronicle. No dragons.
//
// Deterministic: the sim is PAUSED the moment it opens and every
// check drives it with __sim.advance(n) — no wall-clock reads of
// a live-ticking sim (that was the old probe's timing flaw).
import { chromium } from 'playwright-core';
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Tap a button for real: scroll it into view, take its centre.
async function tapButton(pg, id) {
  const pt = await pg.evaluate((elId) => {
    const b = document.getElementById(elId);
    if (!b) return null;
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, id);
  if (!pt) throw new Error('no button #' + id);
  await pg.touchscreen.tap(pt.x, pt.y);
}
// Count canvas pixels close to a colour (tolerant match).
async function countPixels(pg, target, tol = 28) {
  return pg.evaluate(([tr, tg, tb, t]) => {
    const c = document.getElementById('sim-canvas');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - tr) <= t && Math.abs(d[i + 1] - tg) <= t && Math.abs(d[i + 2] - tb) <= t) n++;
    }
    return n;
  }, [target[0], target[1], target[2], tol]);
}
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console.error: ' + m.text()); });
  // The plain URL shows the start menu (testmode boots straight
  // into the game and skips it).
  await page.goto('http://localhost:8902/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__sim, { timeout: 15000 });
  const menuBtn = await page.evaluate(() => {
    const b = document.getElementById('start-sim');
    return b ? { text: b.textContent, visible: !b.closest('#start-menu').hidden } : null;
  });
  check('start menu has a Watch the Simulation button', !!menuBtn && /Simulation/.test(menuBtn.text) && menuBtn.visible, { menuBtn });

  // Open it with a real tap, then PAUSE at once — every check
  // after this drives the sim with advance(), never the clock.
  await tapButton(page, 'start-sim');
  await page.evaluate(() => window.__sim.setSpeed(0));
  const opened = await page.evaluate(() => ({
    open: window.__sim.isOpen(),
    viewHidden: document.getElementById('sim-view').hidden,
    year: window.__sim.year(), people: window.__sim.people(),
    view: window.__sim.view(), stage: window.__sim.groundStage(),
    counts: window.__sim.groundCounts(),
    log0: window.__sim.log()[0],
  }));
  check('tapping it opens the Simulation at Year 0 with 100 people, ground view', opened.open && !opened.viewHidden && opened.year <= 1 && opened.people >= 94 && opened.view === 'ground' && opened.log0.year === 0, { opened });

  // Year 1 ground: tents, campfire, wreck, ~30 tiny people — and
  // the canvas really paints them (cream tent pixels, not a blank).
  const y1 = await page.evaluate(() => ({
    stage: window.__sim.groundStage(),
    counts: window.__sim.groundCounts(),
  }));
  const tentPx = await countPixels(page, [243, 229, 192]); // cream canvas
  check('ground view at Year 1 shows tents, campfire, wreck and people', y1.stage === 0 && y1.counts.tents >= 4 && y1.counts.campfire === 1 && y1.counts.wreck === 1 && y1.counts.people >= 20 && tentPx > 200, { y1, tentPx });

  // The first winter: one year on, grain rationed, six buried.
  await page.evaluate(() => window.__sim.advance(1));
  const winter = await page.evaluate(() => ({
    year: window.__sim.year(),
    winter: window.__sim.log().find((e) => e.text.includes('first winter')),
  }));
  check('one year on is the first winter', winter.year === 1 && !!winter.winter, { winter });

  // The first Burning comes in Year 23.
  await page.evaluate(() => window.__sim.advance(22));
  const burn1 = await page.evaluate(() => ({
    year: window.__sim.year(), burning: window.__sim.burningYears(),
    entry: window.__sim.log().find((e) => e.text.includes('storm that does not stop')),
  }));
  check('the first Burning comes in Year 23', burn1.year === 23 && burn1.burning[0] === 23 && !!burn1.entry, { burn1 });

  // The second Burning, Year 83: Lucy Bray counts the years and
  // nails up the calendar — and it lands in the Discoveries list.
  await page.evaluate(() => window.__sim.advance(60));
  const cal = await page.evaluate(() => ({
    year: window.__sim.year(), known: window.__sim.calendarKnown(),
    next: window.__sim.nextBurning(),
    entry: window.__sim.log().find((e) => e.text.includes('calendar')),
    disc: window.__sim.discoveries().find((d) => d.kind === 'calendar'),
    discDom: document.querySelectorAll('#sim-discoveries .sim-discovery').length,
  }));
  check('after the second burning the calendar is discovered and listed', cal.year === 83 && cal.known === true && cal.next === 143 && !!cal.entry && !!cal.disc && cal.discDom >= 1, { cal });

  // All three view modes switch, and each paints its own world:
  // map = green landmasses, globe = black starfield.
  await page.evaluate(() => window.__sim.setView('map'));
  const mapView = await page.evaluate(() => ({ view: window.__sim.view() }));
  const mapGreen = await countPixels(page, [63, 122, 58]);
  await page.evaluate(() => window.__sim.setView('globe'));
  const globeView = await page.evaluate(() => ({ view: window.__sim.view() }));
  const globeBlack = await countPixels(page, [0, 0, 0]);
  await page.evaluate(() => window.__sim.setView('ground'));
  const backView = await page.evaluate(() => ({ view: window.__sim.view() }));
  check('map, globe and ground views switch and paint differently', mapView.view === 'map' && mapGreen > 500 && globeView.view === 'globe' && globeBlack > 5000 && backView.view === 'ground', { mapView, mapGreen, globeView, globeBlack, backView });

  // The world grows: more people, more towns, iron learned again.
  await page.evaluate(() => window.__sim.advance(317));
  const grown = await page.evaluate(() => ({
    year: window.__sim.year(), people: window.__sim.people(),
    towns: window.__sim.towns().length,
    iron: window.__sim.techs().find((t) => t.id === 'iron'),
    ironLine: window.__sim.log().find((e) => e.text.includes('iron again')),
  }));
  check('by Year 400 the world has grown and iron is learned again', grown.year === 400 && grown.people > 1000 && grown.towns >= 2 && grown.iron && !grown.iron.lost && !!grown.ironLine, { grown });

  // The settlement VISIBLY grows: by Year 1500 the tents are gone
  // and stone houses, stalls and towers stand instead.
  const before = await page.evaluate(() => window.__sim.groundCounts());
  await page.evaluate(() => window.__sim.advance(1100));
  const after = await page.evaluate(() => ({
    year: window.__sim.year(), people: window.__sim.people(),
    stage: window.__sim.groundStage(), counts: window.__sim.groundCounts(),
  }));
  const stonePx = await countPixels(page, [154, 154, 146]); // stone grey
  check('by Year 1500 the settlement has grown from tents to stone', after.year === 1500 && after.stage >= 2 && after.counts.tents === 0 && after.counts.stoneHouses >= 8 && after.counts.stalls >= 4 && after.counts.people > before.people && stonePx > 300, { before, after, stonePx });

  // Huge planet scale: six continents, dozens of towns, millions.
  const scale = await page.evaluate(() => ({
    continents: window.__sim.continents(),
    towns: window.__sim.towns().length,
    people: window.__sim.people(),
    discoveries: window.__sim.discoveries().length,
    landDisc: window.__sim.discoveries().filter((d) => d.kind === 'land').length,
  }));
  check('the world is huge: 6 continents, dozens of towns, millions of people', scale.continents.length === 6 && scale.continents.filter((c) => c.discovered).length >= 2 && scale.towns >= 20 && scale.people > 1000000 && scale.landDisc >= 1, { scale });

  // Guns and bullets: gunpowder then guns, named in the log.
  // (A tech can be lost again when an archive burns, so the
  // durable evidence is the log line, not the current tech list.)
  const guns = await page.evaluate(() => ({
    powderEver: window.__sim.techs().some((t) => t.id === 'gunpowder'),
    gunsEver: window.__sim.techs().some((t) => t.id === 'guns'),
    powderLine: window.__sim.log().find((e) => e.text.includes('black powder')),
    gunsLine: window.__sim.log().find((e) => e.text.includes('first guns')),
  }));
  check('gunpowder leads to real guns and bullets in the log', guns.powderEver && guns.gunsEver && !!guns.powderLine && !!guns.gunsLine, { guns });

  // The HUD shows the scoreboard and matches the engine exactly.
  const hud = await page.evaluate(() => ({
    year: window.__sim.year(),
    people: document.getElementById('sim-people').textContent,
    burning: document.getElementById('sim-burning').textContent,
    yearText: document.getElementById('sim-year').textContent,
    dead: document.getElementById('sim-dead').textContent,
    techs: document.getElementById('sim-techs').textContent,
    entries: document.querySelectorAll('#sim-log .sim-entry').length,
    eventTitle: document.getElementById('sim-event-title').textContent,
    eventSub: document.getElementById('sim-event-sub').textContent,
  }));
  check('the HUD shows people, next burning, year, dead, techs, event and chronicle', /PEOPLE/.test(hud.people) && /NEXT BURNING: YEAR/.test(hud.burning) && /THE CALENDAR SAYS SO/.test(hud.burning) && hud.yearText === `YEAR ${hud.year}` && /DEAD/.test(hud.dead) && /Iron working/.test(hud.techs) && hud.entries > 10 && hud.eventTitle.length > 0 && hud.eventSub.length > 10, { hud });

  // People have moods, needs and partners — Dwarf Fortress depth.
  const agents = await page.evaluate(() => window.__sim.notables());
  check('named people carry mood, need and partner', agents.length >= 1 && agents.every((p) => typeof p.mood === 'number' && typeof p.need === 'string' && 'partner' in p), { agents });

  // Pause stops the years; 1x starts them again, in real time.
  await page.evaluate(() => window.__sim.setSpeed(0));
  const pausedYear = await page.evaluate(() => window.__sim.year());
  await sleep(700);
  const stillPaused = await page.evaluate(() => window.__sim.year());
  check('pause freezes the years', pausedYear === stillPaused, { pausedYear, stillPaused });
  await page.evaluate(() => window.__sim.setSpeed(1));
  await sleep(700);
  const resumed = await page.evaluate(() => window.__sim.year());
  check('1x resumes the years in real time', resumed > stillPaused, { stillPaused, resumed });

  // New World starts a fresh history; Back to Menu leaves it.
  await page.evaluate(() => window.__sim.setSpeed(0));
  await tapButton(page, 'sim-new');
  await page.evaluate(() => window.__sim.setSpeed(0));
  await sleep(200);
  const fresh = await page.evaluate(() => ({
    year: window.__sim.year(), people: window.__sim.people(),
    logLen: window.__sim.log().length, log0: window.__sim.log()[0],
    stage: window.__sim.groundStage(),
  }));
  check('New World starts a fresh history back at tents', fresh.year <= 1 && fresh.people >= 90 && fresh.logLen <= 4 && fresh.log0.year === 0 && fresh.stage === 0, { fresh });
  await tapButton(page, 'sim-close');
  await sleep(300);
  const closed = await page.evaluate(() => ({ open: window.__sim.isOpen(), menuHidden: document.getElementById('start-menu').hidden }));
  check('closing returns to the start menu', closed.open === false && closed.menuHidden === false, { closed });

  // The ordinary game still boots untouched.
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  const gameOk = await page.evaluate(() => ({ tile: window.__hv.tile(), seed: window.__hv.seed() }));
  check('the ordinary game still boots in testmode', gameOk.tile.x === 32 && gameOk.tile.y === 32, { gameOk });

  check('no page errors', errors.length === 0, { errors });
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - fails}/${results.length} checks passed`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
