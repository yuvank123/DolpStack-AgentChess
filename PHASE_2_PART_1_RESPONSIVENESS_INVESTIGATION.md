# Phase 2 — Part 1: Chessboard Sizing and Responsiveness Investigation

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Task Mode:** Read-Only Investigation (no existing source, CSS, JS, HTML, or dependency files modified)

---

## 1. Files Inspected

- [front/views/game.html](front/views/game.html) — game page DOM hierarchy (`.app-wrapper`, `.nav-header`, `.game-layout`, `.board-arena`, `.player-strip`, `.board-container-wrapper`, `#myBoard`, `.game-sidebar`, `.app-footer`).
- [front/views/partials/head.html](front/views/partials/head.html) — viewport meta tag (`width=device-width, initial-scale=1`) and CSS load order (`chessboard-1.0.0.min.css` followed by `app.css`).
- [front/public/css/app.css](front/public/css/app.css) — full 1061-line stylesheet (layout grids, flex containers, padding/margins, chessboard overrides, breakpoints, Phase 1 rules).
- [front/public/css/chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css) — vendor CSS (`box-sizing: content-box` on `.board-b72b1`, floats on `.square-55d63`).
- [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js) — `i.resize()`, `q()` (board DOM rebuild), square sizing math (`b`), and `r.css("width", 8 * b + "px")`.
- [src/client/game.ts](src/client/game.ts) and [front/public/js/app/game.js](front/public/js/app/game.js) — `Chessboard('myBoard', ...)` initialization, `resize` listener, `board.flip()`, `highlightLastMove()`, and Phase 1 touch-drag listeners.

---

## 2. Current Desktop Layout Structure

Above `980px` viewport width ([app.css:167-235, 567-687](front/public/css/app.css#L567-L687)):

- **`body`:** `min-height: 100vh; display: flex; flex-direction: column; overflow-x: hidden;`
- **`.app-wrapper`:** `width: 100%; max-width: 1200px; margin: 0 auto; padding: 24px 20px; flex: 1; display: flex; flex-direction: column;`
- **`.nav-header`:** `padding: 14px 24px; margin-bottom: 28px;` (approx. `74px` tall + `28px` bottom margin = `~102px`).
- **`main.game-layout`:** 2-column CSS Grid:
  - `grid-template-columns: minmax(0, 1fr) 380px; gap: 32px; align-items: start;`
  - **Left column (`.board-arena`):** Flex column centered horizontally:
    - `#opponentStrip.player-strip` (`max-width: 640px; padding: 10px 18px; margin-bottom: 12px;`, `~60px` tall + `12px` margin = `~72px`).
    - `.board-container-wrapper` (`width: 100%; max-width: 640px; display: flex; justify-content: center;`) → `#myBoard` (`width: 100% !important; max-width: 640px; aspect-ratio: 1;`).
    - `#playerStrip.player-strip.player-bottom` (`max-width: 640px; margin-top: 12px;`, `~60px` tall + `12px` margin = `~72px`).
  - **Right column (`aside.game-sidebar`):** Fixed `380px` grid track, vertical stack (`gap: 20px`) of `.sidebar-card` items (Status card with `#inviteBox`, Move History card with `.moves-list { max-height: 220px; overflow-y: auto; }`, and Match Action Controls card).
- **`footer.app-footer`:** `margin-top: auto; padding: 24px 0 8px;` (`~52px` tall).

---

## 3. Current Mobile Layout Structure

At `<= 980px` viewport width ([app.css:574-579](front/public/css/app.css#L574-L579)):

- **`main.game-layout`:** Switches to `grid-template-columns: 1fr; gap: 24px;` — `.board-arena` stacks above `.game-sidebar`.
- **`.app-wrapper`:** Retains desktop `padding: 24px 20px;` (`40px` horizontal padding, `48px` vertical padding).
- **`.nav-header`:** Retains desktop `padding: 14px 24px; margin-bottom: 28px;` with `display: flex; justify-content: space-between;` and **no `flex-wrap`**.
- **`.board-arena` / `#myBoard`:** Still uses `width: 100% !important; max-width: 640px; aspect-ratio: 1;` with **no height constraint** (affecting mobile landscape) and **no mobile padding reduction**.
- **`.player-strip`:** Retains `padding: 10px 18px; margin: 12px;` (`~60px` each).
- **`.game-sidebar`:** Stacks full-width below `#playerStrip`.

---

## 4. How Chessboard Dimensions Are Calculated

In [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js#L2) (`i.resize`):

```js
i.resize = function() {
  b = function() {
    var e = parseInt(n.width(), 10);
    if (!e || e <= 0) return 0;
    for (var r = e - 1; r % 8 != 0 && 0 < r;) r -= 1;
    return r / 8;
  }(),
  r.css("width", 8 * b + "px"),
  a.css({ height: b, width: b }),
  ...
  q();
}
```

Key mechanics confirmed from code:
1. **Width-only calculation:** `chessboard.js` reads `e = parseInt($('#myBoard').width(), 10)` and ignores viewport height completely.
2. **Integer square size strictly `< e`:** It finds the largest multiple of 8 strictly less than `e` (`r = e - 1` down to `r % 8 === 0`), sets square size `b = r / 8`, and sets `.board-b72b1` inline width to `8 * b` px (e.g., when `#myBoard` is `640px`, `8 * b = 632px`, `b = 79px`).
3. **Border + `box-sizing: content-box` addition:**
   - [chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css#L2) sets `.board-b72b1 { border: 2px solid #404040; box-sizing: content-box; }`.
   - In [app.css:47](front/public/css/app.css#L47), `*, *::before, *::after { box-sizing: border-box; }` has lower specificity `(0,0,0)` than `.board-b72b1` `(0,1,0)`, so `.board-b72b1` **remains `content-box`**.
   - [app.css:682](front/public/css/app.css#L682) overrides the border to `border: 6px solid var(--pure-white) !important;`.
   - Therefore, `.board-b72b1`'s actual outer box size is **`(8 * b + 12)px × (8 * b + 12)px`** (plus a `2px` outer ring from `box-shadow: ..., 0 0 0 2px var(--sky-200)`).
4. **Height mismatch on `#myBoard`:** `#myBoard` has `aspect-ratio: 1` (height = `e`), whereas `.board-b72b1` is `(8 * b + 12)px` tall. Whenever `e % 8` is `1`–`4`, `.board-b72b1` is **taller and wider than `#myBoard` by up to `11px`**!

---

## 5. Desktop Sizing and Overflow Problems

### Confirmed from Layout Arithmetic & CSS

1. **Vertical viewport overflow on standard laptops and desktops (Major):**
   On any desktop viewport `>= ~1120px` wide, the left grid column is `>= 640px` wide, so `#myBoard` expands to `640px` and `.board-b72b1` renders at **`644px` tall** (`632px + 12px` border). Summing the vertical stack:
   - `.app-wrapper` vertical padding: `48px` (`24px` top + `24px` bottom)
   - `.nav-header` height + bottom margin: `~74px + 28px = ~102px`
   - `#opponentStrip` height + bottom margin: `~60px + 12px = ~72px`
   - `.board-b72b1` height: `644px`
   - `#playerStrip` height + top margin: `~60px + 12px = ~72px`
   - `.app-footer` height + padding: `~52px`
   - **Total minimum vertical height: `~990px`** (and `~914px` even excluding footer and bottom wrapper padding).
   - **Impact by screen size:**
     - **`1280 × 720`:** Overflows vertically by **~270px** (bottom ~3 ranks + player strip cut off).
     - **`1366 × 768`:** Overflows vertically by **~222px** (bottom ~2 ranks + player strip pushed below fold).
     - **`1440 × 900`:** Overflows vertically by **~90px** (unnecessary scroll).
     - **`1920 × 1080` (with browser/OS chrome ~950px usable height):** Overflows by **~40px** (slight unnecessary scroll).
2. **No viewport-height constraint on the board:** Neither `.board-container-wrapper` nor `#myBoard` constrains size using `vh`/`dvh`.
3. **Excessive desktop vertical chrome spacing:** `.app-wrapper` (`24px` top/bottom), `.nav-header` (`margin-bottom: 28px`), `.player-strip` (`10px` padding, `12px` gap), and `.app-footer` (`24px` top padding) consume `~346px` of vertical space before the board.
4. **`981px`–`1060px` narrow-desktop horizontal squeeze:** At `981px` viewport width, left grid column is `981 - 40 - 380 - 32 = 529px`. If `#myBoard` is `529px`, `8 * b = 528px`, plus `12px` border = `540px`, overflowing its `529px` grid track by `11px` into the `32px` column gap. (The `380px` sidebar itself fits comfortably inside `1200px` max-width above `980px`.)

---

## 6. Mobile Sizing and Overflow Problems

### Confirmed from CSS & DOM Inspection

1. **`.nav-header` horizontal overflow on mobile (`< ~580px`):**
   - [game.html:11-34](front/views/game.html#L11-L34) places `.brand-link` (`DolpBrain Chess` + `44px` icon) alongside `.nav-actions` containing `#copyRoomBtn` (`.btn` sets `white-space: nowrap;`), `#perspectiveBadge`, and `#soundToggleBtn`.
   - `.nav-header` has `padding: 14px 24px` and **no `flex-wrap: wrap`**.
   - On a `375px` phone (`.app-wrapper` content width `335px`), the combined un-wrapped items exceed `335px` significantly (`~550px+`). Because `body` has `overflow-x: hidden;`, no horizontal scrollbar appears, but the right side of `.nav-header` is **clipped or squeezed off-screen**.
2. **`.game-layout` mobile track uses `1fr` instead of `minmax(0, 1fr)`:**
   - [app.css:576](front/public/css/app.css#L576) sets `grid-template-columns: 1fr;` inside `@media (max-width: 980px)`, unlike desktop's `minmax(0, 1fr)`. In CSS Grid, `1fr` (`minmax(auto, 1fr)`) expands to fit wide min-content children (such as `.share-input-row`).
3. **`.share-link-input` lacks `min-width: 0`:**
   - [app.css:804-819](front/public/css/app.css#L804-L819) uses `display: flex; gap: 8px;` with `.share-link-input { flex: 1; }`, but `<input>` defaults to `min-width: auto`, which alongside the `nowrap` `Copy Link` button can push `.sidebar-card` wider on `320px`–`360px` viewports.
4. **`.board-b72b1` `12px` border overflow (`content-box`):**
   - On small screens (e.g., `320px`–`414px`), `.board-b72b1` (`8 * b + 12px` border) can exceed `#myBoard`'s width (`e`) by up to `11px` whenever `e % 8` is `1`–`4`. Combined with `.app-wrapper`'s `20px` side padding, it eats into margins or clips against `overflow-x: hidden` if side padding is tightened without accounting for the `12px` border.
5. **Generous padding reduces mobile board & square size:**
   - `.app-wrapper` uses `24px 20px` padding on mobile, costing `40px` horizontally. On a `360px` phone, `#myBoard` is `320px` (`8 * 39 = 312px` board, `39px` squares). Reducing mobile wrapper horizontal padding to `10px`–`12px` gives `~336px`–`340px` (`41px`–`42px` squares) while keeping room for the `12px` border + shadow.
6. **Mobile Landscape (`max-height <= 500px`, e.g., `667×375`, `844×390`) is severely broken:**
   - Width is `<= 980px`, so `.game-layout` is 1-column, and `#myBoard` grows up to `max-width: 640px` → a **`644px` tall board on a `375px`–`412px` tall screen**. Users cannot see the full board or drag across ranks without scrolling.
7. **`.player-strip` and `.nav-header` vertical footprint on small portrait screens (`375×667`):**
   - Without compact mobile spacing, wrapped header + padding + two player strips leave tight vertical space on `667px`-tall phones.

---

## 7. Existing Responsive Breakpoints

Only **one** `@media` query exists in the entire [front/public/css/app.css](front/public/css/app.css):

- **`@media (max-width: 980px)`** ([app.css:574-579](front/public/css/app.css#L574-L579)):
  ```css
  @media (max-width: 980px) {
    .game-layout {
      grid-template-columns: 1fr;
      gap: 24px;
    }
  }
  ```
- There are **no** breakpoints for tablets/small laptops (`768px`, `1024px`), mobile portrait (`<= 640px`, `<= 480px`), or short/landscape viewports (`max-height` / `orientation: landscape`). (Note: Home page grids `.button-grid` and `.features-strip` also have no breakpoints, though home page is outside Part 2's board responsiveness scope.)

---

## 8. Existing Board Resize Behaviour

In [src/client/game.ts:446-451](src/client/game.ts#L446-L451):

```ts
window.addEventListener('resize', () => {
  if (board && typeof board.resize === 'function') {
    board.resize();
  }
});
```

Identified issues with current resize handling:
1. **Un-debounced & unconditional DOM rebuilds:** Every `resize` event (including mobile address-bar show/hide height changes during vertical scroll!) calls `board.resize()`, which invokes `q()` and tears down/recreates all 64 `.square-55d63` elements even when `#myBoard`'s width has not changed.
2. **Loss of `.last-move-source` / `.last-move-target` highlights on resize:** Because `q()` replaces `.board-b72b1`'s HTML, any last-move highlights applied by `highlightLastMove()` are wiped out whenever the window resizes or phone rotates.
3. **No `orientationchange` settling / `ResizeObserver`:** On some mobile browsers, layout width settles one animation frame after `orientationchange`; an `orientationchange` / `requestAnimationFrame` (or debounced width-checked `ResizeObserver` on `#myBoard`) is more reliable.
4. **Resize during active drag:** Calling `q()` while `isDraggingPiece === true` would rebuild squares mid-drag. Skipping/deferring `board.resize()` while `isDraggingPiece` is `true` avoids corrupting an in-progress drag.

---

## 9. Recommended Desktop Solution

Goal: Fit header + opponent strip + chessboard + player strip cleanly inside standard desktop/laptop viewports (`1280×720`, `1366×768`, `1440×900`, `1920×1080`) without vertical/horizontal overflow, while keeping the board large and balanced.

1. **Height-aware board sizing (`100dvh` / `100vh` fallback) in [front/public/css/app.css](front/public/css/app.css):**
   - Define a shared board size variable or cap for `.board-container-wrapper`, `#myBoard`, and `.player-strip` (so player strips stay aligned with the board width!):
     - Example: `--board-max-size: min(640px, 100%, calc(100dvh - 260px));` (with `min(640px, 100%, calc(100vh - 260px))` fallback before `100dvh`, and a sensible floor like `max(360px, ...)` if needed on ultra-short windows).
     - Let's check resulting sizes:
       - `1920 × 1080` (`~960px` usable height): `960 - 260 = 700px` → capped at **`640px`** (full size).
       - `1440 × 900`: `900 - 260 = 640px` → **`640px`** (fits cleanly with zero scroll if desktop chrome padding is tightened slightly!).
       - `1366 × 768`: `768 - 260 = 508px` → **`508px`** (`8 * 63 = 504px` + `12px` border = `516px`). Total height: `32px` wrapper + `84px` header + `124px` strips + `516px` board = **`756px <= 768px`**! Entire playable arena fits above the fold with zero scrolling!
       - `1280 × 720`: `720 - 260 = 460px` → **`460px`** (`8 * 57 = 456px` + `12px` = `468px`), total `~708px <= 720px`!
2. **Modest desktop vertical spacing trim (preserving Sky Blue & White design):**
   - Tighten `.app-wrapper` top/bottom padding slightly (e.g., `16px 20px` instead of `24px 20px`), `.nav-header` bottom margin (`20px` instead of `28px`), and `.player-strip` padding (`8px 16px`) / gap (`10px`). Keep `.app-footer` unobtrusive or after `min-height` so the playable area fits cleanly on `768px`-tall screens.
3. **Fix `.board-b72b1` `12px` overflow & `#myBoard` `aspect-ratio` mismatch:**
   - Give `.board-container-wrapper` `padding: 0 6px;` (or subtract `12px` / account for `6px` border on `.board-b72b1` via `max-width: calc(100% - 12px)` on `#myBoard`!) so that `(8 * b + 12)px` **never exceeds** `.board-container-wrapper` width (`981px`–`1060px` and mobile).
   - Remove `aspect-ratio: 1` from `#myBoard` (or let `.board-b72b1`'s exact `8 * b + 12px` height govern `#myBoard` height) so `#myBoard` never misaligns vertically with `.board-b72b1`.
4. **Sidebar & narrow-desktop grid (`981px`–`1120px`):**
   - Slightly narrow `.game-sidebar` at `981px–1120px` (e.g. `340px` instead of `380px`, `gap: 24px`) so the board retains comfortable width (`> 560px`) at `1024px` laptops.

---

## 10. Recommended Mobile Solution

Goal: Zero horizontal overflow, maximum usable square size in portrait, playable fit in landscape, accessible player strips/sidebar, and preserved Phase 1 touch dragging + outside-board vertical scrolling.

1. **Fix `.nav-header` overflow on mobile (`<= 640px`):**
   - Allow `.nav-header` to wrap cleanly (`flex-wrap: wrap; gap: 10px; padding: 10px 14px; margin-bottom: 16px;`), make `.nav-actions` wrap or compact (`gap: 8px; flex-wrap: wrap;`), and slightly tighten `.brand-title` (`1.1rem`) / `.btn-soft` / `.badge` padding on small screens so nothing clips off the right edge on `320px`–`480px` phones.
2. **Prevent Grid/Flex horizontal blowout on `<= 980px`:**
   - Change `@media (max-width: 980px) .game-layout` from `grid-template-columns: 1fr;` to `grid-template-columns: minmax(0, 1fr);`.
   - Add `min-width: 0;` on `.board-arena`, `.board-container-wrapper`, `.game-sidebar`, `.sidebar-card`, and `.share-link-input`.
3. **Maximize & bound Mobile Portrait board size (`<= 640px`):**
   - Reduce `.app-wrapper` padding on mobile (`12px 10px` at `<= 640px`, `10px 8px` at `<= 380px`).
   - Account for `.board-b72b1`'s `12px` border (`#myBoard { width: calc(100% - 12px) !important; max-width: min(560px, calc(100dvh - 220px)); }` or similar) so `.board-b72b1` + its `2px` sky ring stay strictly inside the viewport with zero right-edge clipping, while maximizing square size (`~42–44px` squares on a `375px` phone).
   - Keep `.player-strip` aligned with the board (`max-width` matching, compact `8px 12px` padding and `8px` vertical margin on `<= 640px`) and let `.game-sidebar` stack cleanly below for normal vertical page scrolling outside the board.
4. **Mobile Landscape handling (`@media (max-height: 520px) and (orientation: landscape)` or `<= 980px` landscape):**
   - Constrain `#myBoard` size by viewport height (e.g., `max-width: min(520px, calc(100dvh - 140px))` and compact `.player-strip` / `.nav-header` or side-by-side grid when width `>= 640px` in landscape!) so the entire 8×8 board fits comfortably within a `375px`–`412px` tall landscape screen without forcing mid-game scrolling.
5. **Smarter `board.resize()` in [src/client/game.ts](src/client/game.ts):**
   - Track `lastMove` (so `highlightLastMove(lastMove)` can be re-applied after `board.resize()` or `board.flip()`).
   - Debounce / `requestAnimationFrame`-schedule `resize` & `orientationchange` handling, skip while `isDraggingPiece === true`, and only call `board.resize()` when `#myBoard`'s measured width actually changed (preventing mobile URL-bar scroll events from tearing down the board DOM!).
   - Preserve all Phase 1 rules (`body > .piece-417db { z-index: 100; pointer-events: none; }`, `#myBoard .board-b72b1 { touch-action: none; }`, and `game.ts` touch handlers).

---

## 11. Files That Should Be Modified During Implementation (Phase 2 Part 2)

1. **[front/public/css/app.css](front/public/css/app.css)** — desktop height-aware board sizing, `calc(100% - 12px)` border allowance, `minmax(0, 1fr)` mobile grid, `.nav-header` mobile wrap/spacing, `.share-link-input` `min-width: 0`, portrait (`<= 640px`) and landscape (`max-height: 520px`) responsive rules.
2. **[src/client/game.ts](src/client/game.ts)** — width-checked / rAF-debounced `resize` & `orientationchange` handler (skipping while `isDraggingPiece` is true) and preserving `lastMove` highlights across `board.resize()` / `board.flip()`.
3. **[front/public/js/app/game.js](front/public/js/app/game.js)** — regenerated via `npm run build:client`.

*(No changes needed to `chessboard-1.0.0.min.js`, `chessboard-1.0.0.min.css`, `front/views/*.html`, or server/rules code.)*

---

## 12. Potential Risks and Testing Checklist

### Confirmed Findings vs. Runtime Verification Needed
- **Confirmed from code/CSS:** `chessboard.js` `i.resize()` uses `$('#myBoard').width()` only; `.board-b72b1` uses `content-box` + `6px` border (`+12px`); desktop height reaches `~990px` (overflowing `720px`/`768px`/`900px` viewports); `.nav-header` lacks `flex-wrap` and overflows `< ~580px`; `@media (max-width: 980px)` uses `1fr` instead of `minmax(0, 1fr)`; `board.resize()` rebuilds DOM unconditionally and wipes `.last-move-source`/`.last-move-target`.
- **Requires runtime verification in Part 2:** Actual visual proportions across real `1366×768`, `1920×1080`, `375×667`, `390×844`, and `844×390` (landscape) viewports; verifying `dvh` fallback in target mobile browsers; verifying mobile URL-bar collapse does not trigger unwanted `board.resize()`.

### Potential Risks
1. **Board becoming too small on ultra-short windows:** If `calc(100dvh - ...)` has no `max(280px, ...)` floor, an extreme split-screen or short window could shrink squares below comfortable touch target size (`< 35px`). A sensible `min`/`max` clamp prevents unusable tiny boards.
2. **Board-width vs. `player-strip` alignment:** If `#myBoard` uses `calc(100% - 12px)` for the `6px` border, `.player-strip` `max-width` should align cleanly with `.board-container-wrapper` so the strips and board share clean edges.
3. **Phase 1 drag & touch regression:** Changing container CSS must keep `body > .piece-417db { z-index: 100; pointer-events: none; }` and `#myBoard .board-b72b1 { touch-action: none; }` intact, and `board.resize()` must not run mid-drag (`if (isDraggingPiece) return;`).
4. **Home page unaffected:** Scoping all layout tweaks to game page selectors (`.game-layout`, `.board-arena`, `.board-container-wrapper`, `#myBoard`, `.player-strip`, `.game-sidebar`) and safe `.nav-header` wrapping avoids unintended changes to the landing page (`/`).

### Testing Checklist for Part 2
- [ ] **Desktop `1920×1080` & `1440×900`:** Board large and balanced (~580–640px), zero horizontal or vertical overflow of playable area.
- [ ] **Laptop `1366×768` & `1280×720`:** Header, opponent strip, full 8×8 board, and player strip all visible without vertical scrolling.
- [ ] **Tablet / Narrow Desktop (`981px`–`1120px` and `768×1024`):** No border clipping into grid gap; sidebar and board properly spaced.
- [ ] **Mobile Portrait (`320×568`, `360×740`, `375×667`, `390×844`):** Zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`); `.nav-header` wraps cleanly without clipping `#soundToggleBtn`; `.share-input-row` fits inside card; board maximizes width cleanly without clipping right `6px` border; normal vertical scrolling works outside `#myBoard`.
- [ ] **Mobile Landscape (`667×375`, `844×390`, `915×412`):** Board fits comfortably within viewport height and remains playable without giant vertical overflow.
- [ ] **Resize & Orientation Change:** Rotating between portrait and landscape resizes board smoothly, preserves `.last-move-source`/`.last-move-target` highlights, and does not disrupt Phase 1 desktop/mobile dragging or `touchcancel` recovery.
- [ ] **Build & Regression:** Run `npm run build:client`, `npm run typecheck`, and `npm test`.
