// hv119-wait: the Wait button under the health bars passes an
// hour and does not open the menu.
import { chromium } from 'playwright-core';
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
  const btn = await page.evaluate(() => {
    const b = document.getElementById('hud-wait');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    const hud = document.getElementById('hud')?.getBoundingClientRect();
    return { text: b.textContent, x: r.x + r.width / 2, y: r.y + r.height / 2, hudBottom: hud?.bottom, btnTop: r.top };
  });
  check('a Wait button sits under the health bars', btn !== null && btn.text.includes('Wait') && btn.btnTop >= (btn.hudBottom - 60), { btn });
  const before = await page.evaluate(() => window.__hv.gameMinutes());
  await page.touchscreen.tap(btn.x, btn.y);
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({
    minutes: window.__hv.gameMinutes(),
    menuOpen: !document.getElementById('overlay')?.hidden && !document.getElementById('menu-panel')?.hidden,
  }));
  check('one tap passes an hour', after.minutes - before >= 60 && after.minutes - before <= 62, { before, after });
  check('tapping Wait does not open the menu', after.menuOpen === false, { after });
  await page.screenshot({ path: 'probe/hv119-wait.png' });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv119-wait PASS' : `hv119-wait FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
