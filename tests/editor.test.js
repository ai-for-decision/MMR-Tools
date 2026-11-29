// End-to-end tests for editor/index.html (cover still works; YouTube + Instagram thumbnails,
// checks, imports, exports, autosave, save/load). Opens the file directly (file://), like double-clicking it.
// Run: node tests/editor.test.js
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
const fs = require('fs');
const path = require('path');
const URL_ = process.env.MMR_EDITOR_URL || 'file://' + path.resolve(__dirname, '../editor/index.html'); // opened like a double-click in Brave
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
let passed = 0, failed = 0;
const check = (n, c, d = '') => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + n + (c || !d ? '' : '  → ' + d)); };

function imageSize(buf) {
  if (buf.slice(1, 4).toString() === 'PNG') return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: 'png' };
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), type: 'jpg' };
      i += 2 + len;
    }
  }
  return null;
}
async function save(page, trigger, name) {
  const dl = page.waitForEvent('download');
  await trigger();
  const d = await dl;
  const file = path.join(OUT, name || d.suggestedFilename());
  await d.saveAs(file);
  return { file, name: d.suggestedFilename(), buf: fs.readFileSync(file) };
}
async function setField(page, sel, value) { await page.fill(sel, value); await page.waitForTimeout(80); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1100 }, acceptDownloads: true });
  let page = await ctx.newPage();
  const errors = [];
  const watch = p => { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); };
  watch(page);
  await page.goto(URL_);
  await page.evaluate(() => window.MMR_THUMB.ready);
  await page.evaluate(async () => { indexedDB.deleteDatabase('mmr-editor'); });
  await page.reload(); await page.evaluate(() => window.MMR_THUMB.ready); await page.waitForTimeout(500);

  console.log('1. Monthly cover (v5 features still work)');
  check('opens with no errors, cover tab selected', errors.length === 0 && await page.evaluate(() => document.body.dataset.mode === 'cover'), errors.join(' | '));
  await page.selectOption('#month-input', 'OCTOBER');
  await page.waitForTimeout(200);
  check('editing the month updates the cover artwork', await page.evaluate(() => [...document.querySelectorAll('#monthly-date text')].map(t => t.textContent).join(' ').includes('OCTOBER')));
  const cover = await save(page, () => page.click('#export-png'));
  const cs = imageSize(cover.buf);
  check(`cover PNG export still works (${cs && cs.w} × ${cs && cs.h})`, cs && cs.w === 3072 && cs.h === 2048);

  console.log('2. YouTube thumbnail');
  await page.click('.tabs [data-mode=youtube]');
  await page.waitForTimeout(500);
  const vb = await page.evaluate(() => document.querySelector('#thumb-art svg').getAttribute('viewBox'));
  check('YouTube tab shows a 1280 × 720 thumbnail', vb === '0 0 1280 720', vb);
  check('cover controls hidden, thumbnail controls shown', await page.evaluate(() => getComputedStyle(document.getElementById('controls')).display === 'none' && getComputedStyle(document.getElementById('thumb-controls')).display !== 'none'));
  check('only one toolbar visible per tab', await page.evaluate(() => [...document.querySelectorAll('.stage > .toolbar')].filter(t => getComputedStyle(t).display !== 'none').length === 1));
  check('month badge follows the cover month (OCTOBER 2026)', await page.evaluate(() => document.querySelector('#thumb-art svg').textContent.includes('OCTOBER 2026')));
  const ideas = await page.locator('#thumb-controls [data-idea]').allInnerTexts();
  check(`hook ideas offered (${ideas.length})`, ideas.length >= 4 && ideas.some(i => /MEESHO/.test(i)), ideas.slice(0, 4).join(' | '));
  await page.locator('#thumb-controls [data-idea]').first().click();
  await page.waitForTimeout(200);
  check('clicking an idea sets the hook', (await page.inputValue('#th-hook')) === (await page.locator('#thumb-controls [data-idea]').first().getAttribute('data-idea')));
  // October multi-asset example (figures from the operator's own October fact sheet)
  await setField(page, '#th-hook', 'BOUGHT SILVER / AT THE *TOP?*');
  await setField(page, '#th-kicker', 'MULTI ASSET FUNDS · OCTOBER');
  await setField(page, '#th-sl', 'QUANT · SILVER ETF'); await setField(page, '#th-sf', '2.19%'); await setField(page, '#th-st', '7.43%');
  await page.selectOption('#th-mk0', 'exit'); await setField(page, '#th-mt0', 'RELIANCE'); await setField(page, '#th-md0', 'QUANT MULTI ASSET · WAS 8.50%');
  await page.selectOption('#th-mk1', 'new'); await setField(page, '#th-mt1', 'JIO PLATFORMS'); await setField(page, '#th-md1', 'QUANT MULTI ASSET · 6.31%');
  await page.selectOption('#th-mk2', 'increase'); await setField(page, '#th-mt2', 'SAMSUNG ELEC.'); await setField(page, '#th-md2', 'DSP MULTI ASSET · UNITS +19.7%');
  await setField(page, '#th-title', 'Fund Managers Bought Silver Right Before a 30% Fall | Multi-Asset Funds, October 2026');
  await page.waitForTimeout(900);
  const svgText = await page.evaluate(() => document.querySelector('#thumb-art svg').textContent);
  check('hook, number callout and three cards are drawn', ['BOUGHT SILVER', 'TOP?', '2.19%', '7.43%', 'RELIANCE', 'JIO PLATFORMS', 'EXIT', 'NEW', 'BOUGHT'].every(t => svgText.includes(t)));
  check('accent word drawn in MMR lime', await page.evaluate(() => [...document.querySelectorAll('#thumb-art tspan[fill]')].some(t => t.textContent.includes('TOP?') && t.getAttribute('fill') === '#B5E000')));
  check('card colours follow the MMR palette (exit amber, new blue, bought green)', await page.evaluate(() => { const s = document.querySelector('#thumb-art svg').innerHTML; return s.includes('#F4A340') && s.includes('#38BDF8') && s.includes('#39C98A'); }));
  let chk = await page.evaluate(() => window.MMR_THUMB.checks());
  const lv = t => (chk.find(c => c[1].startsWith(t)) || [])[0];
  check('checks: 5-word hook is fine, readable on a phone, no advice wording', lv('5 words') === 'ok' && /^ok|warn$/.test(chk.find(c => /px tall/.test(c[1]))[0]) && lv('No advice') === 'ok', JSON.stringify(chk));
  check('checks: numbers on the thumbnail are flagged for verification', chk.some(c => /number\(s\) on the thumbnail/.test(c[1])));
  await page.locator('#thumb-art svg').screenshot({ path: path.join(OUT, 'thumb-youtube-october.png') });
  await setField(page, '#th-hook', 'BUY THIS MULTIBAGGER NOW BEFORE IT IS TOO LATE');
  await page.waitForTimeout(300);
  chk = await page.evaluate(() => window.MMR_THUMB.checks());
  check('advice words (“BUY”, “MULTIBAGGER”) are flagged', chk.filter(c => c[0] === 'bad' && /Advice wording/.test(c[1])).length >= 2 && chk.some(c => c[0] === 'bad' && /words in the hook/.test(c[1])), JSON.stringify(chk.map(c => c[1])));
  await setField(page, '#th-hook', 'BOUGHT SILVER / AT THE *TOP?*');
  await page.waitForTimeout(700);
  const feed = await page.evaluate(async () => { const imgs = [...document.querySelectorAll('#feed-preview img')]; await Promise.all(imgs.map(i => i.decode().catch(() => null))); return imgs.map(i => i.naturalWidth); });
  check('feed previews render (phone feed + small suggested)', feed.length === 2 && feed.every(w => w > 0), JSON.stringify(feed));
  await page.locator('.thumb-grid.thumb-only').screenshot({ path: path.join(OUT, 'thumb-checks-feed.png') });

  console.log('3. Exports');
  let ex = await save(page, async () => { await page.selectOption('#thumb-export-kind', 'jpg-yt'); await page.click('#thumb-export'); });
  let sz = imageSize(ex.buf);
  check(`YouTube JPG is 1280 × 720 and under 2 MB (${(ex.buf.length / 1e6).toFixed(2)} MB)`, sz && sz.type === 'jpg' && sz.w === 1280 && sz.h === 720 && ex.buf.length < 2_000_000, JSON.stringify(sz));
  check('file name says month and format', /^MMR_OCTOBER_2026_youtube_1280x720\.jpg$/.test(ex.name), ex.name);
  ex = await save(page, async () => { await page.selectOption('#thumb-export-kind', 'png15'); await page.click('#thumb-export'); });
  sz = imageSize(ex.buf);
  check('PNG 1920 × 1080 export', sz && sz.type === 'png' && sz.w === 1920 && sz.h === 1080, JSON.stringify(sz));
  ex = await save(page, async () => { await page.selectOption('#thumb-export-kind', 'svg'); await page.click('#thumb-export'); });
  const svgSrc = ex.buf.toString('utf8');
  check('SVG export is self-contained (fonts + images inside, no blob: links)', svgSrc.includes('@font-face') && !svgSrc.includes('blob:') && svgSrc.includes('data:image/png;base64'));
  const pngFromSvg = await page.evaluate(async src => { const u = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' })); const im = new Image(); im.src = u; await im.decode(); return [im.naturalWidth, im.naturalHeight]; }, svgSrc);
  check('exported SVG opens as an image on its own', pngFromSvg[0] === 1280 && pngFromSvg[1] === 720);

  console.log('4. Imports');
  const movesFile = path.join(__dirname, 'out', 'moves.json');
  if (fs.existsSync(movesFile)) {
    await page.click('#thumb-controls [data-import=moves]').catch(() => {});
    const fc = page.waitForEvent('filechooser');
    await page.evaluate(() => { const f = document.getElementById('th-import-file'); f.dataset.kind = 'moves'; f.click(); });
    await (await fc).setFiles(movesFile);
    await page.waitForTimeout(600);
    const t = await page.evaluate(() => window.MMR_THUMB.get());
    const m = JSON.parse(fs.readFileSync(movesFile, 'utf8'));
    check(`RupeeVest moves (${m.stock}) fill the three cards, biggest first`, t.moves.length === 3 && t.moves[0].text.length > 0 && t.movesSource.stock === m.stock, JSON.stringify(t.moves));
    const ideas2 = await page.locator('#thumb-controls [data-idea]').allInnerTexts();
    check('hook ideas now include fund counts for that stock', ideas2.some(i => /FUNDS (BOUGHT|SOLD|EXITED|NEW)/.test(i)), ideas2.slice(0, 5).join(' | '));
  } else check('moves.json from the userscript test exists (run userscript.test.js first)', false);
  const resp = path.join(OUT, 'pipeline-response.json');
  fs.writeFileSync(resp, JSON.stringify({ titles: ['Fund Managers Bought Silver Right Before a 30% Fall', 'What Quant, DSP & Canara Robeco Did in October'], thumbnail_text: ['Silver at the top?', 'Quant 2.19% → 7.43% silver'] }));
  const fc2 = page.waitForEvent('filechooser');
  await page.evaluate(() => { const f = document.getElementById('th-import-file'); f.dataset.kind = 'pipeline'; f.click(); });
  await (await fc2).setFiles(resp);
  await page.waitForTimeout(500);
  const ideas3 = await page.locator('#thumb-controls [data-idea]').allInnerTexts();
  const titles = await page.locator('#thumb-controls [data-title-opt]').allInnerTexts();
  check('content-pipeline reply adds its thumbnail texts and title options', ideas3.includes('SILVER AT THE TOP?') && titles.length === 2, ideas3.slice(0, 3).join(' | '));

  console.log('5. Photo, Instagram');
  const photo = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#c9a27e'; x.beginPath(); x.arc(200, 200, 120, 0, 7); x.fill(); x.fillRect(80, 330, 240, 270); return c.toDataURL('image/png'); });
  fs.writeFileSync(path.join(OUT, 'photo.png'), Buffer.from(photo.split(',')[1], 'base64'));
  await page.setInputFiles('#th-photo', path.join(OUT, 'photo.png'));
  await page.waitForTimeout(600);
  check('a photo replaces the cards on the YouTube thumbnail', await page.evaluate(() => { const s = document.querySelector('#thumb-art svg'); return !!window.MMR_THUMB.get().photo && !s.textContent.includes('JIO PLATFORMS'); }));
  await page.click('#thumb-controls [data-photo-del]');
  await page.click('.tabs [data-mode=instagram]');
  await page.waitForTimeout(600);
  check('Instagram tab shows a 1080 × 1350 post', await page.evaluate(() => document.querySelector('#thumb-art svg').getAttribute('viewBox') === '0 0 1080 1350'));
  await page.locator('#thumb-art svg').screenshot({ path: path.join(OUT, 'thumb-instagram.png') });
  ex = await save(page, async () => { await page.selectOption('#thumb-export-kind', 'jpg-ig'); await page.click('#thumb-export'); });
  sz = imageSize(ex.buf);
  check('Instagram JPG 1080 × 1350', sz && sz.w === 1080 && sz.h === 1350, JSON.stringify(sz));

  console.log('6. Autosave, save and load');
  const before = await page.evaluate(() => window.MMR_THUMB.get());
  await page.waitForTimeout(900);
  await page.reload(); await page.evaluate(() => window.MMR_THUMB.ready); await page.waitForTimeout(600);
  const after = await page.evaluate(() => ({ t: window.MMR_THUMB.get(), mode: document.body.dataset.mode, month: window.MMR.getState().month, banner: !document.getElementById('restore-banner').hidden }));
  check('reload restores month, hook, cards and the open tab', after.month === 'OCTOBER' && after.t.hook === before.hook && after.t.moves[0].text === before.moves[0].text && after.mode === 'instagram' && after.banner, JSON.stringify({ month: after.month, mode: after.mode, banner: after.banner }));
  const saved = await save(page, () => page.click('#thumb-save'), 'monthly.json'); // the button on the thumbnail tab
  const savedJson = JSON.parse(saved.buf.toString('utf8'));
  check('Save monthly data includes the thumbnail', savedJson.templateVersion === 2 && savedJson.thumb && savedJson.thumb.hook === before.hook);
  await page.click('#restore-discard');
  await page.waitForTimeout(400);
  check('“Start fresh” returns to the original month', await page.evaluate(() => window.MMR.getState().month === 'JUNE' && window.MMR_THUMB.get().hook.includes('MEESHO')));
  await page.setInputFiles('#load-file', saved.file);
  await page.waitForTimeout(800);
  check('Load monthly data restores cover and thumbnail', await page.evaluate(h => window.MMR.getState().month === 'OCTOBER' && window.MMR_THUMB.get().hook === h, before.hook));
  const v5file = path.join(OUT, 'v5-format.json');
  fs.writeFileSync(v5file, JSON.stringify({ templateVersion: 2, state: Object.assign(JSON.parse(JSON.stringify(savedJson.state)), { month: 'MAY' }) }));
  await page.setInputFiles('#load-file', v5file);
  await page.waitForTimeout(800);
  check('monthly data saved by v5 (no thumbnail) still loads', await page.evaluate(() => window.MMR.getState().month === 'MAY'));
  check('no errors anywhere', errors.length === 0, errors.join(' | '));

  console.log('7. Download pack');
  await page.click('.tabs [data-mode=pack]');
  await page.waitForTimeout(900);
  const prev = await page.evaluate(async () => { const imgs = [...document.querySelectorAll('#pack-previews img')]; await Promise.all(imgs.map(i => i.decode().catch(() => null))); return imgs.map(i => i.naturalWidth); });
  check('pack tab previews cover, YouTube and Instagram', prev.length === 3 && prev.every(w => w > 0), JSON.stringify(prev));
  const names = await page.evaluate(() => window.MMR_PACK.fileNames().map(f => f.name));
  check('recommended pack: cover PNG, YouTube JPG, Instagram JPG, data', JSON.stringify(names) === JSON.stringify(['MMR_MAY_2026_cover_3072x2048.png', 'MMR_MAY_2026_youtube_1280x720.jpg', 'MMR_MAY_2026_instagram_1080x1350.jpg', 'MMR_MAY_2026_data.json']), names.join(', '));
  await page.check('[data-pack-on="yt-png"]'); await page.selectOption('[data-pack-size="yt-png"]', '2560');
  await page.check('[data-pack-on="cover-svg"]');
  await page.fill('#pack-name', 'MMR_{YEAR}-{MM}_{Month}');
  await page.waitForTimeout(200);
  const zipDl = await save(page, () => page.click('#pack-download'));
  check('ZIP is named from the pattern', zipDl.name === 'MMR_2026-05_May.zip', zipDl.name);
  const { execSync } = require('child_process');
  const listing = execSync(`unzip -l "${zipDl.file}"`).toString();
  const test = execSync(`unzip -t "${zipDl.file}"`).toString();
  check('ZIP opens and passes its integrity check (6 files)', /No errors detected/.test(test) && /6 files/.test(listing), listing.split('\n').slice(-3).join(' '));
  const dir = path.join(OUT, 'pack'); fs.rmSync(dir, { recursive: true, force: true }); execSync(`unzip -q "${zipDl.file}" -d "${dir}"`);
  const ytBig = imageSize(fs.readFileSync(path.join(dir, 'MMR_2026-05_May_youtube_2560x1440.png')));
  const ytJpg = fs.readFileSync(path.join(dir, 'MMR_2026-05_May_youtube_1280x720.jpg'));
  check('files inside are the right sizes (YouTube PNG 2560 × 1440, JPG < 2 MB)', ytBig && ytBig.w === 2560 && ytBig.h === 1440 && imageSize(ytJpg).w === 1280 && ytJpg.length < 2_000_000);
  check('data file inside reopens the month', JSON.parse(fs.readFileSync(path.join(dir, 'MMR_2026-05_May_data.json'), 'utf8')).state.month === 'MAY');
  await page.reload(); await page.evaluate(() => window.MMR_THUMB.ready); await page.waitForTimeout(500);
  const kept = await page.evaluate(() => window.MMR_PACK.prefs());
  check('pack choices are remembered after reopening', kept.name === 'MMR_{YEAR}-{MM}_{Month}' && kept.items['yt-png'].on && kept.items['yt-png'].size === 2560 && await page.evaluate(() => document.body.dataset.mode) === 'pack');
  await page.locator('#pack-previews').screenshot({ path: path.join(OUT, 'pack-previews.png') });
  await page.click('#pack-reset');
  check('no errors in the pack tab', errors.length === 0, errors.join(' | '));

  console.log('8. Speed');
  const ms = await page.evaluate(() => { window.MMR_THUMB.setMode('youtube'); const t = performance.now(); for (let i = 0; i < 20; i++) window.MMR_THUMB.changed(); return (performance.now() - t) / 20; });
  check(`thumbnail redraw takes ${ms.toFixed(1)} ms per keystroke (< 40 ms)`, ms < 40);

  await browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
