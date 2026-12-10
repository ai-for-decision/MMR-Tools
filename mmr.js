// MMR: one bookmark for every page. The bookmark loads this file; it works out where you are and runs the right tool.
(function () {
'use strict';
const BASE = new URL('./', document.currentScript.src).href;
const host = location.hostname;
const on = d => host === d || host.endsWith('.' + d);
const PRICES = 'mmr-mf:nse30:market'; // where MF Holdings looks when there is no Tampermonkey
const VIEWER = BASE + 'viewer/';
const SYMBOL = /^[A-Z0-9&\-]{1,20}$/;

function run(path) {
  const s = document.createElement('script');
  s.src = BASE + path + '?t=' + Date.now();
  s.onerror = () => alert('This browser blocked the MMR tool. Use the paste-in viewer instead:\n' + VIEWER);
  document.body.appendChild(s);
}

// ---- On NSE's price list: pack "symbol:30-day %" and carry it back to RupeeVest ----
function fromNse() {
  let back = 'https://www.rupeevest.com/Mutual-Fund-Portfolio-Tracker';
  const m = location.hash.match(/^#mmr=(.+)$/);
  try { const u = new URL(decodeURIComponent(m[1])); if (u.protocol === 'https:' && /(^|\.)rupeevest\.com$/.test(u.hostname)) back = u.href.split('#')[0]; } catch (e) { /* keep the default */ }
  try {
    const pre = document.querySelector('pre');
    const rows = JSON.parse((pre || document.body).textContent).data.data.filter(x => x && x.series && typeof x.perChange30d === 'number' && SYMBOL.test(x.symbol));
    if (rows.length < 300) throw new Error('short');
    const d = String((rows.find(x => x.date30dAgo) || {}).date30dAgo || '').split('-');
    const since = d.length > 1 ? Number(d[0]) + ' ' + d[1] : '30 days ago';
    location.href = back + '#mmr30=' + encodeURIComponent(since + '|' + Date.now() + '|' + rows.map(x => x.symbol + ':' + x.perChange30d).join(','));
  } catch (e) {
    alert('This is not NSE’s price list. On the RupeeVest fund page, tap "Open NSE prices", then tap MMR here.');
  }
}
// ---- Back on RupeeVest: keep the prices for 24 hours ----
function keepPrices() {
  const m = location.hash.match(/^#mmr30=(.+)$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const [since, at, list] = decodeURIComponent(m[1]).split('|');
    const pct = {};
    list.split(',').forEach(x => { const i = x.lastIndexOf(':'), s = x.slice(0, i), v = Number(x.slice(i + 1)); if (SYMBOL.test(s) && Number.isFinite(v)) pct[s] = v; });
    if (Object.keys(pct).length < 300 || !/^\d{1,2} [A-Z][a-z]{2}$|^30 days ago$/.test(since)) return;
    const t = Number(at), now = Date.now();
    if (!(t <= now && now - t < 864e5)) return;
    localStorage.setItem(PRICES, JSON.stringify({ exp: t + 864e5, data: { since, pct, at: t } }));
  } catch (e) { /* ignore a damaged link */ }
}

// ---- Menu: every page the tools work on ----
async function menu(title) {
  document.getElementById('mmr-menu')?.remove();
  const box = document.createElement('div');
  box.id = 'mmr-menu';
  box.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(5,9,8,.86);overflow:auto;padding:16px;font:16px/1.4 system-ui,sans-serif;color:#edf2ec';
  const card = document.createElement('div');
  card.style.cssText = 'max-width:560px;margin:0 auto;background:#101614;border:1px solid #3a4a42;border-radius:14px;padding:16px';
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:10px';
  const h = document.createElement('b'); h.textContent = title; h.style.fontSize = '18px';
  const x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Close');
  x.style.cssText = 'width:44px;height:44px;border:0;background:transparent;color:#edf2ec;font-size:20px;cursor:pointer';
  x.onclick = () => box.remove();
  head.append(h, x); card.append(head); box.append(card); document.body.append(box);
  const section = (name, items) => {
    const t = document.createElement('div'); t.textContent = name; t.style.cssText = 'margin:14px 0 7px;color:#31cfc9;font-size:13px;font-weight:700'; card.append(t);
    const w = document.createElement('div'); w.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px'; card.append(w);
    items.forEach(([label, act]) => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'border:1px solid #3b5048;border-radius:9px;background:#1a2621;color:#edf2ec;padding:10px 13px;font:600 14px system-ui;cursor:pointer;min-height:44px'; b.onclick = () => { box.remove(); act(); }; w.append(b); });
  };
  const text = async p => (await fetch(BASE + p, { cache: 'no-cache' })).text();
  try {
    const [ranker, mf] = await Promise.all([text('ranker/mmr-ranker.user.js'), text('mf-holdings/mmr-mf-holdings.user.js')]);
    const rv = 'https://www.rupeevest.com/';
    const groups = [...ranker.matchAll(/^\s+(\w+):\{.*?category:"([^"]+)"/gm)].map(g => [g[2].split(':').pop().trim() === 'Thematic' ? 'Innovation' : g[2].split(':').pop().trim(), g[1]]);
    const funds = [...mf.matchAll(/^\s+(\w+): \{ id: \d+, name: "([^"]+)"/gm)];
    section('Rank funds', groups.map(([label, g]) => [label, () => {
      if (/^\/Mutual-Funds-India\/Screener/.test(location.pathname)) { window.MMR_GROUP = g; run('ranker/mmr-ranker.user.js'); }
      else location.href = rv + 'Mutual-Funds-India/Screener?group=' + g;
    }]));
    section('One fund, all its stocks', funds.map(f => [f[2], () => { location.href = rv + 'Mutual-Fund-Portfolio-Tracker?group=' + f[1]; }]));
    section('One stock, all its funds', [['Open RupeeVest (example: ICICI Bank)', () => { location.href = rv + 'Mutual-Fund-Holdings/132174'; }]]);
    section('Other', [['Paste-in viewer', () => { location.href = VIEWER; }], ['All MMR tools', () => { location.href = BASE; }]]);
  } catch (e) { section('Could not load the list', [['All MMR tools', () => { location.href = BASE; }]]); }
}

if (on('nseindia.com') || on('nseindia.in')) return fromNse();
if (!on('rupeevest.com')) { location.href = BASE + 'anywhere/'; return; }
keepPrices();
const path = location.pathname, group = new URLSearchParams(location.search).get('group');
if (/^\/Mutual-Fund-Holdings\//.test(path)) run('toolkit/mmr-rupeevest-toolkit.user.js');
else if (/^\/Mutual-Fund-Portfolio-Tracker/.test(path)) {
  if (document.documentElement.dataset.mmrMf) menu('MMR: pick a fund');
  else { window.MMR_RUN = true; run('mf-holdings/mmr-mf-holdings.user.js'); }
} else if (/^\/Mutual-Funds-India\/Screener/.test(path)) {
  if (group && !document.getElementById('mmr-ranker-style')) run('ranker/mmr-ranker.user.js');
  else menu('MMR: pick a group');
} else menu('MMR');
})();
