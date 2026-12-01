// hv113-names: every kid has a first and a last name. Eve's
// babies each get a different surname (a different lineage);
// a grandchild inherits their father's last name.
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
  const makeKid = async () => {
    await page.evaluate(() => {
      const p = window.__hv.tile();
      window.__hv.giveItem('bed', 1);
      window.__hv.equipHand('left', 'bed');
      if (window.__hv.placedBeds().length === 0) window.__hv.placeBedAt(p.x + 2, p.y);
      const et = window.__hv.eve().tile;
      window.__hv.teleport(et.x + 1, et.y);
      for (let i = 0; i < 12; i++) window.__hv.talkToEve();
      window.__hv.spendNightWithEve();
    });
    await page.evaluate(() => { document.getElementById('eve-close')?.click(); document.getElementById('eve-night-close')?.click(); });
  };
  await makeKid();
  await makeKid();
  await makeKid();
  const kids = await page.evaluate(() => window.__hv.kids().map((k) => ({ name: k.name, lastName: k.lastName, mother: k.mother, gen: k.gen })));
  check('three kids were born', kids.length >= 3, { kids });
  const allFull = kids.every((k) => k.name.includes(' ') && k.lastName && k.name.endsWith(k.lastName));
  check('every kid has a first and a last name', allFull, { kids });
  const firsts = kids.map((k) => k.name.split(' ')[0]);
  const lasts = kids.map((k) => k.lastName);
  check('every kid has a DIFFERENT first name', new Set(firsts).size === firsts.length, { firsts });
  check('every kid has a DIFFERENT last name (different lineage)', new Set(lasts).size === lasts.length, { lasts });
  // Grow them to adults, pair them up, and have a grandchild.
  await page.evaluate(() => {
    const now = window.__hv.tick();
    window.__hv.kids().forEach((k, i) => window.__hv.setKidBornTick(i, now - 6000));
    window.__hv.npcPairUp();
  });
  const couples = await page.evaluate(() => window.__hv.kids().map((k) => ({ name: k.name, lastName: k.lastName, partner: k.partner })));
  check('grown kids pair up', couples.filter((k) => k.partner).length >= 2, { couples });
  await page.evaluate(() => { window.__hv.setTick(3000); window.__hv.npcReproduce(); });
  const after = await page.evaluate(() => window.__hv.kids().map((k) => ({ name: k.name, lastName: k.lastName, mother: k.mother, partner: k.partner, gen: k.gen })));
  const grand = after.find((k) => k.gen === 2);
  check('a grandchild was born', !!grand, { after });
  if (grand) {
    const father = after.find((k) => k.name === grand.mother || k.name.split(' ')[0] === grand.mother);
    // The father is the male partner of the mother.
    const mother = after.find((k) => k.name === grand.mother || k.name.split(' ')[0] === grand.mother);
    const fatherOf = mother ? after.find((k) => k.name === mother.partner || k.name.split(' ')[0] === mother.partner) : null;
    check('the grandchild inherits the father\'s last name', !!fatherOf && grand.lastName === fatherOf.lastName, { grand, fatherOf, mother });
  }
  check('no page/console errors', errors.length === 0, { errors: errors.slice(0, 5) });
  await browser.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed === 0 ? 'hv113-names PASS' : `hv113-names FAIL (${failed})`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
