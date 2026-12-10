// Run: node tests/mf-holdings.test.js
// Live test: real RupeeVest page + real NSE figures (captured 10 Dec 2026). Only the Tampermonkey network call is stubbed.
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const fs = require('fs');
const SCRIPT = fs.readFileSync(require('path').join(__dirname, '../mf-holdings/mmr-mf-holdings.user.js'), 'utf8');
fs.mkdirSync(__dirname + '/out', { recursive: true });
const SHOT = __dirname + '/out/mf-holdings.png';
const got = "KARURVYSYA:-9.22,LAURUSLABS:11.53,ATHERENERG:9.43,LENSKART:-1.43,ACUTAAS:10.18,MCX:14.67,CUB:-4.5,PNBHOUSING:1.75,NAVINFLUOR:24.99,GLAND:4.15,SONACOMS:4.85,SHADOWFAX:9.39,WABAG:-6.31,CEMPRO:-5.84,FEDERALBNK:2.44,JYOTICNC:14.48,RBLBANK:10.71,HONASA:12.67,WELCORP:5.44,GRANULES:5.49,SYRMA:14.51,COFORGE:9.16,DIACABS:7.44,SANSERA:13.83,RADICO:2.41,CLEANMAX:0.29,PTCIL:-4.28,AVALON:17.35,INOXINDIA:22.58,INDHOTEL:1.72,PARAS:21.05,STLTECH:-7.9,SHAILY:14.67,KIRLOSENG:5.39,DATAPATTNS:13.87,NETWEB:15.58,TDPOWERSYS:15.61,AEROFLEX:0.18,CPPLUS:5.06,ZENTEC:18.04,PERSISTENT:4.47,PAYTM:-4.42,OMNI:2.64,SJS:3.33,DIXON:0.37,BLUESTONE:-5.58,SHRIPISTON:-0.75,SAILIFE:10.25,CRAFTSMAN:21.16,PWL:15.36,MANORAMA:-8.75,SENORES:2.06,SHILPAMED:-5.69,NEULANDLAB:6.46,SUDEEPPHRM:30.97,ONESOURCE:-12.55,WEWORK:4.26,REDINGTON:-3.38,RUBICON:11.9,PRIVISCL:10.44,ANANDRATHI:2.46,THELEELA:9.56,ASTERDM:7.33,MTARTECH:30.34,SKYGOLD:-3.56,CARTRADE:-2.33,HINDCOPPER:-6.67,ETERNAL:11.42,NAM-INDIA:-6.62,MANAPPURAM:-17.19,PARADEEP:-0.13,PIRAMALFIN:-11.34,RRKABEL:-13.92,UJJIVANSFB:-10.9,ABCAPITAL:2.12,LTF:-2.37,ECLERX:4.28,DEEPAKFERT:24.28,GABRIEL:3.11,ARVIND:6.52,DELHIVERY:6.76,GROWW:5.53,AMBER:10.33,SOLARINDS:5.76,FSL:-0.99,IXIGO:-1.8,KIMS:5.15,CCL:1.39,THANGAMAYL:-13.28,EBGNG:-9.11";
const single = { DHOOTTRANS: 7.49, MILKYMIST: 7.04, INDOMIM: 14.24, RENTOMOJO: -2.16, KANOHAR: -1.84, AUGMONT: 1.81, KARAMTARA: -2.76, SFCTECH: 5.99 };
const map = Object.fromEntries(got.split(',').map(x => { const i = x.lastIndexOf(':'); return [x.slice(0, i), Number(x.slice(i + 1))]; }));

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => { if (ok) pass++; else fail++; console.log((ok ? '  ok   ' : '  FAIL ') + name + (detail !== '' ? '  -> ' + detail : '')); };
const toNum = t => parseFloat(t.replace('−', '-'));
const barHas = text => new RegExp(text);

(async () => {
  const browser = await chromium.launch();

  const open = async (group, mode) => {
    const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, userAgent: 'MMR-userscript-tests/1.0 (personal testing)' });
    const p = await ctx.newPage();
    p.errs = [];
    p.on('pageerror', e => { if (/MMR|mmr|GM_|contribution/i.test(e.stack || '')) p.errs.push(e.message); });
    await p.addInitScript(({ map, single, mode }) => {
      window.__mode = mode; window.__req = [];
      const mem = {};
      window.GM_getValue = (k, d) => (k in mem ? JSON.parse(mem[k]) : d);
      window.GM_setValue = (k, v) => { mem[k] = JSON.stringify(v); };
      window.GM_xmlhttpRequest = o => {
        window.__req.push([Date.now(), o.url]);
        setTimeout(() => {
          if (window.__mode === 'down') return o.onload({ status: 403, responseText: 'no' });
          const ok = j => o.onload({ status: 200, responseText: JSON.stringify(j) });
          const u = new URL(o.url), fn = u.searchParams.get('functionName'), sy = u.searchParams.get('symbol');
          if (fn === 'getIndicesData') {
            const d = [{ priority: 1, symbol: 'NIFTY TOTAL MARKET', series: null, perChange30d: 3 }];
            for (const k in map) d.push({ symbol: k, series: 'EQ', perChange30d: map[k], date30dAgo: '09-Nov-2026' });
            for (let i = 0; i < 650; i++) d.push({ symbol: 'PAD' + i, series: 'EQ', perChange30d: 1, date30dAgo: '09-Nov-2026' });
            return ok({ data: { data: d } });
          }
          if (fn === 'getMetaData') return ok({ activeSeries: ['BE'] });
          if (fn === 'getYearwiseData') {
            const k = sy.replace(/(EQ|BE)N$/, ''), be = /BEN$/.test(sy);
            if (k === 'SFCTECH' && !be) return ok([]);
            return ok(k in single ? [{ one_month_chng_per: single[k] }] : []);
          }
          return o.onload({ status: 200, responseText: '<html>' });
        }, 60);
      };
    }, { map, single, mode });
    await p.goto('https://www.rupeevest.com/Mutual-Fund-Portfolio-Tracker?group=' + group, { waitUntil: 'domcontentloaded' });
    await p.addScriptTag({ content: SCRIPT });
    return p;
  };
  const bar = (p) => p.evaluate(() => { const e = document.getElementById('mmr-30d-bar'); return e ? e.innerText : ''; });
  const waitBar = (p, yes, no, ms = 60000) => p.waitForFunction(([y, n]) => { const e = document.getElementById('mmr-30d-bar'); const t = e ? e.innerText : ''; return new RegExp(y).test(t) && !(n && new RegExp(n).test(t)); }, [yes, no || ''], { timeout: ms });

  // 1. Normal run
  let p = await open('small2', 'ok');
  await waitBar(p, 'stocks added');
  console.log('first paint: ' + (await bar(p)).split('\n')[0]);
  await waitBar(p, 'stocks added', 'fetching', 90000);
  await p.waitForTimeout(500);
  const fund = await p.innerText('#name_fund');
  check('right fund is on screen', /TRUST/i.test(fund), fund);
  const rows = await p.$$eval('#stock_ret_data_1 tbody tr', trs => trs.map(r => [...r.cells].map(c => c.innerText.trim())));
  check('every row has 11 cells', rows.every(r => r.length === 11), rows.length + ' rows');

  // Independent recompute from the page's own weights and NSE's figures
  const sym = await p.evaluate(async () => {
    const m = await (await fetch('/mf_stock_portfolio/get_search_data_stock', { headers: { 'X-Requested-With': 'XMLHttpRequest' } })).json();
    const mp = {};
    m.stock_data_search.forEach(x => { mp[x.fincode] = x.stock_search.split('|')[2].trim(); });
    return [...document.querySelectorAll('#stock_ret_data_1 tbody tr')].map(r => { const a = r.querySelector('a'); return a ? mp[a.getAttribute('href').split('/').pop()] : null; });
  });
  const bad = []; let total = 0, cover = 0, held = 0, unpriced = [];
  rows.forEach((r, i) => {
    const w = parseFloat(r[1]);
    const v = sym[i] in map ? map[sym[i]] : single[sym[i]];
    if (isNaN(w)) { if (r[10] !== '—') bad.push(r); return; }
    held++;
    if (v === undefined) { unpriced.push(r[0]); if (r[9] !== '—') bad.push(r); return; }
    total += w * v / 100; cover += w;
    if (Math.abs(toNum(r[9]) - v) > 0.006 || Math.abs(toNum(r[10]) - w * v / 100) > 0.0051) bad.push([r[0], r[1], r[9], r[10], v]);
  });
  check('every 30D and contribution matches my own recompute', bad.length === 0, held + ' held, ' + unpriced.length + ' unpriced ' + JSON.stringify(bad.slice(0, 3)));
  const text = await bar(p);
  console.log(text);
  check('bar total matches', text.replace('−', '-').includes((total > 0 ? '+' : '') + total.toFixed(2) + ' pp'), total.toFixed(3) + ', covers ' + cover.toFixed(1));
  const rq = await p.evaluate(() => window.__req);
  check('NSE requests at least 2 s apart', rq.slice(1).every((x, i) => x[0] - rq[i][0] > 1900), rq.length + ' requests');
  const head = await p.$$eval('#stock_ret_data_1 thead tr', t => t.map(r => [...r.cells].reduce((a, c) => a + c.colSpan, 0)).join('/'));
  check('header columns add up', head === '11/10', head);

  // Sorting and search through the site's own table plugin
  const col = () => p.$$eval('#stock_ret_data_1 tbody tr', t => t.map(r => r.cells[10].dataset.order));
  const inOrder = (a, desc) => { const n = a.filter(x => x !== '').map(Number), k = a.indexOf(''); return n.every((x, i) => !i || (desc ? n[i - 1] >= x : n[i - 1] <= x)) && (k < 0 || a.slice(k).every(x => x === '')); };
  const th = p.locator('#stock_ret_data_1 thead th', { hasText: 'Contribution' });
  await th.click(); await p.waitForTimeout(300);
  check('click sorts high to low, blanks last', inOrder(await col(), true));
  await p.evaluate(() => { document.getElementById('srch-term').scrollIntoView(); scrollBy(0, -8); });
  await p.hover('#stock_ret_data_1 tbody tr:nth-child(3) td:nth-child(11)'); await p.waitForTimeout(300);
  console.log('new popup: ' + (await p.innerText('#mmr-price-popup')).replace(/\n+/g, ' | '));
  await p.screenshot({ path: SHOT });
  await th.click(); await p.waitForTimeout(300);
  check('click again sorts low to high, blanks last', inOrder(await col(), false));
  await p.fill('#stock_ret_data_1_filter input', 'bank'); await p.waitForTimeout(300);
  check('search still works', (await p.$$('#stock_ret_data_1 tbody tr')).length < 10);
  await p.fill('#stock_ret_data_1_filter input', ''); await p.waitForTimeout(300);

  // v2.3 features
  await p.hover('#stock_ret_data_1 tbody tr:nth-child(3) td:nth-child(3)'); await p.waitForTimeout(250);
  console.log('share popup: ' + (await p.innerText('#mmr-price-popup')).replace(/\n+/g, ' | '));
  const oldest = await p.evaluate(() => [...document.querySelectorAll('#stock_ret_data_1 tbody tr')].findIndex(r => /\d/.test(r.cells[8].innerText)) + 1);
  await p.hover('#stock_ret_data_1 tbody tr:nth-child(' + oldest + ') td:nth-child(9)'); await p.waitForTimeout(250);
  const om = (await p.innerText('#mmr-price-popup')).replace(/\n+/g, ' | ');
  check('oldest month no longer says NEW', !/NEW/.test(om), om);
  await p.hover('#stock_ret_data_1 thead tr:first-child th:nth-child(2)'); await p.waitForTimeout(250);
  check('AUM header popup still works', /AUM/.test(await p.innerText('#mmr-price-popup')));
  check('one watermark', (await p.$$('#mmr-fund-watermark')).length === 1);

  // Another fund loaded in place
  await p.evaluate(() => genrate_tracker(13049));
  await p.waitForFunction(() => /Axis/i.test(document.getElementById('name_fund').innerText) && /stocks added/.test((document.getElementById('mmr-30d-bar') || {}).innerText || ''), null, { timeout: 40000 });
  const lastHead = await p.$$eval('#stock_ret_data_1 thead tr:first-child th', t => t[t.length - 1].innerText);
  check('columns come back when another fund is loaded', lastHead.startsWith('Last 30'), lastHead.replace(/\n/g, ' '));
  check('no script errors', p.errs.length === 0, p.errs.join(' | '));
  await p.close();

  // 2. NSE refusing
  p = await open('small2', 'down');
  await waitBar(p, 'not available', '', 90000);
  console.log('NSE down: ' + await bar(p));
  check('table untouched when NSE is down', (await p.$$eval('#stock_ret_data_1 tbody tr', t => t[0].cells.length)) === 9);
  await p.evaluate(() => { window.__mode = 'ok'; });
  await p.click('[data-mmr30=refresh]');
  await waitBar(p, 'stocks added', '', 40000);
  check('"try again" recovers', true);

  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
