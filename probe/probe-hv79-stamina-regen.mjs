// hv79 — stamina comes back on its own, so you can never get stuck
// unable to chop. Bare-handed a tree costs 30 stamina, and you
// only have 100 — without regen you are exhausted after three
// trees and nothing (chop, mine, craft) works again. Now stamina
// returns +2 a tick, so empty to full in about 30 seconds of rest.
// Proves: (1) stamina 0 -> 100 after 30s of rest; (2) you can
// break five trees bare-handed in a row without getting stuck.
import { chromium } from 'playwright-core';
import { writeFileSync } from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fails = [];
const check = (name, ok, got) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(got)}`);
  if (!ok) fails.push(`${name} — got ${JSON.stringify(got)}`);
};
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => fails.push(`page error: ${e.message}`));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // (1) Stamina regenerates on its own.
  const regen = await page.evaluate(async () => {
    window.__hv.setStamina(0);
    const s0 = window.__hv.stamina();
    await new Promise((r) => setTimeout(r, 30000));
    return { s0, s1: window.__hv.stamina() };
  });
  check('stamina 0 -> full after 30s of rest', regen.s1 >= 95, regen);
  // (2) Break five trees bare-handed, one after another, at a
  // realistic pace (a short wait between chops so ticks pass).
  const five = await page.evaluate(async () => {
    let trees = 0, failed = 0;
    for (let n = 0; n < 5; n++) {
      const me = window.__hv.tile();
      let tree = null;
      for (let r = 1; r <= 20 && !tree; r++) for (let dy = -r; dy <= r && !tree; dy++) for (let dx = -r; dx <= r && !tree; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (window.__hv.isTree(32 + dx, 32 + dy)) { tree = { x: 32 + dx, y: 32 + dy }; }
      }
      if (!tree) break;
      window.__hv.teleport(tree.x, tree.y - 1);
      let fell = false;
      for (let i = 0; i < 8 && !fell; i++) {
        if (window.__hv.chopAt(tree.x, tree.y)) {
          if (window.__hv.treeHpAt(tree.x, tree.y) <= 0) fell = true;
        } else failed++;
        await new Promise((r) => setTimeout(r, 700));
      }
      if (fell) trees++;
    }
    return { trees, failed, wood: window.__hv.countOf('wood'), stamina: window.__hv.stamina() };
  });
  check('break five trees bare-handed without getting stuck', five.trees === 5 && five.failed === 0, five);
  console.log(fails.length ? `HV79 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV79 PASS');
  writeFileSync('probe/probe-hv79-result.txt', fails.length ? `HV79 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV79 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
