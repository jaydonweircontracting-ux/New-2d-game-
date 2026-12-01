// hv106: wind on grass and trees — sway, footstep press, spring-back.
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
  const p = await page.evaluate(() => window.__hv.tile());
  // 1. The wind changes over time (it gusts) and differs by tile
  // (a wave rolls across the field, not one sheet moving together).
  const s1 = await page.evaluate(() => window.__hv.windSwayAt(32, 32));
  await sleep(1200);
  const s2 = await page.evaluate(() => window.__hv.windSwayAt(32, 32));
  const s3 = await page.evaluate(() => window.__hv.windSwayAt(35, 33));
  check('the wind changes over time (it gusts)', Math.abs(s2 - s1) > 0.05, { s1, s2 });
  check('the wind differs by tile (a wave, not one sheet)', Math.abs(s3 - s2) > 0.05, { s2, s3 });
  // 2. Walking over a grass tuft presses it down (spring-back).
  // Find a tuft near the player, walk onto it, read the press.
  const tuft = await page.evaluate((pp) => window.__hv.findTuftNear(pp.x, pp.y, 6), p);
  console.log('tuft near player:', JSON.stringify(tuft));
  if (tuft) {
    // Walk onto the tuft tile (teleport next to it, then step on
    // with the D-pad down button — centre (105, 799) in a 390px
    // viewport: the 3x3 grid's bottom-middle button).
    await page.evaluate((t) => window.__hv.teleport(t.x, t.y - 1), tuft);
    await sleep(300);
    await page.touchscreen.tap(105, 799);
    await sleep(900);
    const press = await page.evaluate((t) => window.__hv.grassPressAt(t.x, t.y), tuft);
    console.log('press on stepped tuft:', JSON.stringify(press));
    check('stepping on a grass tuft presses it down (press near 1, then springing back)', press !== null && Math.abs(press.press) > 0.2, press);
    // The trail recorded the step.
    const trail = await page.evaluate(() => window.__hv.grassTrailSize());
    check('the footstep trail records steps', trail > 0, { trail });
    // After ~12 ticks the press has mostly settled (decayed).
    await sleep(7000);
    const settled = await page.evaluate((t) => window.__hv.grassPressAt(t.x, t.y), tuft);
    check('the pressed grass settles back (press decays toward 0)', settled === null || Math.abs(settled.press) < 0.3, settled);
  } else {
    check('a grass tuft is near the player', false, { p });
  }
  // 3. Visual: two screenshots a second apart differ in the
  // vegetation (the grass and trees are visibly swaying).
  const shot1 = await page.screenshot({ path: 'probe/hv106-wind-a.png' });
  await sleep(1000);
  const shot2 = await page.screenshot({ path: 'probe/hv106-wind-b.png' });
  let diff = 0;
  const minLen = Math.min(shot1.length, shot2.length);
  for (let i = 0; i < minLen; i += 97) { if (shot1[i] !== shot2[i]) diff++; }
  console.log('screenshot byte diff (sampled):', diff, 'of', Math.floor(minLen / 97));
  check('the scene visibly moves between two screenshots (wind sway)', diff > 5, { diff });
  console.log('screenshots: probe/hv106-wind-a.png, probe/hv106-wind-b.png');
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv106 PASS' : `hv106 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
