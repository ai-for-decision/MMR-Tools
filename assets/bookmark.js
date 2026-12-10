// Fills in the bookmark code wherever a page has #bmcode, #copybm and #bm.
(function () {
  var code = "javascript:(function(){var h=location.hostname,b='https://ai-for-decision.github.io/MMR-Tools/';if(!/(^|\\.)(rupeevest\\.com|nseindia\\.com|nseindia\\.in)$/.test(h)){location.href=b+'anywhere/';return}var s=document.createElement('script');s.src=b+'mmr.js?t='+Date.now();s.onerror=function(){alert('This browser blocked the MMR tool. Use the paste-in viewer: '+b+'viewer/')};document.body.appendChild(s)})()";
  var box = document.getElementById('bmcode'), btn = document.getElementById('copybm'), bm = document.getElementById('bm');
  box.value = code; bm.href = code;
  bm.addEventListener('click', function (e) { e.preventDefault(); alert('Drag this button to your bookmarks bar. On a phone, follow the steps below it.'); });
  btn.addEventListener('click', function () {
    var ok = function () { btn.textContent = 'Copied ✓'; }, old = function () { box.focus(); box.select(); box.setSelectionRange(0, code.length); if (document.execCommand('copy')) ok(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, old); else old();
  });
})();
