'use strict';
// MMR editor: "Download pack" tab. Pick the files you want each month (cover, YouTube, Instagram, data),
// their sizes and a file-name pattern; get them as one ZIP (or separate files). Choices are remembered.
// Uses v5 globals (state, svg, logoJobs, download, report, esc) and window.MMR_THUMB.
(() => {
const ITEMS = [
  { id: 'cover-png', group: 'Monthly cover', label: 'PNG', sizes: [[1536, '1536 × 1024 · original'], [3072, '3072 × 2048 · sharper text'], [6144, '6144 × 4096']], on: true, size: 3072 },
  { id: 'cover-svg', group: 'Monthly cover', label: 'SVG · editable in Inkscape', on: false },
  { id: 'yt-jpg', group: 'YouTube thumbnail', label: 'JPG under 2 MB · upload this one', sizes: [[1280, '1280 × 720']], on: true, size: 1280 },
  { id: 'yt-png', group: 'YouTube thumbnail', label: 'PNG', sizes: [[1280, '1280 × 720'], [1920, '1920 × 1080'], [2560, '2560 × 1440']], on: false, size: 1920 },
  { id: 'yt-svg', group: 'YouTube thumbnail', label: 'SVG · editable', on: false },
  { id: 'ig-jpg', group: 'Instagram post', label: 'JPG · upload this one', sizes: [[1080, '1080 × 1350']], on: true, size: 1080 },
  { id: 'ig-png', group: 'Instagram post', label: 'PNG', sizes: [[1080, '1080 × 1350'], [2160, '2160 × 2700']], on: false, size: 1080 },
  { id: 'ig-svg', group: 'Instagram post', label: 'SVG · editable', on: false },
  { id: 'data', group: 'Monthly data', label: 'JSON · reopen and edit next month', on: true },
];
const KEY = 'mmr-pack-prefs-v1';
const defaults = () => ({ items: Object.fromEntries(ITEMS.map(i => [i.id, { on: i.on, size: i.size || null }])), name: 'MMR_{MONTH}_{YEAR}', zip: true });
let prefs = load();
function load() {
  const d = defaults();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!s || typeof s !== 'object') return d;
    for (const i of ITEMS) {
      const v = s.items && s.items[i.id];
      if (v) d.items[i.id] = { on: !!v.on, size: i.sizes && i.sizes.some(([w]) => w === v.size) ? v.size : d.items[i.id].size };
    }
    if (typeof s.name === 'string' && s.name.trim()) d.name = s.name.slice(0, 80);
    d.zip = s.zip !== false;
  } catch (e) { /* defaults */ }
  return d;
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch (e) { /* private mode */ } }

const MONTH_NUM = m => String(MONTHS.indexOf(m) + 1).padStart(2, '0');
function baseName() {
  const t = prefs.name
    .replace(/\{MONTH\}/g, state.month).replace(/\{Month\}/g, state.month.charAt(0) + state.month.slice(1).toLowerCase())
    .replace(/\{MM\}/g, MONTH_NUM(state.month)).replace(/\{YEAR\}/g, String(state.year));
  return t.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'MMR';
}
function fileNames() {
  const b = baseName(), out = [];
  for (const i of ITEMS) {
    const p = prefs.items[i.id];
    if (!p.on) continue;
    const h = { cover: 1024 / 1536, yt: 720 / 1280, ig: 1350 / 1080 }[i.id.split('-')[0]];
    const sz = p.size ? `_${p.size}x${Math.round(p.size * h)}` : '';
    const name = i.id === 'data' ? `${b}_data.json`
      : `${b}_${{ cover: 'cover', yt: 'youtube', ig: 'instagram' }[i.id.split('-')[0]]}${sz}.${i.id.split('-')[1]}`;
    out.push({ item: i, size: p.size, name });
  }
  return out;
}

// ---- ZIP (stored, no compression: images are already compressed) -------------------------------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
    parts.push(lh.buffer, name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((s, b) => s + b.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}

// ---- Making each file ----------------------------------------------------------------------------
// The cover as drawn right now (v5's export function redraws first, which would re-trigger these previews).
function coverMarkup() {
  const clone = svg.cloneNode(true);
  clone.setAttribute('width', '1536'); clone.setAttribute('height', '1024'); clone.removeAttribute('style');
  return new XMLSerializer().serializeToString(clone);
}
async function make(f) {
  const T = window.MMR_THUMB, [kind, ext] = f.item.id.split('-');
  if (f.item.id === 'data') return new Blob([JSON.stringify({ templateVersion: 2, state, thumb: T.get() }, null, 2)], { type: 'application/json' });
  const markup = kind === 'cover' ? coverMarkup() : T.buildSVG(true, kind === 'yt' ? 'youtube' : 'instagram').markup;
  if (ext === 'svg') return new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + markup], { type: 'image/svg+xml' });
  const [W, H] = kind === 'cover' ? [1536, 1024] : kind === 'yt' ? [1280, 720] : [1080, 1350];
  const r = await T.rasterize(markup, W, H, f.size, ext === 'png' ? 'image/png' : 'image/jpeg');
  return r.blob;
}
let busy = false;
async function downloadPack() {
  if (busy) return;
  const files = fileNames();
  if (!files.length) { report('Tick at least one file.'); return; }
  if (logoJobs.size) { report('A logo is still loading. Try again in a moment.'); return; }
  busy = true;
  const btn = document.getElementById('pack-download'), status = document.getElementById('pack-status');
  btn.disabled = true;
  try {
    await document.fonts.ready;
    const made = [];
    for (const [n, f] of files.entries()) {
      status.textContent = `Making ${n + 1} of ${files.length}: ${f.name}…`;
      const blob = await make(f);
      made.push({ name: f.name, blob });
    }
    const yt = made.find(m => /_youtube_.*\.jpg$/.test(m.name));
    const warn = yt && yt.blob.size >= 2_000_000 ? ' YouTube JPG is over 2 MB.' : '';
    if (prefs.zip) {
      const entries = await Promise.all(made.map(async m => ({ name: m.name, data: new Uint8Array(await m.blob.arrayBuffer()) })));
      const z = zip(entries);
      download(z, baseName() + '.zip');
      status.textContent = `Downloaded ${baseName()}.zip · ${made.length} files · ${(z.size / 1e6).toFixed(1)} MB.${warn}`;
    } else {
      for (const m of made) { download(m.blob, m.name); await new Promise(r => setTimeout(r, 350)); }
      status.textContent = `Downloaded ${made.length} files.${warn} If only one arrived, allow multiple downloads for this page.`;
    }
    window.MMR_PACK_LAST = { files: made.map(m => ({ name: m.name, bytes: m.blob.size })), zip: prefs.zip };
    report(status.textContent);
  } catch (e) { console.error(e); status.textContent = 'The pack could not be made. Try fewer or smaller files.'; }
  finally { busy = false; btn.disabled = false; }
}

// ---- UI --------------------------------------------------------------------------------------------
function renderControls() {
  const box = document.getElementById('pack-controls');
  let group = '', html = '<details open><summary>Files in this month’s pack</summary>';
  for (const i of ITEMS) {
    if (i.group !== group) { group = i.group; html += `<h3 class="pack-group">${esc(group)}</h3>`; }
    const p = prefs.items[i.id];
    html += `<div class="pack-row"><label class="inline"><input type="checkbox" data-pack-on="${i.id}"${p.on ? ' checked' : ''}>${esc(i.label)}</label>`
      + (i.sizes && i.sizes.length > 1 ? `<select data-pack-size="${i.id}" aria-label="${esc(i.group + ' ' + i.label)} size">${i.sizes.map(([w, l]) => `<option value="${w}"${p.size === w ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>` : '')
      + '</div>';
  }
  html += `</details><details open><summary>File names</summary>
<label for="pack-name">Pattern · {MONTH} {Month} {MM} {YEAR}</label><input id="pack-name" maxlength="80" value="${esc(prefs.name)}">
<label class="inline" style="margin-top:12px"><input type="checkbox" id="pack-zip"${prefs.zip ? ' checked' : ''}>One ZIP file (recommended)</label>
<p class="hint">Your choices are remembered in this browser for next month.</p>
<button type="button" class="small" id="pack-reset">Back to recommended set</button></details>`;
  box.innerHTML = html;
}
function renderList() {
  const files = fileNames();
  document.getElementById('pack-files').innerHTML = files.length
    ? `<h4>${files.length} file${files.length === 1 ? '' : 's'}${prefs.zip ? ` in ${esc(baseName())}.zip` : ''}</h4><ul>${files.map(f => `<li>${esc(f.name)}</li>`).join('')}</ul>`
    : '<h4>No files ticked</h4>';
  const T = window.MMR_THUMB;
  const issues = ['youtube', 'instagram'].flatMap(fmt => T.checksFor(fmt).filter(c => c[0] === 'bad').map(c => `${fmt === 'youtube' ? 'YouTube' : 'Instagram'}: ${c[1]}`));
  document.getElementById('pack-checks').innerHTML = issues.length
    ? `<h4>Fix before publishing</h4><ul class="pack-bad">${issues.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`
    : '<h4>Checks</h4><p class="hint" style="margin:0">No blocking problems in the thumbnail text. Numbers still need checking against the disclosures.</p>';
}
const urls = [];
let previewTimer = null;
function renderPreviews() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const T = window.MMR_THUMB;
    const make = m => { const u = URL.createObjectURL(new Blob([m], { type: 'image/svg+xml' })); urls.push(u); return u; };
    const items = [['Monthly cover', make(coverMarkup()), 'cover'], ['YouTube thumbnail', make(T.buildSVG(true, 'youtube').markup), 'youtube'], ['Instagram post', make(T.buildSVG(true, 'instagram').markup), 'instagram']];
    document.getElementById('pack-previews').innerHTML = items.map(([t, u, m]) => `<figure><img src="${u}" alt="${esc(t)} preview"><figcaption>${esc(t)} <button type="button" class="small" data-goto="${m}">Edit</button></figcaption></figure>`).join('');
  }, 250);
}
function show() { renderControls(); renderList(); renderPreviews(); }
function changed() { if (document.body.dataset.mode === 'pack') { renderList(); renderPreviews(); } }

function wire() {
  const box = document.getElementById('pack-controls');
  box.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.packOn) prefs.items[t.dataset.packOn].on = t.checked;
    else if (t.dataset.packSize) prefs.items[t.dataset.packSize].size = Number(t.value);
    else if (t.id === 'pack-zip') prefs.zip = t.checked;
    else return;
    persist(); renderList();
  });
  box.addEventListener('input', ev => { if (ev.target.id === 'pack-name') { prefs.name = ev.target.value.slice(0, 80) || 'MMR_{MONTH}_{YEAR}'; persist(); renderList(); } });
  box.addEventListener('click', ev => { if (ev.target.id === 'pack-reset') { prefs = defaults(); persist(); show(); } });
  document.getElementById('pack-download').addEventListener('click', downloadPack);
  document.getElementById('pack-previews').addEventListener('click', ev => { const b = ev.target.closest('[data-goto]'); if (b) window.MMR_THUMB.setMode(b.dataset.goto); });
}
wire();
window.MMR_PACK = { show, changed, downloadPack, fileNames, prefs: () => structuredClone(prefs) };
})();
