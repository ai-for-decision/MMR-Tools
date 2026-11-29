// Saves a real RupeeVest stock-holdings page (tables only, site scripts removed) as an offline test fixture.
// Usage: node snapshot.js <stockId> <out.html>
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');
(async () => {
  const [id, out] = process.argv.slice(2);
  const b = await chromium.launch(); const p = await b.newPage({ userAgent: 'MMR-userscript-tests/1.0 (personal testing; one page)' });
  await p.goto('https://www.rupeevest.com/Mutual-Fund-Holdings/' + id, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => document.querySelectorAll('#stock_ret_data tbody tr').length > 3, null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  const html = await p.evaluate(() => {
    const pick = sel => document.querySelector(sel)?.outerHTML || '';
    const stockLine = [...document.querySelectorAll('*')].find(e => e.children.length < 4 && /Stock\s*Name\s*:/.test(e.textContent) && e.textContent.length < 200);
    const wrap = document.querySelector('#stock_ret_data')?.closest('.dataTables_wrapper');
    return `<!doctype html><html><head><meta charset="utf-8"><title>${document.title}</title></head><body>
<p>${stockLine ? stockLine.innerText.replace(/</g, '&lt;') : ''}</p>
<p>${(document.body.innerText.match(/[^\n]*\(As on [^)]*\)/) || [''])[0].replace(/</g, '&lt;')}</p>
${pick('#stock_summary')}
${wrap ? wrap.outerHTML : pick('#stock_ret_data')}
</body></html>`;
  });
  require('fs').writeFileSync(out, html.replace(/<script[\s\S]*?<\/script>/gi, ''));
  console.log('saved', out, html.length, 'bytes');
  await b.close();
})();
