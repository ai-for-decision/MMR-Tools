// Live check on the real RupeeVest page (site scripts and DataTables running), one page load.
// Run: node tests/live.test.js [stockId]   default 132174 = ICICI Bank
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const fs = require('fs');
const path = require('path');
const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../toolkit/mmr-rupeevest-toolkit.user.js'), 'utf8');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const check = (n, c, d = '') => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + n + (c || !d ? '' : '  → ' + d)); };

(async () => {
  const id = process.argv[2] || '132174';
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 }, userAgent: 'MMR-userscript-tests/1.0 (personal testing)' })).newPage();
  const errors = [];
  page.on('pageerror', e => { if (/MMR|mmr/.test(e.stack || e.message)) errors.push(e.message); });
  await page.goto('https://www.rupeevest.com/Mutual-Fund-Holdings/' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelectorAll('#stock_ret_data tbody tr').length > 3, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.addScriptTag({ content: SCRIPT });
  await page.waitForTimeout(2600);
  const s = await page.evaluate(() => window.MMRToolkit.stats());
  console.log('Live page', id, JSON.stringify(s.counts));
  check('script runs on the live page with no errors from it', errors.length === 0, errors.join(' | '));
  check('finds the fund table and highlights rows', s.highlighted > 0);
  const marked = await page.evaluate(() => document.querySelectorAll('#stock_ret_data tr.mmr-row').length);
  // Real DataTables sort: click the Sep-26 shares header.
  await page.locator('#stock_ret_data thead th', { hasText: 'No. of Shares' }).nth(1).click();
  await page.waitForTimeout(800);
  const afterSort = await page.evaluate(() => ({ rows: document.querySelectorAll('#stock_ret_data tr.mmr-row').length, hl: window.MMRToolkit.stats().highlighted }));
  check('column sort keeps the same highlights', afterSort.rows === marked && afterSort.hl === s.highlighted, JSON.stringify({ marked, afterSort }));
  // Sorting by % of AUM works (the site's own, or the toolkit's fallback when the site's fails to start).
  const aumHead = page.locator('#stock_ret_data thead th', { hasText: '% of AUM' }).first();
  const weights = () => page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tbody tr')].filter(r => r.getClientRects().length).map(r => parseFloat(r.cells[3].innerText.replace(/,/g, ''))).filter(x => !isNaN(x)));
  const siteSort = await page.evaluate(() => document.getElementById('stock_ret_data').classList.contains('dataTable'));
  const ordered = (a, desc) => a.length > 5 && a.every((x, i) => !i || (desc ? a[i - 1] >= x : a[i - 1] <= x));
  await aumHead.click(); await page.waitForTimeout(700); const w1 = await weights();
  await aumHead.click(); await page.waitForTimeout(700); const w2 = await weights();
  check(`% of AUM sorts both ways (${siteSort ? 'site sorting' : 'toolkit fallback: site sorting did not start'})`, (ordered(w1, true) && ordered(w2, false)) || (ordered(w1, false) && ordered(w2, true)), JSON.stringify([w1.slice(0, 4), w2.slice(0, 4)]));
  const hasSearch = await page.locator('#stock_ret_data_filter input').count();
  if (!hasSearch) console.log('  - site search box missing (the site\'s table script did not start): search checks skipped');
  if (hasSearch) {
  // Real DataTables search box.
  await page.locator('#stock_ret_data_filter input').fill('Quant');
  await page.waitForTimeout(900);
  const afterSearch = await page.evaluate(() => ({ rows: document.querySelectorAll('#stock_ret_data tbody tr').length, hl: window.MMRToolkit.stats().highlighted, sb: document.getElementById('mmr-scoreboard').innerText }));
  check('site search ("Quant") narrows the rows and the counts follow', afterSearch.rows < 50 && afterSearch.hl <= s.highlighted, JSON.stringify(afterSearch).slice(0, 200));
  await page.evaluate(() => document.getElementById('mmr-scoreboard').scrollIntoView());
  await page.evaluate(() => window.scrollBy(0, -10));
  const firstHl = page.locator('#stock_ret_data tr.mmr-row td.mmr-cell').first();
  if (await firstHl.count()) { await firstHl.hover(); await page.waitForTimeout(300); }
  await page.screenshot({ path: path.join(OUT, 'live-quant.png') });
  await page.locator('#stock_ret_data_filter input').fill('');
  await page.waitForTimeout(900);
  const afterClear = await page.evaluate(() => window.MMRToolkit.stats().highlighted);
  check('clearing the search restores all highlights', afterClear === s.highlighted, `${afterClear} vs ${s.highlighted}`);
  }
  await page.click('#mmr-scoreboard [data-act=amc]'); await page.click('#mmr-amc [data-amc="HDFC"]'); await page.waitForTimeout(500);
  const amc = await page.evaluate(() => ({ names: [...document.querySelectorAll('#stock_ret_data tbody tr')].filter(r => r.getClientRects().length).map(r => r.children[0].innerText.trim()), other: !!document.querySelector('#mmr-amc [data-amc="Other"]') }));
  check('AMC filter: only HDFC funds on screen, no unmatched fund house', amc.names.length > 3 && amc.names.every(n => /^HDFC /.test(n)) && !amc.other, JSON.stringify({ n: amc.names.length, notHdfc: amc.names.filter(n => !/^HDFC /.test(n)), other: amc.other }));
  await page.evaluate(() => document.getElementById('mmr-scoreboard').scrollIntoView()); await page.screenshot({ path: path.join(OUT, 'live-amc.png') });
  await page.keyboard.press('Alt+Shift+KeyP');
  await page.evaluate(() => document.getElementById('mmr-scoreboard').scrollIntoView());
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'live-presenter.png') });
  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
