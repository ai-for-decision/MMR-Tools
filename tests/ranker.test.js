// Live test of the Ranker. Run: node tests/ranker.test.js
const { chromium } = require('/Users/japary/AI4DI/NPS/web/node_modules/playwright');const fs=require('fs');
const S=__dirname+'/out/';
const SRC=fs.readFileSync(__dirname+'/../ranker/mmr-ranker.user.js','utf8');
let pass=0,fail=0;const ck=(n,c,d='')=>{c?pass++:fail++;console.log((c?'  ok   ':'  FAIL ')+n+(d?'  -> '+d:''))};
const heads=p=>p.$$eval('#screener_table thead th',t=>t.filter(x=>x.offsetWidth).map(x=>x.innerText.replace(/\s+/g,' ').trim()));
const body=p=>p.$$eval('#screener_table tbody tr',t=>t.filter(r=>r.offsetHeight).map(r=>[...r.children].filter(x=>x.offsetWidth).map(x=>x.innerText.trim().split('\n')[0])));
const ticked=p=>p.$$eval('input.cbx:checked',t=>t.map(x=>x.closest('label').textContent.replace(/\s+/g,' ').trim()));
const WANT='Funds|Return (%) 1 mo|Return (%) 3 mo|Return (%) 6 mo|Return (%) 1 yr|Return (%) 2 yrs|Turnover Ratio (%)|Mid Cap (%)|Small Cap (%)';
const fix=a=>a.filter(Boolean).map(x=>x.replace(/\)(\S)/,') $1')).join('|');
(async()=>{const b=await chromium.launch();
const open=async(g,src=SRC)=>{const p=await b.newPage({viewport:{width:1500,height:950},userAgent:'MMR-userscript-tests/1.0 (personal testing)'});p.errs=[];p.on('pageerror',e=>{if(/mmr|norm|column/i.test(e.stack||''))p.errs.push(e.message)});
 await p.goto('https://www.rupeevest.com/Mutual-Funds-India/Screener?group='+g,{waitUntil:'domcontentloaded'});await p.addScriptTag({content:src});
 await p.waitForFunction(()=>window.column_limit&&document.querySelectorAll('#screener_table tbody tr').length>0&&document.querySelectorAll('#screener_table tbody tr').length<12&&!document.querySelector('#screener_table tbody').innerText.includes('EQ-LC'),null,{timeout:45000}).catch(()=>{});await p.waitForTimeout(2500);return p};
const groups=['focused','largemid','midcap','smallcap','flexicap','multiasset','innovation'];
for(const g of groups){const p=await open(g);const h=fix(await heads(p)),r=await body(p);
 ck(g+': your 8 columns',h===WANT,h===WANT?r.length+' funds':h);
 ck(g+': every row lines up',r.length>0&&r.every(x=>x.length===10),r.map(x=>x.length).join());
 if(g==='focused'){console.log(r.map(x=>x.join(' | ')).join('\n'));await p.screenshot({path:S+'ranker.png'});
  // same numbers as the page's own hidden cells by header name
  ck('picker ticks match',(await ticked(p)).length===8,(await ticked(p)).join(', '));
  ck('no errors or warnings',!p.errs.length&&!(await p.$('#mmr-ranker-note')),p.errs.join());
  await p.evaluate(()=>$('.reset_column').click());await p.waitForTimeout(400);
  ck('Reset All brings your columns back',fix(await heads(p))===WANT&&(await ticked(p)).length===8,fix(await heads(p)));
  await p.evaluate(()=>document.getElementById('24').click());await p.waitForTimeout(200);const h2=fix(await heads(p));
  ck('picker still works: untick Turnover',!/Turnover/.test(h2)&&h2.split('|').length===8);
  await p.evaluate(()=>document.getElementById('35').click());await p.waitForTimeout(200);ck('...and tick Sharpe',/Sharpe/.test(fix(await heads(p))));
  await p.evaluate(()=>$('.reset_column').click());await p.waitForTimeout(400);ck('Reset again removes Sharpe',fix(await heads(p))===WANT,fix(await heads(p)));
  await p.locator('#screener_table thead th:visible',{hasText:'1 yr'}).click();await p.waitForTimeout(800);const y=(await body(p)).map(x=>parseFloat(x[5]));
  ck('sorting a column works',y.every((v,i)=>!i||y[i-1]>=v)||y.every((v,i)=>!i||y[i-1]<=v),y.join());
  const before=await p.evaluate(()=>window.column_limit.join());await p.evaluate(()=>query_run());await p.waitForTimeout(6000);
  ck('columns stay after another search',fix(await heads(p))===WANT&&before===await p.evaluate(()=>window.column_limit.join()));
  const [dl]=await Promise.all([p.waitForEvent('download',{timeout:6000}).catch(()=>null),p.click('#screener_download')]);if(dl){const t=fs.readFileSync(await dl.path(),'utf8');console.log('CSV:',t.split('\n').slice(0,3).join('\n').slice(0,700))}ck('Download still works',!!dl);
 } await p.close();}
let p=await open('focused',SRC.replace('const COLUMNS=["1M","3M","6M","1Y","2Y","Turnover","Mid Cap","Small Cap"]','const COLUMNS=["1M","3M","6M","1y","2Y","Turnover","Avg Market Cap"]').replace('const HIDE=["Category","Rating"]','const HIDE=["Rating"]'));
ck('editing the lists works (avg market cap, category back)',/Category/.test(fix(await heads(p)))&&/Avg\. ?Market Cap/.test(fix(await heads(p)))&&!/Small Cap|Rating/.test(fix(await heads(p))),fix(await heads(p)));await p.close();
p=await open('focused',SRC.replace('"Small Cap"];','"Smal Cap"];'));ck('a typo shows a clear note, rest still load',/"Smal Cap" is not/.test(await p.innerText('#mmr-ranker-note').catch(()=>''))&&fix(await heads(p))===WANT.replace('|Small Cap (%)',''));await p.close();
p=await open('focused',SRC.replace('const groups={\n    focused:{','const groups={\n    focused:{columns:["1Y","3Y"],'));ck('a group can have its own columns',fix(await heads(p))==='Funds|Return (%) 1 yr|Return (%) 3 yrs',fix(await heads(p)));await p.close();
// every menu name resolves
p=await open('focused');const bad=await p.evaluate(m=>{const n=t=>String(t||'').replace(/\s+/g,' ').trim().toLowerCase();const have=[...document.querySelectorAll('input.cbx')].map(i=>n(i.closest('label')?.textContent));return m.filter(x=>!have.includes(n(x)))},Object.values(eval('('+SRC.match(/const MENU=(\{[\s\S]*?\n\});/)[1]+')')));ck('every name in the menu exists on RupeeVest',!bad.length,bad.join());
await b.close();console.log(`\n${pass} passed, ${fail} failed`);process.exit(fail?1:0)})().catch(e=>{console.error(e);process.exit(1)});
