// Phone layout, one-tap bookmark and paste-in viewer.
// Run: node tests/anydevice.test.js          (add --live to also try the bookmark on the real RupeeVest page)
const { chromium, webkit, devices } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), OUT = path.join(__dirname, 'out');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'toolkit/mmr-rupeevest-toolkit.user.js'), 'utf8');
const FIX = fs.readFileSync(path.join(__dirname, 'fixtures/icici_bank.html'), 'utf8');
let passed = 0, failed = 0;
const check = (n, c, d = '') => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + n + (c || !d ? '' : '  → ' + d)); };
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { if (q.url === '/fixture') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>#stock_summary{display:block;overflow:auto}</style>' + FIX.replace(/<!doctype html>/i, '')); } let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); r.end(b); }); });
const phone = () => { const d = { ...devices['iPhone 14'] }; delete d.defaultBrowserType; return d; };
const counts = p => p.evaluate(() => window.MMRToolkit.stats().counts);
const same = (a, b) => ['increase', 'decrease', 'new', 'exit', 'passive', 'shown'].every(k => a[k] === b[k]);

(async () => {
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/`;
  const ch = await chromium.launch();
  const desk = await (await ch.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  await desk.goto('file://' + path.join(__dirname, 'fixtures/icici_bank.html'));
  await desk.addScriptTag({ content: SCRIPT }); await desk.waitForTimeout(900);
  const ref = await counts(desk);

  for (const [bn, launch] of [['Chromium phone', async () => ch], ['Safari engine phone', async () => { try { return await webkit.launch(); } catch (e) { return null; } }]]) {
    const br = await launch(); if (!br) { console.log(bn + ': not installed here, skipped'); continue; }
    console.log(bn);
    const p = await (await br.newContext(phone())).newPage(); const errs = []; p.on('pageerror', e => { if (/mmr/i.test(e.stack || e.message)) errs.push(e.message); });
    await p.goto(base + 'fixture'); await p.addScriptTag({ content: SCRIPT }); await p.waitForTimeout(1200);
    check('same numbers as on a computer', same(await counts(p), ref), JSON.stringify(await counts(p)));
    await p.evaluate(() => window.MMRToolkit.scan()); check('rescanning the narrowed table gives the same numbers', same(await counts(p), ref), JSON.stringify(await counts(p)));
    const g = await p.evaluate(() => { const t = document.getElementById('stock_ret_data'), row = [...t.querySelectorAll('tbody tr')].find(r => r.getClientRects().length); return { page: document.documentElement.scrollWidth, w: innerWidth, vis: [...row.children].map(c => c.offsetWidth > 0), heads: [...t.querySelectorAll('thead tr')].map(r => [...r.children].filter(c => c.offsetWidth).reduce((a, c) => a + c.colSpan, 0)), sb: document.getElementById('mmr-scoreboard').offsetHeight, btn: Math.min(...[...document.querySelectorAll('#mmr-scoreboard button')].filter(b => b.offsetHeight).map(b => b.offsetHeight)) }; });
    check('page does not slide sideways', g.page <= g.w && g.w === 390, JSON.stringify(g));
    check('table shows fund name and the four months only', g.vis.join() === 'true,false,false,false,true,true,true,true' && g.heads[0] === 5, JSON.stringify(g));
    check('controls take under half the screen, buttons are finger-sized', g.sb < 360 && g.btn >= 40, JSON.stringify([g.sb, g.btn]));
    const cell = p.locator('#stock_ret_data tr.mmr-row:visible td.mmr-cell:visible').first(); await cell.scrollIntoViewIfNeeded(); await cell.tap(); await p.waitForTimeout(400);
    const pop = await p.evaluate(() => { const e = document.getElementById('mmr-popup'), r = e.getBoundingClientRect(); return { on: getComputedStyle(e).display, l: r.left, rt: r.right, b: r.bottom, h: innerHeight, t: e.textContent }; });
    check('tap a share count: popup opens along the bottom, with manager', pop.on === 'block' && pop.l >= 0 && pop.rt <= g.w && pop.b <= pop.h && /Manager/.test(pop.t), JSON.stringify(pop));
    await p.screenshot({ path: path.join(OUT, `phone-${bn.split(' ')[0]}.png`) });
    await p.locator('.mmr-pop-close').tap({ timeout: 3000 }); check('✕ closes it', await p.evaluate(() => document.getElementById('mmr-popup').style.display) === 'none');
    await p.locator('#mmr-scoreboard [data-set=hidePassive][data-val=false]').tap(); await p.waitForTimeout(300); check('tap Passive: Shown works', (await counts(p)).passive === 0);
    await p.locator('#mmr-scoreboard .mmr-more').tap(); check('More reveals the Highlights switch', await p.locator('#mmr-scoreboard [data-set=highlights]').first().isVisible());
    await p.locator('#mmr-scoreboard .mmr-rules').tap(); const pan = await p.evaluate(() => { const r = document.getElementById('mmr-panel').getBoundingClientRect(); return [r.left, r.right, r.top]; });
    check('rules panel fits the screen', pan[0] >= 0 && pan[1] <= g.w && pan[2] >= 0, pan.join());
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(500);
    check('turning the phone sideways brings all columns back', await p.evaluate(() => [...document.querySelector('#stock_ret_data tbody tr:not(.mmr-hide)').children].every(c => c.offsetWidth > 0) && document.querySelectorAll('#stock_ret_data thead th')[2].colSpan === 3));
    check('no errors', !errs.length, errs.join());

    const v = await (await br.newContext(phone())).newPage(); const ve = []; v.on('pageerror', e => ve.push(e.message));
    await v.goto(base + 'viewer/');
    await v.setInputFiles('#file', { name: 'x.html', mimeType: 'text/html', buffer: Buffer.from(FIX) }); await v.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 8000 }).catch(() => {}); await v.waitForTimeout(900);
    check('viewer: saved page gives the same numbers', same(await counts(v), ref), JSON.stringify(await counts(v)) + await v.textContent('#msg'));
    check('viewer: stock name is right', /ICICI Bank/.test(await v.textContent('#mmr-scoreboard')));
    check('viewer: does not slide sideways', await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await v.evaluate(() => document.getElementById('mmr-scoreboard').scrollIntoView()); await v.screenshot({ path: path.join(OUT, `viewer-${bn.split(' ')[0]}.png`) });
    await v.reload(); await v.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 8000 }).catch(() => {}); check('viewer: last paste is still there after reload', same(await counts(v), ref));
    check('viewer: no errors', !ve.length, ve.join());
    if (br !== ch) await br.close();
  }

  console.log('Paste (real browser copy of the page)');
  const ctx = await ch.newContext({ viewport: { width: 1400, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const src = await ctx.newPage(); await src.setContent(FIX); await src.bringToFront(); await src.keyboard.press('Meta+a'); await src.keyboard.press('Meta+c'); await src.waitForTimeout(600);
  const vp = await ctx.newPage(); await vp.goto(base + 'viewer/'); await vp.bringToFront();
  const text = await vp.evaluate(() => navigator.clipboard.readText());
  await vp.click('#paste'); await vp.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 8000 }).catch(() => {}); await vp.waitForTimeout(800);
  check('Select all, Copy, Paste gives the same numbers', await vp.evaluate(() => !!window.MMRToolkit) && same(await counts(vp), ref), await vp.textContent('#msg'));
  await vp.fill('#find', 'Flexi'); await vp.waitForTimeout(700); const f = await counts(vp); check('viewer search narrows the counts', f.shown > 0 && f.shown < 80, JSON.stringify(f)); await vp.fill('#find', ''); await vp.waitForTimeout(600);
  await vp.click('#view th[data-col="0"]'); await vp.waitForTimeout(600); check('viewer sort keeps the same numbers', same(await counts(vp), ref) && await vp.evaluate(() => { const n = [...document.querySelectorAll('#stock_ret_data tbody tr td:first-child')].slice(0, 50).map(t => t.textContent); return n.every((x, i) => !i || n[i - 1].localeCompare(x) <= 0); }));
  const fresh = async () => { const p = await (await ch.newContext(phone())).newPage(); await p.goto(base + 'viewer/'); return p; };
  let t = await fresh(); await t.fill('#box', text); await t.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 8000 }).catch(() => {}); await t.waitForTimeout(800);
  check('plain-text paste (no formatting) gives the same numbers', await t.evaluate(() => !!window.MMRToolkit) && same(await counts(t), ref), await t.textContent('#msg'));
  t = await fresh(); await t.fill('#box', 'hello world '.repeat(60)); await t.waitForTimeout(300); check('wrong paste: clear message, nothing shown', /No fund holdings found/.test(await t.textContent('#msg')) && await t.locator('#view').isHidden());
  t = await fresh(); await t.fill('#box', text.replace(/Sep-26/g, '')); await t.waitForTimeout(300); check('missing month heading: refuses rather than guesses', /nothing was loaded/.test(await t.textContent('#msg')) && await t.locator('#view').isHidden(), await t.textContent('#msg'));
  t = await fresh(); const cut = text.split('\n').filter((l, i, a) => !/Nippon/.test(l)).join('\n'); await t.fill('#box', cut); await t.waitForTimeout(500); const cm = await t.textContent('#msg'); check('part of the page missing: says so', !/Showing 1 to/.test(cut) || /but the page said 812/.test(cm), cm);
  t = await fresh(); await t.setInputFiles('#file', { name: 'x.html', mimeType: 'text/html', buffer: Buffer.from(FIX.replace('SBI Nifty 50 ETF</a>', '<img src=x onerror="window.__bad=1">SBI Nifty 50 ETF</a><script>window.__bad=1</script>')) }); await t.waitForTimeout(900); check('code hidden in a saved page never runs', await t.evaluate(() => window.__bad === undefined));

  console.log('Bookmark');
  const kit = await (await ch.newContext(phone())).newPage(); await kit.goto(base + 'toolkit/'); const code = await kit.inputValue('#bmcode');
  check('install page fits a phone', await kit.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(await kit.evaluate(() => document.documentElement.scrollWidth)));
  const run = (p) => p.evaluate(c => { (0, eval)(decodeURIComponent(c.replace(/^javascript:/, ''))); }, code);
  const twice = await (await ch.newContext()).newPage(); await twice.goto('file://' + path.join(__dirname, 'fixtures/icici_bank.html')); await twice.addScriptTag({ content: SCRIPT }); await twice.waitForTimeout(600); await twice.addScriptTag({ content: SCRIPT }); await twice.waitForTimeout(600);
  check('loading twice makes one scoreboard and opens the panel', await twice.evaluate(() => document.querySelectorAll('#mmr-scoreboard').length === 1 && document.getElementById('mmr-panel').classList.contains('open')));
  if (process.argv.includes('--live')) {
    const p = await (await ch.newContext(phone())).newPage();
    await p.goto('https://www.rupeevest.com/Mutual-Fund-Holdings/132174', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.querySelectorAll('#stock_ret_data tbody tr').length > 3, null, { timeout: 40000 }); await p.waitForTimeout(1500);
    await run(p); await p.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(2500);
    const l = await p.evaluate(() => window.MMRToolkit && { v: window.MMRToolkit.version, c: window.MMRToolkit.stats().counts, w: document.documentElement.scrollWidth }); console.log('  live', JSON.stringify(l));
    check('LIVE: the bookmark runs on the real page at phone size', !!l && l.c.shown > 0 && l.w <= 390);
    await p.evaluate(() => { const e = document.getElementById('mmr-scoreboard'); scrollTo(0, e.getBoundingClientRect().top + scrollY - 70); }); await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, 'live-phone.png') });
  }
  await ch.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
