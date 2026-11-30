// hv78 — (1) chopping a tree by hand still works after crafting a
// table: holding on a tree while a table sits in a hand (not
// selected) must chop, not swallow the tap in a failed placement.
// Hold-to-place still works when the table IS selected.
// (2) Movement speed is the same at 1x and 100x time: Eve's
// tiles-per-tick while she has steady work is the same.
// (3) The game holds ~60fps standing still and walking.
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
  const tapTile = async (tx, ty, holdMs = 0) => {
    await page.evaluate(async ({ tx, ty, holdMs }) => {
      const px = tx * 32 + 16, py = ty * 32 + 16;
      const canvas = document.getElementById('game');
      const rect = canvas.getBoundingClientRect();
      const z = window.__hv.zoom();
      const player = window.__hv.pixel();
      const cx = rect.left + (px - player.x) * z + rect.width / 2;
      const cy = rect.top + (py - player.y) * z + rect.height / 2;
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'touch' }));
      if (holdMs > 0) await new Promise((r) => setTimeout(r, holdMs));
      canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'touch' }));
    }, { tx, ty, holdMs });
    await sleep(250);
  };
  // (1) Chop after crafting a table.
  const setup = await page.evaluate(() => {
    let tree = null;
    for (let r = 1; r <= 16 && !tree; r++) for (let dy = -r; dy <= r && !tree; dy++) for (let dx = -r; dx <= r && !tree; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.isTree(32 + dx, 32 + dy)) { tree = { x: 32 + dx, y: 32 + dy }; }
    }
    window.__hv.teleport(tree.x, tree.y - 1);
    window.__hv.giveItem('wood', 10);
    window.__hv.craft('craftingTable');
    return { tree, hands: window.__hv.hands(), sel: window.__hv.selectedHand() };
  });
  check('table lands in a hand after crafting', setup.hands.left?.id === 'craftingTable' && setup.sel === null, setup);
  // Hold 400ms on the tree with the table in hand but NOT selected.
  const hp0 = await page.evaluate((t) => window.__hv.treeHpAt(t.x, t.y), setup.tree);
  await tapTile(setup.tree.x, setup.tree.y, 400);
  const hp1 = await page.evaluate((t) => window.__hv.treeHpAt(t.x, t.y), setup.tree);
  check('hold on a tree with a table in hand still chops', hp1 < hp0, { hp0, hp1 });
  // Hold-to-place still works once the table IS selected.
  await page.evaluate(() => {
    const el = document.getElementById('hand-left');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  });
  await sleep(250);
  const placeAt = await page.evaluate(() => {
    const me = window.__hv.tile();
    for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) return { x: me.x + dx, y: me.y + dy };
    }
    return null;
  });
  await tapTile(placeAt.x, placeAt.y, 400);
  const placed = await page.evaluate(() => ({ tables: window.__hv.placedTables().length, hands: window.__hv.hands() }));
  check('hold-to-place still works when the table is selected', placed.tables >= 1 && !placed.hands.left, placed);
  // (2) Eve's speed at 1x vs 100x while she has steady work.
  const speed = async (ts) => {
    return await page.evaluate(async (ts) => {
      window.__hv.assignWork('eve', 'wood');
      window.__hv.setTimeScale(ts);
      const e0 = window.__hv.eve().tile;
      const t0 = window.__hv.tick();
      await new Promise((r) => setTimeout(r, 12000));
      const e1 = window.__hv.eve().tile;
      const t1 = window.__hv.tick();
      window.__hv.setTimeScale(1);
      window.__hv.stopWork('eve');
      const dist = Math.abs(e1.x - e0.x) + Math.abs(e1.y - e0.y);
      return { ts, ticks: t1 - t0, moved: dist, perTick: dist / Math.max(1, t1 - t0) };
    }, ts);
  };
  const s1 = await speed(1);
  const s100 = await speed(100);
  const ratio = s100.perTick / Math.max(0.01, s1.perTick);
  check('Eve moves at the same speed at 100x as at 1x', ratio < 1.5, { s1, s100, ratio: ratio.toFixed(2) });
  // (3) Frame rate.
  const fpsStill = await page.evaluate(async () => {
    let frames = 0; let rafId;
    const loop = () => { frames++; rafId = requestAnimationFrame(loop); };
    rafId = requestAnimationFrame(loop);
    await new Promise((r) => setTimeout(r, 5000));
    cancelAnimationFrame(rafId);
    return frames / 5;
  });
  check('holds ~60fps standing still', fpsStill >= 50, { fps: fpsStill.toFixed(1) });
  await page.keyboard.down('ArrowRight');
  const fpsWalk = await page.evaluate(async () => {
    let frames = 0; let rafId;
    const loop = () => { frames++; rafId = requestAnimationFrame(loop); };
    rafId = requestAnimationFrame(loop);
    await new Promise((r) => setTimeout(r, 5000));
    cancelAnimationFrame(rafId);
    return frames / 5;
  });
  await page.keyboard.up('ArrowRight');
  check('holds ~60fps while walking', fpsWalk >= 50, { fps: fpsWalk.toFixed(1) });
  console.log(fails.length ? `HV78 FAIL (${fails.length})\n  FAIL: ${fails.join(' | ')}` : 'HV78 PASS');
  writeFileSync('probe/probe-hv78-result.txt', fails.length ? `HV78 FAIL (${fails.length})\n${fails.join('\n')}\n` : 'HV78 PASS\n');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})();
