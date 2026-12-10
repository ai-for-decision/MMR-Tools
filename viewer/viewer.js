// Holdings viewer: turns a pasted or saved RupeeVest stock page into a clean table, then runs the normal toolkit on it.
// Only text is taken from what was pasted: no markup, scripts or links from it ever reach this page.
(function () {
'use strict';
const $ = id => document.getElementById(id);
const LAST = 'mmr-viewer-last-v1';
const TOOLKIT = '../toolkit/mmr-rupeevest-toolkit.user.js';
const clean = t => String(t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const key = m => Number(m.slice(4)) * 12 + MON.indexOf(m.slice(0, 3));
const monthsIn = t => [...new Set((t.match(/\b[A-Z][a-z]{2}-\d{2}\b/g) || []).filter(m => MON.includes(m.slice(0, 3))))];
const num = t => { const s = clean(t).replace(/,/g, ''); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
class Problem extends Error {}

function meta(text) {
  const m = text.match(/Stock\s*Name\s*:\s*([^\n]+?)\s*\(As on ([^)]+)\)/i) || text.match(/([^\n]{2,80}?)\s*\(As on ([^)]+)\)/i);
  const e = text.match(/Showing\s+[\d,]+\s+to\s+[\d,]+\s+of\s+([\d,]+)\s+entries/i);
  return { stock: m ? clean(m[1]) : '', asOn: m ? clean(m[2]) : '', expected: e ? Number(e[1].replace(/,/g, '')) : null };
}
// A fund row is: name, manager, AUM, % of AUM, then one share count per month.
function fundRows(rows) {
  return rows.map(r => r.map(clean)).filter(r => r.length >= 6 && r.length <= 16 && r[0] && !/^fund name$/i.test(r[0]) && r.slice(4).every(c => num(c) !== null));
}
function build(rows, months, text) {
  if (!rows.length) throw new Problem('No fund holdings found. Select the whole RupeeVest stock page (not just part of it), copy, and paste again.');
  const n = rows[0].length - 4;
  if (rows.some(r => r.length !== n + 4)) throw new Problem('The rows do not all have the same columns, so nothing was loaded. Copy the whole page and try again.');
  if (months.length !== n || n < 2) throw new Problem(`The paste has ${n} month column${n === 1 ? '' : 's'} but names ${months.length} month${months.length === 1 ? '' : 's'}, so nothing was loaded. Copy the whole page, including the table heading.`);
  return Object.assign({ rows, months }, meta(text));
}
function fromHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('[data-mmr],script,style,noscript').forEach(e => e.remove()); // drop the toolkit's own badges
  const table = [...doc.querySelectorAll('table')].find(t => /fund name/i.test(t.textContent) && /fund manager/i.test(t.textContent));
  if (!table) return null;
  const trs = [...table.querySelectorAll('tr')].map(tr => [...tr.children].map(c => clean(c.textContent)));
  const rows = fundRows(trs);
  const first = trs.findIndex(r => rows.length && r[0] === rows[0][0]);
  const months = monthsIn(trs.slice(0, Math.max(0, first)).map(r => r.join(' ')).join(' '));
  return build(rows, months, doc.body.textContent);
}
function fromText(text) {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex(l => /fund name/i.test(l)); // the summary table sits above this line
  const rows = h < 0 ? [] : fundRows(lines.slice(h).map(l => l.split('\t')));
  const head = h < 0 ? '' : lines.slice(h, h + 12).filter(l => !fundRows([l.split('\t')]).length).join(' ');
  return build(rows, monthsIn(head), text);
}

function el(tag, text, cls) { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; }
function say(text, cls) { $('msg').textContent = text; $('msg').className = cls || ''; }

function show(d, remember) {
  document.title = 'Holdings viewer | ' + (d.stock || 'Stock');
  const view = $('view'); view.textContent = ''; view.hidden = false;
  view.append(el('p', `Stock Name: ${d.stock || 'Stock'}${d.asOn ? ` (As on ${d.asOn})` : ''}`, 'stock'));
  const find = el('input'); find.id = 'find'; find.type = 'search'; find.placeholder = 'Search funds'; find.setAttribute('aria-label', 'Search funds');
  const wrap = el('div', undefined, 'dataTables_wrapper');
  const table = el('table'); table.id = 'stock_ret_data';
  const thead = el('thead'), r1 = el('tr'), r2 = el('tr'), tbody = el('tbody');
  ['Fund Name', 'Fund Manager'].forEach((t, i) => { const th = el('th', t, 'sortable'); th.rowSpan = 2; th.dataset.col = i; r1.append(th); });
  d.months.forEach((m, i) => { const th = el('th', m); if (i === 0) th.colSpan = 3; r1.append(th); });
  ['AUM (in ₹ cr)', '% of AUM', ...d.months.map(() => 'No. of Shares')].forEach((t, i) => { const th = el('th', t, 'sortable'); th.dataset.col = i + 2; r2.append(th); });
  thead.append(r1, r2);
  const trs = d.rows.map(r => { const tr = el('tr'); r.forEach((c, i) => tr.append(el('td', c, i > 1 ? 'n' : undefined))); return { tr, r }; });
  tbody.append(...trs.map(t => t.tr));
  table.append(thead, tbody); wrap.append(table); view.append(find, wrap);

  let order = trs.slice(), sort = { col: -1, dir: 1 };
  const redraw = () => { const q = find.value.trim().toLowerCase(); tbody.replaceChildren(...order.filter(t => !q || (t.r[0] + ' ' + t.r[1]).toLowerCase().includes(q)).map(t => t.tr)); };
  let wait; find.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(redraw, 150); });
  thead.addEventListener('click', ev => {
    const th = ev.target.closest('th[data-col]'); if (!th) return;
    const c = Number(th.dataset.col); sort = { col: c, dir: sort.col === c ? -sort.dir : c > 1 ? -1 : 1 };
    order.sort((a, b) => sort.dir * (c > 1 ? (num(a.r[c]) ?? -1) - (num(b.r[c]) ?? -1) : a.r[c].localeCompare(b.r[c])));
    redraw();
  });

  const short = d.expected && d.expected !== d.rows.length;
  say(short ? `Loaded ${d.rows.length} funds, but the page said ${d.expected}. Clear its search box and copy the whole page again.` : `Loaded ${d.rows.length} funds · ${d.months[0]} back to ${d.months[d.months.length - 1]}.`, short ? 'warn' : 'ok');
  $('clear').hidden = false; $('box').value = '';
  if (remember) { try { localStorage.setItem(LAST, JSON.stringify(d)); } catch (e) { /* private window */ } }
  if (!document.getElementById('mmr-toolkit-script')) {
    const s = el('script'); s.id = 'mmr-toolkit-script'; s.src = TOOLKIT;
    s.onerror = () => say('The table loaded but the highlights did not. Check your connection and reload.', 'bad');
    document.body.append(s);
  }
}
function load(html, text) {
  try {
    let d = null, err = null;
    if (html) { try { d = fromHtml(html); } catch (e) { err = e; } }
    if (!d && text) { try { d = fromText(text); } catch (e) { err = err || e; } }
    if (!d) throw err || new Problem('No fund holdings found in that. Copy the whole RupeeVest stock page.');
    d.months = d.months.slice();
    if (d.months.some((m, i) => i && key(m) >= key(d.months[i - 1]))) throw new Problem('The month columns are not newest-first as expected, so nothing was loaded.');
    show(d, true);
  } catch (e) { say(e instanceof Problem ? e.message : 'Could not read that: ' + e.message, 'bad'); }
}

document.addEventListener('paste', ev => {
  if (ev.target && ev.target.closest && ev.target.closest('#find,#mmr-panel')) return;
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
const openFile = async f => { if (f) load(await f.text(), null); };
$('file').addEventListener('change', ev => { openFile(ev.target.files[0]); ev.target.value = ''; });
const drop = $('drop');
['dragover', 'dragleave', 'drop'].forEach(n => drop.addEventListener(n, ev => { ev.preventDefault(); drop.classList.toggle('over', n === 'dragover'); if (n === 'drop') openFile(ev.dataTransfer.files[0]); }));
$('clear').addEventListener('click', () => { try { localStorage.removeItem(LAST); } catch (e) { /* ignore */ } location.reload(); });
try { const last = JSON.parse(localStorage.getItem(LAST) || 'null'); if (last && last.rows) { show(last, false); say(`Showing your last paste: ${last.stock || 'stock'}, ${last.rows.length} funds (${last.months[0]}). Paste another to replace it.`, 'ok'); } } catch (e) { /* ignore */ }
})();
