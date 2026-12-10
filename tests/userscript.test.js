// End-to-end tests for toolkit/mmr-rupeevest-toolkit.user.js on a saved real RupeeVest page.
// Run: node tests/userscript.test.js   (from the repository root; needs the NPS web Playwright install)
// The fixture (a saved RupeeVest page) is not in the repository: make it with  node tests/snapshot.js 132174 tests/fixtures/icici_bank.html
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'toolkit/mmr-rupeevest-toolkit.user.js'), 'utf8');
const FIXTURE = 'file://' + path.join(__dirname, 'fixtures/icici_bank.html');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

let passed = 0, failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (detail ? '  → ' + detail : '')); }
}

// Tampermonkey storage stand-in: lives outside the page, so it survives a new browser context
// (= closing Brave and clearing site data), like real GM storage does.
const gm = { store: {} };
async function openPage(browser, { useGM = true, localStorageSeed = null, viewport = { width: 1500, height: 950 } } = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.exposeFunction('__gmSet', (k, v) => { gm.store[k] = v; });
  await page.addInitScript(({ store, useGM, seed }) => {
    if (seed) for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v);
    if (!useGM) return;
    const mem = Object.assign({}, store);
    window.GM_getValue = (k, d) => (k in mem ? mem[k] : d);
    window.GM_setValue = (k, v) => { mem[k] = v; window.__gmSet(k, v); };
    window.GM_addValueChangeListener = () => 1;
    window.GM_registerMenuCommand = () => 1;
  }, { store: gm.store, useGM, seed: localStorageSeed });
  await page.goto(FIXTURE);
  await page.addScriptTag({ content: SCRIPT });
  await page.waitForFunction(() => window.MMRToolkit && window.MMRToolkit.stats().scans > 0);
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}

// Independent reference: fixed column positions of the real page (name, manager, AUM, %AUM, Oct, Sep, Aug, Jul).
async function reference(page, passiveTerms) {
  return page.evaluate(terms => {
    const num = t => { t = (t || '').replace(/,/g, '').trim(); const m = t.match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : 0; };
    const out = { inc20: 0, dec20: 0, new: 0, exit: 0, increase: 0, decrease: 0, hold: 0, passive: 0, rows: [] };
    document.querySelectorAll('#stock_ret_data tbody tr').forEach(tr => {
      const td = tr.children; if (td.length < 8) return;
      const first = n => { const s = td[n].querySelector('span:not([data-mmr])'); return num(s ? s.textContent : td[n].textContent); };
      const name = td[0].textContent.trim(), oct = first(4), sep = first(5);
      const passive = terms.some(t => name.toLowerCase().includes(t));
      const r = { name, oct, sep, passive };
      out.rows.push(r);
      if (passive) { out.passive++; return; }
      if (oct > 0 && sep <= 0) { out.new++; r.st = 'new'; return; }
      if (sep > 0 && oct <= 0) { out.exit++; out.dec20++; r.st = 'exit'; return; }
      if (oct <= 0 && sep <= 0) { r.st = 'none'; return; }
      if (sep < oct * 0.01) { out.new++; r.st = 'new'; r.negligible = true; return; }          // NEW from negligible
      if (oct < sep * 0.01) { out.exit++; out.dec20++; r.st = 'exit'; r.negligible = true; return; } // EXIT to negligible
      const pct = (oct - sep) / sep * 100; r.pct = pct;
      if (pct > 20) out.inc20++;
      if (pct < -20) out.dec20++;
      if (pct >= 5) { out.increase++; r.st = 'increase'; } else if (pct <= -5) { out.decrease++; r.st = 'decrease'; } else { out.hold++; r.st = 'hold'; }
    });
    return out;
  }, passiveTerms);
}

(async () => {
  const browser = await chromium.launch();
  const PASSIVE = ['index', 'etf', 'exchange traded', 'fof', 'fund of fund', 'arbitrage', 'nifty', 'sensex', 'bees'];

  console.log('1. First run on the real ICICI Bank page (starter rules)');
  let { ctx, page, errors } = await openPage(browser);
  const stats = await page.evaluate(() => window.MMRToolkit.stats());
  const set = await page.evaluate(() => window.MMRToolkit.settings());
  const ref = await reference(page, PASSIVE);
  check('loads without page errors', errors.length === 0, errors.join(' | '));
  check('starter set = 4 rules, latest vs month before', set.rules.length === 4 && set.rules.every(r => r.target === '@latest' && r.base === '@prev'));
  check(`reads all ${ref.rows.length} fund rows`, ref.rows.length > 500);
  const byName = Object.fromEntries(set.rules.map(r => [r.name, stats.rules[r.id]]));
  check(`"Bought >20%" = ${ref.inc20}`, byName['Bought >20%'] === ref.inc20, `got ${byName['Bought >20%']}`);
  check(`"Sold >20%" = ${ref.dec20} (exits count as sold)`, byName['Sold >20%'] === ref.dec20, `got ${byName['Sold >20%']}`);
  check(`"New entries" = ${ref.new}`, byName['New entries'] === ref.new, `got ${byName['New entries']}`);
  check(`"Exits" = ${ref.exit}`, byName['Exits'] === ref.exit, `got ${byName['Exits']}`);
  check('scoreboard counts match (bought/sold/new/exit/passive)',
    stats.counts.increase === ref.increase && stats.counts.decrease === ref.decrease && stats.counts.new === ref.new && stats.counts.exit === ref.exit && stats.counts.passive === ref.passive,
    JSON.stringify({ got: stats.counts, want: { increase: ref.increase, decrease: ref.decrease, new: ref.new, exit: ref.exit, passive: ref.passive } }));
  const expectedRows = ref.rows.filter(r => !r.passive && (r.st === 'new' || r.st === 'exit' || (r.pct !== undefined && Math.abs(r.pct) > 20))).length;
  const dom = await page.evaluate(() => ({
    rows: document.querySelectorAll('#stock_ret_data tr.mmr-row').length,
    names: document.querySelectorAll('#stock_ret_data td.mmr-name').length,
    badges: [...document.querySelectorAll('#stock_ret_data .mmr-badge')].map(b => b.textContent),
    passiveHighlighted: [...document.querySelectorAll('#stock_ret_data tr.mmr-row td:first-child')].filter(td => /index|etf|exchange traded/i.test(td.textContent)).length,
    scoreboard: document.getElementById('mmr-scoreboard')?.innerText || '',
  }));
  check(`${expectedRows} rows highlighted, each with a name marker`, dom.rows === expectedRows && dom.names === expectedRows, `rows ${dom.rows}, names ${dom.names}`);
  check('no index fund / ETF highlighted (passive filter)', dom.passiveHighlighted === 0, String(dom.passiveHighlighted));
  check('badges read NEW / EXIT / ▲ % / ▼ %', dom.badges.some(b => b === '✚ NEW') && dom.badges.some(b => b === '✖ EXIT') && dom.badges.some(b => /^▲ \d/.test(b)) && dom.badges.some(b => /^▼ \d/.test(b)), dom.badges.slice(0, 8).join(', '));
  check('scoreboard shows stock, months and counts', /ICICI Bank/.test(dom.scoreboard) && /Oct-26 vs Sep-26/.test(dom.scoreboard) && dom.scoreboard.includes('BOUGHT'), dom.scoreboard.slice(0, 160));
  check(`a full scan takes ${stats.lastScanMs.toFixed(1)} ms (< 150 ms)`, stats.lastScanMs < 150);
  await page.screenshot({ path: path.join(OUT, 'toolkit-normal.png'), clip: { x: 0, y: 0, width: 1500, height: 950 } });

  console.log('2. Hover popups');
  const newRow = ref.rows.findIndex(r => r.st === 'new'), incRow = ref.rows.findIndex(r => r.st === 'increase' && r.pct > 20), exitRow = ref.rows.findIndex(r => r.st === 'exit');
  async function hoverCell(rowIdx, col) {
    const cell = page.locator('#stock_ret_data tbody tr').nth(rowIdx).locator('td').nth(col);
    await cell.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await cell.hover();
    await page.waitForTimeout(260);
    return page.evaluate(() => { const p = document.getElementById('mmr-popup'); return p && p.style.display === 'block' ? p.innerText : ''; });
  }
  let pop = await hoverCell(newRow, 4);
  check(`NEW holding popup (${ref.rows[newRow].name.slice(0, 30)}…) says NEW`, /NEW/.test(pop) && /Oct-26 vs Sep-26/.test(pop), pop.replace(/\n/g, ' | ').slice(0, 200));
  pop = await hoverCell(incRow, 4);
  const wantPct = '+' + ref.rows[incRow].pct.toFixed(1) + '%';
  check(`increase popup shows ${wantPct} and BOUGHT`, pop.includes(wantPct) && /BOUGHT/.test(pop), pop.replace(/\n/g, ' | ').slice(0, 220));
  check('popup shows holding value and % of AUM for the latest month', /Holding/.test(pop) && /% of AUM/.test(pop) && /₹/.test(pop));
  check('popup includes a 4-month trend chart', await page.evaluate(() => document.querySelectorAll('#mmr-popup svg circle').length === 4));
  pop = await hoverCell(exitRow, 4);
  check('exit popup says EXITED', /EXIT/.test(pop), pop.replace(/\n/g, ' | ').slice(0, 200));
  pop = await hoverCell(incRow, 5);
  check('hovering an older month compares it with the month before it (Sep-26 vs Aug-26)', /Sep-26 vs Aug-26/.test(pop));
  const sumCell = page.locator('#stock_summary tbody tr td').nth(2);
  await page.mouse.move(0, 0); await sumCell.scrollIntoViewIfNeeded(); await sumCell.hover(); await page.waitForTimeout(260);
  pop = await page.evaluate(() => document.getElementById('mmr-popup').innerText);
  check('summary-table popup: all mutual funds total', /All mutual funds/.test(pop) && /Oct-26 vs Sep-26/.test(pop), pop.slice(0, 120));
  await page.locator('#stock_ret_data tbody tr').nth(incRow).locator('td').nth(4).click();
  await page.mouse.move(5, 5); await page.waitForTimeout(300);
  check('click pins the popup (stays after the mouse leaves)', await page.evaluate(() => document.getElementById('mmr-popup').style.display === 'block' && document.getElementById('mmr-popup').classList.contains('pinned')));
  await page.keyboard.press('Escape');
  check('Esc closes a pinned popup', await page.evaluate(() => document.getElementById('mmr-popup').style.display === 'none'));

  console.log('3. Adding rules and keeping them');
  await page.click('#mmr-toggle');
  await page.click('#mmr-panel [data-act=preset][data-i="4"]'); // Big move >50%
  await page.waitForTimeout(300);
  let s2 = await page.evaluate(() => window.MMRToolkit.settings());
  check('one click adds "Big move >50%"', s2.rules.length === 5 && s2.rules[4].op === 'either' && s2.rules[4].threshold === 50);
  const ruleCard = page.locator('#mmr-panel .mmr-rule').nth(4);
  await ruleCard.locator('[data-act=edit]').click();
  await ruleCard.locator('select[data-f=nameMode]').selectOption('include');
  await page.locator('#mmr-panel .mmr-rule').nth(4).locator('input[data-f=nameTerms]').fill('quant, dsp');
  await page.locator('#mmr-panel .mmr-rule').nth(4).locator('input[data-f=nameTerms]').press('Tab');
  await page.waitForTimeout(300);
  s2 = await page.evaluate(() => window.MMRToolkit.settings());
  check('editing a rule (fund-name filter) is saved', s2.rules[4].nameMode === 'include' && s2.rules[4].nameTerms === 'quant, dsp');
  const gmSaved = gm.store.mmr_rv_toolkit_v2 && JSON.parse(gm.store.mmr_rv_toolkit_v2);
  check('saved to Tampermonkey storage', gmSaved && gmSaved.rules.length === 5);
  const dl = page.waitForEvent('download');
  await page.click('#mmr-panel [data-act=export]');
  const exportFile = path.join(OUT, 'rules-export.json');
  await (await dl).saveAs(exportFile);
  const exported = JSON.parse(fs.readFileSync(exportFile, 'utf8'));
  check('Export rules downloads all 5 rules', exported.rules.length === 5 && exported.app === 'mmr-rupeevest-toolkit');
  const dlm = page.waitForEvent('download');
  await page.click('#mmr-panel [data-act=moves-json]');
  const movesFile = path.join(OUT, 'moves.json');
  await (await dlm).saveAs(movesFile);
  const moves = JSON.parse(fs.readFileSync(movesFile, 'utf8'));
  check('moves JSON: stock, months, counts match', moves.stock.includes('ICICI') && moves.target === 'Oct-26' && moves.base === 'Sep-26' && moves.counts.new === ref.new && moves.counts.exit === ref.exit);
  check('moves JSON: one row per bought/sold/new/exit, biggest first', moves.moves.length === ref.increase + ref.decrease + ref.new + ref.exit && Math.abs(moves.moves[0].change) >= Math.abs(moves.moves[moves.moves.length - 1].change));
  const ok = errors.length === 0;
  await ctx.close();

  ({ ctx, page, errors } = await openPage(browser)); // new context: empty localStorage, same Tampermonkey storage
  s2 = await page.evaluate(() => window.MMRToolkit.settings());
  check('rules survive a new browser session with site data cleared', s2.rules.length === 5 && s2.rules[4].nameTerms === 'quant, dsp');
  check('no page errors during editing', ok);
  await ctx.close();

  console.log('4. Migration from the v1 highlighter');
  gm.store = {};
  const legacy = [{ id: 'old1', name: 'Shares reduced >20%', targetMonth: 'May-26', baseMonth: 'Apr-26', op: 'decrease', threshold: 20, color: '#ff626f', nameMode: 'exclude', nameTerms: 'Index, ETF', enabled: true },
                  { id: 'old2', name: 'Big adds', targetMonth: 'Oct-26', baseMonth: 'Aug-26', op: 'increase', threshold: 30, color: '#123456', nameMode: 'all', nameTerms: '', enabled: true }];
  ({ ctx, page, errors } = await openPage(browser, { localStorageSeed: { rv_mmr_stock_holdings_rules_v1: JSON.stringify(legacy) } }));
  let mig = await page.evaluate(() => window.MMRToolkit.settings());
  check('v1 rules migrated with their months, filters and custom colour', mig.rules.length === 2 && mig.rules[0].target === 'May-26' && mig.rules[0].nameTerms === 'Index, ETF' && mig.rules[1].color === '#123456' && mig.rules[1].base === 'Aug-26');
  check('after migration passive funds are hidden and custom colours kept', mig.prefs.hidePassive === true && mig.prefs.fixedColors === false);
  await page.click('#mmr-toggle');
  const warnTxt = await page.locator('#mmr-panel .mmr-warn').first().innerText().catch(() => '');
  check('a rule whose month is not on the page says so', /not on this page/.test(warnTxt), warnTxt);
  await page.click('#mmr-panel .mmr-warn [data-act=relative]');
  await page.waitForTimeout(250);
  mig = await page.evaluate(() => window.MMRToolkit.settings());
  check('one click switches it to latest vs month before', mig.rules[0].target === '@latest' && mig.rules[0].base === '@prev');
  const fc = page.waitForEvent('filechooser');
  page.click('#mmr-panel [data-act=import]');
  page.once('dialog', d => d.accept()); // OK = replace
  await (await fc).setFiles(exportFile);
  await page.waitForTimeout(500);
  mig = await page.evaluate(() => window.MMRToolkit.settings());
  check('Import rules (replace) restores the exported set', mig.rules.length === 5 && mig.rules[4].nameTerms === 'quant, dsp');
  check('no page errors during migration/import', errors.length === 0, errors.join(' | '));
  await ctx.close();

  console.log('5. Table changes, presenter and focus modes');
  ({ ctx, page, errors } = await openPage(browser));
  const before = await page.evaluate(() => document.querySelectorAll('#stock_ret_data tr.mmr-row').length);
  await page.evaluate(() => { const tb = document.querySelector('#stock_ret_data tbody'); [...tb.children].reverse().forEach(r => tb.appendChild(r)); });
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => ({ n: document.querySelectorAll('#stock_ret_data tr.mmr-row').length, badges: document.querySelectorAll('#stock_ret_data .mmr-badge').length }));
  check('re-sorting the table (like clicking a header) re-applies the same highlights once', after.n === before && after.badges <= before);
  await page.waitForTimeout(2200); // let the script's startup scans (0.25 s, 0.9 s, 2 s) finish
  const scansA = (await page.evaluate(() => window.MMRToolkit.stats())).scans;
  await page.waitForTimeout(2000);
  const scansB = (await page.evaluate(() => window.MMRToolkit.stats())).scans;
  check('no rescan loop while idle', scansB === scansA, `${scansA} → ${scansB}`);
  await page.evaluate(() => { const tb = document.querySelector('#stock_ret_data tbody'); [...tb.children].slice(50).forEach(r => r.remove()); });
  await page.waitForTimeout(500);
  const afterSearch = await page.evaluate(() => window.MMRToolkit.stats());
  check('filtering rows (site search box) updates the counts', afterSearch.highlighted <= before && afterSearch.highlighted > 0);
  await ctx.close();
  ({ ctx, page, errors } = await openPage(browser));
  await page.keyboard.press('Alt+Shift+KeyP');
  await page.waitForTimeout(300);
  check('Alt+Shift+P turns presenter mode on', await page.evaluate(() => document.documentElement.classList.contains('mmr-presenter')));
  const target = page.locator('#stock_ret_data tbody tr').nth(incRow).locator('td').nth(4);
  await target.scrollIntoViewIfNeeded();
  await page.evaluate(() => { const sb = document.getElementById('mmr-scoreboard'); window.scrollTo(0, sb.getBoundingClientRect().top + scrollY - 20); });
  await page.locator('#stock_ret_data tbody tr').nth(2).locator('td').nth(4).hover();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, 'toolkit-presenter.png') });
  check('presenter popup uses bigger text', await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('mmr-popup')).fontSize) >= 15));
  await page.keyboard.press('Alt+Shift+KeyF');
  await page.waitForTimeout(300);
  const focus = await page.evaluate(() => ({ hidden: document.querySelectorAll('#stock_ret_data tr.mmr-hide').length, shown: document.querySelectorAll('#stock_ret_data tbody tr:not(.mmr-hide)').length, hl: window.MMRToolkit.stats().highlighted }));
  check('Alt+Shift+F shows only highlighted rows', focus.shown === focus.hl && focus.hidden > 0, JSON.stringify(focus));
  await page.keyboard.press('Alt+Shift+KeyF'); await page.keyboard.press('Alt+Shift+KeyP');
  check('no page errors in presenter/focus', errors.length === 0, errors.join(' | '));
  await ctx.close();

  console.log('6. Shortcuts anywhere, passive funds hidden (reported 2026-11-30)');
  ({ ctx, page, errors } = await openPage(browser));
  const searchBox = page.locator('#stock_ret_data_filter input');
  await searchBox.click();
  for (const [k, prop] of [['P', 'presenter'], ['F', 'focus'], ['H', 'highlights']]) {
    const before = (await page.evaluate(() => window.MMRToolkit.settings())).prefs[prop];
    await page.keyboard.press('Alt+Shift+Key' + k); await page.waitForTimeout(250);
    const after = (await page.evaluate(() => window.MMRToolkit.settings())).prefs[prop];
    check(`Alt/Option+Shift+${k} works with the cursor in the site's search box`, after === !before, `${before} → ${after}`);
    await page.keyboard.press('Alt+Shift+Key' + k); await page.waitForTimeout(250);
  }
  check('…and types nothing into the search box', (await searchBox.inputValue()) === '');
  await page.keyboard.press('Alt+Shift+KeyR'); await page.waitForTimeout(250);
  check('Alt/Option+Shift+R opens the rules panel and a confirmation appears', await page.evaluate(() => document.getElementById('mmr-panel').classList.contains('open') && /Rules panel open/.test(document.getElementById('mmr-toast').textContent)));
  const visPassive = () => page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tbody tr:not(.mmr-hide) td:first-child')].filter(t => /\bETF\b|index fund/i.test(t.textContent)).length);
  check(`passive funds are hidden from the table by default (${ref.passive} rows)`, await visPassive() === 0 && await page.evaluate(() => document.querySelectorAll('#stock_ret_data tr.mmr-hide').length) >= ref.passive);
  await page.locator('#mmr-panel input[data-p="hidePassive"]').click(); await page.waitForTimeout(400);
  check('one panel tick-box: unticked = passive funds shown and counted', await visPassive() > 0 && (await page.evaluate(() => window.MMRToolkit.stats())).counts.passive === 0);
  await page.locator('#mmr-panel input[data-p="hidePassive"]').click(); await page.waitForTimeout(400);
  check('ticked again = hidden and not counted', await visPassive() === 0 && (await page.evaluate(() => window.MMRToolkit.stats())).counts.passive === ref.passive);
  const termsBox = page.locator('#mmr-panel input[data-p="passive.terms"]');
  await termsBox.click(); await termsBox.press('End'); await termsBox.type(', Quant');
  await page.waitForTimeout(700);
  const quantHidden = await page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tr.mmr-hide td:first-child')].some(t => /^Quant /.test(t.textContent.trim())));
  check('editing the word list applies while typing (no need to click away)', quantHidden && await termsBox.evaluate(e => document.activeElement === e));
  await page.evaluate(() => document.querySelector('#mmr-panel').classList.remove('open'));
  // Scoreboard switches: each shows both choices, the current one filled; clicking a choice sets exactly that.
  const sw = key => page.evaluate(k => [...document.querySelectorAll(`#mmr-scoreboard [data-set="${k}"]`)].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|'), key);
  check('scoreboard shows "Passive funds: Hidden* | Shown"', await sw('hidePassive') === 'Hidden*|Shown', await sw('hidePassive'));
  await page.click('#mmr-scoreboard [data-set=hidePassive][data-val=false]'); await page.waitForTimeout(300);
  check('clicking "Shown" shows passive funds and marks Shown', await visPassive() > 0 && await sw('hidePassive') === 'Hidden|Shown*');
  await page.click('#mmr-scoreboard [data-set=hidePassive][data-val=false]'); await page.waitForTimeout(300);
  check('clicking "Shown" again changes nothing (no hidden toggling)', await visPassive() > 0 && await sw('hidePassive') === 'Hidden|Shown*');
  await page.click('#mmr-scoreboard [data-set=hidePassive][data-val=true]'); await page.waitForTimeout(300);
  check('clicking "Hidden" hides them, whatever the other switches say', await visPassive() === 0);
  await page.click('#mmr-scoreboard [data-set=highlights][data-val=false]'); await page.waitForTimeout(300);
  check('Highlights: Off removes highlights but passive funds stay hidden', await visPassive() === 0 && await page.evaluate(() => document.querySelectorAll('#stock_ret_data tr.mmr-row').length) === 0 && await sw('highlights') === 'On|Off*');
  await page.click('#mmr-scoreboard [data-set=highlights][data-val=true]'); await page.waitForTimeout(300);
  await page.click('#mmr-scoreboard [data-set=focus][data-val=true]'); await page.waitForTimeout(300);
  check('Rows: Highlighted only', await sw('focus') === 'All|Highlighted only*' && await page.evaluate(() => document.querySelectorAll('#stock_ret_data tbody tr:not(.mmr-hide)').length === window.MMRToolkit.stats().highlighted));
  await page.click('#mmr-scoreboard [data-set=focus][data-val=false]'); await page.waitForTimeout(300);
  await page.click('#mmr-scoreboard [data-set=presenter][data-val=true]'); await page.waitForTimeout(300);
  check('presenter on: the switches step aside and a clear "Exit presenter" button remains', await page.evaluate(() => getComputedStyle(document.querySelector('#mmr-scoreboard .mmr-sb-actions')).display === 'none' && getComputedStyle(document.querySelector('#mmr-scoreboard .mmr-exit-presenter')).display !== 'none'));
  await page.click('#mmr-scoreboard .mmr-exit-presenter'); await page.waitForTimeout(300);
  check('"Exit presenter" turns it off', await page.evaluate(() => !document.documentElement.classList.contains('mmr-presenter')));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  // Settings saved by v2.1 with "not counted but shown" (the state in the 7 Dec screenshot) open as Hidden.
  gm.store = { mmr_rv_toolkit_v2: JSON.stringify({ version: 2, rules: [], prefs: { highlights: false, passive: { enabled: true, hide: false, terms: 'Index, ETF, Exchange Traded, FOF, Fund of Fund, Arbitrage' } } }) };
  ({ ctx, page, errors } = await openPage(browser));
  const up = (await page.evaluate(() => window.MMRToolkit.settings())).prefs.passive;
  check('an untouched old word list is upgraded (adds Nifty, Sensex, BeES)', /Nifty, Sensex, BeES/.test(up.terms), JSON.stringify(up));
  const upPrefs = (await page.evaluate(() => window.MMRToolkit.settings())).prefs;
  check('v2.1 "not counted but shown" opens as Passive funds: Hidden', upPrefs.hidePassive === true && await page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tbody tr:not(.mmr-hide) td:first-child')].filter(t => /\bETF\b|index fund/i.test(t.textContent)).length === 0));
  await ctx.close();

  console.log('6b. Counts are exactly the rows on screen, in every switch combination (reported 2026-12-08)');
  gm.store = {};
  ({ ctx, page, errors } = await openPage(browser));
  // Independent count: read the visible rows' Oct/Sep shares straight from the table.
  const onScreen = () => page.evaluate(() => {
    const num = t => { t = (t || '').replace(/,/g, '').trim(); const m = t.match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : 0; };
    const out = { rows: 0, passive: 0, thematic: 0, increase: 0, decrease: 0, new: 0, exit: 0 };
    document.querySelectorAll('#stock_ret_data tbody tr').forEach(tr => {
      if (tr.getClientRects().length === 0) return;
      const td = tr.children; if (td.length < 8) return;
      const first = n => { const s = td[n].querySelector('span:not([data-mmr])'); return num(s ? s.textContent : td[n].textContent); };
      out.rows++;
      if (/index|etf|exchange traded|fof|fund of fund|arbitrage|nifty|sensex|bees/i.test(td[0].textContent)) out.passive++;
      else if (/banking|fin serv|financial serv|bfsi|infra|consumption|business cycle|innovation|esg|housing|rural|services|momentum|quant fund|manufactur|sector|ethical/i.test(td[0].textContent)) out.thematic++;
      const c = first(4), p = first(5);
      let st;
      if (c > 0 && p <= 0) st = 'new'; else if (p > 0 && c <= 0) st = 'exit'; else if (c <= 0 && p <= 0) st = 'none';
      else if (p < c * 0.01) st = 'new'; else if (c < p * 0.01) st = 'exit';
      else { const pct = (c - p) / p * 100; st = pct >= 5 ? 'increase' : pct <= -5 ? 'decrease' : 'hold'; }
      if (out[st] !== undefined) out[st]++;
    });
    const pills = [...document.querySelectorAll('#mmr-scoreboard .mmr-pill')].slice(0, 4).map(x => Number(x.querySelector('b').textContent));
    const sub = document.querySelector('#mmr-scoreboard small').textContent;
    return { out, pills, sub };
  });
  const setSw = async (k, v) => {
    const cur = (await page.evaluate(() => window.MMRToolkit.settings())).prefs[k];
    if (cur === v) return;
    if (k === 'presenter') await page.keyboard.press('Alt+Shift+KeyP');
    else await page.click(`#mmr-scoreboard [data-set=${k}][data-val=${v}]`);
    await page.waitForTimeout(250);
  };
  let combosOk = 0; const bad = [];
  for (const hidePassive of [true, false]) for (const hideThematic of [false, true]) for (const focus of [false, true]) for (const highlights of [true, false]) for (const presenter of [false, true]) {
    await setSw('presenter', false);
    await setSw('hidePassive', hidePassive); await setSw('hideThematic', hideThematic); await setSw('focus', focus); await setSw('highlights', highlights);
    await setSw('presenter', presenter);
    const { out, pills, sub } = await onScreen();
    const ok = (hidePassive ? out.passive === 0 : out.passive > 0)
      && (hideThematic ? out.thematic === 0 : (focus || out.thematic > 0))
      && pills.join() === [out.increase, out.decrease, out.new, out.exit].join()
      && sub.includes(`${out.rows} funds on screen`);
    if (ok) combosOk++; else bad.push(JSON.stringify({ hidePassive, hideThematic, focus, highlights, presenter, out, pills, sub }));
  }
  await setSw('presenter', false); await setSw('hideThematic', false);
  check('all 32 combinations: passive / thematic hidden ⇔ Hidden, and BOUGHT/SOLD/NEW/EXIT = the rows on screen', combosOk === 32, bad.slice(0, 2).join(' | '));
  await setSw('hidePassive', true); await setSw('focus', false); await setSw('highlights', true);
  let a = await onScreen();
  check('default view counts match the independent reference', a.pills.join() === [ref.increase, ref.decrease, ref.new, ref.exit].join(), a.pills.join());
  await setSw('focus', true); let b = await onScreen();
  check('"Highlighted only" changes the counts and says what is hidden', a.pills.join() !== b.pills.join() && /not highlighted hidden/.test(b.sub), b.sub);
  await setSw('focus', false); await setSw('hidePassive', false); b = await onScreen();
  check('passive Shown: counts go up and the line says "incl. … passive", never calls them active', b.pills[0] > a.pills[0] && /incl\. \d+ passive/.test(b.sub) && !/active/.test(b.sub), b.sub);
  await setSw('hidePassive', true);
  check('scoreboard shows the running version, so an old install is easy to spot', await page.evaluate(() => document.querySelector('#mmr-scoreboard .mmr-ver').textContent.includes('v' + window.MMRToolkit.version)));
  await setSw('focus', true);
  const mv = await page.evaluate(() => window.MMRToolkit.movesExport());
  check('moves download still counts every active fund (not only the highlighted ones)', mv.counts.bought === ref.increase && mv.counts.new === ref.new, JSON.stringify(mv.counts));
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  console.log('6c. Sector & thematic funds switch (asked 2026-12-08)');
  gm.store = {};
  ({ ctx, page, errors } = await openPage(browser));
  const visNames = () => page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tbody tr')].filter(r => r.getClientRects().length).map(r => r.children[0].textContent.trim()));
  const swT = () => page.evaluate(() => [...document.querySelectorAll('#mmr-scoreboard [data-set="hideThematic"]')].map(b => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join('|'));
  let names = await visNames();
  check('starts as "Sector/thematic: Hidden | Shown*" (nothing changes until you choose)', await swT() === 'Hidden|Shown*' && names.some(n => /Banking & Financial Services/.test(n)), await swT());
  const tBefore = await onScreen();
  await page.click('#mmr-scoreboard [data-set=hideThematic][data-val=true]'); await page.waitForTimeout(300);
  names = await visNames();
  const tAfter = await onScreen();
  check('Hidden removes banking & financial services, business cycle, infra, consumption, ESG… funds', !names.some(n => /Banking|Fin Serv|Financial Serv|BFSI|Business Cycle|Infra|Consumption|ESG|Innovation|Housing Opp|Rural Opp|Services Fund|Momentum/.test(n)), names.filter(n => /Banking|Business Cycle|Infra/.test(n)).slice(0, 3).join(', '));
  check('…but keeps diversified funds from houses whose names look similar (Bank of India Flexi Cap, Quant Flexi Cap)', names.includes('Bank of India Flexi Cap Fund-Reg(G)') && names.includes('Quant Flexi Cap Fund(G)') && names.some(n => /^HDFC Flexi Cap/.test(n)));
  check('counts drop to the funds still on screen and the line says how many are hidden', tAfter.pills.join() === [tAfter.out.increase, tAfter.out.decrease, tAfter.out.new, tAfter.out.exit].join() && tAfter.pills[0] < tBefore.pills[0] && /\d+ sector\/thematic hidden/.test(tAfter.sub), tAfter.sub);
  check('thematic funds are not highlighted while hidden', await page.evaluate(() => [...document.querySelectorAll('#stock_ret_data tr.mmr-hide td.mmr-name')].filter(t => /Banking/.test(t.textContent)).length === 0));
  const mvT = await page.evaluate(() => window.MMRToolkit.movesExport());
  check('moves download leaves hidden thematic funds out', !mvT.moves.some(m => /Banking|Business Cycle/.test(m.fund)) && mvT.counts.thematicHidden > 0, JSON.stringify(mvT.counts));
  await page.keyboard.press('Alt+Shift+KeyT'); await page.waitForTimeout(300);
  check('Alt/Option+Shift+T switches it back to Shown, with a confirmation', await swT() === 'Hidden|Shown*' && /Sector & thematic funds shown/.test(await page.evaluate(() => document.getElementById('mmr-toast').textContent)));
  await page.click('#mmr-toggle'); await page.waitForTimeout(200);
  await page.locator('#mmr-panel input[data-p="hideThematic"]').click(); await page.waitForTimeout(400);
  check('panel tick-box hides them too (same setting as the scoreboard switch)', await swT() === 'Hidden*|Shown' && !(await visNames()).some(n => /Banking/.test(n)));
  const tBox = page.locator('#mmr-panel input[data-p="thematic.terms"]');
  await tBox.click(); await tBox.evaluate(e => e.setSelectionRange(e.value.length, e.value.length)); await tBox.type(', Value'); // (End does not move the caret on a Mac)
  await page.waitForTimeout(700);
  { const vn = (await visNames()).filter(n => /Value Fund/.test(n)); const foc = await tBox.evaluate(e => document.activeElement === e); const tv = await tBox.inputValue(); check('editing the thematic word list applies while typing', vn.length === 0 && foc, JSON.stringify({ vn: vn.slice(0, 3), foc, tv: tv.slice(-30) })); }
  await page.reload(); await page.addScriptTag({ content: SCRIPT }); await page.waitForTimeout(900);
  check('the choice is remembered after reloading', (await page.evaluate(() => window.MMRToolkit.settings())).prefs.hideThematic === true && !(await visNames()).some(n => /Banking/.test(n)));
  check('passive switch still independent: passive Hidden, thematic Hidden, both gone', (await visNames()).filter(n => /\bETF\b|Index Fund/i.test(n)).length === 0);
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  console.log('6d. AMC filter');
  gm.store = {};
  ({ ctx, page, errors } = await openPage(browser));
  const amcText = () => page.evaluate(() => document.querySelector('.mmr-amc-switch').innerText.replace(/\s+/g, ' '));
  const chip = a => page.locator(`#mmr-amc [data-amc="${a}"]`);
  const allRef = (await reference(page, PASSIVE)).rows.filter(r => !r.passive);
  const tally = re => { const rs = allRef.filter(r => re.test(r.name)); const c = k => rs.filter(r => r.st === k).length; return { n: rs.length, p: [c('increase'), c('decrease'), c('new'), c('exit')] }; };
  const amcBefore = await visNames();
  check('starts on All, nothing hidden', /All/.test(await amcText()) && (await onScreen()).sub.indexOf('other AMCs') === -1);
  await page.click('#mmr-scoreboard [data-act=amc]'); await page.waitForTimeout(200);
  const chipList = await page.evaluate(() => [...document.querySelectorAll('#mmr-amc [data-amc]')].map(b => [b.dataset.amc, Number(b.querySelector('b').textContent)]));
  check('picker lists each AMC once; counts add up to the funds on screen; none unmatched', chipList.reduce((a, c) => a + c[1], 0) === amcBefore.length && new Set(chipList.map(c => c[0])).size === chipList.length && !chipList.some(c => c[0] === 'Other'), JSON.stringify(chipList.length));
  await chip('HDFC').click(); await page.waitForTimeout(300);
  const hd = tally(/^HDFC /); let vis = await visNames(), o = await onScreen();
  check(`HDFC only: ${hd.n} funds, counts match the source rows`, vis.length === hd.n && vis.every(n => /^HDFC /.test(n)) && o.pills.join() === hd.p.join(), JSON.stringify({ v: vis.length, o: o.pills, hd }));
  check('a clear sign says the filter is on', /Only HDFC/.test(await page.locator('.mmr-amc-on').innerText()) && /\d+ from other AMCs hidden/.test(o.sub), o.sub);
  await chip('SBI').click(); await page.waitForTimeout(300);
  const two = tally(/^(HDFC|SBI|Magnum) /); vis = await visNames(); o = await onScreen();
  check('adding SBI shows both (with SBI\'s Magnum SIF)', vis.length === two.n && vis.some(n => /^Magnum /.test(n)) && o.pills.join() === two.p.join(), JSON.stringify({ v: vis.length, two }));
  await page.click('#mmr-scoreboard [data-set=hideThematic][data-val=true]'); await page.waitForTimeout(300);
  check('combines with Sector/thematic: Hidden', (await visNames()).every(n => /^(HDFC|SBI|Magnum) /.test(n) && !/Banking/.test(n)) && (await visNames()).length < two.n);
  await page.click('#mmr-scoreboard [data-set=hideThematic][data-val=false]');
  await page.click('#mmr-scoreboard [data-set=focus][data-val=true]'); await page.waitForTimeout(300);
  const st6 = await page.evaluate(() => window.MMRToolkit.stats());
  check('combines with Highlighted only', (await visNames()).length === st6.highlighted && st6.highlighted > 0 && st6.highlighted < two.n);
  await page.click('#mmr-scoreboard [data-set=focus][data-val=false]');
  await page.click('#mmr-scoreboard [data-set=hidePassive][data-val=false]'); await page.waitForTimeout(300);
  check('passive Shown adds only those houses\' index funds', (await visNames()).every(n => /^(HDFC|SBI|Magnum) /.test(n)) && (await visNames()).some(n => /Index Fund/.test(n)));
  await page.click('#mmr-scoreboard [data-set=hidePassive][data-val=true]'); await page.waitForTimeout(300);
  const mvA = await page.evaluate(() => window.MMRToolkit.movesExport());
  check('moves download has only those AMCs and says so', mvA.amcs.join() === 'HDFC,SBI' && mvA.moves.every(m => /^(HDFC|SBI|Magnum) /.test(m.fund)));
  await page.locator('#mmr-amc input').click(); await page.keyboard.type('quant', { delay: 40 }); await page.waitForTimeout(300);
  check('Find an AMC narrows the list', (await page.locator('#mmr-amc [data-amc]').allInnerTexts()).map(t => t.replace(/ \d+$/, '')).join() === 'Quant,Quantum');
  await chip('Quant').click(); await chip('HDFC').count(); await page.waitForTimeout(250);
  check('Quant does not catch Quantum', (await visNames()).some(n => /^Quant /.test(n)) && !(await visNames()).some(n => /^Quantum /.test(n)));
  await page.screenshot({ path: path.join(OUT, 'amc.png') });
  await page.reload(); await page.addScriptTag({ content: SCRIPT }); await page.waitForTimeout(900);
  vis = await visNames();
  check('choice is remembered, and still clearly shown', vis.every(n => /^(HDFC|SBI|Magnum|Quant|Qsif) /.test(n)) && await page.locator('.mmr-amc-on').count() === 1, JSON.stringify([vis.length, vis.filter(n => !/^(HDFC|SBI|Magnum|Quant|Qsif) /.test(n)).slice(0, 4), await page.locator('.mmr-amc-on').count()]));
  await page.keyboard.press('Alt+Shift+KeyP'); await page.waitForTimeout(250);
  check('presenter mode still shows the sign', await page.locator('.mmr-amc-on').isVisible());
  await page.keyboard.press('Alt+Shift+KeyP'); await page.waitForTimeout(250);
  await page.click('#mmr-scoreboard .mmr-amc-switch [data-act=amc-all]'); await page.waitForTimeout(300);
  check('All brings every fund back', (await visNames()).length === amcBefore.length && await page.locator('.mmr-amc-on').count() === 0);
  await page.waitForTimeout(2200); // past the start-up scans
  const sc1 = (await page.evaluate(() => window.MMRToolkit.stats())).scans; await page.waitForTimeout(700);
  check('picker never triggers endless rescans', (await page.evaluate(() => window.MMRToolkit.stats())).scans === sc1);
  await page.setViewportSize({ width: 390, height: 800 }); await page.click('#mmr-scoreboard .mmr-amc-switch [data-act=amc]'); await chip('Axis').click(); await page.waitForTimeout(400);
  const box = await page.locator('#mmr-amc').boundingBox(), cb = await chip('Axis').boundingBox();
  check('phone: picker fits the screen with finger-sized buttons', box.x >= 0 && box.width <= 390 && cb.height >= 38, JSON.stringify(box));
  await page.locator('#mmr-scoreboard').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'amc-phone.png') });
  check('no page errors', errors.length === 0, errors.join(' | '));
  await ctx.close();

  console.log('6e. The scoreboard never jumps when a switch changes');
  for (const [w, label] of [[1500, 'wide'], [1300, 'laptop'], [1000, 'narrow'], [390, 'phone']]) {
    gm.store = {};
    ({ ctx, page, errors } = await openPage(browser, { viewport: { width: w, height: 900 } }));
    const spots = () => page.evaluate(() => { const sb = document.getElementById('mmr-scoreboard'), t = sb.getBoundingClientRect(); return JSON.stringify({ h: Math.round(t.height), p: [...sb.querySelectorAll('.mmr-main,.mmr-switch,.mmr-rules')].map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.left - t.left), Math.round(b.top - t.top), Math.round(b.width)]; }) }); });
    const start = await spots(); const moved = [];
    const set = async (k, val) => { await page.evaluate(([k, val]) => { const b = document.querySelector(`#mmr-scoreboard .mmr-switch [data-set=${k}][data-val=${val}]`); b.click(); }, [k, val]); await page.waitForTimeout(250); if (await spots() !== start) moved.push(k + '=' + val); };
    await set('hidePassive', false); await set('hideThematic', true); await set('focus', true); await set('highlights', false); await set('hidePassive', true); await set('focus', false);
    await page.evaluate(() => document.querySelector('#mmr-scoreboard [data-act=amc]').click()); await page.waitForTimeout(200);
    for (const a of ['HDFC', 'PPFAS (Parag Parikh)', 'Aditya Birla SL', 'Baroda BNP Paribas']) { await page.evaluate(a => document.querySelector(`#mmr-amc [data-amc="${a}"]`).click(), a); await page.waitForTimeout(250); if (await spots() !== start) moved.push(a); }
    check(`${label} (${w}px): counts and switches stay exactly where they were`, moved.length === 0, moved.join(', ') + ' ' + start + ' → ' + await spots());
    await page.locator('#mmr-scoreboard').screenshot({ path: path.join(OUT, `sb-${w}.png`) });
    await ctx.close();
  }

  check('colours: SOLD orange, EXIT red', (await (async () => { const b2 = await openPage(browser); const c = await b2.page.evaluate(() => window.MMRToolkit.movesExport().palette); await b2.ctx.close(); return c.SOLD + c.EXIT; })()) === '#F4A340#FF626F');
  console.log('7. Without Tampermonkey storage (fallback)');
  gm.store = {};
  ({ ctx, page, errors } = await openPage(browser, { useGM: false }));
  await page.click('#mmr-toggle');
  const note = await page.locator('#mmr-panel .mmr-note').last().innerText();
  check('falls back to site storage and tells the operator to export a backup', /Export a backup/.test(note), note);
  check('still highlights', (await page.evaluate(() => window.MMRToolkit.stats())).highlighted > 0 && errors.length === 0);
  await ctx.close();

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
