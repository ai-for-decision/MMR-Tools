# MMR monthly tools

Website: **https://ai-for-decision.github.io/MMR-Tools/** (GitHub Pages, served from the `main` branch root).

| Path | What it is |
|---|---|
| `index.html` | Home page: the monthly routine, RupeeVest tools by page (stock page, fund page, Screener) each with *With Tampermonkey* / *Without Tampermonkey*, video tools, and an **All files** table. |
| `editor/index.html` | **Monthly editor**: the MMR cover, a **YouTube thumbnail** (1280 × 720), an **Instagram post** (1080 × 1350) and a **Download pack** tab (choose files, sizes and file names; get one ZIP). Built file: don't edit it by hand. |
| `editor/classic.html` | The original v5 cover editor, unchanged. The monthly editor is built from it. |
| `toolkit/mmr-rupeevest-toolkit.user.js` | **Stock page tool**: Tampermonkey script for RupeeVest stock pages. It replaces Rule Highlighter v1.3 and MoM Hover v1.2 and updates itself from the website. |
| `toolkit/index.html` | Set-up guide: Tampermonkey, or the one-tap bookmark for phones and any browser. |
| `ranker/` | **Screener tool (Ranker)**: Tampermonkey script for the RupeeVest Screener: your fund groups and default columns. |
| `anywhere/`, `mmr.js` | Using every tool without Tampermonkey: one bookmark that runs the right tool for the page. |
| `mf-holdings/` | **Fund page tool (MF Holdings)**: Tampermonkey script for RupeeVest fund pages (all holdings of one fund, NSE 30-day change, contribution), with quick links per fund. |
| `viewer/` | Paste-in viewer for places that block extensions and bookmarks: paste a copied RupeeVest page and the same toolkit runs on it. |
| `src/editor/` | Source of the editor additions (`thumb.js`, `thumb.css`, `pack.js`) and `build.py`. |
| `tests/` | Automated checks (see the end of this file). |

Not in the repository (see `.gitignore`): `MonthlyData/`, `OBS/`, test outputs and the saved RupeeVest page used by the tests.

**After changing anything in `src/editor/`:** run `python3 src/editor/build.py`, then the tests, then commit and push. The website updates within a minute or two.

## One set of colours everywhere

Viewers learn these once, and they mean the same thing in the RupeeVest highlights, the hover popups, the thumbnails and the on-screen cards.

| Move | Colour | Icon |
|---|---|---|
| BOUGHT (shares up) | green `#39C98A` | ▲ |
| SOLD (shares down) | orange `#F4A340` | ▼ |
| NEW holding | blue `#38BDF8` | ✚ |
| EXIT | red `#FF626F` | ✖ |
| BIG MOVE (either way) | violet `#B38CFF` | ◆ |
| MMR brand accent | lime `#B5E000` | |

## Stock page tool (RupeeVest toolkit): install (Brave + Tampermonkey)

1. Open the Tampermonkey dashboard and switch **off** "RupeeVest MMR Stock Holdings Rule Highlighter" and "RupeeVest Stock Holdings MoM Hover". Don't delete them yet.
2. Open https://ai-for-decision.github.io/MMR-Tools/toolkit/ and click **Install script** under *With Tampermonkey*. Tampermonkey shows an install screen. If nothing happens, check that *Allow User Scripts* is on for Tampermonkey in `brave://extensions`.
3. Open any stock page, e.g. `rupeevest.com/Mutual-Fund-Holdings/132174`. Your old rules are copied over automatically the first time, with the months they had.

**Rules now survive closing Brave.** They are kept in Tampermonkey's own storage, not the website's, so Brave's "clear site data on exit" and Shields don't wipe them. Use **Export rules** once in a while as a backup. To share rules across Brave profiles or computers, turn on Tampermonkey's sync, or use Export / Import.

### Using it

- **MMR · n highlighted** (bottom right) opens the panel. You can also press `Alt`+`Shift`+`R` (on a Mac: `⌥ Option`+`Shift`+`R`). Shortcuts work anywhere on the page, including the search box, and a short message confirms each one. The scoreboard has a button for each of them too.
- **Add a rule in one click:** Bought >20%, Sold >20%, New entries, Exits, Big move >50%. New rules compare the **latest month with the month before**, so they keep working next month without changes. Use ✎ to choose other months, the threshold, fund-name filters or a minimum % of AUM. Use ⧉ to duplicate a rule.
- **Passive funds** (names containing Index, ETF, Exchange Traded, FOF, Fund of Fund, Arbitrage, Nifty, Sensex or BeES) are **hidden** by default: not shown, not counted, not highlighted. Their share changes are money flows, not manager decisions. Switch with **Passive funds: Hidden | Shown** on the scoreboard. The word list in the panel applies as you type.
- **Scoreboard switches** each show both choices, with the current one filled, and don't depend on each other: Passive funds (Hidden/Shown), Rows (All/Highlighted only), Highlights (On/Off), Presenter (Off/On).
- **Scoreboard** above the table: "All moves" counts every fund whose shares rose or fell by 5% or more; "Highlighted" shows the count for each of your rules. It doubles as the colour legend on video.
- **Badges** such as `▲ 32%`, `✚ NEW` and `✖ EXIT` sit in the share cells, so viewers see the change without you hovering.
- **Hover popup:** shares, change, holding value, % of AUM, manager, and a 4-month trend. **Click a cell to pin the popup** while you talk; `Esc` closes it.
- **Presenter mode** (`Alt`+`Shift`+`P`) makes popups, badges and the scoreboard bigger and fades the controls while you record. **Only highlighted** (`Alt`+`Shift`+`F`) hides the other rows.
- **Download moves (JSON)** saves this stock's bought/sold/new/exit list for the thumbnail editor.
- Tiny starting positions follow the same rule as the NPS tracker. If last month's holding was under 1% of this month's, it shows as **NEW (from negligible)**, never as "▲ 681126%".

## Monthly editor: routine

1. **Cover tab:** as before (month, managers, stocks, funds in focus).
2. **YouTube thumbnail tab:**
   - **Hook:** 3–5 words. `/` starts a new line; `*word*` uses the accent colour. Click a suggestion to start from it.
   - **Number callout** (optional), e.g. `QUANT · SILVER ETF 2.19% → 7.43%`.
   - **Up to 3 move cards.** **Load RupeeVest moves** fills them from the toolkit's download. **Load content pipeline reply** adds the thumbnail texts and title options from `nps content make` (`response.json`).
   - **Checks** run as you type: hook length, letter size on a phone, advice wording (BUY / SELL / MUST / MULTIBAGGER / BEST FUND …), a thumbnail that repeats the title, and numbers to verify.
   - **How viewers see it** previews the thumbnail in a phone feed and as a small suggested video.
   - **Download thumbnail → YouTube upload · JPG 1280 × 720 · under 2 MB.**
3. **Instagram post tab:** the same content in 4:5.
4. **Download pack tab:** tick the files you want (cover PNG/SVG, YouTube JPG/PNG/SVG, Instagram JPG/PNG/SVG, monthly data), choose sizes and a file-name pattern (`{MONTH}`, `{Month}`, `{MM}`, `{YEAR}`), and download everything as one ZIP. Your choices are remembered for next month.
5. Your work is **autosaved in this browser**; reopening the file restores it. **Save monthly data** now stores the thumbnail too, and files saved with v5 still load.

The cover background is a fixed 1536 × 1024 picture, so the 2× and 4× cover PNGs make the text sharper but not the artwork. Thumbnails are vector, so they're sharp at every size.

## Tests

From the repository root, using the Playwright copy installed in the NPS project:

```bash
node tests/snapshot.js 132174 tests/fixtures/icici_bank.html   # once: saves a real RupeeVest page locally (not committed)
node tests/userscript.test.js   # 65 checks on that saved page
node tests/editor.test.js       # 42 checks on the monthly editor (run the userscript test first: it makes moves.json)
node tests/live.test.js         # 5 checks on the live RupeeVest page (one page load)
python3 src/editor/build.py     # rebuild editor/index.html after editing src/editor/
```

## Site names

The site names tools by the RupeeVest page they run on: **Stock page tool** (`toolkit/`), **Fund page tool (MF Holdings)** (`mf-holdings/`), **Screener tool (Ranker)** (`ranker/`). Every page shares one menu: Home · Editor · Stock page · Fund page · Screener · No Tampermonkey. Script file names never change, because Tampermonkey updates from those addresses.
