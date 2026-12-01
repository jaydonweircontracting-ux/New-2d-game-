// hv107: animals are rare, spread out, and slow.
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
  await sleep(600);
  // 1. Rare: 8 animals at start, one of each kind (was 10, cap 14).
  const animals = await page.evaluate(() => window.__hv.animals());
  const kinds = [...new Set(animals.map((a) => a.kind))].sort();
  check('animals are rare — 8 at start, one of each kind', animals.length === 8 && kinds.length === 8, { count: animals.length, kinds });
  // 2. Spread out: no two animals closer than 8 tiles. They spawn
  // at least 12 apart and wander from there, so they drift a
  // little — 8 still means spread out, not a clump.
  let minSep = 999;
  for (let i = 0; i < animals.length; i++) {
    for (let j = i + 1; j < animals.length; j++) {
      const d = Math.max(Math.abs(animals[i].x - animals[j].x), Math.abs(animals[i].y - animals[j].y));
      if (d < minSep) minSep = d;
    }
  }
  check('animals are spread out (no two closer than 8 tiles)', minSep >= 8, { minSep });
  // 3. Slow: track one animal's position over 10 ticks — it moves
  // at most 5 tiles (every other tick), never 10. Fast-forward
  // with timeScale so 10 ticks pass in ~1.5 seconds.
  const target = animals.find((a) => a.kind === 'chicken') || animals[0];
  const start = await page.evaluate((id) => { const a = window.__hv.animals().find((x) => x.id === id); return { x: a.x, y: a.y }; }, target.id);
  const t0 = await page.evaluate(() => window.__hv.tick());
  await page.evaluate(() => window.__hv.setTimeScale(10));
  await sleep(1200);
  await page.evaluate(() => window.__hv.setTimeScale(1));
  const t1 = await page.evaluate(() => window.__hv.tick());
  const end = await page.evaluate((id) => { const a = window.__hv.animals().find((x) => x.id === id); return { x: a.x, y: a.y }; }, target.id);
  const moved = Math.max(Math.abs(end.x - start.x), Math.abs(end.y - start.y));
  const ticksPassed = t1 - t0;
  check('a chicken moves slowly — at most half the ticks passed', moved <= Math.ceil(ticksPassed / 2), { kind: target.kind, start, end, moved, ticksPassed });
  // 4. The wolf is slow too (chase is not a sprint).
  const wolf = animals.find((a) => a.kind === 'wolf');
  if (wolf) {
    const w0 = await page.evaluate((id) => { const a = window.__hv.animals().find((x) => x.id === id); return { x: a.x, y: a.y }; }, wolf.id);
    const wt0 = await page.evaluate(() => window.__hv.tick());
    await page.evaluate(() => window.__hv.setTimeScale(10));
    await sleep(1200);
    await page.evaluate(() => window.__hv.setTimeScale(1));
    const wt1 = await page.evaluate(() => window.__hv.tick());
    const w1 = await page.evaluate((id) => { const a = window.__hv.animals().find((x) => x.id === id); return { x: a.x, y: a.y }; }, wolf.id);
    const wMoved = Math.max(Math.abs(w1.x - w0.x), Math.abs(w1.y - w0.y));
    check('a wolf moves slowly too — at most half the ticks passed', wMoved <= Math.ceil((wt1 - wt0) / 2), { w0, w1, wMoved, ticksPassed: wt1 - wt0 });
  } else {
    check('a wolf is present', false, {});
  }
  // 5. No animal teleports: every animal's position changes by at
  // most 1 tile per tick (no jumping). Watch one real tick.
  const a0 = await page.evaluate(() => window.__hv.animals().map((x) => ({ id: x.id, x: x.x, y: x.y })));
  await sleep(700);
  const a1 = await page.evaluate(() => window.__hv.animals().map((x) => ({ id: x.id, x: x.x, y: x.y })));
  let maxJump = 0;
  for (const before of a0) {
    const after = a1.find((x) => x.id === before.id);
    if (after) {
      const d = Math.max(Math.abs(after.x - before.x), Math.abs(after.y - before.y));
      if (d > maxJump) maxJump = d;
    }
  }
  check('no animal teleports — at most 1 tile per tick', maxJump <= 1, { maxJump });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv107 PASS' : `hv107 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
