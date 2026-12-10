// Fills in the bookmark code wherever a page has #bmcode, .copybm buttons and #bm.
(function () {
  var code = "javascript:(function(){var h=location.hostname,b='https://ai-for-decision.github.io/MMR-Tools/';if(!/(^|\\.)(rupeevest\\.com|nseindia\\.com|nseindia\\.in)$/.test(h)){location.href=b+'anywhere/?ok=1';return}var s=document.createElement('script');s.src=b+'mmr.js?t='+Date.now();s.onerror=function(){alert('This browser blocked the MMR tool. Use the paste-in viewer: '+b+'viewer/')};document.body.appendChild(s)})()";
  var box = document.getElementById('bmcode'), bm = document.getElementById('bm');
  box.value = code; bm.href = code;
  bm.addEventListener('click', function (e) { e.preventDefault(); alert('Don\'t click this one: hold the mouse button down on it and drag it up to your bookmarks bar.'); });
  document.querySelectorAll('.copybm').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var ok = function () { btn.textContent = 'Copied ✓ Now do step 2'; }, old = function () { var d = box.closest('details'); if (d) d.open = true; box.focus(); box.select(); box.setSelectionRange(0, code.length); if (document.execCommand('copy')) ok(); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(ok, old); else old();
    });
  });
})();
