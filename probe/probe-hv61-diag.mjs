// Diagnostic: why didn't the bag->hand drag equip?
import { createRequire } from 'module';
const require = createRequire('/home/hatch/workspace/adventure-game/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const BASE = process.env.HV_URL || 'http://localhost:8902/?testmode=1';
const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome',
  headless: true, args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
});
page.on('pageerror', (e) => console.log('pageerror:', e.message));
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await sleep(500);
await page.evaluate(() => { window.__hv.giveItem('wood', 5); });
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(500);
await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="bag"]')?.click(); });
await sleep(400);
// Log pointer events on the bag slot and the hand.
await page.evaluate(() => {
  window.__diag = [];
  const slot = document.querySelector('.bag-slot[data-drag-item="wood"]');
  const hand = document.getElementById('hand-left');
  for (const ev of ['pointerdown', 'pointermove', 'pointerup']) {
    slot?.addEventListener(ev, () => window.__diag.push('slot ' + ev));
    hand?.addEventListener(ev, () => window.__diag.push('hand ' + ev));
    window.addEventListener(ev, () => window.__diag.push('window ' + ev));
  }
});
const slotBox = await page.evaluate(() => {
  const r = document.querySelector('.bag-slot[data-drag-item="wood"]').getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
const handBox = await page.evaluate(() => {
  const r = document.getElementById('hand-left').getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
console.log('slot at', JSON.stringify(slotBox), 'hand at', JSON.stringify(handBox));
await page.mouse.move(slotBox.x, slotBox.y);
await page.mouse.down();
for (let i = 1; i <= 10; i++) {
  await page.mouse.move(slotBox.x + (handBox.x - slotBox.x) * (i / 10), slotBox.y + (handBox.y - slotBox.y) * (i / 10));
  await sleep(20);
}
await page.mouse.up();
await sleep(400);
console.log('events:', JSON.stringify(await page.evaluate(() => window.__diag)));
console.log('hands:', JSON.stringify(await page.evaluate(() => window.__hv.hands())));
console.log('bag:', JSON.stringify(await page.evaluate(() => window.__hv.bagSlots())));
await browser.close();
