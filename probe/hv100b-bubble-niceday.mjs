// Force Eve's "Nice day" thought and screenshot the bubble.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Put the player right beside Eve so her bubble is on screen.
  const e = await page.evaluate(() => window.__hv.eve());
  await page.evaluate((t) => window.__hv.teleport(t.x + 1, t.y), e.tile);
  await sleep(800);
  // Keep forcing thoughts until the sunny one comes up.
  let thought = null;
  for (let i = 0; i < 30; i++) {
    thought = await page.evaluate(() => window.__hv.forceThought('eve'));
    if (thought && thought.text.includes('Nice day')) break;
    await sleep(100);
  }
  console.log('eve thought:', JSON.stringify(thought));
  await sleep(150);
  await page.screenshot({ path: 'probe/hv100b-bubble-niceday.png' });
  console.log('screenshot: probe/hv100b-bubble-niceday.png');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(2); });
