// hv99b: double-tap / pinch zoom is disabled on every game surface.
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
  await sleep(400);
  // 1. Every game surface reports touch-action: none.
  const surfaces = await page.evaluate(() => {
    const ids = ['#game', '#minimap', '#hud', '#hands', '#dpad button', '#worldmap-canvas', '.hand-slot'];
    const out = {};
    for (const sel of ids) {
      const el = document.querySelector(sel);
      out[sel] = el ? getComputedStyle(el).touchAction : 'MISSING';
    }
    return out;
  });
  check('every game surface has touch-action: none', Object.values(surfaces).every((v) => v === 'none'), surfaces);
  // 2. The viewport meta still locks the scale.
  const viewport = await page.evaluate(() => document.querySelector('meta[name="viewport"]')?.getAttribute('content') ?? '');
  check('viewport meta locks the scale (user-scalable=no, maximum-scale=1)', viewport.includes('user-scalable=no') && viewport.includes('maximum-scale=1'), { viewport });
  // 3. A double-tap on the canvas does not zoom the page and the
  // dblclick is swallowed (defaultPrevented).
  const scaleBefore = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  await page.touchscreen.tap(195, 422);
  await sleep(120);
  await page.touchscreen.tap(195, 422);
  await sleep(400);
  const dbl = await page.evaluate(() => {
    const ev = new MouseEvent('dblclick', { bubbles: true, cancelable: true });
    document.getElementById('game').dispatchEvent(ev);
    return { defaultPrevented: ev.defaultPrevented };
  });
  const scaleAfter = await page.evaluate(() => window.visualViewport?.scale ?? 1);
  check('a double-tap does not zoom the page', scaleBefore === 1 && scaleAfter === 1 && dbl.defaultPrevented === true, { scaleBefore, scaleAfter, dbl });
  // 4. The game still works after the change: the D-pad still moves
  // the player (tap-to-walk is not a thing in this game — the D-pad
  // is how you move, so that is what the regression check uses).
  const before = await page.evaluate(() => window.__hv.tile());
  const upBtn = await page.$('#dpad button[data-dir="up"], #dpad button:nth-child(2)');
  const box = await upBtn.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await sleep(1500);
  const after = await page.evaluate(() => window.__hv.tile());
  check('taps still move the player (no input regression)', before.x !== after.x || before.y !== after.y, { before, after });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv99b PASS' : `hv99b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
