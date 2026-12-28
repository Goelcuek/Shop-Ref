// Browser smoke test for the bundled web app: node web/test/smoke.js web/dist/index.html
// Needs the `playwright` package and a Chromium build (npx playwright install chromium).
'use strict';
const { chromium } = require('playwright');
const path = require('path');

let failures = 0;
const check = (cond, msg) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + msg);
  if (!cond) failures += 1;
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const open = async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto('file://' + path.resolve(process.argv[2] || 'web/dist/index.html'));
    return page;
  };
  const p = await open(1440, 900);
  const tile = (i) => p.$eval(`#kpis .ro:nth-child(${i}) b`, (e) => e.textContent);
  const lifeMin = () => p.$eval('#kpis .ro:nth-child(6) b', (e) => +e.textContent);
  const blur = () => p.click('footer.site');

  // Every calculator and reference page renders, in both unit systems.
  for (const units of ['IMPERIAL', 'METRIC']) {
    await p.click(`[data-units="${units}"]`);
    for (const tab of ['drill', 'tap', 'turn', 'mill']) {
      await p.click(`[data-tab="${tab}"]`);
      check(await p.$$eval('#results .fold', (c) => c.length) >= 4, `${tab} results render (${units})`);
      check(await p.$$eval('#results .fold, .more, .extra', (c) => c.every((e) => !e.open)), `${tab} opens with details closed (${units})`);
    }
    await p.click('[data-tab="ref"]');
    for (const ref of await p.$$eval('[data-ref]', (els) => els.map((e) => e.dataset.ref))) {
      await p.click(`[data-ref="${ref}"]`);
      check((await p.textContent('#refContent')).trim().length > 50, `reference ${ref} renders (${units})`);
    }
    await p.click('[data-tab="mill"]');
  }

  // The pinned summary updates live while typing.
  const rpm0 = +(await tile(1));
  await p.click('[data-num="mill.diameter"]', { clickCount: 3 });
  await p.keyboard.type('6');
  const rpm1 = +(await tile(1));
  check(rpm1 > rpm0 * 1.5, `rpm rises when diameter 12 → 6 mm (${rpm0} → ${rpm1})`);
  const openRow = (key) => p.click(`[data-fold="${key}"] > summary`);
  await openRow('forces');
  await p.$eval('.details', (e) => { e.scrollTop = 900; });
  const top = await p.$eval('#kpis', (e) => e.getBoundingClientRect().top);
  check(top >= 50 && top <= 60, `key numbers stay pinned while results scroll (top ${top})`);
  check(await p.evaluate(() => window.scrollY) === 0, 'desktop page itself does not scroll');

  // Tool life: the standard recommendation gives the reference life; a faster spindle shortens it (Taylor).
  // (12 mm keeps the spindle below the machine limit, which would otherwise slow the cut and lengthen life.)
  await p.fill('[data-num="mill.diameter"]', '12');
  check(await lifeMin() === 45, 'tool life at the recommendation is the 45 min carbide basis');
  await p.$eval('[data-range="mill.speedPercent"]', (e) => { e.value = 120; e.dispatchEvent(new Event('input', { bubbles: true })); });
  check(await lifeMin() === 22, `speed +20% → ≈22 min (got ${await lifeMin()})`);
  check(await p.$eval('.more > summary', (e) => e.dataset.active) === 'speed 120%', 'closed "More options" line names the active override');
  await openRow('more-mill');
  await p.click('[data-reset="mill.speedPercent"]');
  check(await p.$eval('[data-fold="forces"]', (e) => e.open), 'opened rows stay open while inputs change');

  check(await p.evaluate(async () => {
    const row = () => document.querySelector('[data-fold="life"]');
    row().querySelector('summary').click();
    const input = document.querySelector('[data-num="mill.diameter"]');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => { setTimeout(r, 200); });
    return row().open;
  }), 'a row stays open when an input changes right after opening it');

  // Force chart: hover readout lists every series; a table view exists.
  await p.hover('#results .chart svg', { position: { x: 200, y: 80 } });
  check(await p.$eval('#results .chart .tip', (e) => e.style.display === 'block' && e.children.length === 5), 'chart hover shows angle + 4 series');
  check(await p.$$eval('#results .chart details tbody tr', (r) => r.length) >= 20, 'chart has a table view');

  // Typing is not disturbed by re-rendering.
  await p.click('[data-num="mill.diameter"]', { clickCount: 3 });
  await p.keyboard.type('6.');
  check(await p.inputValue('[data-num="mill.diameter"]') === '6.', 'trailing "." survives in a calculator field');
  await p.keyboard.type('35');
  await blur();
  check(await p.inputValue('[data-num="mill.diameter"]') === '6.35', 'value kept after blur');

  // Untouched defaults switch to round inch sizes; inch fractions parse; clearing returns to the recommendation.
  await p.click('[data-units="IMPERIAL"]');
  await p.click('[data-tab="drill"]');
  check(await p.inputValue('[data-num="drill.diameter"]') === '0.375', 'default drill becomes 3/8" in inch mode');
  check(/≈ \d+ holes/.test(await p.textContent('#kpis')), 'drilling shows holes per drill');
  await p.click('[data-tab="mill"]');
  await p.click('[data-num="mill.diameter"]', { clickCount: 3 });
  await p.keyboard.type('1/2');
  await blur();
  check(await p.inputValue('[data-num="mill.diameter"]') === '0.5', 'inch fraction 1/2 parsed');
  await p.fill('[data-num="mill.ap"]', '0.25');
  await p.fill('[data-num="mill.ap"]', '');
  check(/^auto 0\.\d+$/.test(await p.getAttribute('[data-num="mill.ap"]', 'placeholder')), 'cleared field shows the auto value');

  // Reference calculators.
  await p.click('[data-tab="ref"]');
  await p.click('[data-ref="CALCULATORS"]');
  await p.click('[data-units="METRIC"]');
  const dia = p.locator('[data-rnum="dia"]').first();
  await dia.click({ clickCount: 3 });
  await p.keyboard.type('20.');
  check(await dia.inputValue() === '20.', 'trailing "." survives in a reference field');
  await p.keyboard.type('5');
  check(/1553 rpm/.test(await p.textContent('#refContent')), '100 m/min at Ø20.5 mm = 1553 rpm');
  await p.locator('[data-rnum="base"][data-sys="IMPERIAL"]').fill('1-1/4');
  check(await p.inputValue('[data-rnum="base"][data-sys="METRIC"]') === '31.75', '1-1/4 in = 31.75 mm');
  // Countersinks: head depth (= head height) beside the pointed-tool spot depth.
  await p.click('[data-units="IMPERIAL"]');
  await p.click('[data-ref="COUNTERBORES"]');
  await p.click('[data-chip="screws"][data-v="INCH"]');
  const row516 = await p.$$eval('#refContent tr', (rows) => rows.map((r) => r.innerText).find((x) => x.startsWith('5/16') && x.includes('82')));
  check(/0\.1976/.test(row516) && /0\.3802/.test(row516), `5/16 flat head: head depth 0.1976 and spot depth 0.3802 (${row516 && row516.replace(/\s+/g, ' ')})`);
  await p.click('[data-units="METRIC"]');
  await p.click('[data-ref="FITS"]');
  check((await p.$$eval('.card h3', (h) => h.map((e) => e.innerText))).some((x) => x.includes('H7 / g6')), 'fit heading keeps the shaft letter lower-case');

  // Every milling cutter calculates; insert cutters get their own fields and defaults.
  await p.click('[data-tab="mill"]');
  const pickTool = async (id) => { await p.click('[data-action="tool"]'); await p.click(`[data-tool="${id}"]`); };
  await p.click('[data-action="tool"]');
  const types = await p.$$eval('[data-tool]', (o) => o.map((x) => x.dataset.tool));
  check(await p.$$eval('.tooltile img', (i) => new Set(i.map((x) => x.src)).size) === types.length, 'the tool picker shows a different picture for every cutter');
  await p.keyboard.press('Escape');
  check(await p.$('.modal') === null, 'Escape closes the tool picker');
  check(types.length >= 12, `${types.length} milling cutter types`);
  for (const id of types) {
    await pickTool(id);
    const ok = await p.$$eval('#kpis .ro .v', (v) => v.length === 6 && v.every((x) => /\d/.test(x.textContent)));
    check(ok, `${id} calculates`);
  }
  await pickTool('FACE_MILL_45');
  check(await p.inputValue('[data-num="mill.diameter"]') === '63', 'face mill loads its 63 mm default');
  check(await p.$('[data-num="mill.stickout"]') === null, 'shell mill has no stick-out field');
  check(await p.$('[data-num="mill.insertSize"]') !== null, 'insert size field shown');
  check(/1\.41×/.test(await p.textContent('#results')), '45° lead gives √2 chip thinning');
  await pickTool('SQUARE_END');
  for (const [tab, id] of [['drill', 'REAMER'], ['tap', 'FORM'], ['turn', 'CERAMIC']]) {
    await p.click(`[data-tab="${tab}"]`);
    await p.click('[data-action="tool"]');
    const t = await p.$(`[data-tool^="${id}"]`) || await p.$('.tooltile:not(.on)');
    const name = (await t.innerText()).trim();
    await t.click();
    check((await p.textContent('[data-action="tool"] .name')) === name, `${tab}: picking "${name}" selects it`);
  }
  await p.reload();
  await p.click('[data-tab="mill"]');

  // The 3D view draws, its dimensions follow the inputs, and clicking one goes to its input.
  await p.waitForTimeout(300);
  check(await p.$eval('body', (b) => !b.classList.contains('no-gl')), '3D view starts');
  await p.click('[data-dim="ae"]');
  check(await p.evaluate(() => document.activeElement.dataset.num) === 'mill.ae', 'clicking a dimension focuses its input');
  await p.keyboard.type('2');
  check(await p.textContent('[data-dim="ae"] b') === '2 mm', 'the drawing shows the typed width of cut');
  await p.click('.stage canvas', { position: { x: 20, y: 20 } });
  check(await p.$eval('[data-num="mill.ae"]', (e) => { e.dataset.same = '1'; return true; }), 'width of cut field present');
  await p.click('.panel .card h3');
  check(await p.$eval('[data-num="mill.ae"]', (e) => e.dataset.same === '1'), 'clicking the page does not rebuild the form');
  await p.fill('[data-num="mill.ae"]', '');

  // A typed cutting speed replaces the recommendation; clearing it brings the recommendation back.
  await p.click('[data-tab="turn"]');
  await p.click('[data-units="IMPERIAL"]');
  const autoVc = await p.getAttribute('[data-num="turn.cuttingSpeed"]', 'placeholder');
  await p.fill('[data-num="turn.cuttingSpeed"]', '600');
  check(await p.$eval('#kpis .ro:nth-child(3) b', (e) => e.textContent) === '600', `typed 600 SFM is used (auto was ${autoVc})`);
  check(await p.$eval('[data-range="turn.speedPercent"]', (e) => e.disabled), 'speed override disabled while a speed is typed');
  await p.fill('[data-num="turn.cuttingSpeed"]', '');
  check(await p.$eval('[data-range="turn.speedPercent"]', (e) => !e.disabled), 'clearing the speed re-enables the override');
  await p.click('[data-units="METRIC"]');
  await p.click('[data-tab="mill"]');

  // Material picker.
  await p.click('[data-tab="mill"]');
  await p.click('[data-action="material"]');
  await p.fill('#matSearch', 'inconel 718');
  await p.click('.matrow');
  check((await p.textContent('[data-action="material"] .name')).includes('Nickel alloy'), 'material picker selects Inconel 718');

  // Settings, inputs and opened rows survive a reload; warnings are always visible.
  await p.click('[data-units="IMPERIAL"]');
  await p.reload();
  check((await p.textContent('#kpis')).includes('IPM'), 'units persist across reload');
  check(await p.$eval('[data-fold="forces"]', (e) => e.open), 'opened rows persist across reload');
  await p.click('[data-units="METRIC"]');
  await p.fill('[data-num="mill.stickout"]', '80');
  check((await p.$$eval('#alerts .adv', (els) => els.map((e) => e.textContent))).some((a) => /Stick-out/.test(a)), 'warnings show without opening anything');

  // Phone width: no horizontal page scroll.
  const m = await open(390, 844);
  check(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll at 390 px');
  check(await m.$$eval('#kpis .ro', (k) => k.filter((e) => e.offsetParent).length) === 6, 'six key numbers on a phone');
  await m.evaluate(() => window.scrollTo(0, 1500));
  const mtop = await m.$eval('#kpis', (e) => e.getBoundingClientRect().top);
  check(mtop > 0 && mtop < 120, `phone key numbers stay pinned (top ${mtop})`);

  // Without WebGL the calculator and the picker still work.
  const plain = await chromium.launch({ args: ['--disable-3d-apis'] });
  const q = await plain.newPage();
  q.on('pageerror', (e) => errors.push('no WebGL: ' + e.message));
  await q.goto('file://' + path.resolve(process.argv[2] || 'web/dist/index.html'));
  await q.click('[data-action="tool"]');
  await q.click('[data-tool="BALL_END"]');
  check(await q.$eval('body', (b) => b.classList.contains('no-gl')) && /\d/.test(await q.textContent('#kpis .ro b')), 'works without WebGL');
  await plain.close();

  check(errors.length === 0, 'no JavaScript errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  if (failures) {
    console.log(`${failures} check(s) failed`);
    process.exit(1);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
