// hv118-drink: facing water and tapping an empty hand drinks
// (+20 thirst). Facing land does nothing.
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
  // Find a water tile and stand beside it, facing it.
  const spot = await page.evaluate(() => {
    const p = window.__hv.tile();
    for (let r = 1; r <= 40; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = p.x + dx, y = p.y + dy;
          if (!window.__hv.isWater(x, y)) continue;
          // A dry neighbour to stand on.
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [sx, sy] of dirs) {
            const nx = x + sx, ny = y + sy;
            if (!window.__hv.isWater(nx, ny) && !window.__hv.isTree(nx, ny)) {
              return { water: { x, y }, stand: { x: nx, y: ny } };
            }
          }
        }
      }
    }
    return null;
  });
  check('a water tile with a dry bank was found', spot !== null, { spot });
  // Face the water: step toward it (blocked, but facing turns).
  const faced = await page.evaluate((spot) => {
    window.__hv.teleport(spot.stand.x, spot.stand.y);
    window.__hv.setThirst(50);
    return { facing: window.__hv.facing(), tile: window.__hv.tile() };
  }, spot);
  // Step toward the water with the D-pad to face it.
  const dx = spot.water.x - spot.stand.x;
  const dy = spot.water.y - spot.stand.y;
  const dpad = dx === 1 ? [167, 737] : dx === -1 ? [43, 737] : dy === 1 ? [105, 799] : [105, 675];
  await page.touchscreen.tap(dpad[0], dpad[1]);
  await page.waitForTimeout(700);
  const facing = await page.evaluate(() => window.__hv.facing());
  check('the player faces the water', facing.x === dx && facing.y === dy, { facing, dx, dy });
  // Tap the empty L hand — a real tap, not a hook call.
  const before = await page.evaluate(() => window.__hv.thirst());
  await page.touchscreen.tap(233, 799); // L hand
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.__hv.thirst());
  check('tapping an empty hand while facing water drinks (+20 thirst)', after - before === 20, { before, after });
  // Facing land: the same tap does nothing to thirst.
  const land = await page.evaluate(() => {
    window.__hv.setThirst(50);
    // Face away from the water.
    const p = window.__hv.tile();
    const f = window.__hv.facing();
    window.__hv.teleport(p.x - f.x * 2, p.y - f.y * 2);
    return window.__hv.thirst();
  });
  await page.touchscreen.tap(105, 675); // face up (away)
  await page.waitForTimeout(700);
  await page.touchscreen.tap(233, 799); // L hand
  await page.waitForTimeout(300);
  const landAfter = await page.evaluate(() => window.__hv.thirst());
  check('facing land, the empty-hand tap does not drink', landAfter === 50, { land, landAfter });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv118-drink PASS' : `hv118-drink FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
