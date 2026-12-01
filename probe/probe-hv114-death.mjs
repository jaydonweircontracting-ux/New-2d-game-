// hv114-death: old age (130-160 days), bones + dropped loot on
// NPC death, and the player game-over screen with respawn.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  // Make a kid, give them stuff to carry, and age them to 160 days.
  await page.evaluate(() => {
    const p = window.__hv.tile();
    window.__hv.giveItem('bed', 1);
    window.__hv.equipHand('left', 'bed');
    window.__hv.placeBedAt(p.x + 2, p.y);
    const et = window.__hv.eve().tile;
    window.__hv.teleport(et.x + 1, et.y);
    for (let i = 0; i < 12; i++) window.__hv.talkToEve();
    window.__hv.spendNightWithEve();
    document.getElementById('eve-close')?.click();
    document.getElementById('eve-night-close')?.click();
  });
  const kid0 = await page.evaluate(() => window.__hv.kids()[0]?.name);
  check('a kid exists for the death test', !!kid0, { kid0 });
  // Give the kid wood + an axe to carry, then age them to 160 days.
  await page.evaluate(() => {
    window.__hv.setKidCarried(0, 'wood', 5);
    window.__hv.giveItem('woodAxe', 1);
    window.__hv.giveTool('kid', 'woodAxe');
    const now = window.__hv.tick();
    window.__hv.setKidBornTick(0, now - 160 * 1440);
  });
  const ageDays = await page.evaluate(() => window.__hv.kidAgeDays(0));
  check('the kid is 160 days old', ageDays !== null && Math.abs(ageDays - 160) < 1, { ageDays });
  // Force the old-age roll (it runs once a day, at tick % 1440 === 0).
  await page.evaluate(() => {
    const now = window.__hv.tick();
    window.__hv.setTick(now + (1440 - (now % 1440)));
    window.__hv.tickOldAge();
  });
  const afterDeath = await page.evaluate(() => ({
    kids: window.__hv.kids().length,
    bones: window.__hv.bones(),
    ground: window.__hv.groundItems().filter((g) => g.id === 'wood' || g.id === 'woodAxe'),
  }));
  check('the 160-day-old kid died of old age', afterDeath.kids === 0, { kids: afterDeath.kids });
  check('bones mark where they fell', afterDeath.bones.length === 1 && afterDeath.bones[0].name === kid0, { bones: afterDeath.bones });
  check('their carried wood and axe dropped on the ground', afterDeath.ground.some((g) => g.id === 'wood' && g.count === 5) && afterDeath.ground.some((g) => g.id === 'woodAxe'), { ground: afterDeath.ground });
  await page.screenshot({ path: 'probe/hv114-bones.png' });
  // --- PLAYER DEATH: a wolf kills you, game over shows, respawn works ---
  await page.evaluate(() => {
    window.__hv.damage(200);
  });
  const dead = await page.evaluate(() => ({ isDead: window.__hv.isDead(), visible: window.__hv.gameOverVisible(), lastRun: window.__hv.lastRun() }));
  check('at 0 HP the game-over screen shows', dead.isDead === true && dead.visible === true, { dead });
  check('the last run stats are recorded', !!dead.lastRun && dead.lastRun.days >= 1 && dead.lastRun.kids === 0, { lastRun: dead.lastRun });
  const statsText = await page.evaluate(() => document.getElementById('gameover-stats')?.textContent ?? '');
  check('the game-over screen shows days, level, XP and kills', statsText.includes('Days survived') && statsText.includes('Level') && statsText.includes('Animals slain'), { statsText });
  await page.screenshot({ path: 'probe/hv114-gameover.png' });
  // Respawn: back at home, full HP, world continues.
  await page.click('#gameover-respawn');
  await sleep(500);
  const respawned = await page.evaluate(() => ({ isDead: window.__hv.isDead(), visible: window.__hv.gameOverVisible(), hp: window.__hv.hp(), tile: window.__hv.tile() }));
  check('respawn brings you back alive at full HP', respawned.isDead === false && respawned.visible === false && respawned.hp === 100, { respawned });
  // The world kept ticking after respawn (timeScale back to 1).
  const t1 = await page.evaluate(() => window.__hv.tick());
  await sleep(1500);
  const t2 = await page.evaluate(() => window.__hv.tick());
  check('time resumes after respawn', t2 > t1, { t1, t2 });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv114-death PASS' : `hv114-death FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
