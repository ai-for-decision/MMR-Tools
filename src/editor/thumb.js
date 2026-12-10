'use strict';
// MMR editor v6 add-on: YouTube (1280×720) and Instagram (1080×1350) thumbnails built as vector SVG from the
// same monthly data, MMR signal colours, hook ideas, readability + compliance checks, feed previews,
// YouTube-ready export (JPG under 2 MB) and autosave. Uses the v5 globals: state, CONFIG, DEFAULT_STATE, svg,
// render, applyState, validData, validLogo, download, report, esc, filename, MONTHS.
(() => {
const PAL = {
  increase: { c: '#39C98A', label: 'BOUGHT' }, decrease: { c: '#F4A340', label: 'SOLD' },
  new: { c: '#38BDF8', label: 'NEW' }, exit: { c: '#FF626F', label: 'EXIT' },
  either: { c: '#B38CFF', label: 'BIG MOVE' }, hold: { c: '#8E9A94', label: 'HOLD' },
};
const KINDS = ['increase', 'decrease', 'new', 'exit', 'either', 'hold'];
const LIME = '#B5E000', TEAL = '#31CFC9', INK = '#F4F6F1', MUTED = '#A9B6B0', BG = '#040806';
const FORMATS = { youtube: { w: 1280, h: 720 }, instagram: { w: 1080, h: 1350 } };
const CONDENSE = 0.86;
const ADVICE = [
  [/\bBUY(ING|S)?\b/i, 'Describe what funds did (“BOUGHT”, “ADDED”), not what viewers should do.'],
  [/\bSELL(ING|S)?\b/i, 'Use “SOLD” or “TRIMMED” (what funds did) instead of an instruction.'],
  [/\b(MUST|SHOULD|NEED TO|HAVE TO)\b/i, 'An instruction reads as advice. Describe the move instead.'],
  [/\bGUARANTEE(D|S)?\b|\bSURE[- ]?SHOT\b|\bRISK[- ]?FREE\b/i, 'Never promise outcomes.'],
  [/\bMULTI-?BAGGERS?\b|\bDOUBLE YOUR\b|\bGET RICH\b|\b\d+X RETURNS?\b/i, 'Return promises are not allowed for unregistered creators (SEBI 2024).'],
  [/\bBEST (FUND|STOCK|SIP)S?\b|\bTOP PICKS?\b|\bRECOMMEND/i, '“Best” or “top pick” is a recommendation. Try “most bought” or “biggest move”.'],
  [/\bINVEST NOW\b|\bDON'?T MISS\b|\bAVOID\b|\bEXIT NOW\b|\bBOOK PROFITS?\b|\bTARGET PRICE\b/i, 'A call to action on a security reads as advice.'],
];

// ---------------------------------------------------------------------------------------------
// Thumbnail data
// ---------------------------------------------------------------------------------------------
const monthTitle = () => state.month.charAt(0) + state.month.slice(1).toLowerCase();
function shortName(s, max = 18) {
  let n = String(s || '').replace(/\(.*?\)/g, ' ').replace(/[-–]\s*(reg|direct).*$/i, ' ')
    .replace(/\b(ltd|limited|fund|plan|growth|allocation|technologies|industries|corporation|company)\b\.?/gi, m => /technologies/i.test(m) ? 'TECH' : '')
    .replace(/\s+/g, ' ').trim().toUpperCase();
  if (n.length > max) { const w = n.split(' '); n = ''; for (const x of w) { if ((n + ' ' + x).trim().length > max) break; n = (n + ' ' + x).trim(); } }
  return n || String(s || '').toUpperCase().slice(0, max);
}
function movesFromStocks() {
  return state.stocks.slice(0, 3).map(s => ({ kind: s.direction === 'down' ? 'decrease' : 'increase', text: s.name, detail: s.note }));
}
function defaultThumb() {
  const first = state.stocks[0];
  const hook = first ? (first.direction === 'down' ? 'WHO SOLD / *' : 'WHO BOUGHT / *') + shortName(first.name, 16) + '?*' : 'WHAT FUNDS DID / IN *' + state.month + '*';
  return { hook, kicker: 'FUND MANAGER MOVES · ' + state.month, accent: 'brand', caps: true,
           stat: { label: '', from: '', to: '', kind: 'increase' }, moves: movesFromStocks(), showFunds: true,
           photo: null, title: '', titleOptions: [], hookIdeas: [], movesSource: null, safeZone: true };
}
let thumb = null;
let mode = 'cover';

const vText = (v, max = 200) => typeof v === 'string' ? v.slice(0, max) : '';
function validThumb(t) {
  const d = defaultThumb();
  if (!t || typeof t !== 'object') return d;
  const kind = k => KINDS.includes(k) ? k : 'increase';
  let photo = null;
  try { photo = t.photo ? validLogo(t.photo) : null; } catch (e) { photo = null; }
  return {
    hook: vText(t.hook, 120) || d.hook, kicker: vText(t.kicker, 80), caps: t.caps !== false,
    accent: ['brand', 'story', 'increase', 'decrease', 'new', 'exit', 'teal'].includes(t.accent) ? t.accent : 'brand',
    stat: t.stat && typeof t.stat === 'object' ? { label: vText(t.stat.label, 40), from: vText(t.stat.from, 20), to: vText(t.stat.to, 20), kind: kind(t.stat.kind) } : d.stat,
    moves: Array.isArray(t.moves) ? t.moves.slice(0, 3).map(m => ({ kind: kind(m && m.kind), text: vText(m && m.text, 40), detail: vText(m && m.detail, 60) })) : d.moves,
    showFunds: t.showFunds !== false, photo, title: vText(t.title, 100),
    titleOptions: Array.isArray(t.titleOptions) ? t.titleOptions.filter(x => typeof x === 'string').slice(0, 10).map(x => x.slice(0, 100)) : [],
    hookIdeas: Array.isArray(t.hookIdeas) ? t.hookIdeas.filter(x => typeof x === 'string').slice(0, 12).map(x => x.slice(0, 120)) : [],
    movesSource: t.movesSource && typeof t.movesSource === 'object' ? { stock: vText(t.movesSource.stock, 60), target: vText(t.movesSource.target, 10), base: vText(t.movesSource.base, 10), counts: t.movesSource.counts && typeof t.movesSource.counts === 'object' ? Object.fromEntries(Object.entries(t.movesSource.counts).filter(([k, v]) => Number.isFinite(v)).slice(0, 8)) : {} } : null,
    safeZone: t.safeZone !== false,
  };
}

// ---------------------------------------------------------------------------------------------
// Assets: MMR logo cut from the monthly artwork; data URLs shown via blob URLs while editing
// ---------------------------------------------------------------------------------------------
let brandCrop = null; // data URL of the MMR logo region
const blobCache = new Map();
function blobUrl(dataUrl) {
  if (!dataUrl) return '';
  if (blobCache.has(dataUrl)) return blobCache.get(dataUrl);
  const [head, b64] = dataUrl.split(',');
  const mime = (head.match(/data:([^;]+)/) || [])[1] || 'image/png';
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  blobCache.set(dataUrl, url);
  return url;
}
async function makeBrandCrop() {
  const href = svg.querySelector('#source-original').getAttributeNS('http://www.w3.org/1999/xlink', 'href');
  const im = new Image(); im.src = href; await im.decode();
  // MMR wordmark, arc and "Mutual fund & market review" (fixed artwork, 1536 × 1024)
  const sx = 12, sy = 40, sw = 780, sh = 420, c = document.createElement('canvas');
  c.width = sw; c.height = sh;
  c.getContext('2d').drawImage(im, sx, sy, sw, sh, 0, 0, sw, sh);
  brandCrop = c.toDataURL('image/png');
}
function pngSize(dataUrl) {
  if (!dataUrl || !dataUrl.startsWith('data:image/png;base64,')) return null;
  const bytes = atob(dataUrl.slice(dataUrl.indexOf(',') + 1, dataUrl.indexOf(',') + 33));
  const u = p => bytes.charCodeAt(p) * 16777216 + bytes.charCodeAt(p + 1) * 65536 + bytes.charCodeAt(p + 2) * 256 + bytes.charCodeAt(p + 3);
  const w = u(16), h = u(20);
  return w && h ? { w, h } : null;
}
function fundLogos() {
  return state.funds.filter(f => !f.locked).map(f => {
    const brand = CONFIG.brands[f.brand];
    let img = f.logo || (brand && (brand.icon || brand.logo)) || (CONFIG.logos && CONFIG.logos[f.style]) || null;
    const bgKind = f.logo ? (f.logoBackground === 'auto' ? 'transparent' : f.logoBackground) : brand ? (brand.icon ? brand.iconBackground : brand.logoBackground) : 'transparent';
    const wide = brand && !brand.icon;
    return { img, label: wide ? '' : (f.amc || '').toUpperCase(), bg: bgKind, original: !f.logo && !brand, style: f.style };
  });
}

// ---------------------------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------------------------
const mctx = document.createElement('canvas').getContext('2d');
function tw(text, size, weight = 700) { mctx.font = `${weight} ${size}px "Liberation Sans", Arial, sans-serif`; return mctx.measureText(text).width * CONDENSE; }
const plain = s => s.replace(/\*/g, '');
function segments(line) {
  return line.split(/(\*[^*]+\*)/).filter(Boolean).map(t => t.length > 2 && t.startsWith('*') && t.endsWith('*') ? { t: t.slice(1, -1), a: true } : { t: t.replace(/\*/g, ''), a: false });
}
function balance(s) {
  const w = s.split(/\s+/);
  if (w.length < 2) return [s];
  let best = null;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' ');
    const d = Math.max(tw(plain(a), 100), tw(plain(b), 100));
    if (!best || d < best.d) best = { d, a, b };
  }
  // keep an accent marker pair from being split across lines
  if ((best.a.split('*').length - 1) % 2) { best.a += '*'; best.b = '*' + best.b; }
  return [best.a, best.b];
}
function hookLines(maxLines) {
  let h = (thumb.caps ? thumb.hook.toUpperCase() : thumb.hook).replace(/\r/g, '');
  let lines = h.split(/\s*(?:\n|\/)\s*/).map(s => s.trim()).filter(Boolean);
  if (lines.length === 1 && plain(lines[0]).length > 13 && maxLines > 1) lines = balance(lines[0]);
  return lines.slice(0, maxLines);
}
function accentColor() {
  const a = thumb.accent;
  if (a === 'brand') return LIME;
  if (a === 'teal') return TEAL;
  if (a === 'story') { const k = (thumb.moves[0] && thumb.moves[0].kind) || thumb.stat.kind; return (PAL[k] || PAL.increase).c; }
  return (PAL[a] || PAL.increase).c;
}
function textEl(x, y, size, str, { fill = INK, anchor = 'start', weight = 700, maxW = 9999, stroke = true, accent = null, spacing = 0, opacity = 1 } = {}) {
  const segs = accent ? segments(str) : [{ t: str, a: false }];
  const full = segs.map(s => s.t).join('');
  if (!full.trim()) return { svg: '', w: 0 };
  const natural = tw(full, size, weight) + spacing * full.length;
  const w = Math.min(natural, maxW);
  const sw = stroke ? ` stroke="${BG}" stroke-width="${(size * 0.07).toFixed(1)}" stroke-linejoin="round" paint-order="stroke"` : '';
  const body = segs.map(s => `<tspan${s.a ? ` fill="${accent}"` : ''}>${esc(s.t)}</tspan>`).join('');
  return { w, svg: `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-family="Liberation Sans, Arial, sans-serif" font-weight="${weight}" font-size="${size.toFixed(1)}" fill="${fill}" text-anchor="${anchor}" textLength="${w.toFixed(1)}" lengthAdjust="spacingAndGlyphs" xml:space="preserve"${sw}${opacity < 1 ? ` opacity="${opacity}"` : ''}>${body}</text>` };
}
const ICON = {
  increase: 'M0 -14 L12 1 H5 V14 H-5 V1 H-12 Z', decrease: 'M0 14 L12 -1 H5 V-14 H-5 V-1 H-12 Z',
  new: 'M-4 -14 H4 V-4 H14 V4 H4 V14 H-4 V4 H-14 V-4 H-4 Z', exit: 'M-4 -14 H4 V-4 H14 V4 H4 V14 H-4 V4 H-14 V-4 H-4 Z',
  either: 'M0 -14 L14 0 L0 14 L-14 0 Z', hold: 'M-12 -4 H12 V4 H-12 Z',
};
function icon(kind, cx, cy, r) {
  const c = PAL[kind].c, s = r / 22;
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" fill-opacity=".16" stroke="${c}" stroke-width="${(r * 0.09).toFixed(1)}"/>`
    + `<path d="${ICON[kind]}" transform="translate(${cx} ${cy}) scale(${s.toFixed(3)})${kind === 'exit' ? ' rotate(45)' : ''}" fill="${c}"/>`;
}

// ---------------------------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------------------------
function defs(W, H, forExport) {
  const fonts = forExport ? (svg.querySelector('style') ? svg.querySelector('style').outerHTML : '') : '';
  return `${fonts}<defs>
<radialGradient id="th-bg" cx="${W * 0.68}" cy="${H * 0.36}" r="${Math.max(W, H) * 0.85}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#0f211a"/><stop offset=".55" stop-color="#07110d"/><stop offset="1" stop-color="#020403"/></radialGradient>
<pattern id="th-grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#1f3a31" stroke-width="1"/></pattern>
<linearGradient id="th-grid-fade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".55" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity=".9"/></linearGradient>
<mask id="th-grid-mask"><rect width="${W}" height="${H}" fill="url(#th-grid-fade)"/></mask>
<linearGradient id="th-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TEAL}" stop-opacity=".75"/><stop offset="1" stop-color="${TEAL}" stop-opacity="0"/></linearGradient>
<linearGradient id="th-left" x1="0" x2="1"><stop offset="0" stop-color="#020403" stop-opacity=".92"/><stop offset=".55" stop-color="#020403" stop-opacity=".35"/><stop offset="1" stop-color="#020403" stop-opacity="0"/></linearGradient>
<radialGradient id="th-crop-fade" cx=".5" cy=".5" r=".72"><stop offset=".64" stop-color="#fff"/><stop offset=".92" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<mask id="th-crop-mask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#th-crop-fade)"/></mask>
<filter id="th-shadow" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="6" stdDeviation="9" flood-color="#000" flood-opacity=".7"/></filter>
<filter id="th-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>
</defs>`;
}
function background(W, H) {
  const bars = [], n = 11, x0 = W * 0.64, x1 = W - 26, bw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const h = H * (0.12 + 0.5 * Math.pow((i + 1) / n, 1.6));
    bars.push(`<rect x="${(x0 + i * bw + 4).toFixed(1)}" y="${(H * 0.86 - h).toFixed(1)}" width="${(bw - 8).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="url(#th-bar)" opacity=".32"/>`);
  }
  const pts = [[0.6, 0.66], [0.68, 0.6], [0.75, 0.63], [0.83, 0.45], [0.9, 0.4], [0.97, 0.2]].map(([a, b]) => [W * a, H * b]);
  const line = pts.map(p => p.map(v => v.toFixed(1)).join(',')).join(' ');
  return `<rect width="${W}" height="${H}" fill="url(#th-bg)"/>
<rect width="${W}" height="${H}" fill="url(#th-grid)" mask="url(#th-grid-mask)" opacity=".5"/>
${bars.join('')}
<polyline points="${line}" fill="none" stroke="${LIME}" stroke-width="6" opacity=".35" filter="url(#th-glow)"/>
<polyline points="${line}" fill="none" stroke="${LIME}" stroke-width="3" opacity=".55"/>
${pts.slice(1, -1).map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="#0b1510" stroke="${LIME}" stroke-width="2.5" opacity=".7"/>`).join('')}
<path d="M-20 ${H * 0.97} C ${W * 0.12} ${H * 0.86}, ${W * 0.05} ${H * 0.72}, ${W * 0.22} ${H * 0.64}" fill="none" stroke="${TEAL}" stroke-width="3" stroke-dasharray="14 10" opacity=".35"/>
<rect width="${W * 0.75}" height="${H}" fill="url(#th-left)"/>`;
}
function brandMark(x, y, w, href) {
  if (!brandCrop) return '';
  const h = w * 420 / 780;
  return `<image x="${x}" y="${y}" width="${w}" height="${h.toFixed(1)}" href="${href(brandCrop)}" preserveAspectRatio="xMidYMid meet" mask="url(#th-crop-mask)"/>`;
}
function monthBadge(xRight, y, maxW, h) {
  const label = `${state.month} ${state.year}`.trim();
  const size = h * 0.62, w = Math.min(maxW, tw(label, size) + h * 1.1), x = xRight - w, sk = h * 0.28;
  const t = textEl(x + w / 2, y + h * 0.73, size, label, { fill: '#050800', anchor: 'middle', stroke: false, maxW: w - h * 0.7 });
  const slashes = [0, 1, 2].map(i => `<path d="M${(x - 22 - i * 17).toFixed(1)} ${y + h} L${(x - 22 - i * 17 + sk).toFixed(1)} ${y} h7 L${(x - 15 - i * 17).toFixed(1)} ${y + h} Z" fill="${LIME}" opacity="${(0.9 - i * 0.25).toFixed(2)}"/>`).join('');
  return `<path d="M${(x + sk).toFixed(1)} ${y} H${xRight} V${y + h} H${x.toFixed(1)} Z" fill="${LIME}"/>${slashes}${t.svg}`;
}
function statPill(x, y, maxW, h) {
  const s = thumb.stat;
  if (!s.label.trim() && !s.to.trim()) return { svg: '', h: 0 };
  const c = PAL[s.kind].c, up = thumb.caps ? v => v.toUpperCase() : v => v;
  let parts = [], cx = x + h * 0.62;
  const iconSvg = icon(s.kind, x + h * 0.5, y + h / 2, h * 0.32);
  cx = x + h * 0.98;
  const lbl = textEl(cx, y + h * 0.66, h * 0.4, up(s.label), { fill: INK, stroke: false, maxW: maxW * 0.45 });
  parts.push(lbl.svg); cx += lbl.w + (lbl.w ? h * 0.3 : 0);
  if (s.from.trim()) { const f = textEl(cx, y + h * 0.66, h * 0.44, s.from, { fill: MUTED, stroke: false }); parts.push(f.svg); cx += f.w + h * 0.16;
    parts.push(`<path d="M${cx.toFixed(1)} ${y + h / 2} h${(h * 0.36).toFixed(1)} m-${(h * 0.14).toFixed(1)} -${(h * 0.13).toFixed(1)} l${(h * 0.14).toFixed(1)} ${(h * 0.13).toFixed(1)} l-${(h * 0.14).toFixed(1)} ${(h * 0.13).toFixed(1)}" fill="none" stroke="${c}" stroke-width="${(h * 0.07).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    cx += h * 0.36 + h * 0.18; }
  const to = textEl(cx, y + h * 0.7, h * 0.6, s.to, { fill: c, stroke: false }); parts.push(to.svg); cx += to.w;
  const w = Math.min(maxW, cx - x + h * 0.36);
  return { h, svg: `<g filter="url(#th-shadow)"><rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${h}" rx="${h * 0.22}" fill="#0b1411" fill-opacity=".92" stroke="${c}" stroke-opacity=".75" stroke-width="2.5"/></g>${iconSvg}${parts.join('')}` };
}
function moveCard(m, x, y, w, h) {
  const p = PAL[m.kind] || PAL.increase, up = thumb.caps ? v => v.toUpperCase() : v => v;
  const r = h * 0.28, ix = x + 22 + r;
  const tx = ix + r + 20, tmax = x + w - tx - 18;
  const label = textEl(tx, y + h * 0.3, h * 0.2, p.label, { fill: p.c, stroke: false, maxW: tmax });
  const main = textEl(tx, y + h * (m.detail ? 0.64 : 0.7), h * (m.detail ? 0.34 : 0.4), up(m.text), { fill: INK, stroke: false, maxW: tmax });
  const det = m.detail ? textEl(tx, y + h * 0.88, h * 0.2, up(m.detail), { fill: MUTED, stroke: false, weight: 700, maxW: tmax }) : { svg: '' };
  return `<g filter="url(#th-shadow)"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="16" fill="#0b1411" fill-opacity=".94" stroke="${p.c}" stroke-opacity=".55" stroke-width="2"/></g>
<rect x="${x}" y="${y + 10}" width="7" height="${h - 20}" rx="3.5" fill="${p.c}"/>${icon(m.kind, ix, y + h / 2, r)}${label.svg}${main.svg}${det.svg}`;
}
function fundStrip(x, y, h, maxX, href) {
  if (!thumb.showFunds) return '';
  const items = fundLogos();
  if (!items.length) return '';
  let cx = x, out = [], shown = 0;
  const lbl = textEl(cx, y + h * 0.62, h * 0.3, 'FUNDS IN THIS VIDEO', { fill: TEAL, stroke: false });
  out.push(lbl.svg); cx += lbl.w + 22;
  for (const it of items) {
    const size = pngSize(it.img), aspect = size ? size.w / size.h : 1;
    const iw = it.label ? h : Math.min(h * 3.2, h * aspect), ih = h;
    const t = it.label ? textEl(0, 0, h * 0.46, it.label, { stroke: false }) : { w: 0 };
    const need = iw + (it.label ? 10 + t.w : 0) + 26;
    if (cx + need > maxX) { out.push(textEl(cx, y + h * 0.66, h * 0.42, `+${items.length - shown}`, { fill: MUTED, stroke: false }).svg); break; }
    if (it.img) {
      if (it.bg === 'light') out.push(`<rect x="${cx - 4}" y="${y - 4}" width="${iw + 8}" height="${ih + 8}" rx="9" fill="#f3f2ed"/>`);
      else if (it.bg === 'dark') out.push(`<rect x="${cx - 4}" y="${y - 4}" width="${iw + 8}" height="${ih + 8}" rx="9" fill="#111"/>`);
      out.push(`<image x="${cx}" y="${y}" width="${iw.toFixed(1)}" height="${ih}" href="${href(it.img)}" preserveAspectRatio="xMidYMid meet"${it.original ? ` filter="url(#${it.style === 2 ? 'blue' : 'red'}-logo-alpha)"` : ''}/>`);
    }
    cx += iw + 10;
    if (it.label) { out.push(textEl(cx, y + h * 0.68, h * 0.46, it.label, { stroke: false }).svg); cx += t.w; }
    cx += 26; shown++;
  }
  return out.join('');
}

// Kicker + hook + number callout as one block, sized to fit and centred vertically in [top, bottom].
function textBlock(parts, X, top, bottom, maxW, o) {
  const kick = thumb.kicker.trim() ? o.kicker : 0;
  const statOn = !!(thumb.stat.label.trim() || thumb.stat.to.trim());
  const statH = statOn ? o.statGap + o.statH : 0;
  const lines = hookLines(3);
  const widest = Math.max(...lines.map(l => tw(plain(l), 100)), 1);
  const avail = bottom - top - kick * 1.5 - statH;
  const size = Math.max(40, Math.min(o.maxSize, maxW / widest * 100, avail / (lines.length * 0.98 + 0.1)));
  const blockH = (kick ? kick * 1.5 : 0) + size * (0.92 + 0.98 * (lines.length - 1)) + size * 0.12 + statH;
  let y = top + Math.max(0, (bottom - top - blockH) * o.center);
  if (kick) { y += kick; parts.push(textEl(X, y, kick, thumb.caps ? thumb.kicker.toUpperCase() : thumb.kicker, { fill: TEAL, maxW }).svg); y += kick * 0.5; }
  const accent = accentColor();
  lines.forEach((l, i) => { y += size * (i ? 0.98 : 0.92); parts.push(`<g filter="url(#th-shadow)">${textEl(X, y, size, l, { accent, maxW }).svg}</g>`); });
  y += size * 0.12;
  if (statOn) { parts.push(statPill(X, y + o.statGap, maxW, o.statH).svg); y += o.statGap + o.statH; }
  return { size, lines, y, accent };
}

function layoutYouTube(href) {
  const W = 1280, H = 720, parts = [];
  parts.push(brandMark(14, 10, 296, href));
  parts.push(monthBadge(W - 34, 34, 330, 62));
  const hasPhoto = !!thumb.photo, moves = hasPhoto ? [] : thumb.moves.filter(m => m.text.trim()).slice(0, 3);
  const rightCol = moves.length > 0 || hasPhoto;
  const X = 56, maxW = rightCol ? 710 : 1120;
  const stripOn = thumb.showFunds && fundLogos().length > 0;
  const tb = textBlock(parts, X, 168, stripOn ? 618 : 690, maxW, { kicker: 32, maxSize: 160, statGap: 22, statH: 84, center: 0.5 });
  const size = tb.size, lines = tb.lines, accent = tb.accent;
  if (hasPhoto) {
    parts.push(`<ellipse cx="${W - 250}" cy="${H - 120}" rx="250" ry="200" fill="${accent}" opacity=".18" filter="url(#th-glow)"/>`);
    parts.push(`<image x="${W - 500}" y="96" width="500" height="${H - 96}" href="${href(thumb.photo)}" preserveAspectRatio="xMidYMax meet" filter="url(#th-shadow)"/>`);
  } else if (moves.length) {
    const ch = moves.length === 1 ? 150 : moves.length === 2 ? 128 : 112, gap = 16, total = moves.length * ch + (moves.length - 1) * gap;
    let cy = Math.max(150, 380 - total / 2);
    moves.forEach(m => { parts.push(moveCard(m, 808, cy, 440, ch)); cy += ch + gap; });
  }
  if (stripOn) parts.push(fundStrip(X, 640, 46, hasPhoto ? W - 520 : 1110, href));
  return { W, H, body: parts.join('\n'), hookSize: size, lines };
}

function layoutInstagram(href) {
  const W = 1080, H = 1350, parts = [];
  parts.push(brandMark(18, 20, 360, href));
  parts.push(monthBadge(W - 40, 52, 380, 72));
  const moves = thumb.moves.filter(m => m.text.trim()).slice(0, 3);
  const X = 64, maxW = W - 128;
  const stripOn = thumb.showFunds && fundLogos().length > 0;
  const stripY = H - 112;
  const ch = moves.length === 1 ? 190 : 158, gap = 22, cardsH = moves.length ? moves.length * ch + (moves.length - 1) * gap : 0;
  const cardsTop = (stripOn ? stripY - 46 : H - 60) - cardsH;
  const tb = textBlock(parts, X, 210, moves.length ? cardsTop - 40 : (stripOn ? stripY - 40 : H - 60), maxW, { kicker: 40, maxSize: 190, statGap: 30, statH: 100, center: 0.55 });
  let cy = cardsTop;
  moves.forEach(m => { parts.push(moveCard(m, X, cy, maxW, ch)); cy += ch + gap; });
  if (stripOn) parts.push(fundStrip(X, stripY, 64, W - 60, href));
  return { W, H, body: parts.join('\n'), hookSize: tb.size, lines: tb.lines };
}

function buildSVG(forExport, fmt = mode) {
  const href = forExport ? (d => d) : blobUrl;
  const L = fmt === 'instagram' ? layoutInstagram(href) : layoutYouTube(href);
  const safe = !forExport && fmt === 'youtube' && thumb.safeZone
    ? `<g pointer-events="none"><rect x="${L.W - 150}" y="${L.H - 58}" width="132" height="44" rx="6" fill="#000" fill-opacity=".55" stroke="#fff" stroke-opacity=".5" stroke-dasharray="6 5"/><text x="${L.W - 84}" y="${L.H - 29}" font-size="18" font-family="Arial" fill="#fff" fill-opacity=".8" text-anchor="middle">duration</text></g>` : '';
  const markup = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${L.W}" height="${L.H}" viewBox="0 0 ${L.W} ${L.H}">${defs(L.W, L.H, forExport)}${forExport ? redefineLogoFilters() : ''}${background(L.W, L.H)}${L.body}${safe}</svg>`;
  return { markup, L };
}
// The original (artwork) logo filters live in the cover SVG; copy them into exported thumbnails.
function redefineLogoFilters() {
  const ids = ['red-logo-alpha', 'blue-logo-alpha'];
  return '<defs>' + ids.map(id => { const n = svg.querySelector('#' + id); return n ? n.outerHTML : ''; }).join('') + '</defs>';
}

// ---------------------------------------------------------------------------------------------
// Checks: readability on phones + compliance wording
// ---------------------------------------------------------------------------------------------
function checks(L) {
  const out = [];
  const words = plain(thumb.hook).replace(/\//g, ' ').split(/\s+/).filter(Boolean);
  const chars = plain(thumb.hook).replace(/\s*\/\s*/g, ' ').trim().length;
  if (!words.length) out.push(['bad', 'No hook text', 'Write 3–5 words: the one surprising move of the month.']);
  else if (words.length <= 5) out.push(['ok', `${words.length} words in the hook`, 'Short hooks read at a glance.']);
  else if (words.length <= 7) out.push(['warn', `${words.length} words in the hook`, 'Aim for 3–5 words; the title can carry the rest.']);
  else out.push(['bad', `${words.length} words in the hook`, 'Too long to read in a feed. Cut to 3–5 words.']);
  const phone = L.W === 1280 ? L.hookSize * 168 / 1280 : L.hookSize * 120 / 1080;
  const where = L.W === 1280 ? 'a 168 px suggested-video thumbnail' : 'a 120 px profile-grid tile';
  out.push([phone >= 12 ? 'ok' : phone >= 9 ? 'warn' : 'bad', `Hook is ${phone.toFixed(1)} px tall on ${where}`, phone >= 12 ? 'Readable on phones.' : 'Shorten the hook so the letters can be bigger.']);
  if (chars > 32) out.push(['warn', `${chars} characters`, 'Under ~30 characters keeps the hook large.']);
  const all = [thumb.hook, thumb.kicker, thumb.stat.label, thumb.stat.from, thumb.stat.to, ...thumb.moves.map(m => m.text + ' ' + m.detail)].join(' \n ');
  const flagged = ADVICE.filter(([rx]) => rx.test(all));
  if (flagged.length) flagged.forEach(([rx, msg]) => out.push(['bad', `Advice wording: “${(all.match(rx) || [''])[0].trim()}”`, msg]));
  else out.push(['ok', 'No advice wording found', 'Describes what funds did, not what viewers should do.']);
  if (thumb.title.trim()) {
    const tWords = new Set(thumb.title.toUpperCase().match(/[A-Z0-9%]+/g) || []);
    const hw = words.map(w => w.toUpperCase().replace(/[^A-Z0-9%]/g, '')).filter(w => w.length > 2);
    const overlap = hw.length ? hw.filter(w => tWords.has(w)).length / hw.length : 0;
    out.push([overlap > 0.6 ? 'warn' : 'ok', overlap > 0.6 ? 'Thumbnail repeats the title' : 'Thumbnail adds to the title', overlap > 0.6 ? 'Let the thumbnail show the surprise and the title explain it.' : 'Title and thumbnail work together.']);
  } else out.push(['warn', 'No video title entered', 'Add the planned title below to preview them together.']);
  const s = thumb.stat;
  if ((s.from.trim() || s.to.trim()) && !s.label.trim()) out.push(['warn', 'Number without a label', 'Say what the number is (e.g. SILVER, CASH).']);
  const numbers = (all.match(/\d+(?:\.\d+)?%?/g) || []).length;
  if (numbers) out.push(['warn', `${numbers} number(s) on the thumbnail`, 'Check each against the fund disclosure before publishing.']);
  return out;
}

// ---------------------------------------------------------------------------------------------
// Rendering, previews and autosave
// ---------------------------------------------------------------------------------------------
const thumbArt = () => document.getElementById('thumb-art');
let previewTimer = null, lastL = null;
function renderThumb() {
  if (!thumb || !FORMATS[mode]) { if (mode === 'pack' && window.MMR_PACK) window.MMR_PACK.changed(); return; }
  const { markup, L } = buildSVG(false);
  thumbArt().innerHTML = markup;
  lastL = L;
  document.getElementById('thumb-preview').classList.toggle('ig', mode === 'instagram');
  const list = checks(L);
  document.getElementById('thumb-checks').innerHTML = '<h4>Checks</h4><ul>' + list.map(([lvl, t, d]) => `<li class="${lvl}"><div><b>${esc(t)}</b><span>${esc(d)}</span></div></li>`).join('') + '</ul>';
  clearTimeout(previewTimer);
  previewTimer = setTimeout(renderFeed, 350);
}
let feedUrl = null;
function renderFeed() {
  if (!FORMATS[mode]) return;
  const { markup } = buildSVG(true);
  if (feedUrl) URL.revokeObjectURL(feedUrl);
  feedUrl = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  const title = esc(thumb.title.trim() || 'Your video title appears here');
  const box = document.getElementById('feed-preview');
  if (mode === 'youtube') {
    box.innerHTML = `<h4>How viewers see it</h4><div class="feed">
<div class="cap">Phone home feed · dark</div><div class="yt dark"><div class="thumbwrap"><img alt="Thumbnail in a phone feed" src="${feedUrl}"><span class="dur">18:42</span></div><div class="meta">${title}</div><div class="chan">Your channel · 1.2K views · 2 days ago</div></div>
<div class="cap">Suggested videos · light</div><div class="yt light"><div class="row"><div class="thumbwrap"><img alt="Small suggested thumbnail" src="${feedUrl}"><span class="dur">18:42</span></div><div><div class="meta">${title}</div><div class="chan">Your channel</div></div></div></div></div>`;
  } else {
    box.innerHTML = `<h4>How viewers see it</h4><div class="feed"><div class="cap">Profile grid (Instagram crops tiles to 3:4)</div><div class="ig-grid"><div></div><div><img alt="Post in the profile grid" src="${feedUrl}"></div><div></div></div>
<div class="cap">In the feed</div><div class="yt dark"><div class="thumbwrap"><img alt="Post in the feed" src="${feedUrl}"></div></div></div>`;
  }
}

const DB_NAME = 'mmr-editor', STORE = 'autosave';
let restoring = true, saveTimer = null, autosaveOk = null;
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DB_NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbPut(v) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put(v, 'last'); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }); }
async function idbGet() { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction(STORE, 'readonly'); const q = tx.objectStore(STORE).get('last'); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); }); }
async function idbClear() { const db = await idb(); return new Promise(res => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete('last'); tx.oncomplete = () => res(); }); }
function scheduleSave() {
  if (restoring) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await idbPut({ savedAt: new Date().toISOString(), mode, state: structuredClone(state), thumb: structuredClone(thumb) }); autosaveOk = true; }
    catch (e) { autosaveOk = false; }
    const el = document.getElementById('autosave-status');
    if (el) el.textContent = autosaveOk ? 'Autosaved in this browser · ' + new Date().toLocaleTimeString() : 'Autosave is not available here. Use Save monthly data.';
  }, 600);
}
function changed() { renderThumb(); scheduleSave(); }

// ---------------------------------------------------------------------------------------------
// Left-panel controls for the thumbnail
// ---------------------------------------------------------------------------------------------
const kindOptions = sel => KINDS.map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${PAL[k].label}</option>`).join('');
function hookIdeas() {
  const ideas = new Set(thumb.hookIdeas.map(x => x.toUpperCase()));
  const src = thumb.movesSource;
  if (src && src.stock) {
    const st = shortName(src.stock, 16), c = src.counts || {};
    if (c.bought) ideas.add(`${c.bought} FUNDS *BOUGHT* / ${st}`);
    if (c.sold) ideas.add(`${c.sold} FUNDS *SOLD* / ${st}`);
    if (c.new) ideas.add(`${c.new} FUNDS *NEW* IN / ${st}`);
    if (c.exit) ideas.add(`${c.exit} FUNDS *EXITED* / ${st}`);
    ideas.add(`WHO BOUGHT / *${st}?*`);
  }
  state.stocks.forEach(s => {
    const n = shortName(s.name, 16);
    ideas.add(s.direction === 'down' ? `WHO SOLD / *${n}?*` : `WHO BOUGHT / *${n}?*`);
  });
  const top = thumb.moves.find(m => m.text.trim());
  if (top && ['increase', 'new'].includes(top.kind)) ideas.add(`FUNDS PILED / INTO *${shortName(top.text, 14)}*`);
  ideas.add('BOUGHT AT / THE *TOP?*');
  ideas.add(`WHAT FUNDS DID / IN *${state.month}*`);
  ideas.add('WHERE FUNDS / PUT *CASH*');
  return [...ideas].slice(0, 12);
}
function renderThumbControls() {
  const box = document.getElementById('thumb-controls');
  if (!box || !thumb) return;
  const t = thumb, s = t.stat;
  const ideaHtml = hookIdeas().map(i => `<button type="button" class="chip" data-idea="${esc(i)}">${esc(i).replace(/\*([^*]+)\*/g, '<em>$1</em>')}</button>`).join('');
  box.innerHTML = `
<details open><summary>Hook (big text)</summary>
<label for="th-hook">3–5 words. <b>/</b> starts a new line, <b>*word*</b> uses the accent colour.</label>
<textarea id="th-hook" data-t="hook" rows="2" maxlength="120">${esc(t.hook)}</textarea>
<div class="chips" aria-label="Hook ideas">${ideaHtml}</div>
<p class="small-note">Ideas come from this month’s stocks, imported RupeeVest moves and the content pipeline. Click one to use it.</p>
<label for="th-kicker">Small line above the hook</label><input id="th-kicker" data-t="kicker" maxlength="80" value="${esc(t.kicker)}">
<div class="two"><div><label for="th-accent">Accent colour</label><select id="th-accent" data-t="accent">
${[['brand', 'MMR lime'], ['story', 'Match the first card'], ['increase', 'Bought · green'], ['decrease', 'Sold · orange'], ['new', 'New · blue'], ['exit', 'Exit · red'], ['teal', 'Teal']].map(([v, l]) => `<option value="${v}"${t.accent === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
<div><label class="inline" style="margin-top:31px"><input type="checkbox" data-t="caps"${t.caps ? ' checked' : ''}>ALL CAPS</label></div></div>
</details>
<details open><summary>Number callout <span class="count">optional</span></summary>
<div class="three"><div><label for="th-sl">Label</label><input id="th-sl" data-t="stat.label" maxlength="40" placeholder="SILVER" value="${esc(s.label)}"></div>
<div><label for="th-sf">From</label><input id="th-sf" data-t="stat.from" maxlength="20" placeholder="2.2%" value="${esc(s.from)}"></div>
<div><label for="th-st">To</label><input id="th-st" data-t="stat.to" maxlength="20" placeholder="7.4%" value="${esc(s.to)}"></div></div>
<label for="th-sk">Colour / icon</label><select id="th-sk" data-t="stat.kind">${kindOptions(s.kind)}</select>
<p class="small-note">Use exact figures from the disclosure. Leave empty to hide.</p>
</details>
<details open><summary>Move cards <span class="count">${t.moves.length} / 3</span></summary>
${t.moves.map((m, i) => `<div class="move-card" style="--c:${PAL[m.kind].c}"><div class="card-head"><h3>Card ${i + 1}</h3><button class="small remove" type="button" data-move-del="${i}">Remove</button></div>
<div class="two"><div><label for="th-mk${i}">Kind</label><select id="th-mk${i}" data-t="moves.${i}.kind">${kindOptions(m.kind)}</select></div><div><label for="th-mt${i}">Name</label><input id="th-mt${i}" data-t="moves.${i}.text" maxlength="40" value="${esc(m.text)}"></div></div>
<label for="th-md${i}">Detail (fund, % change)</label><input id="th-md${i}" data-t="moves.${i}.detail" maxlength="60" value="${esc(m.detail)}"></div>`).join('')}
<button class="add" type="button" data-move-add${t.moves.length >= 3 ? ' disabled' : ''}>+ Add card</button>
<button class="add" type="button" data-move-stocks>Use “Stocks of the month”</button>
<div class="palette-key">${KINDS.slice(0, 5).map(k => `<span style="--c:${PAL[k].c}"><i></i>${PAL[k].label}</span>`).join('')}</div>
<p class="small-note">Same colours as the RupeeVest highlights and popups, so viewers learn them once.</p>
</details>
<details open><summary>Logos & photo</summary>
<label class="inline"><input type="checkbox" data-t="showFunds"${t.showFunds ? ' checked' : ''}>Show fund-house logos (from “Funds in focus”)</label>
<label for="th-photo">Your photo (PNG with a transparent background works best)</label><input id="th-photo" type="file" accept="image/png,image/jpeg,image/webp">
${t.photo ? '<button class="small" type="button" data-photo-del>Remove photo</button>' : ''}
<p class="small-note">YouTube only: a photo replaces the move cards on the right.</p>
</details>
<details open><summary>Video title & imports</summary>
<label for="th-title">Planned video title (for the preview)</label><input id="th-title" data-t="title" maxlength="100" value="${esc(t.title)}">
${t.titleOptions.length ? `<div class="chips">${t.titleOptions.map(o => `<button type="button" class="chip" data-title-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : ''}
<button class="add" type="button" data-import="moves">Load RupeeVest moves (JSON)</button>
<button class="add" type="button" data-import="pipeline">Load content pipeline reply (response.json)</button>
<input id="th-import-file" type="file" accept=".json,application/json" hidden>
<p class="small-note">Moves come from the MMR RupeeVest toolkit (“Download moves”). The pipeline reply is <code>response.json</code> from <code>nps content make</code>.</p>
<label class="inline"><input type="checkbox" data-t="safeZone"${t.safeZone ? ' checked' : ''}>Show where YouTube puts the video length</label>
</details>`;
}
function setPath(path, value) {
  const keys = path.split('.');
  let o = thumb;
  for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
  o[keys[keys.length - 1]] = value;
}
function wireControls() {
  const box = document.getElementById('thumb-controls');
  box.addEventListener('input', ev => {
    const p = ev.target.dataset.t;
    if (!p) return;
    setPath(p, ev.target.type === 'checkbox' ? ev.target.checked : ev.target.value);
    if (/^moves\.\d+\.kind$/.test(p)) ev.target.closest('.move-card').style.setProperty('--c', PAL[ev.target.value].c);
    changed();
  });
  box.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.idea) { thumb.hook = b.dataset.idea; renderThumbControls(); changed(); report('Hook updated. Edit it freely.'); return; }
    if (b.dataset.titleOpt) { thumb.title = b.dataset.titleOpt; renderThumbControls(); changed(); return; }
    if ('moveAdd' in b.dataset && thumb.moves.length < 3) { thumb.moves.push({ kind: 'increase', text: 'STOCK', detail: '' }); renderThumbControls(); changed(); return; }
    if (b.dataset.moveDel !== undefined) { thumb.moves.splice(Number(b.dataset.moveDel), 1); renderThumbControls(); changed(); return; }
    if ('moveStocks' in b.dataset) { thumb.moves = movesFromStocks(); renderThumbControls(); changed(); report('Cards copied from Stocks of the month.'); return; }
    if ('photoDel' in b.dataset) { thumb.photo = null; renderThumbControls(); changed(); return; }
    if (b.dataset.import) { const f = document.getElementById('th-import-file'); f.dataset.kind = b.dataset.import; f.click(); }
  });
  box.addEventListener('change', async ev => {
    if (ev.target.id === 'th-photo' && ev.target.files.length) {
      const file = ev.target.files[0];
      try {
        if (file.size > 10 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error('type');
        const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
        const im = new Image(); im.src = data; await im.decode();
        thumb.photo = validLogo(data);
        renderThumbControls(); changed(); report('Photo added.');
      } catch (e) { report('Choose a PNG, JPG or WebP photo under 10 MB.'); }
    }
    if (ev.target.id === 'th-import-file' && ev.target.files.length) {
      const kind = ev.target.dataset.kind;
      try { importJson(kind, JSON.parse(await ev.target.files[0].text())); }
      catch (e) { report(kind === 'moves' ? 'That file is not a RupeeVest moves export.' : 'That file is not a content pipeline reply.'); }
      ev.target.value = '';
    }
  });
}
function shortFund(s) { return shortName(String(s).replace(/\(G\)|\bReg\b|-\s*Reg/gi, ''), 22); }
function importJson(kind, data) {
  if (kind === 'moves') {
    if (!data || data.kind !== 'stock-moves' || !Array.isArray(data.moves)) throw Error('moves');
    const map = { BOUGHT: 'increase', SOLD: 'decrease', NEW: 'new', EXIT: 'exit', 'BIG MOVE': 'either', HOLD: 'hold' };
    const fmtN = n => n >= 1e7 ? (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' CR' : n >= 1e5 ? (n / 1e5).toFixed(1).replace(/\.0$/, '') + ' L' : Math.round(n).toLocaleString('en-IN');
    thumb.moves = data.moves.slice(0, 3).map(m => {
      const k = map[m.status] || 'increase';
      const pct = k === 'new' ? 'NEW' : k === 'exit' ? 'EXITED' : (m.changePct > 0 ? '+' : '') + m.changePct + '%';
      return { kind: k, text: shortFund(m.fund), detail: `${pct} · ${fmtN(Math.abs(k === 'exit' ? m.sharesBefore : m.shares))} SHARES` };
    });
    thumb.movesSource = { stock: vText(data.stock, 60), target: vText(data.target, 10), base: vText(data.base, 10), counts: data.counts || {} };
    if (!thumb.kicker.trim() || thumb.kicker.startsWith('FUND MANAGER MOVES')) thumb.kicker = `${shortName(data.stock, 22)} · ${data.target} VS ${data.base}`;
    renderThumbControls(); changed();
    report(`Loaded ${data.moves.length} moves for ${data.stock}. Top 3 are on the cards; hook ideas updated.`);
  } else {
    let raw = data;
    if (!raw || !Array.isArray(raw.thumbnail_text)) throw Error('pipeline');
    thumb.hookIdeas = raw.thumbnail_text.filter(x => typeof x === 'string').map(x => x.toUpperCase().slice(0, 120));
    thumb.titleOptions = Array.isArray(raw.titles) ? raw.titles.filter(x => typeof x === 'string').slice(0, 6) : [];
    if (!thumb.title && thumb.titleOptions[0]) thumb.title = thumb.titleOptions[0];
    renderThumbControls(); changed();
    report(`Loaded ${thumb.hookIdeas.length} thumbnail texts and ${thumb.titleOptions.length} title options from the pipeline.`);
  }
}

// ---------------------------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------------------------
const EXPORTS = {
  youtube: [['jpg-yt', 'YouTube upload · JPG 1280 × 720 · under 2 MB', 1280, 'image/jpeg'], ['png1', 'PNG 1280 × 720', 1280, 'image/png'], ['png15', 'PNG 1920 × 1080 · sharper', 1920, 'image/png'], ['png2', 'PNG 2560 × 1440 · for zoomed crops', 2560, 'image/png'], ['svg', 'SVG · editable in Inkscape', 0, 'svg']],
  instagram: [['jpg-ig', 'Instagram upload · JPG 1080 × 1350', 1080, 'image/jpeg'], ['png1', 'PNG 1080 × 1350', 1080, 'image/png'], ['png2', 'PNG 2160 × 2700', 2160, 'image/png'], ['svg', 'SVG · editable in Inkscape', 0, 'svg']],
};
function renderExportOptions() {
  const sel = document.getElementById('thumb-export-kind');
  sel.innerHTML = EXPORTS[mode === 'instagram' ? 'instagram' : 'youtube'].map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
}
async function rasterize(markup, W, H, width, type) {
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement('canvas'); c.width = width; c.height = Math.round(width * H / W);
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = BG; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(im, 0, 0, c.width, c.height);
    if (type === 'image/png') return { blob: await new Promise(r => c.toBlob(r, 'image/png')), w: c.width, h: c.height };
    let blob = null, q;
    for (q of [0.95, 0.92, 0.9, 0.86, 0.82, 0.78, 0.72, 0.66, 0.6]) { blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q)); if (blob.size < 2_000_000) break; }
    return { blob, w: c.width, h: c.height, q };
  } finally { URL.revokeObjectURL(url); }
}
let exportBusy = false;
async function exportThumb() {
  if (exportBusy) return;
  exportBusy = true;
  const btn = document.getElementById('thumb-export'); btn.disabled = true;
  try {
    await document.fonts.ready;
    const kind = document.getElementById('thumb-export-kind').value;
    const opt = EXPORTS[mode === 'instagram' ? 'instagram' : 'youtube'].find(o => o[0] === kind);
    const { markup, L } = buildSVG(true);
    const base = `MMR_${state.month}_${String(state.year).replace(/[^a-z0-9]/gi, '_')}_${mode}`;
    if (opt[3] === 'svg') { download(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + markup], { type: 'image/svg+xml' }), base + '.svg'); report('Editable thumbnail SVG downloaded.'); return; }
    const r = await rasterize(markup, L.W, L.H, opt[2], opt[3]);
    const ext = opt[3] === 'image/png' ? 'png' : 'jpg';
    download(r.blob, `${base}_${r.w}x${r.h}.${ext}`);
    const mb = (r.blob.size / 1e6).toFixed(2);
    report(`${ext.toUpperCase()} downloaded · ${r.w} × ${r.h} · ${mb} MB${r.q ? ' · quality ' + Math.round(r.q * 100) : ''}${mode === 'youtube' && r.blob.size >= 2_000_000 ? ' · over YouTube’s 2 MB limit: use the JPG option' : ''}.`);
    window.MMR_THUMB_LAST_EXPORT = { w: r.w, h: r.h, bytes: r.blob.size, type: r.blob.type, q: r.q || null };
  } catch (e) { report('Thumbnail export could not complete. Download the SVG and export from Inkscape.'); console.error(e); }
  finally { exportBusy = false; btn.disabled = false; }
}

// ---------------------------------------------------------------------------------------------
// Page wiring
// ---------------------------------------------------------------------------------------------
function setMode(m) {
  mode = FORMATS[m] || m === 'pack' ? m : 'cover';
  document.body.dataset.mode = mode;
  document.querySelectorAll('.tabs [data-mode]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
  if (FORMATS[mode]) { renderExportOptions(); renderThumb(); }
  if (mode === 'pack' && window.MMR_PACK) window.MMR_PACK.show();
  scheduleSave();
}
async function init() {
  const stage = document.querySelector('.stage');
  stage.querySelector(':scope > .toolbar:not(.pack-only):not(.thumb-only)').classList.add('cover-only');
  stage.querySelector(':scope > .preview:not(.thumb-only)').classList.add('cover-only');
  stage.querySelector(':scope > .foot').classList.add('cover-only');
  stage.querySelector(':scope > .notice').classList.add('cover-only');
  document.getElementById('controls').classList.add('cover-only');
  document.getElementById('undo-remove').classList.add('cover-only');
  document.querySelectorAll('.tabs [data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.getElementById('thumb-export').addEventListener('click', exportThumb);
  document.getElementById('thumb-save').addEventListener('click', () => document.getElementById('save-data').click());
  document.getElementById('thumb-load').addEventListener('click', () => document.getElementById('load-data').click());
  document.getElementById('reset').addEventListener('click', () => { thumb = defaultThumb(); renderThumbControls(); changed(); });
  document.getElementById('restore-discard').addEventListener('click', async () => {
    document.getElementById('restore-banner').hidden = true;
    applyState(structuredClone(DEFAULT_STATE)); thumb = defaultThumb(); renderThumbControls(); changed();
    report('Started fresh from the original month.');
  });
  thumb = defaultThumb();
  wireControls();
  try { await makeBrandCrop(); } catch (e) { console.warn('MMR logo crop failed', e); }
  try {
    const saved = await idbGet();
    autosaveOk = true;
    if (saved && saved.state) {
      try {
        applyState(validData({ templateVersion: 2, state: saved.state }));
        thumb = validThumb(saved.thumb);
        const b = document.getElementById('restore-banner');
        b.hidden = false;
        b.querySelector('span').textContent = `Restored your last session (${new Date(saved.savedAt).toLocaleString()}).`;
        if (saved.mode && (FORMATS[saved.mode] || saved.mode === 'pack')) mode = saved.mode;
      } catch (e) { console.warn('Autosave could not be restored', e); }
    }
  } catch (e) { autosaveOk = false; }
  restoring = false;
  renderThumbControls();
  setMode(mode);
  const st = document.getElementById('autosave-status');
  if (st) st.textContent = autosaveOk ? 'Autosave on: your work is kept in this browser.' : 'Autosave is not available here. Use Save monthly data.';
}

window.MMR_THUMB = {
  changed, get: () => structuredClone(thumb), load: t => { thumb = validThumb(t); renderThumbControls(); changed(); },
  setMode, buildSVG: (forExport, fmt) => buildSVG(forExport, fmt), checks: () => checks(lastL || buildSVG(false).L), hookIdeas, importJson,
  exportThumb, rasterize, checksFor: fmt => checks(buildSVG(false, fmt).L), ready: null,
};
window.MMR_THUMB.ready = init();
})();
