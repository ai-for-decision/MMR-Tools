// Paste-in viewer: turns a copied or saved RupeeVest page into a clean table, then runs the normal MMR tool on it.
//   One stock, all its funds  -> RupeeVest toolkit      (paste, or saved page)
//   One fund, all its stocks  -> MF Holdings            (paste, or saved page)
//   Screener                  -> your Ranker columns    (RupeeVest's own Download file)
// Only text is taken from what was brought in: no markup, scripts or links from it ever reach this page.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const LAST = 'mmr-viewer-last-v2';
const clean = t => String(t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const key = m => Number(m.slice(4)) * 12 + MON.indexOf(m.slice(0, 3));
const monthName = k => MON[k % 12] + '-' + String(Math.floor(k / 12)).padStart(2, '0');
const monthsIn = t => [...new Set((t.match(/\b[A-Z][a-z]{2}-\d{2}\b/g) || []).filter(m => MON.includes(m.slice(0, 3))))];
const backFrom = (m, n) => Array.from({ length: n }, (_, i) => monthName(key(m) - i));
const num = t => { const s = clean(t).replace(/,/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const cell = t => num(t) !== null || /^[-–—]$/.test(clean(t));
class Problem extends Error {}
const PARTIAL = 'Select the whole RupeeVest page, copy, and paste again.';

// ---------- Reading what was brought in ----------
const isFund = r => r.length >= 6 && r.length <= 16 && r[0] && r[1] && !cell(r[0]) && !cell(r[1]) && r.slice(2).every(cell); // name, manager, AUM, % of AUM, shares...
const isStock = r => r.length >= 5 && r.length <= 17 && r.length % 2 === 1 && r[0] && !cell(r[0]) && r.slice(1).every(cell);   // name, then % of AUM and shares per month
const rowsOf = t => [...t.querySelectorAll('tr')].map(tr => [...tr.children].map(c => clean(c.textContent)));

function readPage(html, text) {
  if (html) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('[data-mmr],script,style,noscript').forEach(e => e.remove()); // the toolkit's own badges too
    doc.querySelectorAll('br').forEach(b => b.replaceWith(' '));
    const tables = [...doc.querySelectorAll('table')].map(rowsOf);
    const whole = text || doc.body.textContent;
    const named = doc.getElementById('name_fund');
    const d = pick(tables, whole, named && clean(named.textContent));
    if (d) return d;
  }
  if (text) {
    const lines = text.split(/\r?\n/).map(l => l.split('\t').map(clean));
    const cut = lines.findIndex(r => /^cash & cash equivalents$/i.test(r[0] || ''));
    const d = pick([cut > 0 ? lines.slice(0, cut) : lines], text, null);
    if (d) return d;
  }
  throw new Problem(/Mutual Fund Screener|Funds selected:/.test(text || '') ? 'For the Screener, press its Download button on RupeeVest, then "Open a file" here. A copy loses its column names.' : 'No holdings found. ' + PARTIAL);
}
// Finds the real table among all of them: the one with the most matching rows.
function pick(tables, whole, fundName) {
  const best = test => tables.map(t => ({ t, rows: t.filter(test) })).sort((a, b) => b.rows.length - a.rows.length)[0] || { t: [], rows: [] };
  const funds = best(isFund), stocks = best(isStock);
  if (funds.rows.length >= stocks.rows.length && funds.rows.length) return readStockPage(funds, whole);
  if (stocks.rows.length > 2) { // other sections (cash, fund units) have fewer columns: keep the width most rows have
    const w = {}; stocks.rows.forEach(r => { w[r.length] = (w[r.length] || 0) + 1; });
    const width = Number(Object.keys(w).sort((x, y) => w[y] - w[x])[0]);
    stocks.rows = stocks.rows.filter(r => r.length === width);
  }
  if (stocks.rows.length > 2) return readFundPage(stocks, whole, fundName);
  return null;
}
const above = b => b.t.slice(0, b.t.indexOf(b.rows[0])).map(r => r.join(' ')).join(' ');
function sameWidth(rows) {
  if (rows.some(r => r.length !== rows[0].length)) throw new Problem('The rows do not all have the same columns, so nothing was loaded. ' + PARTIAL);
}
function newestFirst(months) {
  if (months.some((m, i) => i && key(m) >= key(months[i - 1]))) throw new Problem('The month columns are not newest-first as expected, so nothing was loaded.');
}
function wrongCount(n, months) { return new Problem(`The page has ${n} month columns but names ${months.length}, so nothing was loaded. ${PARTIAL}`); }

function readStockPage(b, whole) {
  // In plain text the one-line summary table sits above; keep the width most rows have.
  const widths = {}; b.rows.forEach(r => { widths[r.length] = (widths[r.length] || 0) + 1; });
  const width = Number(Object.keys(widths).sort((x, y) => widths[y] - widths[x])[0]);
  const odd = b.rows.filter(r => r.length !== width);
  if (odd.length > 1) throw new Problem('The rows do not all have the same columns, so nothing was loaded. ' + PARTIAL);
  const rows = b.rows.filter(r => r.length === width), n = width - 4;
  const s = whole.match(/Stock\s*Name\s*:\s*([^\n]+?)\s*\(As on ([^)]+)\)/i) || whole.match(/Stock\s*Name\s*:\s*([\s\S]{2,80}?)\s*\(As on ([^)]+)\)/i);
  const asOn = s ? clean(s[2]) : '';
  const e = whole.match(/Showing\s+[\d,]+\s+to\s+[\d,]+\s+of\s+([\d,]+)\s+entries/i);
  const head = b.t.slice(0, b.t.indexOf(rows[0])).filter(r => r.some(c => /fund name/i.test(c))).map(r => r.join(' ')).join(' ');
  let months = monthsIn(head), derived = false;
  if (!head && n >= 2) { // a copy from RupeeVest loses the headings, but the page says "As on 31-Oct-26"
    const m = monthsIn(asOn)[0];
    if (!m) throw new Problem('The copy has no "As on" date, so the months are unknown and nothing was loaded. ' + PARTIAL);
    months = backFrom(m, n); derived = true;
  }
  if (months.length !== n || n < 2) throw wrongCount(n, months);
  newestFirst(months);
  return { kind: 'stock', rows, months, derived, title: s ? clean(s[1]) : 'Stock', asOn, expected: e ? Number(e[1].replace(/,/g, '')) : null };
}
function readFundPage(b, whole, named) {
  sameWidth(b.rows);
  const n = (b.rows[0].length - 1) / 2, head = above(b);
  const name = named || (whole.match(/Fund Name\s*-\s*([^\n]+)/i) || [])[1] || 'Fund';
  const months = monthsIn(head);
  if (months.length && months.length !== n) throw wrongCount(n, months);
  newestFirst(months);
  const aums = months.map(m => { const x = head.match(new RegExp(m + '\\s*AUM:\\s*₹\\s*([\\d.,]+)\\s*\\(Cr')); return x ? x[1] : ''; });
  return { kind: 'fund', rows: b.rows, months, count: n, aums, title: clean(name) };
}
function readCsv(text) {
  const rows = []; let row = [], v = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(v); v = ''; }
    else if (c === '\n') { row.push(v); rows.push(row); row = []; v = ''; }
    else if (c !== '\r') v += c;
  }
  row.push(v); rows.push(row);
  const heads = rows[0].map(clean);
  if (heads[0] !== 'Funds' || !heads.some(h => /^Return/.test(h))) throw new Problem('That file is not RupeeVest’s Screener download.');
  // RupeeVest's closing note has commas of its own; the last column may too. A real row has every column.
  const data = rows.slice(1).map(r => r.map(clean)).filter(r => r.length >= heads.length && num(r[4]) !== null);
  if (!data.length) throw new Problem('That Screener file has no funds in it.');
  const last = heads.indexOf('classification');
  const bad = last > 0 ? data.filter(r => !/ : /.test(r[last] || '')).length : 0;
  if (bad) throw new Problem(`${bad} rows in that file do not line up with its columns, so nothing was loaded.`);
  return { kind: 'screener', heads, rows: data.map(r => r.slice(0, heads.length)), title: 'Screener' };
}

// ---------- Drawing ----------
function el(tag, text, cls) { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }
function say(text, cls) { $('msg').textContent = text; $('msg').className = cls || ''; }
function th(text, col, rowSpan) { const e = el('th', text, 'sortable'); if (col !== undefined) e.dataset.col = col; if (rowSpan) e.rowSpan = rowSpan; return e; }

function table(id, thead, rows, box) {
  const t = el('table'); t.id = id;
  const tbody = el('tbody');
  tbody.append(...rows.map(r => { const tr = el('tr'); r.forEach((c, i) => tr.append(el('td', c, i && cell(c) ? 'n' : undefined))); return tr; }));
  t.append(thead, tbody);
  const wrap = el('div', undefined, 'dataTables_wrapper'); wrap.append(t);
  const find = el('input'); find.id = 'find'; find.type = 'search'; find.placeholder = 'Search'; find.setAttribute('aria-label', 'Search');
  const order = [...tbody.children]; let sort = { col: -1, dir: 1 }, keep = () => true;
  const redraw = () => { const q = find.value.trim().toLowerCase(); tbody.replaceChildren(...order.filter(tr => keep(tr) && (!q || [...tr.children].slice(0, 2).map(c => c.textContent).join(' ').toLowerCase().includes(q)))); };
  let wait; find.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(redraw, 150); });
  thead.addEventListener('click', ev => {
    const h = ev.target.closest('th'); if (!h) return;
    // Column: marked, or (for cells a tool added to the second heading row) counted along that row.
    const c = h.dataset.col !== undefined ? Number(h.dataset.col) : h.parentElement === thead.rows[1] ? [...h.parentElement.children].indexOf(h) + Number(thead.dataset.lead || 0) : -1;
    if (c < 0) return;
    const val = tr => { const d = tr.children[c]; if (!d) return null; return num(d.dataset.order !== undefined ? d.dataset.order : [...d.childNodes].filter(x => !(x.hasAttribute && x.hasAttribute('data-mmr'))).map(x => x.textContent).join('')); };
    const words = order.filter(tr => val(tr) !== null).length === 0;
    sort = { col: c, dir: sort.col === c ? -sort.dir : words ? 1 : -1 };
    order.sort((a, b) => { if (words) return sort.dir * a.children[c].textContent.localeCompare(b.children[c].textContent); const x = val(a), y = val(b); return (x === null) - (y === null) || sort.dir * ((x ?? 0) - (y ?? 0)); });
    redraw();
  });
  box.append(find, wrap);
  return { filter: fn => { keep = fn; redraw(); }, find };
}
function script(src) {
  const s = el('script'); s.src = src;
  s.onerror = () => say('The table loaded but the MMR tool did not. Check your connection and reload.', 'bad');
  document.body.append(s);
}

function drawStock(d, view) {
  document.title = 'Viewer | ' + d.title;
  view.append(el('p', `Stock Name: ${d.title}${d.asOn ? ` (As on ${d.asOn})` : ''}`, 'stock'));
  const head = el('thead'), r1 = el('tr'), r2 = el('tr');
  r1.append(th('Fund Name', 0, 2), th('Fund Manager', 1, 2));
  d.months.forEach((m, i) => { const h = el('th', m); if (i === 0) h.colSpan = 3; r1.append(h); });
  ['AUM (in ₹ cr)', '% of AUM', ...d.months.map(() => 'No. of Shares')].forEach((t, i) => r2.append(th(t, i + 2)));
  head.append(r1, r2);
  table('stock_ret_data', head, d.rows, view);
  script('../toolkit/mmr-rupeevest-toolkit.user.js');
  return d.expected && d.expected !== d.rows.length
    ? [`Loaded ${d.rows.length} funds, but the page said ${d.expected}. Clear its search box and copy the whole page again.`, 'warn']
    : [`Loaded ${d.rows.length} funds · ${d.months[0]} back to ${d.months[d.months.length - 1]}.${d.derived ? ` (Months worked out from "As on ${d.asOn}".)` : ''}`, 'ok'];
}
function drawFund(d, view) {
  if (!d.months.length) { // copied headings are missing and this page shows no date, so ask
    const now = new Date(), k = (now.getFullYear() % 100) * 12 + now.getMonth();
    view.append(el('p', `${d.title}: which month is the newest column?`, 'stock'));
    const acts = el('div', undefined, 'acts');
    [1, 2, 3].forEach(i => { const b = el('button', monthName(k - i), 'btn'); b.type = 'button'; b.addEventListener('click', () => { d.months = backFrom(monthName(k - i), d.count); d.aums = d.months.map(() => ''); show(d, true); }); acts.append(b); });
    view.append(acts);
    return ['RupeeVest does not let its headings be copied. Check the newest month on its page and pick it below.', 'warn'];
  }
  document.title = 'Viewer | ' + d.title;
  const name = el('p', d.title, 'stock'); name.id = 'name_fund'; view.append(name);
  const box = el('div', undefined, 'table-responsive'); box.id = 'main_table_data'; view.append(box);
  const head = el('thead'), r1 = el('tr'), r2 = el('tr');
  head.dataset.lead = 1;
  r1.append(th('Company', 0, 2));
  d.months.forEach((m, i) => { const h = el('th', m + (d.aums[i] ? ` AUM: ₹ ${d.aums[i]} (Cr.)` : '')); h.colSpan = 2; r1.append(h); });
  d.months.forEach((m, i) => r2.append(th('% of AUM', 1 + 2 * i), th('No. of Shares', 2 + 2 * i)));
  head.append(r1, r2);
  table('stock_ret_data_1', head, d.rows, box);
  window.MMR_VIEWER = { fund: d.title };
  script('../mf-holdings/mmr-mf-holdings.user.js');
  return [`Loaded ${d.rows.length} holdings · ${d.months[0]} back to ${d.months[d.months.length - 1]}.${d.aums.some(Boolean) ? '' : ' Fund size was not in the copy, so ₹ values show as —.'}`, 'ok'];
}
const bare = t => clean(t).toLowerCase().replace(/rs\.|₹/g, '').replace(/[^a-z0-9]/g, '');
async function drawScreener(d, view) {
  // Columns and groups come from the Ranker script itself, so there is one place to edit.
  const src = await (await fetch('../ranker/mmr-ranker.user.js', { cache: 'no-cache' })).text();
  const want = JSON.parse(src.match(/const COLUMNS=(\[[^\]]*\])/)[1]);
  const menu = JSON.parse(src.match(/const MENU=(\{[\s\S]*?\n\});/)[1]);
  const groups = [...src.matchAll(/^\s+(\w+):\{[^\n]*?category:"([^"]+)",amcs:(\[[^\]]*\])/gm)].map(g => ({ id: g[1], category: g[2], houses: JSON.parse(g[3]) }));
  const missing = [];
  const cols = want.map(w => { const i = d.heads.findIndex(h => bare(h) === bare(menu[w] || w)); if (i < 0) missing.push(w); return { w, i }; }).filter(c => c.i > 0);
  const kind = d.heads.indexOf('classification');
  document.title = 'Viewer | Screener';
  const head = el('thead'), r = el('tr');
  ['Fund', ...cols.map(c => c.w)].forEach((t, i) => r.append(th(t, i)));
  head.append(r);
  const extra = new Map(), rows = d.rows.map(x => { extra.set(x[0], x); return [x[0], ...cols.map(c => x[c.i] || '-')]; });
  const pickBox = el('select'); pickBox.id = 'group'; pickBox.setAttribute('aria-label', 'Group');
  const alias = { ppfas: 'parag parikh', trust: 'trustmf' };
  const brand = h => { const b = h.replace(/ Mutual Fund$/, '').toLowerCase(); return alias[b] || b; };
  const inGroup = g => tr => { const x = extra.get(tr.children[0].textContent); return (kind < 0 || x[kind] === g.category) && g.houses.some(h => x[0].toLowerCase().startsWith(brand(h))); };
  pickBox.append(new Option(`All ${rows.length} funds`, ''));
  const tools = el('div'); tools.append(pickBox); view.append(tools);
  const t = table('mmr_screener', head, rows, view);
  const count = g => [...view.querySelectorAll('tbody tr')].filter(inGroup(g)).length;
  groups.map(g => [g, count(g)]).filter(x => x[1]).forEach(([g, n]) => pickBox.append(new Option(`Your ${g.category.split(':').pop().trim()} group (${n})`, g.id)));
  pickBox.addEventListener('change', () => { const g = groups.find(x => x.id === pickBox.value); t.filter(g ? inGroup(g) : () => true); });
  return [`Loaded ${rows.length} funds with your Ranker columns.${missing.length ? ` Not in this file: ${missing.join(', ')}.` : ''}`, missing.length ? 'warn' : 'ok'];
}

let toolLoaded = false;
async function show(d, remember) {
  if (remember) {
    let kept = false;
    try { localStorage.setItem(LAST, JSON.stringify(d)); kept = true; } catch (e) { /* private window */ }
    // A tool is already running on the previous table: start clean.
    if (toolLoaded) { if (kept) location.reload(); else say('Reload this page, then bring in the next one (private windows cannot keep it).', 'warn'); return; }
  }
  const view = $('view'); view.textContent = ''; view.hidden = false;
  toolLoaded = d.kind !== 'screener' && !!d.months.length;
  const [text, cls] = await (d.kind === 'stock' ? drawStock(d, view) : d.kind === 'fund' ? drawFund(d, view) : drawScreener(d, view));
  say(text, cls);
  $('clear').hidden = false; $('box').value = '';
}
function load(html, text) {
  Promise.resolve().then(() => /^﻿?Funds,/.test(text || '') ? readCsv(text.replace(/^﻿/, '')) : readPage(html, text)).then(d => show(d, true))
    .catch(e => say(e instanceof Problem ? e.message : 'Could not read that: ' + e.message, 'bad'));
}

document.addEventListener('paste', ev => {
  if (ev.target && ev.target.closest && ev.target.closest('#find,#mmr-panel,[data-mmr30]')) return;
  const c = ev.clipboardData; if (!c) return;
  ev.preventDefault(); load(c.getData('text/html'), c.getData('text/plain'));
});
// Phones and browsers that only type the text into the box.
$('box').addEventListener('input', () => { const t = $('box').value; if (t.length > 400) load(null, t); });
$('paste').addEventListener('click', async () => {
  try {
    const items = await navigator.clipboard.read();
    const get = async type => { for (const i of items) if (i.types.includes(type)) return (await i.getType(type)).text(); return ''; };
    load(await get('text/html'), await get('text/plain'));
  } catch (e) { $('box').focus(); say('This browser does not let the button read the clipboard. Press and hold in the box, then choose Paste.', 'warn'); }
});
const openFile = async f => { if (!f) return; const t = await f.text(); if (/^﻿?Funds,/.test(t)) load(null, t); else load(t, null); };
$('file').addEventListener('change', ev => { openFile(ev.target.files[0]); ev.target.value = ''; });
const drop = $('drop');
['dragover', 'dragleave', 'drop'].forEach(n => drop.addEventListener(n, ev => { ev.preventDefault(); drop.classList.toggle('over', n === 'dragover'); if (n === 'drop') openFile(ev.dataTransfer.files[0]); }));
$('clear').addEventListener('click', () => { try { localStorage.removeItem(LAST); } catch (e) { /* ignore */ } location.reload(); });
try { const last = JSON.parse(localStorage.getItem(LAST) || 'null'); if (last && last.rows) show(last, false); } catch (e) { /* ignore */ }
})();
