// ==UserScript==
// @name         MMR RupeeVest Toolkit (rule highlights + MoM hover)
// @namespace    https://www.rupeevest.com/
// @version      2.6.4
// @homepageURL  https://ai-for-decision.github.io/MMR-Tools/toolkit/
// @updateURL    https://ai-for-decision.github.io/MMR-Tools/toolkit/mmr-rupeevest-toolkit.user.js
// @downloadURL  https://ai-for-decision.github.io/MMR-Tools/toolkit/mmr-rupeevest-toolkit.user.js
// @description  Stock-level Mutual Fund Holdings: one-click month-on-month rules, standard MMR colours, change badges, a scoreboard legend, hover popups with a 4-month trend, presenter mode for recording, and rules saved in Tampermonkey storage (survive closing Brave). Replaces "Rule Highlighter" v1.3 and "MoM Hover" v1.2.
// @match        https://www.rupeevest.com/Mutual-Fund-Holdings/*
// @match        https://rupeevest.com/Mutual-Fund-Holdings/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
'use strict';

// Already running here (e.g. Tampermonkey is on and the bookmark was tapped too): open its panel, never run twice.
if (document.getElementById('mmr-style')) { const t = document.getElementById('mmr-toggle'); if (t) t.click(); return; }

const VERSION = '2.6.4';
const KEY = 'mmr_rv_toolkit_v2';
const LEGACY_KEY = 'rv_mmr_stock_holdings_rules_v1';
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

// MMR signal palette: the same colours in these highlights, the hover popup, the thumbnail editor and on-screen cards.
const PALETTE = {
  increase: { color: '#39C98A', label: 'BOUGHT',   icon: '▲', text: 'Shares up by more than' },
  decrease: { color: '#F4A340', label: 'SOLD',     icon: '▼', text: 'Shares down by more than' },
  new:      { color: '#38BDF8', label: 'NEW',      icon: '✚', text: 'New holding (none in base month)' },
  exit:     { color: '#FF626F', label: 'EXIT',     icon: '✖', text: 'Exited (none in target month)' },
  either:   { color: '#B38CFF', label: 'BIG MOVE', icon: '◆', text: 'Shares changed either way by more than' },
};
const HOLD = { color: '#8E9A94', label: 'HOLD', icon: '●' };
const OPS = Object.keys(PALETTE);
const SPECIFIC = ['new', 'exit', 'increase', 'decrease', 'either']; // which colour wins when several rules match
const MOVE_PCT = 5; // |Δ shares| ≥ 5% counts as bought/sold in the scoreboard; smaller is HOLD
const NEGLIGIBLE = 0.01; // base < 1% of the other month = new from / exit to a negligible holding
const PRESETS = [
  { op: 'increase', threshold: 20, name: 'Bought >20%' },
  { op: 'decrease', threshold: 20, name: 'Sold >20%' },
  { op: 'new', name: 'New entries' },
  { op: 'exit', name: 'Exits' },
  { op: 'either', threshold: 50, name: 'Big move >50%' },
];
const PASSIVE_TERMS = 'Index, ETF, Exchange Traded, FOF, Fund of Fund, Arbitrage, Nifty, Sensex, BeES';
// Sector & thematic funds (SEBI "sectoral/thematic"): their buying follows the theme, not a stock pick, so they can be hidden too.
// Careful words: "Banking" not "Bank" (Bank of India is a fund house), "Quant Fund" not "Quant" (Quant MF is a fund house).
const THEMATIC_TERMS = 'Banking, Fin Serv, Financial Serv, BFSI, Defence, Pharma, Health, Technology, Digital, Infra, Housing, Realty, Real Estate, Consumption, Consumer, FMCG, Rural, Energy, Power, PSU, MNC, Manufactur, Auto, Transport, Logistic, Commodit, Natural Resource, Business Cycle, Sector, Thematic, Innovation, ESG, Ethical, Shariah, Services, Exports, Momentum, Quant Fund, Tourism, Capital Market';
// Fund house (AMC) from how the fund's name begins: the table has no AMC column. Checked against RupeeVest's own fund_house
// field. A house's SIF brands count under it. "Short name" or "Short name: prefix, prefix"; no match = "Other", never dropped.
const AMCS = `360 ONE: 360 ONE, DynaSIF;Abakkus;Aditya Birla SL: Aditya Birla, Apex;AlphaGrep;Angel One;Axis;Bajaj Finserv;Bandhan: Bandhan, Arudha;Bank of India;Baroda BNP Paribas: Baroda BNP;Canara Robeco: Canara Rob, Canara Robeco;Capitalmind;Choice;DSP;Edelweiss: Edelweiss, Altiva;Franklin Templeton: Franklin, Templeton, Sapphire;Groww;HDFC;Helios;HSBC: HSBC, RedHex;ICICI Prudential: ICICI Pru, ICICI Prudential, iSIF, Bharat 22;Invesco: Invesco, Summit;ITI: ITI, Diviniti;Jio BlackRock: JioBlackRock, Prism;JM Financial: JM;Kotak: Kotak, Infinity;LIC: LIC MF;Mahindra Manulife: Mahindra Manulife, MSIF;Mirae Asset: Mirae Asset, Platinum;Motilal Oswal;Navi;Nippon India;NJ;Old Bridge;PGIM India;PPFAS (Parag Parikh): Parag Parikh;Quant: Quant, Qsif;Quantum;Samco;SBI: SBI, Magnum;Shriram;Sundaram;Tata: Tata, Titanium;Taurus;Trust: TRUSTMF;Unifi;Union: Union, Arthaya;UTI;The Wealth Company: The Wealth Company, WSIF;WhiteOak Capital: WOC, WhiteOak;Zerodha`
  .split(';').flatMap(h => { const [label, list] = h.split(': '); return (list || label).split(', ').map(p => ({ label, prefix: p.toLowerCase() + ' ' })); });
const amcCache = new Map();
function amcOf(lower) { // whole words only, so "Quant …" never catches "Quantum …"
  if (!amcCache.has(lower)) { const hit = AMCS.find(a => lower.startsWith(a.prefix)); amcCache.set(lower, hit ? hit.label : 'Other'); }
  return amcCache.get(lower);
}
const OLD_PASSIVE_TERMS = ['Index, ETF, Exchange Traded, FOF, Fund of Fund, Arbitrage'];
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = IS_MAC ? '⌥ Option' : 'Alt';

// ---------------------------------------------------------------------------------------------
// Settings: Tampermonkey storage first (kept when Brave clears site data on exit), mirrored to
// localStorage; the v1 highlighter's rules are migrated once.
// ---------------------------------------------------------------------------------------------
const hasGM = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
let settings = null;
let storageNote = '';

function makeId() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function safeColor(v) { return /^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toUpperCase() : null; }
function clampNum(v, lo, hi, def) { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def; }

function makeRule(p = {}) {
  const op = OPS.includes(p.op) ? p.op : 'increase';
  return {
    id: String(p.id || makeId()),
    name: String(p.name || PALETTE[op].label).slice(0, 70),
    op,
    threshold: clampNum(p.threshold, 0, 10000, 20),
    color: safeColor(p.color),
    target: String(p.target || '@latest'),
    base: String(p.base || '@prev'),
    nameMode: ['all', 'include', 'exclude'].includes(p.nameMode) ? p.nameMode : 'all',
    nameTerms: String(p.nameTerms || '').slice(0, 250),
    minWeight: clampNum(p.minWeight, 0, 100, 0),
    enabled: p.enabled !== false,
  };
}

function defaultPrefs() {
  return { highlights: true, hover: true, badges: 'matched', rowTint: true, scoreboard: true, focus: false,
           presenter: false, fixedColors: true, numbers: 'indian', hoverDelay: 120,
           hidePassive: true, passive: { terms: PASSIVE_TERMS }, hideThematic: false, thematic: { terms: THEMATIC_TERMS }, amcs: [] };
}

function normalize(obj) {
  const prefs = Object.assign(defaultPrefs(), obj && obj.prefs);
  prefs.passive = { terms: typeof (obj && obj.prefs && obj.prefs.passive && obj.prefs.passive.terms) === 'string' ? obj.prefs.passive.terms : PASSIVE_TERMS };
  // One switch since v2.2: passive funds are either hidden everywhere (rows, counts, highlights) or shown everywhere.
  prefs.hidePassive = typeof (obj && obj.prefs && obj.prefs.hidePassive) === 'boolean' ? obj.prefs.hidePassive : true;
  prefs.thematic = { terms: typeof (obj && obj.prefs && obj.prefs.thematic && obj.prefs.thematic.terms) === 'string' ? obj.prefs.thematic.terms : THEMATIC_TERMS };
  prefs.hideThematic = typeof (obj && obj.prefs && obj.prefs.hideThematic) === 'boolean' ? obj.prefs.hideThematic : false;
  prefs.amcs = Array.isArray(prefs.amcs) ? prefs.amcs.filter(a => typeof a === 'string').slice(0, 60) : []; // empty = every AMC
  if (OLD_PASSIVE_TERMS.includes(prefs.passive.terms)) prefs.passive.terms = PASSIVE_TERMS; // untouched old default: upgrade
  if (!['matched', 'all', 'off'].includes(prefs.badges)) prefs.badges = 'matched';
  if (!['indian', 'intl'].includes(prefs.numbers)) prefs.numbers = 'indian';
  prefs.hoverDelay = clampNum(prefs.hoverDelay, 0, 2000, 120);
  const rules = Array.isArray(obj && obj.rules) ? obj.rules.map(makeRule) : PRESETS.slice(0, 4).map(makeRule);
  return { version: 2, rules, prefs, savedAt: obj && obj.savedAt || null };
}

function migrateLegacy(list) {
  const legacyDefault = { decrease: '#FF626F', increase: '#39C98A', either: '#B38CFF', new: '#38BDF8', exit: '#F4A340' };
  const rules = list.map(r => makeRule({
    id: r.id, name: r.name, op: r.op, threshold: r.threshold, enabled: r.enabled,
    target: r.targetMonth || r.month || '@latest', base: r.baseMonth || '@prev',
    nameMode: r.nameMode, nameTerms: r.nameTerms,
    color: safeColor(r.color) && safeColor(r.color) !== legacyDefault[r.op] ? r.color : null,
  }));
  const s = normalize({ rules });
  s.prefs.fixedColors = rules.every(r => !r.color);
  return s;
}

function readRaw() {
  try {
    if (hasGM) {
      const v = GM_getValue(KEY, null);
      if (v) return typeof v === 'string' ? JSON.parse(v) : v;
    }
  } catch (e) { console.warn('[MMR] Could not read Tampermonkey storage', e); }
  try { const s = localStorage.getItem(KEY); if (s) return JSON.parse(s); } catch (e) { /* ignore */ }
  return null;
}

function loadSettings() {
  const raw = readRaw();
  if (raw) return normalize(raw);
  try {
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const parsed = JSON.parse(legacy);
      if (Array.isArray(parsed)) { const s = migrateLegacy(parsed); s.migrated = true; return s; }
    }
  } catch (e) { /* ignore */ }
  return normalize(null);
}

function saveSettings() {
  settings.savedAt = new Date().toISOString();
  const json = JSON.stringify({ version: 2, rules: settings.rules, prefs: settings.prefs, savedAt: settings.savedAt });
  let ok = false;
  try { if (hasGM) { GM_setValue(KEY, json); ok = true; } } catch (e) { console.warn('[MMR] Tampermonkey storage failed', e); }
  try { localStorage.setItem(KEY, json); ok = true; } catch (e) { /* private window or blocked */ }
  storageNote = hasGM ? 'Saved in Tampermonkey storage: kept when Brave closes or clears this site’s data.'
                      : 'Saved in this site’s browser storage only. Export a backup: Brave may clear it on exit.';
  if (!ok) storageNote = 'Could not save. Use Export to keep a copy of your rules.';
  return ok;
}

settings = loadSettings();
if (settings.migrated) { delete settings.migrated; saveSettings(); console.info('[MMR] Migrated rules from the v1 highlighter.'); }
else saveSettings();

// ---------------------------------------------------------------------------------------------
// Reading the RupeeVest tables
// ---------------------------------------------------------------------------------------------
const clean = v => String(v ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function isOwn(node) {
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  return !!(el && el.closest && el.closest('[data-mmr]'));
}
function ownText(el) {
  let s = '';
  el.childNodes.forEach(n => {
    if (n.nodeType === 3) s += n.nodeValue;
    else if (n.nodeType === 1 && !n.hasAttribute('data-mmr')) s += ownText(n);
  });
  return s;
}
function parseNumber(text) {
  const t = clean(text).replace(/,/g, '');
  if (!t || /^[-–—]$/.test(t)) return null;
  const m = t.match(/[-+]?(?:\d+(?:\.\d*)?|\.\d+)/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? n : null;
}
function monthOf(text) { const m = clean(text).match(/\b([A-Z][a-z]{2})-(\d{2})\b/); return m && MONTHS.includes(m[1]) ? m[1] + '-' + m[2] : null; }
function monthKey(m) { const [a, b] = m.split('-'); return (2000 + Number(b)) * 12 + MONTHS.indexOf(a); }

// The phone layout narrows one header cell; its true width is kept in data-mmr-span.
function spanOf(cell) { return Math.max(1, Number(cell.dataset.mmrSpan || cell.colSpan) || 1); }
const phone = matchMedia('(max-width:700px)');
// On a phone, show Fund name + the months; manager, AUM and % of AUM move to the tap popup. Only for the known column layout.
function phoneLayout(model) {
  const t = model.table, L = model.latest;
  t.classList.add('mmr-table');
  const head = t.querySelector('thead tr') && Array.from(t.querySelector('thead tr').children).find(c => monthOf(c.textContent) === L.month);
  const known = head && L.start === 2 && L.span === 3 && L.aumCol === 2 && L.weightCol === 3 && L.shareCol === 4;
  const on = phone.matches && !!known;
  t.classList.toggle('mmr-phone', on);
  if (on) { head.dataset.mmrSpan = 3; head.colSpan = 1; }
  else if (head && head.dataset.mmrSpan) { head.colSpan = Number(head.dataset.mmrSpan); delete head.dataset.mmrSpan; }
}
function headerGrid(table) {
  const rows = Array.from(table.querySelectorAll('thead tr'));
  const grid = [];
  rows.forEach((row, ri) => {
    grid[ri] = grid[ri] || [];
    let col = 0;
    Array.from(row.children).forEach(cell => {
      while (grid[ri][col]) col++;
      const cs = spanOf(cell), rs = Math.max(1, Number(cell.rowSpan) || 1);
      for (let r = ri; r < Math.min(rows.length, ri + rs); r++) {
        grid[r] = grid[r] || [];
        for (let c = col; c < col + cs; c++) grid[r][c] = cell;
      }
      col += cs;
    });
  });
  return grid;
}

function tableModel(table) {
  const grid = headerGrid(table);
  if (!grid.length) return null;
  const width = Math.max(...grid.map(r => r.length));
  const heads = [];
  for (let c = 0; c < width; c++) {
    const seen = new Set(), texts = [];
    grid.forEach(r => { const cell = r[c]; if (cell && !seen.has(cell)) { seen.add(cell); const t = clean(cell.textContent); if (t) texts.push(t); } });
    heads[c] = texts;
  }
  const byMonth = new Map();
  grid.forEach(r => r.forEach((cell, c) => {
    const m = cell && monthOf(cell.textContent);
    if (!m || byMonth.has(m)) return;
    byMonth.set(m, { month: m, key: monthKey(m), start: r.indexOf(cell), span: spanOf(cell) });
  }));
  const groups = Array.from(byMonth.values()).sort((a, b) => a.key - b.key); // oldest first
  groups.forEach(g => {
    const cols = []; for (let c = g.start; c < g.start + g.span; c++) cols.push(c);
    const find = rx => cols.find(c => (heads[c] || []).some(t => rx.test(t))) ?? null;
    g.shareCol = find(/no\.?\s*of\s*shares|\bshares\b|shareholding/i);
    g.aumCol = cols.find(c => (heads[c] || []).some(t => /\baum\b/i.test(t) && !/%/.test(t))) ?? null;
    g.weightCol = find(/%\s*of\s*aum|aum\s*%/i);
  });
  const headText = clean(table.querySelector('thead')?.textContent).toLowerCase();
  const kind = headText.includes('fund name') && headText.includes('fund manager') && /no\.?\s*of\s*shares/.test(headText) ? 'funds'
    : (table.id === 'stock_summary' || (headText.includes('sector') && /no\.?\s*of funds/.test(headText) && /shares/.test(headText))) ? 'summary' : null;
  if (!kind || groups.length < 2 || groups.some(g => g.shareCol === null)) return null;
  const aumHead = groups.find(g => g.aumCol !== null);
  const aumUnit = aumHead && /\bcr\b|crore/i.test((heads[aumHead.aumCol] || []).join(' ')) ? 1 : aumHead && /lakh|lacs?/i.test((heads[aumHead.aumCol] || []).join(' ')) ? 0.01 : 1;
  return { table, kind, groups, width, aumUnit, latest: groups[groups.length - 1] };
}

function resolve(model, token, target) {
  const gs = model.groups;
  if (token === '@latest') return model.latest;
  if (token === '@prev') { const t = target || model.latest; const older = gs.filter(g => g.key < t.key); return older[older.length - 1] || null; }
  return gs.find(g => g.month === token) || null;
}

function readRow(row, model) {
  const cells = Array.from(row.children);
  const shares = {};
  model.groups.forEach(g => { const c = cells[g.shareCol]; shares[g.month] = c ? parseNumber(ownText(c)) : null; });
  const L = model.latest;
  const aum = L.aumCol !== null && cells[L.aumCol] ? parseNumber(ownText(cells[L.aumCol])) : null;
  const weight = L.weightCol !== null && cells[L.weightCol] ? parseNumber(ownText(cells[L.weightCol])) : null;
  const nameCell = cells[0];
  const name = model.kind === 'summary' ? 'All mutual funds (total)' : clean(nameCell ? ownText(nameCell) : '') || 'Fund';
  const manager = model.kind === 'funds' && cells[1] ? clean(ownText(cells[1])) : '';
  return { row, cells, name, lower: name.toLowerCase(), manager, shares, aumCr: aum !== null ? aum * model.aumUnit : null, weight };
}

function compare(rd, tg, bg) {
  const cur = rd.shares[tg.month], prev = rd.shares[bg.month];
  const c = cur || 0, p = prev || 0;
  let status, pct = null, negligible = false;
  if (c > 0 && p <= 0) status = 'new';
  else if (p > 0 && c <= 0) { status = 'exit'; pct = -100; }
  else if (c <= 0 && p <= 0) status = 'none';
  // Minimum base (same rule as the NPS tracker): a base under 1% of today's holding is "new from negligible",
  // never a 6-digit %. Likewise a holding cut to under 1% of the base is an exit to a negligible residue.
  else if (p < c * NEGLIGIBLE) { status = 'new'; negligible = true; }
  else if (c < p * NEGLIGIBLE) { status = 'exit'; negligible = true; pct = (c - p) / p * 100; }
  else { pct = (c - p) / p * 100; status = pct >= MOVE_PCT ? 'increase' : pct <= -MOVE_PCT ? 'decrease' : 'hold'; }
  return { cur, prev, delta: c - p, pct, status, negligible, target: tg, base: bg };
}

function termsOf(s) { return String(s || '').split(/[,;|]+/).map(t => t.trim().toLowerCase()).filter(Boolean); }
// A passive fund by name (index funds, ETFs…). When passive funds are hidden it is left out of rows, counts and highlights.
function isPassiveName(rd) { return termsOf(settings.prefs.passive.terms).some(t => rd.lower.includes(t)); }
function isThematicName(rd) { return termsOf(settings.prefs.thematic.terms).some(t => rd.lower.includes(t)); }

function matches(rule, rd, cmp) {
  if (!rule.enabled || !cmp) return false;
  const terms = termsOf(rule.nameTerms);
  if (rule.nameMode !== 'all' && terms.length) {
    const hit = terms.some(t => rd.lower.includes(t));
    if (rule.nameMode === 'include' ? !hit : hit) return false;
  }
  if (rule.minWeight > 0 && rule.op !== 'exit' && cmp.target === rd.model.latest && rd.weight !== null && rd.weight < rule.minWeight) return false;
  const t = rule.threshold;
  switch (rule.op) {
    case 'increase': return cmp.pct !== null && cmp.status !== 'exit' && cmp.pct > t;
    case 'decrease': return cmp.pct !== null && cmp.pct < -t;
    case 'either': return cmp.pct !== null && Math.abs(cmp.pct) > t;
    case 'new': return cmp.status === 'new';
    case 'exit': return cmp.status === 'exit';
  }
  return false;
}

function ruleColor(rule) { return !settings.prefs.fixedColors && rule.color ? rule.color : PALETTE[rule.op].color; }
function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; }

// ---------------------------------------------------------------------------------------------
// Number formats
// ---------------------------------------------------------------------------------------------
function fmtCount(v) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  const trim = s => s.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
  if (settings.prefs.numbers === 'indian') {
    if (a >= 1e7) return trim((a / 1e7).toFixed(2)) + ' Cr';
    if (a >= 1e5) return trim((a / 1e5).toFixed(2)) + ' L';
    return Math.round(a).toLocaleString('en-IN');
  }
  if (a >= 1e9) return trim((a / 1e9).toFixed(2)) + 'B';
  if (a >= 1e6) return trim((a / 1e6).toFixed(2)) + 'M';
  if (a >= 1e3) return trim((a / 1e3).toFixed(1)) + 'K';
  return Math.round(a).toLocaleString('en-IN');
}
function fmtSigned(v) { return v === null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + fmtCount(Math.abs(v)); }
function fmtPct(v, dp = 1) { return v === null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(dp) + '%'; }
function fmtCr(cr) { return cr === null || !Number.isFinite(cr) ? '—' : '₹' + cr.toLocaleString('en-IN', { maximumFractionDigits: cr >= 100 ? 0 : 2 }) + ' Cr'; }
function statusInfo(s) { return PALETTE[s] || HOLD; }
function badgeText(cmp) {
  if (cmp.status === 'new') return '✚ NEW';
  if (cmp.status === 'exit') return '✖ EXIT';
  if (cmp.pct === null) return '';
  return (cmp.pct > 0 ? '▲ ' : cmp.pct < 0 ? '▼ ' : '● ') + Math.abs(cmp.pct).toFixed(Math.abs(cmp.pct) >= 10 ? 0 : 1) + '%';
}

// ---------------------------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------------------------
function addStyles() {
  if (document.getElementById('mmr-style')) return;
  const st = document.createElement('style');
  st.id = 'mmr-style'; st.setAttribute('data-mmr', '');
  st.textContent = `
tr.mmr-row>td{background-image:linear-gradient(var(--mmr-t),var(--mmr-t))}
tr.mmr-hide{display:none!important}
td.mmr-name{box-shadow:inset 5px 0 0 var(--mmr-c);background-image:var(--mmr-stripes,none),linear-gradient(var(--mmr-t2),var(--mmr-t2))!important;background-size:var(--mmr-sw,0) 100%,100% 100%!important;background-position:right top,0 0!important;background-repeat:no-repeat!important;padding-left:10px!important}
td.mmr-cell{box-shadow:inset 0 0 0 2px var(--mmr-c);background-image:linear-gradient(var(--mmr-t2),var(--mmr-t2))!important;font-weight:700}
.mmr-badge{display:inline-block;margin-left:6px;padding:0 6px;border-radius:999px;font:700 10.5px/1.6 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;color:#08100c;background:var(--mmr-c);white-space:nowrap;vertical-align:middle;font-variant-numeric:tabular-nums;letter-spacing:.2px}
html.mmr-presenter .mmr-badge{font-size:12.5px;padding:1px 8px}
#mmr-scoreboard{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0;padding:10px 12px;border-radius:10px;background:#101614;color:#EDF2EC;font:600 12.5px/1.35 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.18)}
#mmr-scoreboard .mmr-sb-title{flex:1 0 100%;min-width:0;width:100%;font-size:13.5px;font-weight:800;letter-spacing:.2px}
#mmr-scoreboard .mmr-sb-name{display:flex;align-items:center;gap:8px;height:28px;white-space:nowrap}
#mmr-scoreboard .mmr-ver{font-size:11px;font-weight:500;color:#A7B3AE}
#mmr-scoreboard .mmr-sb-title small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px;font-weight:600;color:#A7B3AE}
#mmr-scoreboard .mmr-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;border:1px solid var(--mmr-c);background:${'rgba(255,255,255,.03)'};color:#EDF2EC;cursor:default;font-variant-numeric:tabular-nums}
#mmr-scoreboard .mmr-pill b{color:var(--mmr-c);font-size:14px;display:inline-block;min-width:3ch;text-align:right}
#mmr-scoreboard .mmr-amc-switch [data-act=amc]{width:150px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mmr-scoreboard .mmr-dot{width:10px;height:10px;border-radius:3px;background:var(--mmr-c);display:inline-block}
#mmr-scoreboard .mmr-sep{width:1px;height:22px;background:#2b3833;margin:0 2px}
#mmr-scoreboard .mmr-muted{color:#A7B3AE;font-weight:500;font-size:11.5px}
#mmr-scoreboard button{border:1px solid #3b5048;border-radius:7px;background:#1a2621;color:#EDF2EC;padding:5px 10px;font:600 11.5px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;cursor:pointer}
#mmr-scoreboard button[aria-pressed=true]{background:#B5E000;color:#0b1304;border-color:#B5E000}
#mmr-scoreboard .mmr-sb-actions{flex:1 0 100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
#mmr-scoreboard .mmr-switch{display:inline-flex;align-items:center;border:1px solid #33443c;border-radius:9px;overflow:hidden;background:#0c1210}
#mmr-scoreboard .mmr-switch-label{padding:0 8px;color:#A7B3AE;font-size:11px;font-weight:600;white-space:nowrap}
#mmr-scoreboard .mmr-switch button{border:0;border-left:1px solid #33443c;border-radius:0;background:transparent;color:#A7B3AE;padding:6px 10px;font-weight:700}
#mmr-scoreboard .mmr-switch button[aria-pressed=true]{background:#B5E000;color:#0b1304}
#mmr-scoreboard .mmr-switch button[aria-pressed=false]:hover{color:#EDF2EC;background:#1a2621}
#mmr-scoreboard .mmr-phone-only{display:none}
#mmr-scoreboard .mmr-amc-on{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#B5E000;color:#0b1304;font-weight:800}
#mmr-scoreboard .mmr-amc-on button{border:0;background:transparent;color:#0b1304;padding:0 2px;font-weight:800}
html.mmr-presenter #mmr-scoreboard .mmr-amc-on button{display:none}
#mmr-amc{margin:-4px 0 10px;padding:10px 12px;border-radius:10px;background:#101614;color:#EDF2EC;border:1px solid #33443c;font:600 12px/1.35 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif}
#mmr-amc .mmr-amc-top{display:flex;gap:8px;margin-bottom:9px}
#mmr-amc input{flex:0 1 220px;min-width:0;background:#0d1210;color:#EDF2EC;border:1px solid #3a4a42;border-radius:7px;padding:6px 9px;font:inherit}
#mmr-amc .mmr-amc-list{display:flex;flex-wrap:wrap;gap:6px}
#mmr-amc button{border:1px solid #3b5048;border-radius:999px;background:#1a2621;color:#EDF2EC;padding:5px 11px;font:inherit;cursor:pointer}
#mmr-amc button:hover{background:#26332d}
#mmr-amc button b{color:#A7B3AE;font-variant-numeric:tabular-nums}
#mmr-amc button[aria-pressed=true],#mmr-amc button[aria-pressed=true] b{background:#B5E000;border-color:#B5E000;color:#0b1304}
#mmr-scoreboard .mmr-exit-presenter{display:none;margin-left:auto;opacity:.35}
#mmr-scoreboard .mmr-exit-presenter:hover{opacity:1}
html.mmr-presenter #mmr-scoreboard .mmr-exit-presenter{display:inline-block}
html.mmr-presenter #mmr-scoreboard{font-size:15px;padding:12px 16px}
html.mmr-presenter #mmr-scoreboard .mmr-sb-title{font-size:17px}
html.mmr-presenter #mmr-scoreboard .mmr-pill b{font-size:17px}
html.mmr-presenter #mmr-scoreboard .mmr-sb-actions{display:none}
#mmr-toggle{position:fixed;right:158px;bottom:18px;z-index:2147483000;border:1px solid #39C98A;border-radius:9px;background:#141a17;color:#F5F7F6;padding:9px 13px;font:650 12px/1.2 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;box-shadow:0 5px 22px rgba(0,0,0,.25);cursor:pointer}
html.mmr-presenter #mmr-toggle{opacity:.18;padding:6px 8px}
html.mmr-presenter #mmr-toggle:hover{opacity:1}
#mmr-panel{position:fixed;right:58px;bottom:62px;z-index:2147483001;width:min(420px,calc(100vw - 32px));max-height:min(82vh,820px);overflow:auto;box-sizing:border-box;display:none;background:#121816;color:#EDF2EC;border:1px solid #3a4a42;border-radius:14px;box-shadow:0 14px 40px rgba(0,0,0,.45);font:12px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif}
#mmr-panel *{box-sizing:border-box}
#mmr-panel.open{display:block}
#mmr-panel header{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;gap:10px;padding:12px 14px;background:#17201c;border-bottom:1px solid #2e3b35}
#mmr-panel h2{margin:0;font-size:14px;font-weight:800}
#mmr-panel header p{margin:2px 0 0;color:#A7B3AE;font-size:11px}
#mmr-panel section{padding:11px 14px;border-bottom:1px solid #26312c}
#mmr-panel h3{margin:0 0 8px;font-size:11px;letter-spacing:.7px;text-transform:uppercase;color:#31CFC9}
#mmr-panel .mmr-chips{display:flex;flex-wrap:wrap;gap:6px}
#mmr-panel .mmr-chip{border:1px solid var(--mmr-c);background:transparent;color:#EDF2EC;border-radius:999px;padding:5px 10px;font:650 11.5px inherit;cursor:pointer}
#mmr-panel .mmr-chip b{color:var(--mmr-c)}
#mmr-panel .mmr-chip:hover{background:${'rgba(255,255,255,.06)'}}
#mmr-panel .mmr-rule{border:1px solid #2e3b35;border-left:5px solid var(--mmr-c);border-radius:9px;margin:0 0 7px;background:#161e1a}
#mmr-panel .mmr-rule.off{opacity:.55}
#mmr-panel .mmr-rule-line{display:flex;align-items:center;gap:7px;padding:7px 8px}
#mmr-panel .mmr-rule-text{flex:1;min-width:0}
#mmr-panel .mmr-rule-text b{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mmr-panel .mmr-rule-text span{display:block;color:#A7B3AE;font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mmr-panel .mmr-count{font-weight:800;font-variant-numeric:tabular-nums;color:var(--mmr-c);min-width:26px;text-align:right}
#mmr-panel .mmr-warn{color:#F4A340;font-size:10.5px;padding:0 8px 7px}
#mmr-panel .mmr-icon{border:1px solid #34443c;background:#1c2621;color:#DCE5DF;border-radius:6px;width:26px;height:26px;padding:0;cursor:pointer;font-size:12px}
#mmr-panel .mmr-icon:hover{background:#26332d}
#mmr-panel .mmr-edit{padding:4px 9px 9px;display:grid;grid-template-columns:1fr 1fr;gap:7px}
#mmr-panel .mmr-edit .wide{grid-column:1/-1}
#mmr-panel label.f{display:flex;flex-direction:column;gap:3px;color:#A7B3AE;font-size:10.5px}
#mmr-panel input[type=text],#mmr-panel input[type=number],#mmr-panel select{width:100%;background:#0d1210;color:#EDF2EC;border:1px solid #3a4a42;border-radius:6px;padding:6px 7px;font:12px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif}
#mmr-panel input[type=color]{width:100%;height:29px;padding:2px;border:1px solid #3a4a42;border-radius:6px;background:#0d1210}
#mmr-panel input[type=checkbox]{accent-color:#39C98A;margin:0;width:15px;height:15px;flex:none}
#mmr-panel input:disabled{opacity:.45}
#mmr-panel .mmr-opts{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px}
#mmr-panel .mmr-opts label{display:flex;align-items:center;gap:6px;font-size:11.5px}
#mmr-panel .mmr-btn{border:1px solid #3b5048;border-radius:7px;background:#1a2621;color:#EDF2EC;padding:7px 10px;font:650 11.5px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;cursor:pointer}
#mmr-panel .mmr-btn.primary{background:#B5E000;border-color:#B5E000;color:#0b1304}
#mmr-panel .mmr-row-btns{display:flex;flex-wrap:wrap;gap:6px}
#mmr-panel .mmr-note{color:#A7B3AE;font-size:10.5px;margin-top:7px}
#mmr-panel kbd{background:#0d1210;border:1px solid #3a4a42;border-radius:4px;padding:0 4px;font-size:10px}
#mmr-toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);z-index:2147483647;background:#101614;color:#EDF2EC;border:1px solid #B5E000;border-radius:999px;padding:8px 16px;font:650 13px -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);opacity:0;pointer-events:none;transition:opacity .15s,transform .15s}
#mmr-toast.show{opacity:1;transform:translate(-50%,0)}
#mmr-popup{position:fixed;z-index:2147483647;display:none;min-width:230px;max-width:320px;padding:11px 13px 10px;background:rgba(14,19,17,.97);color:#F2F5F3;border:1px solid var(--mmr-c,#3a4a42);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.4);font:12.5px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;pointer-events:none;font-variant-numeric:tabular-nums}
#mmr-popup.pinned{pointer-events:auto}
html.mmr-presenter #mmr-popup{font-size:15.5px;min-width:290px;max-width:390px;padding:14px 16px 12px}
#mmr-popup .t{font-weight:800;font-size:1.03em;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#mmr-popup .s{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:3px 0 7px;color:#A7B3AE;font-size:.88em}
#mmr-popup .chip{padding:1px 8px;border-radius:999px;background:var(--mmr-c);color:#08100c;font-weight:800;font-size:.85em;letter-spacing:.3px}
#mmr-popup .r{display:flex;justify-content:space-between;gap:16px;border-top:1px solid rgba(255,255,255,.08);padding:4px 0}
#mmr-popup .r span{color:#A7B3AE}
#mmr-popup .rules{margin-top:6px;font-size:.85em;color:#CFD8D3}
#mmr-popup .rules i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:5px;background:var(--c)}
#mmr-popup svg{display:block;margin-top:6px}
#mmr-popup .pin{color:#A7B3AE;font-size:.78em;text-align:right;margin-top:3px}
#mmr-popup .mmr-pop-close{display:none}
.mmr-table tbody td{cursor:pointer}
.mmr-sortable{cursor:pointer;user-select:none}
table th.mmr-sortable::after{content:' ⇅'!important;opacity:.7!important;font-size:1em!important;float:none!important;margin:0 0 0 2px!important;display:inline!important;position:static!important;visibility:visible!important;width:auto!important;height:auto!important;border:0!important;background:none!important;color:inherit!important}
table th.mmr-sortable.mmr-sort-desc::after{content:' ▼'!important;opacity:1!important}
table th.mmr-sortable.mmr-sort-asc::after{content:' ▲'!important;opacity:1!important}
#mmr-scoreboard .mmr-more{display:none}
@media(max-width:700px){
.dataTables_wrapper:has(.mmr-phone){overflow-x:auto;-webkit-overflow-scrolling:touch}
.mmr-phone{font-size:12.5px;width:100%!important}
.mmr-phone thead tr:first-child th:nth-child(2),.mmr-phone thead tr:nth-child(2) th:nth-child(-n+2),.mmr-phone tbody td:nth-child(n+2):nth-child(-n+4){display:none}
.mmr-phone th,.mmr-phone td{padding:9px 6px!important}
.mmr-phone th:first-child[rowspan],.mmr-phone tbody td:first-child{position:sticky;left:0;z-index:1;width:132px!important;min-width:132px;max-width:132px;overflow-wrap:anywhere}
.mmr-phone tbody td:first-child{background-color:#fff}
.mmr-phone thead th{background-color:#2e93e8}
.mmr-phone .mmr-badge{display:table;margin:3px 0 0 auto}
#mmr-scoreboard{gap:5px;padding:7px 10px;margin:8px 0}
#mmr-scoreboard .mmr-sb-title small{white-space:normal;font-size:10.5px;height:3.75em;line-height:1.25}
#mmr-scoreboard .mmr-sb-name{overflow:hidden;height:20px}
html:not(.mmr-presenter) #mmr-scoreboard .mmr-amc-on{display:none}
#mmr-scoreboard .mmr-amc-switch [data-act=amc]{width:auto}
#mmr-scoreboard .mmr-muted,#mmr-scoreboard .mmr-sep{display:none}
#mmr-scoreboard .mmr-total{display:block;flex:1 0 100%}
#mmr-scoreboard .mmr-main{flex:1 0 calc(50% - 4px);justify-content:center;box-sizing:border-box}
#mmr-scoreboard .mmr-legend{display:none}
#mmr-scoreboard.mmr-open .mmr-legend{display:inline-flex}
#mmr-scoreboard .mmr-sb-actions{margin:0;flex:1 0 100%}
#mmr-scoreboard .mmr-switch{display:flex;flex:1 0 100%}
#mmr-scoreboard .mmr-switch-label{flex:0 0 104px}
#mmr-scoreboard .mmr-switch button{flex:1;min-height:40px;padding:6px 4px;font-size:12.5px}
#mmr-scoreboard .mmr-extra{display:none}
#mmr-amc .mmr-amc-top{flex-wrap:wrap}
#mmr-amc input{flex:1 0 100%;font-size:16px;min-height:40px;box-sizing:border-box}
#mmr-amc button{min-height:38px}
#mmr-amc .mmr-amc-top button{flex:1}
#mmr-amc .mmr-amc-list{max-height:45vh;overflow:auto}
#mmr-scoreboard.mmr-open .mmr-extra{display:flex}
#mmr-scoreboard .mmr-phone-only{display:inline}
#mmr-scoreboard .mmr-desk-only,#mmr-scoreboard .mmr-amc-switch .mmr-switch-label,#mmr-scoreboard .mmr-amc-switch [data-act=amc-all]{display:none}
#mmr-scoreboard .mmr-amc-switch{order:1;flex:2 1 110px;min-width:0}
#mmr-scoreboard .mmr-amc-switch button{border-left:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mmr-scoreboard .mmr-more,#mmr-scoreboard .mmr-rules{order:2}
#mmr-scoreboard .mmr-more,#mmr-scoreboard .mmr-rules{display:block;flex:1;min-height:40px;font-size:12.5px}
html.mmr-presenter #mmr-scoreboard .mmr-exit-presenter{flex:1 0 100%;min-height:40px;opacity:1}
#mmr-toggle{right:auto;left:12px;bottom:calc(12px + env(safe-area-inset-bottom))}
#mmr-panel{left:8px;right:8px;bottom:8px;width:auto;max-height:86vh;z-index:2147483600}
#mmr-panel .mmr-icon{width:38px;height:38px}
#mmr-panel .mmr-chip,#mmr-panel .mmr-btn{min-height:40px}
#mmr-panel .mmr-opts{grid-template-columns:1fr;gap:11px}
#mmr-panel input[type=checkbox]{width:20px;height:20px}
#mmr-panel input[type=text],#mmr-panel input[type=number],#mmr-panel select{font-size:16px}
#mmr-panel .mmr-keys{display:none}
#mmr-popup,html.mmr-presenter #mmr-popup{left:8px!important;right:8px;top:auto!important;bottom:calc(8px + env(safe-area-inset-bottom));max-width:none;min-width:0;font-size:15px;padding:14px 16px}
#mmr-popup .t{padding-right:42px}
#mmr-popup .mmr-pop-close{display:block;position:absolute;top:6px;right:6px;width:40px;height:40px;border:0;background:transparent;color:#EDF2EC;font-size:18px}
#mmr-popup .pin{display:none}
#mmr-popup svg{max-width:100%;margin-left:auto;margin-right:auto}
}
`;
  (document.head || document.documentElement).appendChild(st);
}

// ---------------------------------------------------------------------------------------------
// Scan + highlight
// ---------------------------------------------------------------------------------------------
let fundModel = null, summaryModel = null, rowData = [], ruleStats = new Map(), statusCounts = null;
let lastSignature = '', scanTimer = null, scanCount = 0, lastScanMs = 0;

// RupeeVest's own sorting (DataTables) sometimes fails to start on stock pages (Dec 2026: a script error on load),
// leaving the headers unclickable. Then the toolkit sorts the table itself. If the site's sorting is working
// (the table has DataTables' "dataTable" class), this stays out of the way.
const sortOrder = new WeakMap(); // row -> original position, for stable sorting and ties
function enableFallbackSort(model) {
  const table = model.table;
  if (table.classList.contains('dataTable') || table.dataset.mmrSort) return;
  table.dataset.mmrSort = '1';
  const grid = headerGrid(table);
  const leaf = grid[grid.length - 1] || [];
  leaf.forEach((th, col) => {
    if (!th || spanOf(th) !== 1) return;
    th.classList.add('mmr-sortable');
    th.addEventListener('click', () => {
      if (table.classList.contains('dataTable')) { th.classList.remove('mmr-sortable', 'mmr-sort-asc', 'mmr-sort-desc'); return; }
      const numeric = col >= 2; // Fund Name and Fund Manager are text; the rest are numbers
      const dir = th.classList.contains('mmr-sort-desc') ? 'asc' : th.classList.contains('mmr-sort-asc') ? 'desc' : numeric ? 'desc' : 'asc';
      table.querySelectorAll('thead th').forEach(h => h.classList.remove('mmr-sort-asc', 'mmr-sort-desc'));
      th.classList.add('mmr-sort-' + dir);
      sortRows(table, col, numeric, dir);
    });
  });
}
function sortRows(table, col, numeric, dir) {
  const body = table.tBodies[0];
  if (!body) return;
  const rows = Array.from(body.rows);
  rows.forEach((r, i) => { if (!sortOrder.has(r)) sortOrder.set(r, i); });
  const key = r => { const c = r.cells[col]; if (!c) return null; const t = clean(ownText(c)); return numeric ? parseNumber(t) : (t && !/^[-–—]$/.test(t) ? t.toLowerCase() : null); };
  const sign = dir === 'asc' ? 1 : -1;
  const keyed = rows.map(r => ({ r, k: key(r), i: sortOrder.get(r) }));
  keyed.sort((a, b) => {
    if (a.k === null || b.k === null) return (a.k === null) - (b.k === null) || a.i - b.i; // blanks ("-") always last
    const d = numeric ? a.k - b.k : a.k.localeCompare(b.k);
    return d ? sign * d : a.i - b.i;
  });
  const frag = document.createDocumentFragment();
  keyed.forEach(x => frag.appendChild(x.r));
  body.appendChild(frag);
}

function stockInfo() {
  const fromTitle = clean((document.title.split('|')[1] || ''));
  const text = clean(document.body ? document.body.innerText.slice(0, 6000) : '');
  const m = text.match(/Stock\s*Name\s*:\s*(.+?)\s*\(As on ([^)]+)\)/i);
  return { name: m ? clean(m[1]) : fromTitle || 'Stock', asOn: m ? m[2] : '' };
}
let stock = { name: '', asOn: '' };

function clearMarks(table) {
  if (!table) return;
  table.querySelectorAll('[data-mmr]').forEach(n => n.remove());
  table.querySelectorAll('.mmr-row,.mmr-hide,.mmr-name,.mmr-cell').forEach(el => {
    el.classList.remove('mmr-row', 'mmr-hide', 'mmr-name', 'mmr-cell');
    ['--mmr-c', '--mmr-t', '--mmr-t2', '--mmr-stripes', '--mmr-sw'].forEach(p => el.style.removeProperty(p));
  });
}

function scan() {
  const t0 = performance.now();
  scanCount++;
  addStyles();
  ensureUI();
  let fund = null, summary = null;
  document.querySelectorAll('table').forEach(t => {
    if (isOwn(t)) return;
    const m = tableModel(t);
    if (!m) return;
    if (m.kind === 'funds' && !fund) fund = m;
    if (m.kind === 'summary' && !summary) summary = m;
  });
  if (fundModel && fundModel.table !== (fund && fund.table)) clearMarks(fundModel.table);
  fundModel = fund; summaryModel = summary;
  if (!fund) { rowData = []; statusCounts = null; renderScoreboard(); updateToggle(); refreshPanelCounts(); return; }
  phoneLayout(fund);
  enableFallbackSort(fund);
  clearMarks(fund.table);
  const sig = fund.groups.map(g => g.month).join(',') + '|' + document.title;
  if (sig !== lastSignature) { lastSignature = sig; stock = stockInfo(); if (panelOpen) renderPanel(); }

  rowData = Array.from(fund.table.querySelectorAll('tbody tr'))
    .filter(r => r.children.length >= fund.width - 1 && !/no data available/i.test(r.textContent))
    .map(r => { const rd = readRow(r, fund); rd.model = fund; rd.passiveName = isPassiveName(rd); rd.thematicName = !rd.passiveName && isThematicName(rd);
      rd.passive = settings.prefs.hidePassive && rd.passiveName; rd.thematic = settings.prefs.hideThematic && rd.thematicName;
      rd.amc = amcOf(rd.lower); rd.otherAmc = settings.prefs.amcs.length > 0 && !settings.prefs.amcs.includes(rd.amc);
      rd.excluded = rd.passive || rd.thematic || rd.otherAmc; // hidden fund group: not shown, not counted, not highlighted
      return rd; });

  // Scoreboard counts = exactly the rows on screen (latest vs previous month). One rule, whatever the switches:
  // a row hidden by "Passive funds: Hidden" or "Rows: Highlighted only" (or by the site's own search) is not counted.
  // allCounts keeps every non-passive fund regardless of "Highlighted only"; the moves download uses it.
  const L = fund.latest, P = resolve(fund, '@prev', L);
  const zero = () => ({ increase: 0, decrease: 0, new: 0, exit: 0, hold: 0, none: 0 });
  statusCounts = Object.assign(zero(), { passive: 0, thematic: 0, otherAmc: 0, notHighlighted: 0, shown: 0, shownPassive: 0, shownThematic: 0, target: L, base: P });
  allCounts = zero();
  ruleStats = new Map(settings.rules.map(r => {
    const tg = resolve(fund, r.target), bg = tg && resolve(fund, r.base, tg);
    return [r.id, { count: 0, tg, bg, ok: !!(tg && bg && tg !== bg) }];
  }));
  const prefs = settings.prefs;
  let highlighted = 0;
  amcCounts = new Map(); // per AMC: funds that show (or would, if chosen) under the other switches
  rowData.forEach(rd => {
    rd.latestCmp = P ? compare(rd, L, P) : null;
    const hits = [];
    if (!rd.passive && !rd.thematic) settings.rules.forEach(rule => {
      const st = ruleStats.get(rule.id);
      if (!st.ok) return;
      const cmp = compare(rd, st.tg, st.bg);
      if (matches(rule, rd, cmp)) { hits.push({ rule, cmp }); if (!rd.otherAmc) st.count++; }
    });
    if (!rd.passive && !rd.thematic && !(prefs.focus && !hits.length)) amcCounts.set(rd.amc, (amcCounts.get(rd.amc) || 0) + 1);
    if (rd.otherAmc) hits.length = 0;
    rd.hits = hits;
    if (hits.length) highlighted++;
    // Row visibility is decided first and never depends on the Highlights switch.
    const hidden = rd.excluded || (prefs.focus && !hits.length);
    if (hidden) rd.row.classList.add('mmr-hide');
    if (rd.otherAmc) statusCounts.otherAmc++;
    else if (rd.passive) statusCounts.passive++;
    else if (rd.thematic) statusCounts.thematic++;
    else if (prefs.focus && !hits.length) statusCounts.notHighlighted++;
    if (!rd.excluded && rd.latestCmp) allCounts[rd.latestCmp.status]++;
    if (!hidden) {
      statusCounts.shown++;
      if (rd.passiveName) statusCounts.shownPassive++;
      if (rd.thematicName) statusCounts.shownThematic++;
      if (rd.latestCmp) statusCounts[rd.latestCmp.status]++;
    }
    if (!prefs.highlights) return;
    if (hits.length) {
      hits.sort((a, b) => SPECIFIC.indexOf(a.rule.op) - SPECIFIC.indexOf(b.rule.op));
      const colors = [...new Set(hits.map(h => ruleColor(h.rule)))];
      const main = colors[0];
      if (prefs.rowTint) { rd.row.classList.add('mmr-row'); rd.row.style.setProperty('--mmr-t', rgba(main, .07)); }
      const name = rd.cells[0];
      if (name) {
        name.classList.add('mmr-name');
        name.style.setProperty('--mmr-c', main);
        name.style.setProperty('--mmr-t2', rgba(main, .16));
        if (colors.length > 1) {
          name.style.setProperty('--mmr-stripes', 'linear-gradient(to right,' + colors.slice(0, 6).map((c, i) => `${c} ${i * 5}px ${(i + 1) * 5}px`).join(',') + ')');
          name.style.setProperty('--mmr-sw', Math.min(colors.length, 6) * 5 + 'px');
        }
      }
      const seenCells = new Set();
      hits.forEach(h => {
        const cell = rd.cells[h.cmp.target.shareCol];
        if (!cell || seenCells.has(cell)) return;
        seenCells.add(cell);
        const col = ruleColor(h.rule);
        cell.classList.add('mmr-cell');
        cell.style.setProperty('--mmr-c', col);
        cell.style.setProperty('--mmr-t2', rgba(col, .14));
        if (prefs.badges !== 'off') addBadge(cell, h.cmp, col);
      });
    } else if (prefs.badges === 'all' && rd.latestCmp && !['none', 'hold'].includes(rd.latestCmp.status)) {
      addBadge(rd.cells[L.shareCol], rd.latestCmp, statusInfo(rd.latestCmp.status).color);
    }
  });
  lastHighlighted = highlighted;
  renderScoreboard();
  updateToggle();
  refreshPanelCounts();
  lastScanMs = performance.now() - t0;
}
let lastHighlighted = 0, allCounts = null, amcCounts = new Map();

function addBadge(cell, cmp, color) {
  if (!cell) return;
  const txt = badgeText(cmp);
  if (!txt) return;
  const b = document.createElement('span');
  b.setAttribute('data-mmr', 'badge');
  b.className = 'mmr-badge';
  b.style.setProperty('--mmr-c', color);
  b.textContent = txt;
  cell.appendChild(b);
}

// ---------------------------------------------------------------------------------------------
// Scoreboard (on-screen legend for the video)
// ---------------------------------------------------------------------------------------------
// Each control shows both choices with the current one filled, so its state is always readable.
const SWITCHES = [
  { key: 'hidePassive', label: 'Passive funds', on: 'Hidden', off: 'Shown', tip: 'Index funds, ETFs and similar' },
  { key: 'hideThematic', label: 'Sector/thematic', on: 'Hidden', off: 'Shown', tip: `Banking & financial services, defence, pharma, infra, consumption… funds · ${MOD}+Shift+T` },
  { key: 'focus', label: 'Rows', on: 'Highlighted only', off: 'All', tip: `${MOD}+Shift+F`, offFirst: true },
  { key: 'highlights', label: 'Highlights', on: 'On', off: 'Off', tip: `${MOD}+Shift+H` },
  { key: 'presenter', label: 'Presenter', on: 'On', off: 'Off', tip: `${MOD}+Shift+P`, offFirst: true },
];
function switches() {
  return SWITCHES.map(sw => {
    const cur = !!settings.prefs[sw.key];
    const opts = sw.offFirst ? [[false, sw.off], [true, sw.on]] : [[true, sw.on], [false, sw.off]];
    return `<span class="mmr-switch${sw.key === 'highlights' || sw.key === 'presenter' ? ' mmr-extra' : ''}" role="group" aria-label="${esc(sw.label)}" title="${esc(sw.tip)}"><span class="mmr-switch-label">${esc(sw.label)}</span>`
      + opts.map(([v, text]) => `<button type="button" data-set="${sw.key}" data-val="${v}" aria-pressed="${cur === v}">${esc(text)}</button>`).join('') + '</span>';
  }).join('');
}
const SWITCH_TOAST = { hidePassive: v => v ? 'Passive funds hidden' : 'Passive funds shown', hideThematic: v => v ? 'Sector & thematic funds hidden' : 'Sector & thematic funds shown', focus: v => v ? 'Showing only highlighted funds' : 'Showing all funds',
  highlights: v => 'Highlights ' + (v ? 'on' : 'off'), presenter: v => 'Presenter mode ' + (v ? 'on' : 'off') };
function setPref(key, value) {
  if (settings.prefs[key] === value) return;
  settings.prefs[key] = value; commit();
  if (SWITCH_TOAST[key]) toast(SWITCH_TOAST[key](value));
}
// AMC (fund house) filter: choose any number; none chosen = all. The picker stays in the page so typing in it survives rescans.
let amcOpen = false, amcBox = null;
function amcSummary() { const a = settings.prefs.amcs; return a.length <= 3 ? a.join(', ') : `${a.slice(0, 2).join(', ')} + ${a.length - 2} more`; }
function amcSwitch() {
  const on = settings.prefs.amcs.length > 0;
  return `<span class="mmr-switch mmr-amc-switch" role="group" aria-label="AMC" title="Show only the fund houses you choose · ${MOD}+Shift+A"><span class="mmr-switch-label">AMC</span>`
    + `<button type="button" data-act="amc-all" aria-pressed="${!on}">All</button><button type="button" data-act="amc" aria-pressed="${on}" aria-expanded="${amcOpen}"><span class="mmr-phone-only">AMC: </span>${on ? esc(amcSummary()) : '<span class="mmr-desk-only">Choose</span><span class="mmr-phone-only">All</span>'} ${amcOpen ? '▴' : '▾'}</button></span>`;
}
function setAmcs(list) {
  settings.prefs.amcs = list; commit();
  toast(list.length ? `Only ${amcSummary()}: ${statusCounts ? statusCounts.shown : 0} on screen` : 'All AMCs shown');
}
function openAmc(open) { amcOpen = open; renderScoreboard(); if (open && amcBox && !phone.matches) amcBox.querySelector('input').focus(); }
function renderAmcBox(sb) {
  if (!amcOpen || settings.prefs.presenter || !sb) { if (amcBox) amcBox.remove(); return; }
  if (!amcBox) {
    amcBox = document.createElement('div'); amcBox.id = 'mmr-amc'; amcBox.setAttribute('data-mmr', 'amc');
    amcBox.setAttribute('role', 'group'); amcBox.setAttribute('aria-label', 'Choose AMCs');
    amcBox.innerHTML = '<div class="mmr-amc-top"><input type="text" placeholder="Find an AMC" aria-label="Find an AMC" autocomplete="off"><button type="button" data-amc-act="all">All AMCs</button><button type="button" data-amc-act="done">Done</button></div><div class="mmr-amc-list"></div>';
    amcBox.querySelector('input').addEventListener('input', () => renderAmcBox(document.getElementById('mmr-scoreboard')));
    amcBox.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.amcAct === 'all') return setAmcs([]);
      if (b.dataset.amcAct === 'done') return openAmc(false);
      const a = b.dataset.amc, cur = settings.prefs.amcs;
      setAmcs(cur.includes(a) ? cur.filter(x => x !== a) : [...cur, a].sort((x, y) => x.localeCompare(y)));
    });
  }
  if (sb.nextElementSibling !== amcBox) sb.after(amcBox);
  const sel = settings.prefs.amcs, q = clean(amcBox.querySelector('input').value).toLowerCase(), list = amcBox.querySelector('.mmr-amc-list');
  const focused = document.activeElement && list.contains(document.activeElement) ? document.activeElement.dataset.amc : null;
  const names = [...new Set([...amcCounts.keys(), ...sel])].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b)).filter(a => !q || a.toLowerCase().includes(q));
  list.innerHTML = names.map(a => `<button type="button" data-amc="${esc(a)}" aria-pressed="${sel.includes(a)}">${esc(a)} <b>${amcCounts.get(a) || 0}</b></button>`).join('') || '<span class="mmr-muted">No AMC here matches.</span>';
  if (focused) { const f = list.querySelector(`[data-amc="${CSS.escape(focused)}"]`); if (f) f.focus(); }
}
let moreOpen = false; // phone: rule counts, Highlights and Presenter switches behind More
function renderScoreboard() {
  let sb = document.getElementById('mmr-scoreboard');
  if (!fundModel || !settings.prefs.scoreboard || !statusCounts || !statusCounts.base) { if (sb) sb.remove(); renderAmcBox(null); return; }
  const anchor = fundModel.table.closest('.dataTables_wrapper') || fundModel.table;
  if (!sb) { sb = document.createElement('div'); sb.id = 'mmr-scoreboard'; sb.setAttribute('data-mmr', 'scoreboard'); }
  const after = sb.nextElementSibling === amcBox && amcBox ? amcBox.nextElementSibling : sb.nextElementSibling;
  if (after !== anchor) anchor.parentNode.insertBefore(sb, anchor);
  sb.classList.toggle('mmr-open', moreOpen);
  const sc = statusCounts;
  const pill = (op, n, extra = '') => `<span class="mmr-pill mmr-main" style="--mmr-c:${statusInfo(op).color}" title="${esc(extra)}">${statusInfo(op).icon} ${statusInfo(op).label} <b>${n}</b></span>`;
  let total = '';
  if (summaryModel) {
    const row = summaryModel.table.querySelector('tbody tr');
    if (row) {
      const rd = readRow(row, summaryModel), sl = summaryModel.latest, sp = resolve(summaryModel, '@prev', sl);
      if (sp) { const c = compare(rd, sl, sp); total = `<span class="mmr-muted mmr-total">All MFs: ${fmtCount(c.cur)} shares, <b style="color:${statusInfo(c.status === 'hold' ? (c.pct >= 0 ? 'increase' : 'decrease') : c.status).color}">${fmtPct(c.pct)}</b></span>`; }
    }
  }
  const legend = settings.rules.filter(r => r.enabled).map(r => {
    const st = ruleStats.get(r.id);
    return `<span class="mmr-pill mmr-legend" style="--mmr-c:${ruleColor(r)}"><i class="mmr-dot"></i>${esc(r.name)} <b>${st && st.ok ? st.count : '–'}</b></span>`;
  }).join('');
  const hiddenBits = [sc.otherAmc ? `${sc.otherAmc} from other AMCs hidden` : '', sc.passive ? `${sc.passive} passive hidden` : '', sc.thematic ? `${sc.thematic} sector/thematic hidden` : '', sc.notHighlighted ? `${sc.notHighlighted} not highlighted hidden` : ''].filter(Boolean);
  const incl = [sc.shownPassive ? `${sc.shownPassive} passive` : '', sc.shownThematic ? `${sc.shownThematic} sector/thematic` : ''].filter(Boolean);
  const onScreen = `${sc.shown} fund${sc.shown === 1 ? '' : 's'} on screen${incl.length ? ` (incl. ${incl.join(', ')})` : ''}`;
  // Fixed rows (name, status line, counts, switches), so changing a switch never moves the counts. The status line never wraps on a computer.
  const status = [`${sc.target.month} vs ${sc.base.month}`, onScreen, ...hiddenBits].join(' · ');
  const only = (settings.prefs.amcs.length ? `<span class="mmr-amc-on" title="${esc(settings.prefs.amcs.join(', '))}">Only ${esc(amcSummary())}<button type="button" data-act="amc-all" aria-label="Show all AMCs" title="Show all AMCs">✕</button></span>` : '');
  sb.innerHTML = `<div class="mmr-sb-title"><div class="mmr-sb-name">${esc(stock.name || 'Stock')}<span class="mmr-ver" title="MMR RupeeVest toolkit version">v${VERSION}</span>${only}</div><small title="${esc(status)}">${esc(status)}</small></div>`
    + `<span class="mmr-muted" title="Counts the funds on screen: shares up or down ${MOVE_PCT}% or more">On screen</span>`
    + pill('increase', sc.increase, `Shares up ${MOVE_PCT}% or more`) + pill('decrease', sc.decrease, `Shares down ${MOVE_PCT}% or more (not exits)`)
    + pill('new', sc.new) + pill('exit', sc.exit) + `<span class="mmr-sep"></span>` + (legend ? `<span class="mmr-muted">Highlighted</span>` + legend : '')
    + (total ? `<span class="mmr-sep"></span>${total}` : '')
    + `<span class="mmr-sb-actions">${amcSwitch()}${switches()}<button type="button" class="mmr-more" data-act="more" aria-expanded="${moreOpen}">${moreOpen ? 'Less ▴' : 'More ▾'}</button><button type="button" class="mmr-rules" data-act="panel" title="${MOD}+Shift+R">Rules…</button></span>`
    + `<button type="button" class="mmr-exit-presenter" data-set="presenter" data-val="false" title="${MOD}+Shift+P">Exit presenter</button>`;
  renderAmcBox(sb);
}

// ---------------------------------------------------------------------------------------------
// Hover popup
// ---------------------------------------------------------------------------------------------
let popup = null, hoverTimer = null, activeCell = null, pinned = false;
function ensurePopup() {
  if (popup && popup.isConnected) return popup;
  popup = document.createElement('div'); popup.id = 'mmr-popup'; popup.setAttribute('data-mmr', 'popup');
  popup.setAttribute('role', 'tooltip');
  document.body.appendChild(popup);
  return popup;
}
function hidePopup(force) { if (pinned && !force) return; pinned = false; if (popup) { popup.style.display = 'none'; popup.classList.remove('pinned'); } activeCell = null; }

function sparkline(rd, model, color) {
  const pts = model.groups.map(g => ({ m: g.month, v: rd.shares[g.month] || 0 }));
  const w = settings.prefs.presenter ? 300 : 220, h = settings.prefs.presenter ? 58 : 46, pad = 20, max = Math.max(...pts.map(p => p.v), 1);
  const x = i => pad + i * (w - 2 * pad) / Math.max(1, pts.length - 1), y = v => h - 14 - (v / max) * (h - 24);
  const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="Shares by month">
<polyline points="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
${pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === pts.length - 1 ? 3.6 : 2.6}" fill="${p.v ? color : '#0e1311'}" stroke="${color}" stroke-width="1.4"/><text x="${x(i).toFixed(1)}" y="${h - 2}" font-size="9.5" fill="#A7B3AE" text-anchor="middle" font-family="-apple-system,Segoe UI,Arial">${esc(p.m)}</text>`).join('')}
</svg>`;
}

function popupFor(cell) {
  const row = cell.closest('tr');
  const table = cell.closest('table');
  const model = fundModel && table === fundModel.table ? fundModel : summaryModel && table === summaryModel.table ? summaryModel : null;
  if (!model || !row || row.parentElement.tagName !== 'TBODY') return null;
  const cells = Array.from(row.children), idx = cells.indexOf(cell);
  const isName = model.kind === 'funds' && idx === 0;
  let group = model.groups.find(g => g.shareCol === idx);
  if (!group && !isName) return null;
  const rd = model.kind === 'funds' ? (rowData.find(r => r.row === row) || Object.assign(readRow(row, model), { model })) : Object.assign(readRow(row, model), { model });
  if (isName) group = model.latest;
  const base = resolve(model, '@prev', group);
  const cmp = base ? compare(rd, group, base) : null;
  const st = cmp ? statusInfo(cmp.status === 'none' ? 'hold' : cmp.status) : HOLD;
  const color = st.color;
  const rows = [];
  rows.push(['Shares', fmtCount(cmp ? cmp.cur : rd.shares[group.month])]);
  if (cmp) {
    if (cmp.status === 'new') rows.push(['Change', `<b style="color:${color}">NEW · ${cmp.negligible ? 'from ' + fmtCount(cmp.prev) + ' (negligible)' : fmtCount(cmp.cur) + ' shares'}</b>`]);
    else if (cmp.status === 'exit') rows.push(['Change', `<b style="color:${color}">EXITED · ${cmp.negligible ? fmtCount(cmp.cur) + ' left (negligible)' : fmtSigned(cmp.delta)}</b>`]);
    else if (cmp.status !== 'none') rows.push(['Change', `<b style="color:${color}">${fmtSigned(cmp.delta)} (${fmtPct(cmp.pct)})</b>`]);
  }
  if (group === model.latest && model.kind === 'funds' && rd.weight !== null) {
    const value = rd.aumCr !== null ? rd.aumCr * rd.weight / 100 : null;
    rows.push(['Holding', `${fmtCr(value)} · ${rd.weight.toFixed(2)}% of AUM`]);
  }
  if (rd.manager) rows.push(['Manager', esc(rd.manager)]);
  const hits = (rd.hits || []).filter(h => h.cmp.target === group);
  const rulesHtml = hits.length ? `<div class="rules">${hits.map(h => `<div><i style="--c:${ruleColor(h.rule)}"></i>${esc(h.rule.name)}</div>`).join('')}</div>` : '';
  return {
    color,
    html: `<div class="t" title="${esc(rd.name)}">${esc(rd.name)}</div>
<div class="s"><span>${esc(group.month)}${base ? ' vs ' + esc(base.month) : ' · oldest month shown'}</span>${cmp && cmp.status !== 'none' ? `<span class="chip">${st.icon} ${st.label}</span>` : ''}</div>
${rows.map(([k, v]) => `<div class="r"><span>${k}</span><strong>${v}</strong></div>`).join('')}
${sparkline(rd, model, color)}${rulesHtml}${pinned ? '' : ''}`,
  };
}

function showPopup(cell, pin) {
  const data = popupFor(cell);
  if (!data) return;
  const p = ensurePopup();
  p.style.setProperty('--mmr-c', data.color);
  p.innerHTML = '<button type="button" class="mmr-pop-close" aria-label="Close">✕</button>' + data.html + (pin ? '<div class="pin">Pinned · Esc or click elsewhere to close</div>' : '');
  p.classList.toggle('pinned', !!pin);
  p.style.display = 'block';
  activeCell = cell; pinned = !!pin;
  place(cell);
}
function place(cell) {
  if (!popup || !cell.isConnected) return;
  const r = cell.getBoundingClientRect(), pw = popup.offsetWidth, ph = popup.offsetHeight;
  let left = r.right + 12, top = r.top - 6;
  if (left + pw > innerWidth - 8) left = r.left - pw - 12;
  if (top + ph > innerHeight - 8) top = innerHeight - ph - 8;
  popup.style.left = Math.max(8, left) + 'px';
  popup.style.top = Math.max(8, top) + 'px';
}

function hoverTarget(ev) {
  const cell = ev.target && ev.target.closest && ev.target.closest('td');
  if (!cell || isOwn(cell)) return null;
  const table = cell.closest('table');
  if (!table || !((fundModel && table === fundModel.table) || (summaryModel && table === summaryModel.table))) return null;
  return cell;
}

document.addEventListener('mouseover', ev => {
  if (!settings.prefs.hover || pinned) return;
  const cell = hoverTarget(ev);
  if (!cell) return;
  if (cell === activeCell) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => { if (!pinned) showPopup(cell, false); }, settings.prefs.hoverDelay);
}, true);
document.addEventListener('mouseout', ev => {
  if (pinned) return;
  const cell = hoverTarget(ev);
  if (!cell) return;
  if (ev.relatedTarget && cell.contains(ev.relatedTarget)) return;
  clearTimeout(hoverTimer);
  if (cell === activeCell) hidePopup();
}, true);
document.addEventListener('click', ev => {
  if (ev.target.closest && ev.target.closest('.mmr-pop-close')) { hidePopup(true); return; }
  if (isOwn(ev.target) && !ev.target.closest('.mmr-badge') && !(popup && popup.contains(ev.target))) return;
  const cell = settings.prefs.hover && hoverTarget(ev);
  if (cell && !(ev.target.closest('a'))) {
    clearTimeout(hoverTimer);
    if (pinned && cell === activeCell) { hidePopup(true); return; }
    showPopup(cell, true);
    return;
  }
  if (pinned && !(popup && popup.contains(ev.target))) hidePopup(true);
}, true);
addEventListener('scroll', () => { if (activeCell && popup && popup.style.display === 'block') place(activeCell); }, { passive: true });
addEventListener('resize', () => { if (activeCell) place(activeCell); });
phone.addEventListener('change', () => scan());

// ---------------------------------------------------------------------------------------------
// Panel (rules editor)
// ---------------------------------------------------------------------------------------------
let panel = null, toggle = null, panelOpen = false, termsTimer = null;
const expanded = new Set();

function ensureUI() {
  if (!document.body) return;
  document.documentElement.classList.toggle('mmr-presenter', !!settings.prefs.presenter);
  if (!toggle || !toggle.isConnected) {
    toggle = document.getElementById('mmr-toggle') || document.createElement('button');
    toggle.id = 'mmr-toggle'; toggle.type = 'button'; toggle.setAttribute('data-mmr', 'toggle');
    toggle.title = 'MMR rules & display (Alt+Shift+R)';
    toggle.onclick = () => setPanel(!panelOpen);
    document.body.appendChild(toggle);
  }
  if (!panel || !panel.isConnected) {
    panel = document.createElement('aside'); panel.id = 'mmr-panel'; panel.setAttribute('data-mmr', 'panel');
    panel.setAttribute('aria-label', 'MMR highlight rules');
    panel.addEventListener('click', onPanelClick);
    panel.addEventListener('change', onPanelChange);
    panel.addEventListener('input', ev => { // apply the passive / thematic word lists as you type
      const k = ev.target.dataset.p;
      if (k !== 'passive.terms' && k !== 'thematic.terms') return;
      clearTimeout(termsTimer);
      termsTimer = setTimeout(() => { settings.prefs[k.split('.')[0]].terms = ev.target.value; saveSettings(); scan(); }, 350);
    });
    document.body.appendChild(panel);
    if (panelOpen) renderPanel();
  }
}
function updateToggle() { if (toggle) toggle.textContent = `MMR · ${lastHighlighted} highlighted`; }
function setPanel(open) { panelOpen = open; ensureUI(); panel.classList.toggle('open', open); if (open) renderPanel(); }

function monthLabel(token, model, target) {
  if (!model) return token === '@latest' ? 'Latest month' : token === '@prev' ? 'Month before' : token;
  const g = resolve(model, token, target);
  if (token === '@latest') return `Latest (${g ? g.month : '?'})`;
  if (token === '@prev') return `Month before${g ? ' (' + g.month + ')' : ''}`;
  return g ? token : token + ' (not on this page)';
}
function monthOptions(sel, isBase, target) {
  const m = fundModel;
  const opts = [isBase ? '@prev' : '@latest', ...(m ? m.groups.slice().reverse().map(g => g.month) : [])];
  if (!opts.includes(sel)) opts.push(sel);
  return opts.map(o => `<option value="${esc(o)}"${o === sel ? ' selected' : ''}>${esc(monthLabel(o, m, target))}</option>`).join('');
}
function describe(rule) {
  const p = PALETTE[rule.op];
  const thr = ['new', 'exit'].includes(rule.op) ? '' : ` ${rule.threshold}%`;
  const terms = termsOf(rule.nameTerms);
  const filter = rule.nameMode === 'all' || !terms.length ? '' : ` · ${rule.nameMode === 'include' ? 'only' : 'not'} “${terms.join(', ')}”`;
  const mw = rule.minWeight > 0 ? ` · ≥${rule.minWeight}% of AUM` : '';
  const st = ruleStats.get(rule.id);
  const months = st && st.tg && st.bg ? `${st.tg.month} vs ${st.bg.month}` : `${monthLabel(rule.target)} vs ${monthLabel(rule.base)}`;
  return `${p.icon} ${p.text.replace(' by more than', '')}${thr} · ${months}${filter}${mw}`;
}

function ruleHtml(rule) {
  const col = ruleColor(rule), st = ruleStats.get(rule.id), open = expanded.has(rule.id);
  let warn = '';
  if (fundModel && st && !st.ok) warn = `<div class="mmr-warn">${!st.tg ? 'Target month is not on this page.' : !st.bg ? 'No base month before the target on this page.' : 'Target and base are the same month.'} <button type="button" class="mmr-btn" data-act="relative">Use latest vs month before</button></div>`;
  const needsThr = !['new', 'exit'].includes(rule.op);
  const edit = open ? `<div class="mmr-edit">
<label class="f wide">Name<input type="text" data-f="name" maxlength="70" value="${esc(rule.name)}"></label>
<label class="f">Condition<select data-f="op">${OPS.map(o => `<option value="${o}"${o === rule.op ? ' selected' : ''}>${PALETTE[o].icon} ${PALETTE[o].text}</option>`).join('')}</select></label>
<label class="f">Threshold %<input type="number" data-f="threshold" min="0" max="10000" step="1" value="${rule.threshold}"${needsThr ? '' : ' disabled'}></label>
<label class="f">Target month<select data-f="target">${monthOptions(rule.target, false)}</select></label>
<label class="f">Compared with<select data-f="base">${monthOptions(rule.base, true, st && st.tg)}</select></label>
<label class="f">Fund names<select data-f="nameMode"><option value="all"${rule.nameMode === 'all' ? ' selected' : ''}>All funds</option><option value="include"${rule.nameMode === 'include' ? ' selected' : ''}>Only names containing</option><option value="exclude"${rule.nameMode === 'exclude' ? ' selected' : ''}>Skip names containing</option></select></label>
<label class="f">Words (comma-separated)<input type="text" data-f="nameTerms" maxlength="250" placeholder="Quant, DSP, Flexi" value="${esc(rule.nameTerms)}"></label>
<label class="f">Min % of AUM (latest month)<input type="number" data-f="minWeight" min="0" max="100" step="0.1" value="${rule.minWeight}"></label>
<label class="f">Colour${settings.prefs.fixedColors ? ' (standard on)' : ''}<input type="color" data-f="color" value="${col}"${settings.prefs.fixedColors ? ' disabled' : ''}></label>
</div>` : '';
  return `<div class="mmr-rule${rule.enabled ? '' : ' off'}" data-id="${esc(rule.id)}" style="--mmr-c:${col}">
<div class="mmr-rule-line"><input type="checkbox" data-f="enabled"${rule.enabled ? ' checked' : ''} aria-label="Rule on">
<div class="mmr-rule-text"><b>${esc(rule.name)}</b><span>${esc(describe(rule))}</span></div>
<span class="mmr-count" data-count="${esc(rule.id)}">${st && st.ok ? st.count : '–'}</span>
<button type="button" class="mmr-icon" data-act="edit" title="Edit">${open ? '▴' : '✎'}</button>
<button type="button" class="mmr-icon" data-act="dup" title="Duplicate">⧉</button>
<button type="button" class="mmr-icon" data-act="del" title="Delete">✕</button></div>${warn}${edit}</div>`;
}

function renderPanel() {
  if (!panel) return;
  const p = settings.prefs;
  const chk = (k, label, title = '') => `<label title="${esc(title)}"><input type="checkbox" data-p="${k}"${p[k] ? ' checked' : ''}>${label}</label>`;
  panel.innerHTML = `<header><div><h2>MMR highlights <span style="color:#A7B3AE;font-weight:500">v${VERSION}</span></h2><p>${esc(stock.name || 'Waiting for the holdings table…')}${fundModel ? ` · ${fundModel.latest.month} is the latest month` : ''}</p></div><button type="button" class="mmr-icon" data-act="close" aria-label="Close">✕</button></header>
<section><h3>Add a rule in one click</h3><div class="mmr-chips">${PRESETS.map((pr, i) => `<button type="button" class="mmr-chip" data-act="preset" data-i="${i}" style="--mmr-c:${PALETTE[pr.op].color}"><b>${PALETTE[pr.op].icon}</b> ${esc(pr.name)}</button>`).join('')}</div>
<div class="mmr-note">New rules compare the <b>latest month</b> with the <b>month before</b>, so they keep working next month. Edit ✎ to pick other months, a threshold or fund names.</div></section>
<section><h3>Your rules</h3>${settings.rules.length ? settings.rules.map(ruleHtml).join('') : '<div class="mmr-note">No rules yet. Add one above.</div>'}
<div class="mmr-row-btns" style="margin-top:8px"><button type="button" class="mmr-btn" data-act="starter">Reset to starter set</button></div></section>
<section><h3>Display</h3><div class="mmr-opts">
${chk('highlights', 'Highlights')}${chk('hover', 'Hover popups')}${chk('rowTint', 'Tint whole row')}${chk('scoreboard', 'Scoreboard + legend')}
${chk('fixedColors', 'Standard MMR colours', 'Same colour for the same kind of move everywhere: thumbnails, popups, video cards')}${chk('presenter', 'Presenter mode', 'Bigger popups, badges and scoreboard; hides the controls while recording')}
${chk('focus', 'Only highlighted rows')}
<label>Badges <select data-p="badges" style="width:auto"><option value="matched"${p.badges === 'matched' ? ' selected' : ''}>on highlighted rows</option><option value="all"${p.badges === 'all' ? ' selected' : ''}>on every change</option><option value="off"${p.badges === 'off' ? ' selected' : ''}>off</option></select></label>
<label>Numbers <select data-p="numbers" style="width:auto"><option value="indian"${p.numbers === 'indian' ? ' selected' : ''}>Lakh / crore</option><option value="intl"${p.numbers === 'intl' ? ' selected' : ''}>K / M / B</option></select></label>
</div>
<div class="mmr-opts" style="margin-top:9px"><label style="grid-column:1/-1"><input type="checkbox" data-p="hidePassive"${p.hidePassive ? ' checked' : ''}> Hide passive funds (index funds, ETFs…): not shown, not counted, not highlighted</label></div>
<label class="f" style="margin-top:6px">A fund is passive if its name contains (comma-separated)<input type="text" data-p="passive.terms" value="${esc(p.passive.terms)}"></label>
<div class="mmr-opts" style="margin-top:9px"><label style="grid-column:1/-1"><input type="checkbox" data-p="hideThematic"${p.hideThematic ? ' checked' : ''}> Hide sector &amp; thematic funds (banking, defence, pharma, infra…): not shown, not counted, not highlighted</label></div>
<label class="f" style="margin-top:6px">A fund is sector/thematic if its name contains (comma-separated)<input type="text" data-p="thematic.terms" value="${esc(p.thematic.terms)}"></label>
<div class="mmr-note mmr-keys">Shortcuts: <kbd>${MOD}</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> rules · <kbd>P</kbd> presenter · <kbd>F</kbd> only highlighted · <kbd>H</kbd> highlights on/off · <kbd>T</kbd> sector/thematic funds hidden/shown · <kbd>A</kbd> choose AMCs. They work anywhere on the page, even in the search box. Click a share cell to pin its popup.</div></section>
<section><h3>Backup & export</h3><div class="mmr-row-btns">
<button type="button" class="mmr-btn" data-act="export">Export rules</button><button type="button" class="mmr-btn" data-act="import">Import rules</button>
<button type="button" class="mmr-btn primary" data-act="moves-json" title="For the MMR thumbnail editor and on-screen cards">Download moves (JSON)</button><button type="button" class="mmr-btn" data-act="moves-csv">Moves (CSV)</button></div>
<div class="mmr-note">${esc(storageNote)}${settings.savedAt ? ' Last saved ' + esc(new Date(settings.savedAt).toLocaleString()) + '.' : ''}</div></section>`;
}
function refreshPanelCounts() {
  if (!panelOpen || !panel) return;
  settings.rules.forEach(r => {
    const el = panel.querySelector(`[data-count="${CSS.escape(r.id)}"]`);
    const st = ruleStats.get(r.id);
    if (el) el.textContent = st && st.ok ? st.count : '–';
  });
}

function commit(rerenderPanel = true) { saveSettings(); scan(); if (rerenderPanel && panelOpen) renderPanel(); }

function onPanelClick(ev) {
  const b = ev.target.closest('button[data-act]');
  if (!b) return;
  const act = b.dataset.act, card = b.closest('[data-id]'), id = card && card.dataset.id;
  const rule = id && settings.rules.find(r => r.id === id);
  if (act === 'close') return setPanel(false);
  if (act === 'preset') { settings.rules.push(makeRule(PRESETS[Number(b.dataset.i)])); return commit(); }
  if (act === 'starter') { if (confirm('Replace your rules with the starter set (Bought >20%, Sold >20%, New, Exits)? Export first if you want a copy.')) { settings.rules = PRESETS.slice(0, 4).map(makeRule); commit(); } return; }
  if (act === 'edit' && rule) { expanded.has(id) ? expanded.delete(id) : expanded.add(id); return renderPanel(); }
  if (act === 'dup' && rule) { const copy = makeRule(Object.assign({}, rule, { id: null, name: rule.name + ' (copy)' })); settings.rules.splice(settings.rules.indexOf(rule) + 1, 0, copy); expanded.add(copy.id); return commit(); }
  if (act === 'del' && rule) { settings.rules = settings.rules.filter(r => r !== rule); return commit(); }
  if (act === 'relative' && rule) { rule.target = '@latest'; rule.base = '@prev'; return commit(); }
  if (act === 'export') return download(`mmr-rules-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'mmr-rupeevest-toolkit', version: 2, rules: settings.rules, prefs: settings.prefs }, null, 2), 'application/json');
  if (act === 'import') return importRules();
  if (act === 'moves-json') { const m = movesExport(); if (m) download(`mmr-moves-${slug(m.stock)}-${m.target}.json`, JSON.stringify(m, null, 2), 'application/json'); return; }
  if (act === 'moves-csv') { const m = movesExport(); if (m) download(`mmr-moves-${slug(m.stock)}-${m.target}.csv`, movesCsv(m), 'text/csv'); }
}
function onPanelChange(ev) {
  const el = ev.target;
  if (el.dataset.p) {
    const v = el.type === 'checkbox' ? el.checked : el.value;
    if (/^(passive|thematic)\./.test(el.dataset.p)) { const [g, f] = el.dataset.p.split('.'); settings.prefs[g][f] = v; }
    else settings.prefs[el.dataset.p] = v;
    if (el.dataset.p === 'presenter' && v) setPanel(false);
    if (el.dataset.p === 'passive.terms' || el.dataset.p === 'thematic.terms') { clearTimeout(termsTimer); saveSettings(); scan(); return; }
    return commit();
  }
  const card = el.closest('[data-id]'), f = el.dataset.f;
  const rule = card && settings.rules.find(r => r.id === card.dataset.id);
  if (!rule || !f) return;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (f === 'threshold' || f === 'minWeight') { v = Number(v); if (!Number.isFinite(v) || v < 0) { el.value = rule[f]; return; } }
  if (f === 'op' && (rule.name === PALETTE[rule.op].label || PRESETS.some(p => p.name === rule.name))) rule.name = PALETTE[v].label + (['new', 'exit'].includes(v) ? '' : ` >${rule.threshold}%`);
  if (f === 'color') v = safeColor(v);
  rule[f] = v;
  Object.assign(rule, makeRule(rule));
  commit();
}

function slug(s) { return String(s || 'stock').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40); }
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.setAttribute('data-mmr', 'dl');
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function importRules() {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files && input.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = Array.isArray(data) ? migrateLegacy(data) : normalize(data);
      if (!incoming.rules.length) throw Error('no rules');
      const replace = confirm(`Import ${incoming.rules.length} rule(s).\nOK = replace your rules and display settings.\nCancel = add them to your current rules.`);
      if (replace) settings = incoming; else settings.rules.push(...incoming.rules.map(r => makeRule(Object.assign({}, r, { id: null }))));
      commit();
    } catch (e) { alert('That file is not an MMR rules export.'); }
  };
  input.click();
}

function movesExport() {
  if (!fundModel || !statusCounts || !statusCounts.base) { alert('The holdings table has not loaded yet.'); return null; }
  const L = statusCounts.target, P = statusCounts.base;
  const moves = rowData.filter(rd => !rd.excluded && rd.latestCmp && !['none', 'hold'].includes(rd.latestCmp.status)).map(rd => {
    const c = rd.latestCmp;
    return { fund: rd.name, manager: rd.manager, status: statusInfo(c.status).label, shares: c.cur || 0, sharesBefore: c.prev || 0,
             change: c.delta, changePct: c.pct === null ? null : Math.round(c.pct * 10) / 10,
             aumCr: rd.aumCr, weightPct: rd.weight, valueCr: rd.aumCr !== null && rd.weight !== null ? Math.round(rd.aumCr * rd.weight) / 100 : null,
             rules: (rd.hits || []).map(h => h.rule.name) };
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  return { app: 'mmr-rupeevest-toolkit', kind: 'stock-moves', version: 1, stock: stock.name, asOn: stock.asOn, target: L.month, base: P.month, amcs: settings.prefs.amcs.slice(), // empty = every AMC
           generatedAt: new Date().toISOString(), source: location.href,
           counts: { bought: allCounts.increase, sold: allCounts.decrease, new: allCounts.new, exit: allCounts.exit, hold: allCounts.hold, passiveIgnored: statusCounts.passive, thematicHidden: statusCounts.thematic },
           palette: Object.fromEntries(OPS.map(o => [PALETTE[o].label, PALETTE[o].color])), moves };
}
function movesCsv(m) {
  const cols = ['fund', 'manager', 'status', 'shares', 'sharesBefore', 'change', 'changePct', 'aumCr', 'weightPct', 'valueCr'];
  const q = v => v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return [`# ${m.stock} · ${m.target} vs ${m.base}${m.amcs.length ? ' · only ' + m.amcs.join('; ') : ''}`, cols.join(','), ...m.moves.map(r => cols.map(c => q(r[c])).join(','))].join('\n');
}

// ---------------------------------------------------------------------------------------------
// Keyboard, menu, sync, observer
// ---------------------------------------------------------------------------------------------
function togglePref(k) { settings.prefs[k] = !settings.prefs[k]; commit(); }
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { if (pinned) hidePopup(true); else if (panelOpen) setPanel(false); return; }
  if (!(ev.altKey && ev.shiftKey) || ev.ctrlKey || ev.metaKey) return;
  // ev.code is the physical key (works with Option on a Mac, where ev.key is a symbol like ∏); ev.key covers other layouts.
  const letter = /^Key[A-Z]$/.test(ev.code || '') ? ev.code.slice(3) : String(ev.key || '').toUpperCase();
  const map = { R: () => { setPanel(!panelOpen); toast(panelOpen ? 'Rules panel open' : 'Rules panel closed'); },
                P: () => { togglePref('presenter'); toast('Presenter mode ' + (settings.prefs.presenter ? 'on' : 'off')); },
                F: () => { togglePref('focus'); toast(settings.prefs.focus ? 'Showing only highlighted funds' : 'Showing all funds'); },
                H: () => { togglePref('highlights'); toast('Highlights ' + (settings.prefs.highlights ? 'on' : 'off')); },
                A: () => openAmc(!amcOpen),
                T: () => { togglePref('hideThematic'); toast(SWITCH_TOAST.hideThematic(settings.prefs.hideThematic)); } };
  if (!map[letter]) return;
  ev.preventDefault(); ev.stopPropagation(); // never type ∏ / ‰ into the site's search box
  map[letter]();
}, true);
let toastTimer = null;
function toast(text) {
  let t = document.getElementById('mmr-toast');
  if (!t) { t = document.createElement('div'); t.id = 'mmr-toast'; t.setAttribute('data-mmr', 'toast'); t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = text; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
}
document.addEventListener('click', ev => {
  const b = ev.target.closest && ev.target.closest('#mmr-scoreboard button[data-act], #mmr-scoreboard button[data-set]');
  if (!b) return;
  if (b.dataset.act === 'panel') setPanel(!panelOpen);
  else if (b.dataset.act === 'amc') openAmc(!amcOpen);
  else if (b.dataset.act === 'amc-all') { if (settings.prefs.amcs.length) setAmcs([]); }
  else if (b.dataset.act === 'more') { moreOpen = !moreOpen; renderScoreboard(); }
  else if (b.dataset.set) setPref(b.dataset.set, b.dataset.val === 'true');
});

if (typeof GM_registerMenuCommand === 'function') {
  GM_registerMenuCommand('Rules & display', () => setPanel(true));
  GM_registerMenuCommand('Presenter mode on/off', () => togglePref('presenter'));
  GM_registerMenuCommand('Export rules', () => { setPanel(true); panel.querySelector('[data-act=export]').click(); });
}
if (typeof GM_addValueChangeListener === 'function') {
  GM_addValueChangeListener(KEY, (k, oldV, newV, remote) => { if (remote) { settings = loadSettings(); scan(); if (panelOpen) renderPanel(); } });
} else {
  addEventListener('storage', e => { if (e.key === KEY) { settings = loadSettings(); scan(); if (panelOpen) renderPanel(); } });
}

function relevant(mutations) {
  return mutations.some(m => {
    if (isOwn(m.target)) return false;
    const nodes = [...m.addedNodes, ...m.removedNodes];
    if (nodes.length && nodes.every(n => n.nodeType === 1 ? n.hasAttribute('data-mmr') : isOwn(n.parentNode) )) return false;
    return true;
  });
}
function schedule() { clearTimeout(scanTimer); scanTimer = setTimeout(scan, 160); }
new MutationObserver(ms => { if (relevant(ms)) schedule(); }).observe(document.body, { childList: true, subtree: true, characterData: true });
[250, 900, 2000].forEach(t => setTimeout(scan, t));

// For tests and the console: window.MMRToolkit (page-visible only when not sandboxed).
const api = { version: VERSION, scan, settings: () => JSON.parse(JSON.stringify(settings)), stats: () => ({ scans: scanCount, lastScanMs, highlighted: lastHighlighted, counts: statusCounts && Object.fromEntries(Object.entries(statusCounts).filter(([k]) => !['target', 'base'].includes(k))), rules: Object.fromEntries([...ruleStats].map(([id, s]) => [id, s.count])) }), movesExport, setPanel, togglePref };
try { (typeof unsafeWindow !== 'undefined' ? unsafeWindow : window).MMRToolkit = api; } catch (e) { window.MMRToolkit = api; }
console.info(`[MMR] RupeeVest toolkit v${VERSION} loaded (${hasGM ? 'Tampermonkey storage' : 'site storage'}).`);
})();
