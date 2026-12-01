// hv102b: the Give panel scrolls to its Cancel button, full bag.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Fill the bag completely (20 slots) so the Give grid is at
  // its tallest.
  await page.evaluate(() => {
    const items = [
      ['berry', 12], ['wood', 5], ['stone', 3], ['bread', 2], ['mushroom', 4],
      ['stick', 6], ['plank', 4], ['wall', 2], ['waterBottle', 1], ['waterBottleFull', 1],
      ['woodBowl', 2], ['woodAxe', 1], ['woodPickaxe', 1], ['scythe', 1], ['stoneHoe', 1],
      ['woodSword', 1], ['woodHammer', 1], ['chest', 1], ['craftingTable', 1], ['bed', 1],
    ];
    for (const [id, n] of items) window.__hv.giveItem(id, n);
  });
  // Open Eve's dialogue, then Give.
  await page.evaluate(() => window.__hv.talkToEve());
  await sleep(500);
  await page.click('#eve-give-item');
  await sleep(500);
  const panel = await page.evaluate(() => {
    const p = document.getElementById('give-panel');
    const cancel = document.getElementById('give-cancel');
    const r = p.getBoundingClientRect();
    const cr = cancel.getBoundingClientRect();
    return {
      panelH: Math.round(r.height), panelTop: Math.round(r.top), panelBottom: Math.round(r.bottom),
      viewportH: window.innerHeight,
      scrollH: p.scrollHeight, clientH: p.clientHeight, canScroll: p.scrollHeight > p.clientHeight,
      cancelTop: Math.round(cr.top), cancelBottom: Math.round(cr.bottom),
      cancelVisible: cr.bottom <= window.innerHeight && cr.top >= 0,
    };
  });
  console.log('give panel:', JSON.stringify(panel));
  check('the give panel fits the viewport height', panel.panelBottom <= panel.viewportH && panel.panelTop >= 0, panel);
  check('the Cancel button is reachable (visible, or the panel scrolls to it)', panel.cancelVisible || panel.canScroll, panel);
  // Scroll the panel to the bottom and confirm Cancel is in view.
  const afterScroll = await page.evaluate(() => {
    const p = document.getElementById('give-panel');
    p.scrollTop = p.scrollHeight;
    const cancel = document.getElementById('give-cancel');
    const cr = cancel.getBoundingClientRect();
    return { scrollTop: p.scrollTop, cancelTop: Math.round(cr.top), cancelBottom: Math.round(cr.bottom), inView: cr.bottom <= window.innerHeight && cr.top >= 0 };
  });
  check('after scrolling the panel to the bottom, Cancel is on screen', afterScroll.inView, afterScroll);
  // The Cancel button actually works (closes the panel).
  await page.click('#give-cancel');
  await sleep(300);
  const closed = await page.evaluate(() => document.getElementById('give-panel').hidden);
  check('Cancel closes the give panel', closed === true, { closed });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv102b PASS' : `hv102b FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
