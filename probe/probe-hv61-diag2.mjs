// Diagnostic 2: dispatch pointer events directly and see if
// the bag->hand drag equips.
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
const sleep = (ms) => page.waitForTimeout(ms);
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction(() => window.__hv && document.querySelector('#game'), null, { timeout: 10000 });
await sleep(500);
await page.evaluate(() => { window.__hv.giveItem('wood', 5); });
await page.evaluate(() => { document.querySelector('#hud')?.click(); });
await sleep(500);
await page.evaluate(() => { document.querySelector('#menu-tabs button[data-tab="bag"]')?.click(); });
await sleep(400);
const result = await page.evaluate(async () => {
  const slot = document.querySelector('.bag-slot[data-drag-item="wood"]');
  const hand = document.getElementById('hand-left');
  const sr = slot.getBoundingClientRect();
  const hr = hand.getBoundingClientRect();
  const sx = sr.x + sr.width / 2, sy = sr.y + sr.height / 2;
  const hx = hr.x + hr.width / 2, hy = hr.y + hr.height / 2;
  const fire = (type, x, y, target) => {
    const ev = new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, isPrimary: true });
    (target || document.elementFromPoint(x, y) || document.body).dispatchEvent(ev);
  };
  const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
  fire('pointerdown', sx, sy, slot);
  for (let i = 1; i <= 10; i++) {
    fire('pointermove', sx + (hx - sx) * (i / 10), sy + (hy - sy) * (i / 10), document.elementFromPoint(sx + (hx - sx) * (i / 10), sy + (hy - sy) * (i / 10)));
    await sleep2(20);
  }
  fire('pointerup', hx, hy, hand);
  await sleep2(300);
  return { hands: window.__hv.hands(), bag: window.__hv.bagSlots() };
});
console.log('result:', JSON.stringify(result));
await browser.close();
