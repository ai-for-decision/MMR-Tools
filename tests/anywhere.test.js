// Every tool without Tampermonkey: real copies from RupeeVest in the viewer, and the bookmark on the live pages.
// Run: node tests/anywhere.test.js [--live]     Real copies live in tests/fixtures (not in the repository).
const { chromium, devices } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), FX = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8'), OUT = path.join(__dirname, 'out');
let passed = 0, failed = 0; const check = (n, c, d = '') => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + n + (c || !d ? '' : '  → ' + d)); };
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'text/plain', 'access-control-allow-origin': '*' }); r.end(b || ''); }); });
const phone = () => { const d = { ...devices['iPhone 14'] }; delete d.defaultBrowserType; return d; };
const msg = p => p.textContent('#msg');
// NSE's list in its real shape: real 30-day figures for a few stocks, padding for the rest.
const PX = { KARURVYSYA: -9.22, LAURUSLABS: 11.53, ATHERENERG: 9.43, MCX: 14.67, 'M&M': 2 }, NM = { KARURVYSYA: 'Karur Vysya Bank Limited', LAURUSLABS: 'Laurus Labs Limited', ATHERENERG: 'Ather Energy Limited', MCX: 'Multi Commodity Exchange of India Limited', 'M&M': 'Mahindra & Mahindra Limited' };
const NSE = JSON.stringify({ data: { data: [{ priority: 1, symbol: 'NIFTY TOTAL MARKET', series: null, perChange30d: 3 }, ...Object.keys(PX).map(k => ({ symbol: k, series: 'EQ', perChange30d: PX[k], date30dAgo: '09-Nov-2026', companyName: NM[k] })), ...Array.from({ length: 700 }, (_, i) => ({ symbol: 'PAD' + i, series: 'EQ', perChange30d: 1, date30dAgo: '09-Nov-2026', companyName: 'Pad ' + i }))] } });
const firePaste = (p, sel, data) => p.evaluate(([sel, data]) => { const dt = new DataTransfer(); for (const k in data) dt.setData(k, data[k]); document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, data]);

(async () => {
  await new Promise(r => srv.listen(0, r)); const base = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch();
  const fresh = async (dev = phone()) => { const p = await (await b.newContext(dev)).newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.goto(base + 'viewer/'); return p; };
  const stats = async p => { await p.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().counts, null, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(700); return p.evaluate(() => window.MMRToolkit && window.MMRToolkit.stats().counts); };
  const REF = '74,41,14,12,255', five = c => c && [c.increase, c.decrease, c.new, c.exit, c.passive].join();

  console.log('Viewer: one stock (real copies)');
  for (const [n, html, text] of [['real copy, formatted', 'holding.clip.html', 'holding.txt'], ['real copy, plain text', null, 'holding.txt']]) {
    const p = await fresh(); await firePaste(p, '#box', { ...(html ? { 'text/html': FX(html) } : {}), 'text/plain': FX(text) }); const c = await stats(p);
    check(n + ': same numbers as the live page', five(c) === REF, five(c) + ' ' + await msg(p)); check(n + ': right month and funds, says how', /812 funds · Oct-26 back to Jul-26.*worked out/.test(await msg(p)), await msg(p));
  }
  let p = await fresh(); await p.setInputFiles('#file', { name: 'a.html', mimeType: 'text/html', buffer: Buffer.from(FX('holding.html')) }); check('saved page: same numbers', five(await stats(p)) === REF, await msg(p));
  p = await fresh(); await firePaste(p, '#box', { 'text/plain': FX('holding.txt').replace(/\(As on [^)]*\)/, '') }); await p.waitForTimeout(400); check('no date on it: refuses, does not guess', /months are unknown/.test(await msg(p)) && await p.locator('#view').isHidden(), await msg(p));

  console.log('Viewer: one fund (real copies)');
  const shown = p => p.$$eval('#stock_ret_data_1 tbody tr', t => t.map(r => [...r.cells].slice(0, 9).map(c => c.innerText.trim()).join('|')));
  p = await fresh(); await p.setInputFiles('#file', { name: 'a.html', mimeType: 'text/html', buffer: Buffer.from(FX('tracker.html')) }); await p.waitForSelector('#mmr-30d-bar', { timeout: 8000 }); const saved = await shown(p);
  check('saved page: all 98 holdings, real fund name', saved.length === 98 && /TRUST/i.test(await p.innerText('#name_fund')), saved.length + ' ' + await msg(p));
  check('saved page: first row as on RupeeVest', saved[0] === 'Karur Vysya Bank Limited|2.95|32,98,118|2.12|25,32,837|2.38|23,54,663|2.62|21,89,177', saved[0]);
  await p.locator('#stock_ret_data_1 tbody tr').nth(0).locator('td').nth(2).hover(); await p.waitForTimeout(300); const pop = await p.innerText('#mmr-price-popup').catch(() => '');
  check('tap a share count: holding value and change', /₹117\.44 Cr/.test(pop) && /\+30\.2%/.test(pop), pop.replace(/\n+/g, ' '));
  await firePaste(p, '[data-mmr30=paste]', { 'text/plain': NSE }); await p.waitForTimeout(900); let bar = await p.innerText('#mmr-30d-bar');
  const exp = 2.95 * -9.22 / 100 + 2.70 * 11.53 / 100 + 2.61 * 9.43 / 100 + 2.19 * 14.67 / 100;
  check('paste NSE prices: contribution matches my own sum', bar.includes('+' + exp.toFixed(2) + ' pp'), exp.toFixed(3) + ' vs ' + bar.slice(0, 160));
  await p.locator('#stock_ret_data_1 thead th', { hasText: 'Contribution' }).click(); await p.waitForTimeout(300); check('sort by contribution: best first', /Multi Commodity/.test((await shown(p))[0]), (await shown(p))[0]);
  check('fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.evaluate(() => document.getElementById('view').scrollIntoView()); await p.screenshot({ path: OUT + '/viewer-fund.png' });
  await p.reload(); await p.waitForFunction(() => /pp/.test((document.getElementById('mmr-30d-bar') || {}).innerText || ''), null, { timeout: 8000 }).catch(() => {}); check('reload keeps the fund and the prices', /pp/.test(await p.innerText('#mmr-30d-bar').catch(() => ''))); check('no errors', !p.errs.length, p.errs.join());
  await firePaste(p, '#box', { 'text/plain': FX('holding.txt') }); await p.waitForTimeout(1500); check('then paste a stock: switches over cleanly', five(await stats(p)) === REF && !(await p.$('#stock_ret_data_1')), await msg(p));
  p = await fresh(); await firePaste(p, '#box', { 'text/html': FX('tracker.clip.html'), 'text/plain': FX('tracker.txt') }); await p.waitForTimeout(500); check('real copy (no headings): asks which month', /which month/.test(await p.innerText('#view')), await msg(p));
  await p.evaluate(() => { const b = document.querySelector('#view .acts button:nth-child(2)'); b.click(); }); await p.waitForSelector('#mmr-30d-bar', { timeout: 8000 }).catch(() => {}); const cp = await shown(p); check('then shows the same 98 holdings', cp.length === 98 && cp.join() === saved.join(), cp.length + '');
  await firePaste(p, '[data-mmr30=paste]', { 'text/plain': '{"data":1}' }); await p.waitForTimeout(300); check('wrong thing pasted as prices: clear message', /not NSE's full price list/.test(await p.innerText('#mmr-30d-bar')));

  console.log('Viewer: Screener download (real file)');
  p = await fresh(); await p.setInputFiles('#file', { name: 's.csv', mimeType: 'text/csv', buffer: Buffer.from(FX('screener.csv')) }); await p.waitForSelector('#mmr_screener', { timeout: 6000 }).catch(() => {});
  check('your Ranker columns', (await p.$$eval('#mmr_screener th', t => t.map(x => x.innerText).join())) === 'Fund,1M,3M,6M,1Y,2Y,Turnover,Mid Cap,Small Cap', await msg(p));
  const row = await p.$$eval('#mmr_screener tbody tr', t => t.map(r => [...r.cells].map(c => c.innerText).join('|')).find(x => /^Axis Innovation/.test(x))); check('right numbers for a fund', row === 'Axis Innovation Fund-Reg(G)|4.80|2.93|21.35|19.86|8.49|71|25.05|33.49', row);
  check('your Innovation group is offered', /Your Thematic group \(23\)/.test(await p.innerText('#group')), await p.innerText('#group')); check('23 funds, disclaimer left out', (await p.$$('#mmr_screener tbody tr')).length === 23);
  p = await fresh(); await firePaste(p, '#box', { 'text/plain': FX('screener.csv').split('\n')[0] + '\n' + 'x\n' }); await p.waitForTimeout(300); check('empty Screener file: clear message', /no funds/.test(await msg(p)), await msg(p));

  console.log('Pages');
  for (const u of ['', 'anywhere/', 'ranker/', 'toolkit/', 'mf-holdings/', 'viewer/']) { const q = await (await b.newContext(phone())).newPage(); const e = []; q.on('pageerror', x => e.push(x.message)); await q.goto(base + u); const r = await q.evaluate(() => ({ w: document.documentElement.scrollWidth, links: [...document.links].map(a => a.href).filter(h => h.startsWith(location.origin)) })); const bad = []; for (const l of new Set(r.links.map(x => x.split('#')[0]))) if ((await q.request.get(l)).status() !== 200) bad.push(l); check(`/${u} fits a phone, no broken links or errors`, r.w <= 390 && !bad.length && !e.length, r.w + ' ' + bad + e); }
  const aw = await b.newPage(); await aw.goto(base + 'anywhere/'); const CODE = await aw.inputValue('#bmcode'); check('bookmark code is valid', (() => { try { new Function(CODE.replace(/^javascript:/, '')); return true; } catch (e) { return false; } })() && decodeURIComponent(CODE) === CODE);

  console.log('Setup page: simple steps for each device');
  for (const [n, d, want] of [['iPhone', phone(), 'iphone'], ['Android', (() => { const x = { ...devices['Pixel 7'] }; delete x.defaultBrowserType; return x; })(), 'android'], ['computer', { viewport: { width: 1300, height: 850 } }, 'computer']]) {
    const c = await b.newContext(d); await c.grantPermissions(['clipboard-read', 'clipboard-write']); const q = await c.newPage(); await q.goto(base + 'anywhere/');
    const r = await q.evaluate(() => ({ vis: [...document.querySelectorAll('[data-panel]')].filter(x => !x.hidden).map(x => x.id).join(), w: document.documentElement.scrollWidth <= innerWidth, small: [...document.querySelectorAll('.steps li,.lead,summary')].filter(x => x.offsetHeight && parseFloat(getComputedStyle(x).fontSize) < 18).length, title: document.title }));
    check(n + ': only its own steps, big text, fits the screen, saves as "MMR"', r.vis === want && r.w && !r.small && r.title === 'MMR', JSON.stringify(r));
    if (want !== 'computer') { const btn = q.locator('#' + want + ' .copybm'); await btn.click(); await q.waitForTimeout(200); check(n + ': Copy copies the code and says what to do next', /step 2/.test(await btn.innerText()) && (await q.evaluate(() => navigator.clipboard.readText())) === CODE); }
    await q.evaluate(code => { eval(code.replace(/^javascript:/, '').replace('https://ai-for-decision.github.io/MMR-Tools/', location.origin + '/')); }, CODE); await q.waitForURL(/anywhere/); await q.waitForTimeout(400);
    check(n + ': tapping the bookmark here shows the green tick', await q.locator('#worked').isVisible()); await q.goto(base + 'anywhere/'); await q.screenshot({ path: OUT + `/setup-${want}.png`, fullPage: true }); await c.close();
  }

  console.log('Bookmark on NSE’s price list');
  const ctx = await b.newContext(phone()); const q = await ctx.newPage();
  const go = async (frag) => { await ctx.unrouteAll(); await ctx.route('https://www.nseindia.in/**', r => r.fulfill({ contentType: 'application/json', body: NSE })); await ctx.route('https://www.rupeevest.com/**', r => r.fulfill({ contentType: 'text/html', body: '<title>rv</title>' })); await q.goto('https://www.nseindia.in/api/x#mmr=' + encodeURIComponent(frag)); await q.addScriptTag({ content: fs.readFileSync(ROOT + '/mmr.js', 'utf8').replace('document.currentScript.src', JSON.stringify(base + 'mmr.js')) }); await q.waitForURL(/^https:\/\/www\.rupeevest/, { timeout: 5000 }).catch(() => {}); return q.url(); };
  let u = await go('https://www.rupeevest.com/Mutual-Fund-Portfolio-Tracker?group=small2'); check('carries the prices back to the same fund', u.startsWith('https://www.rupeevest.com/Mutual-Fund-Portfolio-Tracker?group=small2#mmr30=') && u.includes('KARURVYSYA%3A-9.22') && u.includes('M%26M%3A2'), u.slice(0, 120));
  const carried = u.split('#')[1]; u = await go('https://evil.example/x'); check('never sends you to another site', u.startsWith('https://www.rupeevest.com/'), u.slice(0, 60));

  if (process.argv.includes('--live')) {
    console.log('Bookmark on the live RupeeVest pages (phone size)');
    const site = 'https://www.rupeevest.com/', inject = async p => { await p.evaluate(src => { const s = document.createElement('script'); s.textContent = src; document.body.appendChild(s); }, fs.readFileSync(ROOT + '/mmr.js', 'utf8').replace('document.currentScript.src', '"https://ai-for-decision.github.io/MMR-Tools/mmr.js"')); };
    // Serve this checkout in place of the published site, so what is about to be pushed is what gets tested.
    const live = async () => { const c = await b.newContext({ ...phone() }); await c.route('https://ai-for-decision.github.io/MMR-Tools/**', r => { const f = path.join(ROOT, new URL(r.request().url()).pathname.replace('/MMR-Tools/', '')); r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/javascript' }); }); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => { if (/MMR|mmr/.test(e.stack || '')) p.errs.push(e.message); }); return p; };
    let p = await live(); await p.goto(site + 'Mutual-Fund-Portfolio-Tracker?group=small2#' + carried, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000); await inject(p); await p.waitForFunction(() => /pp/.test((document.getElementById('mmr-30d-bar') || {}).innerText || ''), null, { timeout: 40000 }).catch(() => {}); await p.waitForTimeout(1500);
    bar = await p.innerText('#mmr-30d-bar').catch(() => ''); check('fund page: right fund, prices carried over, contribution shown', /TRUST/i.test(await p.innerText('#name_fund')) && bar.includes('+' + exp.toFixed(2) + ' pp'), bar.slice(0, 200)); check('the prices are cleaned out of the address', !p.url().includes('mmr30'));
    check('fits the phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.screenshot({ path: OUT + '/live-fund-phone.png' });
    await inject(p); await p.waitForSelector('#mmr-menu button:has-text("DSP Multi Asset")', { timeout: 8000 }).catch(() => {}); check('tap again: menu with all 22 funds and 7 groups', (await p.$$('#mmr-menu button')).length === 1 + 7 + 22 + 1 + 2, (await p.$$('#mmr-menu button')).length + ''); check('no errors', !p.errs.length, p.errs.join()); await p.context().close();
    p = await live(); await p.goto(site + 'Mutual-Fund-Portfolio-Tracker', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.querySelector('#stock_ret_data_1.dataTable'), null, { timeout: 40000 }); await p.waitForTimeout(1500); await inject(p); await p.waitForSelector('[data-mmr30=paste]', { timeout: 10000 }).catch(() => {}); check('any fund, no link needed: works and asks for prices', /Open NSE prices/.test(await p.innerText('#mmr-30d-bar').catch(() => '')));
    await firePaste(p, '[data-mmr30=paste]', { 'text/plain': NSE }); await p.waitForFunction(() => document.querySelectorAll('#stock_ret_data_1 tbody tr:first-child td').length === 11, null, { timeout: 15000 }).catch(() => {}); check('pasting prices works there too', (await p.$$('#stock_ret_data_1 tbody tr:first-child td')).length === 11); await p.context().close();
    p = await live(); await p.goto(site + 'Mutual-Funds-India/Screener', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000); await inject(p); await p.locator('#mmr-menu button', { hasText: /^Focused$/ }).click({ timeout: 8000 }); await p.waitForFunction(() => document.querySelectorAll('#screener_table tbody tr').length === 4, null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(2000);
    check('Screener: pick Focused from the menu, your columns appear', (await p.evaluate(() => column_limit.join())) === '14,15,16,17,18,24,28,29' && (await p.$$('#screener_table tbody tr')).length === 4); await inject(p); await p.locator('#mmr-menu button', { hasText: /^Small Cap$/ }).click({ timeout: 8000 }); await p.waitForFunction(() => /Trust/i.test(document.getElementById('screener_table')?.innerText || ''), null, { timeout: 30000 }).catch(() => {}); await p.waitForTimeout(1500); check('then switch to Small Cap', /TRUST/i.test(await p.innerText('#screener_table')) && !/Focused/.test(await p.innerText('#screener_table'))); await p.context().close();
    p = await live(); await p.goto(site + 'Mutual-Fund-Holdings/132174', { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.querySelectorAll('#stock_ret_data tbody tr').length > 3, null, { timeout: 40000 }); await p.waitForTimeout(1500); await inject(p); check('stock page: toolkit runs', five(await stats(p)) === REF); await p.context().close();
  }
  await b.close(); srv.close(); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
