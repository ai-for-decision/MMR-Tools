"""Build editor/index.html (the monthly editor) from editor/classic.html (v5) plus thumb.* and pack.js.

    python3 src/editor/build.py            (run from the repository root)

v5 stays untouched. Every patch must match exactly once, so a changed v5 fails loudly instead of
producing a half-patched editor.
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SRC = ROOT / "editor" / "classic.html"
OUT = ROOT / "editor" / "index.html"

html = SRC.read_text(encoding="utf-8")
css = (HERE / "thumb.css").read_text(encoding="utf-8")
js = (HERE / "thumb.js").read_text(encoding="utf-8") + "\n" + (HERE / "pack.js").read_text(encoding="utf-8")

UI_TOP = """<div class="tabs" role="tablist" aria-label="What to make">
<button type="button" role="tab" data-mode="cover" aria-selected="true">Monthly cover<small>1536 × 1024 artwork</small></button>
<button type="button" role="tab" data-mode="youtube" aria-selected="false">YouTube thumbnail<small>1280 × 720 · 16:9</small></button>
<button type="button" role="tab" data-mode="instagram" aria-selected="false">Instagram post<small>1080 × 1350 · 4:5</small></button>
<button type="button" role="tab" data-mode="pack" aria-selected="false">Download pack<small>everything for the month</small></button>
</div>
<div class="toolbar pack-only"><button class="primary" id="pack-download">Download monthly pack</button><span id="pack-status" role="status" aria-live="polite"></span></div>
<div class="pack-previews pack-only" id="pack-previews"></div>
<div class="thumb-grid pack-only"><div class="panel-box" id="pack-files"></div><div class="panel-box" id="pack-checks"></div></div>
<div id="restore-banner" hidden><span>Restored your last session.</span><button type="button" class="small" id="restore-discard">Start fresh instead</button></div>
"""
UI_THUMB = """<div class="toolbar thumb-only" id="thumb-toolbar"><button class="primary" id="thumb-export">Download thumbnail</button><select id="thumb-export-kind" aria-label="Thumbnail format"></select><button id="thumb-save" type="button">Save monthly data</button><button id="thumb-load" type="button">Load monthly data</button></div>
<div class="preview thumb-only" id="thumb-preview"><div id="thumb-art"></div></div>
<div class="thumb-grid thumb-only"><div class="panel-box" id="thumb-checks"></div><div class="panel-box" id="feed-preview"></div></div>
<p class="hint thumb-only">Built as vector artwork from your monthly data: text and logos stay sharp at any size. The MMR logo is cut from your cover artwork. Colours match the RupeeVest highlights (bought green, sold red, new blue, exit amber).</p>
"""

PATCHES = [
    ("<title>MMR Monthly Editor v5</title>", "<title>MMR Monthly Editor v6</title>"),
    ('<span class="pill">v5 · Offline · 1536 × 1024</span>', '<span><a class="home-link" style="white-space:nowrap" href="../">← All MMR tools</a><span class="pill">v6 · works offline</span></span>'),
    ("</style></head><body>", css + "</style></head><body>"),
    ('<div id="controls"></div></aside><section class="stage">',
     '<div id="controls"></div><div id="thumb-controls" class="thumb-only"></div><div id="pack-controls" class="pack-only"></div></aside><section class="stage">\n'
     + UI_TOP),
    ('<div class="separator"></div><button id="reset">Reset to original month</button>',
     UI_THUMB + '<p id="autosave-status" class="hint"></p><div class="separator"></div><button id="reset">Reset to original month</button>'),
    ('<option value="2" selected>3072 × 2048 · 2×</option><option value="4">6144 × 4096 · 4×</option>',
     '<option value="2" selected>3072 × 2048 · 2× · sharper text</option><option value="4">6144 × 4096 · 4× · sharper text</option>'),
    ("function render(){renderDate();",
     "function render(){if(window.MMR_THUMB)queueMicrotask(()=>MMR_THUMB.changed());renderDate();"),
    ("JSON.stringify({templateVersion:2,state},null,2)",
     "JSON.stringify({templateVersion:2,state,thumb:window.MMR_THUMB?MMR_THUMB.get():undefined},null,2)"),
    ("const next=validData(JSON.parse(await file.text()));",
     "const raw=JSON.parse(await file.text()),next=validData(raw);"),
    ("applyState(next);report('Monthly data loaded.');",
     "applyState(next);if(window.MMR_THUMB&&raw.thumb)MMR_THUMB.load(raw.thumb);report('Monthly data loaded.');"),
    ("<p>Update this month's content. Keep your MMR artwork.</p>",
     "<p>Update this month's content once: get the cover, a YouTube thumbnail and an Instagram post.</p>"),
]
for old, new in PATCHES:
    n = html.count(old)
    if n != 1:
        raise SystemExit(f"patch target found {n} times (expected 1): {old[:70]!r}")
    html = html.replace(old, new)

assert html.rstrip().endswith("</script></body></html>")
html = html.rstrip()[: -len("</body></html>")] + "\n<script>\n" + js + "\n</script></body></html>\n"
OUT.write_text(html, encoding="utf-8")
print(f"wrote editor/{OUT.name}: {len(html) / 1e6:.2f} MB")
