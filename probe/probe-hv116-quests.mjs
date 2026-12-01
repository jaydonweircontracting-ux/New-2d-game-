// hv116-quests: Eve gives quests, progress tracks, turning one
// in grants XP and the reward, and the next quest follows.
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
  // No quest yet.
  const none = await page.evaluate(() => window.__hv.questProgress());
  check('no quest at the start', none === null, { none });
  // Take the first quest (First Wood — bring 10 wood).
  const took = await page.evaluate(() => window.__hv.takeQuest());
  const q1 = await page.evaluate(() => window.__hv.questProgress());
  check('Eve gives the first quest: First Wood', took === true && q1?.id === 'first-wood' && q1.need === 10, { q1 });
  // Progress follows what you hold.
  const prog = await page.evaluate(() => {
    window.__hv.giveItem('wood', 7);
    return window.__hv.questProgress();
  });
  check('progress tracks the wood you hold (7/10)', prog?.have === 7, { prog });
  // Not done yet — complete fails.
  const notDone = await page.evaluate(() => window.__hv.completeQuest());
  check('turning in early fails', notDone === false, { notDone });
  // Get the rest and turn it in.
  const done = await page.evaluate(() => {
    window.__hv.giveItem('wood', 3);
    const xpBefore = window.__hv.xp();
    const ok = window.__hv.completeQuest();
    const xpAfter = window.__hv.xp();
    return { ok, xpBefore, xpAfter, woodLeft: window.__hv.countOf('wood'), completed: window.__hv.completedQuests(), next: window.__hv.questProgress() };
  });
  check('turning in 10 wood completes the quest', done.ok === true, { done });
  check('the reward is +20 XP and Eve takes the wood', done.xpAfter - done.xpBefore === 20 && done.woodLeft === 0, { done });
  check('the quest is marked complete', done.completed.includes('first-wood'), { done });
  // The next quest follows (Stone for the Hearth).
  const took2 = await page.evaluate(() => window.__hv.takeQuest());
  const q2 = await page.evaluate(() => window.__hv.questProgress());
  check('the next quest follows: Stone for the Hearth', took2 === true && q2?.id === 'stone-hearth', { q2 });
  // A hunt quest tracks kills: jump to the wolf hunt.
  const hunt = await page.evaluate(() => {
    // Finish the stone quest, then the berry quest, to reach the wolf hunt.
    window.__hv.giveItem('stone', 5);
    window.__hv.completeQuest();
    window.__hv.takeQuest();
    window.__hv.giveItem('berry', 5);
    window.__hv.completeQuest();
    window.__hv.takeQuest();
    const q = window.__hv.questProgress();
    const wolf = window.__hv.spawnAnimal('wolf', window.__hv.tile().x + 1, window.__hv.tile().y);
    // Bare hands do 2 damage; a wolf has 20 HP, so 10 hits.
    for (let i = 0; i < 10; i++) window.__hv.attackAnimal(wolf.x, wolf.y);
    return { q, huntKills: window.__hv.huntKills(), after: window.__hv.questProgress() };
  });
  check('the wolf hunt is the next quest', hunt.q?.id === 'wolf-hunt', { hunt });
  check('killing a wolf counts toward the hunt', (hunt.huntKills.wolf ?? 0) >= 1 && hunt.after?.have === 1, { hunt });
  // The Logbook shows the active quest.
  const logbook = await page.evaluate(() => {
    document.getElementById('hud')?.click();
    return document.querySelector('#menu-tab-content > div[data-content="logbook"]')?.textContent ?? '';
  });
  check('the Logbook shows the active quest', logbook.includes('Wolf Hunt'), { logbook: logbook.slice(0, 200) });
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv116-quests PASS' : `hv116-quests FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
