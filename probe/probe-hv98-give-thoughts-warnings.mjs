// hv98: give items, baby gibberish, kid food line, thought bubbles, low warnings.
import { chromium } from 'playwright-core';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
function check(name, ok, detail) { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}: ${JSON.stringify(detail)}`); }
const BABY_LINES = ['Goo goo gaa gaa!', 'Bababa… *giggles*', 'Mama! Dada! *babbles*', 'Gaga! *waves tiny hands*', 'Babababa… goo!'];
(async () => {
  const browser = await chromium.launch({ executablePath: '/home/hatch/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await page.goto('http://localhost:8902/?testmode=1', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__hv && window.__hv.tile(), { timeout: 15000 });
  await sleep(400);
  // Set up: one baby (hv84 setup — apple, table, bed, spend the night).
  await page.evaluate(() => {
    window.__hv.giveItem('goldenApple', 1);
    window.__hv.giveEveGoldenApple();
    const me = window.__hv.tile();
    window.__hv.giveItem('wood', 4);
    window.__hv.craft('craftingTable');
    outer: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceTableAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'craftingTable'); window.__hv.placeTableAt(me.x + dx, me.y + dy); break outer; }
    }
    window.__hv.giveItem('wood', 3);
    window.__hv.craft('bed');
    outer2: for (let r = 1; r <= 4; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      if (window.__hv.canPlaceBedAt(me.x + dx, me.y + dy)) { window.__hv.equipHand('right', 'bed'); window.__hv.placeBedAt(me.x + dx, me.y + dy); break outer2; }
    }
    window.__hv.spendNightWithEve();
    window.__hv.hideEveNightScene();
  });
  await sleep(500);
  // 1. Baby gibberish: the newborn talks in babbles and is labelled Baby.
  const baby = await page.evaluate(() => {
    window.__hv.talkToKid(0);
    return { isBaby: window.__hv.isBaby(0), name: document.getElementById('kid-name')?.textContent, greeting: window.__hv.kidGreeting() };
  });
  check('a baby babbles gibberish and is labelled Baby', baby.isBaby === true && baby.name?.includes('Baby') && BABY_LINES.includes(baby.greeting), baby);
  await page.evaluate(() => document.getElementById('kid-close')?.click());
  await sleep(300);
  // 2. Kid food line: what food they carry shows in their dialogue.
  const foodLine = await page.evaluate(() => {
    window.__hv.setKidCarried(0, 'berry', 2);
    window.__hv.setKidCarried(0, 'bread', 1);
    window.__hv.talkToKid(0);
    return window.__hv.kidFoodText();
  });
  check('the kid dialogue shows the food they carry', foodLine.toLowerCase().includes('berry') && foodLine.toLowerCase().includes('bread'), { foodLine });
  await page.evaluate(() => document.getElementById('kid-close')?.click());
  await sleep(300);
  // 3. Give food to Eve from the bag (real UI: Give button, bag slot, Confirm).
  // Eve wanders, so stand next to her first — talkToEve only
  // opens the dialogue within 2 tiles.
  const gaveBerry = await page.evaluate(() => {
    const et = window.__hv.eve().tile;
    window.__hv.teleport(et.x + 1, et.y);
    window.__hv.setEveNeeds(50, 100, 100);
    window.__hv.giveItem('berry', 2);
    window.__hv.talkToEve();
    return window.__hv.eveNeeds().hunger;
  });
  await page.waitForSelector('#eve-give-item', { state: 'visible', timeout: 5000 });
  await page.click('#eve-give-item');
  await sleep(300);
  await page.click('[data-give-bag="berry"]');
  await sleep(200);
  const picked = await page.evaluate(() => window.__hv.giveSelected());
  const bagBefore = await page.evaluate(() => window.__hv.countOf('berry'));
  await page.click('#give-confirm');
  await sleep(300);
  const afterBerry = await page.evaluate(() => ({ hunger: window.__hv.eveNeeds().hunger, bagBerry: window.__hv.countOf('berry'), greeting: window.__hv.eveGreeting(), panel: document.getElementById('eve-panel')?.hidden }));
  check('giving a berry from the bag feeds Eve and takes it out', picked?.id === 'berry' && afterBerry.hunger === 65 && afterBerry.bagBerry === bagBefore - 1 && afterBerry.greeting.includes('Thank you') && afterBerry.panel === false, { gaveBerry, picked, bagBefore, afterBerry });
  // 4. Give water to Eve from a hand (a full bottle in the left hand).
  await page.evaluate(() => {
    window.__hv.setEveNeeds(100, 50, 100);
    window.__hv.giveItem('waterBottleFull', 1);
    window.__hv.equipHand('left', 'waterBottleFull');
  });
  await page.click('#eve-give-item');
  await sleep(300);
  await page.click('[data-give-hand="left"]');
  await sleep(200);
  await page.click('#give-confirm');
  await sleep(300);
  const afterWater = await page.evaluate(() => ({ thirst: window.__hv.eveNeeds().thirst, hands: window.__hv.hands(), greeting: window.__hv.eveGreeting() }));
  check('giving a full bottle from a hand waters Eve and the empty bottle comes back to your hand', afterWater.thirst === 70 && afterWater.hands.left?.id === 'waterBottle' && afterWater.greeting.includes('water'), afterWater);
  await page.evaluate(() => document.getElementById('eve-close')?.click());
  await sleep(300);
  // 5. Give wood to the kid — it lands in what they carry.
  const gaveWood = await page.evaluate(() => {
    window.__hv.giveItem('wood', 3);
    window.__hv.talkToKid(0);
    return true;
  });
  await page.click('#kid-give-item');
  await sleep(300);
  await page.click('[data-give-bag="wood"]');
  await sleep(200);
  await page.click('#give-confirm');
  await sleep(300);
  const afterWood = await page.evaluate(() => ({ carried: window.__hv.kidCarried(0), bagWood: window.__hv.countOf('wood') }));
  check('giving wood to the kid puts it in what they carry', afterWood.carried.some((s) => s.id === 'wood' && s.count >= 1) && afterWood.bagWood === 2, afterWood);
  await page.evaluate(() => document.getElementById('kid-close')?.click());
  await sleep(300);
  // 6. Thought bubbles: forcing one shows the thought (and a low
  // need makes it a red warning bubble).
  const thought = await page.evaluate(() => {
    window.__hv.setEveNeeds(100, 100, 100);
    const t = window.__hv.forceThought('eve');
    return { forced: t, showing: window.__hv.thoughtText('eve') };
  });
  check('a thought bubble shows what Eve is thinking', thought.forced !== null && thought.showing !== null && thought.showing.text === thought.forced.text, thought);
  const warnThought = await page.evaluate(() => {
    window.__hv.setEveNeeds(10, 100, 100);
    const t = window.__hv.forceThought('eve');
    return { text: t.text, warn: t.warn, showing: window.__hv.thoughtText('eve') };
  });
  check('a hungry Eve thinks a red warning thought', warnThought.warn === true && warnThought.showing?.warn === true, warnThought);
  // Screenshot the bubble for a visual check.
  await page.screenshot({ path: 'probe/hv98-thought.png' });
  // 7. Player low warning: the HUD line appears and a toast fires.
  await page.evaluate(() => { window.__hv.setHunger(10); window.__hv.setThirst(100); });
  await sleep(1500);
  const playerWarn = await page.evaluate(() => ({ hud: window.__hv.hudWarn(), toast: window.__hv.toastText() }));
  check('your hunger shows a red HUD warning and a toast', playerWarn.hud.hidden === false && playerWarn.hud.text.includes('Hungry') && playerWarn.toast.text.includes('hungry'), playerWarn);
  // 8. NPC low warning: Eve running low toasts a warning.
  await page.evaluate(() => { window.__hv.setHunger(100); window.__hv.setThirst(100); window.__hv.setEveNeeds(10, 100, 100); });
  await sleep(1500);
  const npcWarn = await page.evaluate(() => window.__hv.toastText());
  check('Eve running low toasts a warning', npcWarn.text.includes('Eve') && npcWarn.text.includes('hungry') && npcWarn.warn === true, npcWarn);
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv98 PASS' : `hv98 FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
