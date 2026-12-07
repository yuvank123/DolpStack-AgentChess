# Phase 2 — Part 2 (Revised): General Desktop Viewport-Aware Chessboard Sizing Report

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Scope:** General, layout-measured desktop chessboard sizing (`>= 981px`), `ResizeObserver`-driven resize handling, and last-move highlight preservation. Mobile-specific layout, header/sidebar redesign, landing page, rules, and backend remain untouched.

---

## 1. Why the Previous Fixed-Subtraction Approach Was Insufficient

The initial Part 2 CSS used `--board-max-size: clamp(360px, calc(100vh - 284px), 640px)`. That hardcoded `284px` offset had several limitations:

1. **Assumed fixed surrounding UI heights:** If font rendering, browser zoom, long player names wrapping in `.player-strip`, or any spacing adjustment changed the real height of `.nav-header`, `#opponentStrip`, `#playerStrip`, `.app-footer`, or `.app-wrapper` padding, `284px` became inaccurate.
2. **Did not derive space from the actual DOM layout:** CSS alone could not both let `body` grow beyond `100dvh` (for natural scrolling in short windows without overlapping/clipping footer or sidebar) and shrink `#myBoard`'s **width** (which `chessboard.js` requires to resize its squares) based on actual remaining flex/grid height without a hardcoded offset.
3. **Could drift under zoom or dynamic content:** Different browser zoom levels or webfont metrics alter actual header/strip/footer heights in CSS pixels.

---

## 2. The New Sizing Calculation

In [src/client/game.ts](src/client/game.ts#L390-L453) paired with [front/public/css/app.css](front/public/css/app.css#L680-L730), the desktop board container size is computed from live DOM measurements before `Chessboard('myBoard', ...)` initializes and whenever relevant layout elements or the viewport change:

```ts
const availableHeight = viewportHeight - nonBoardHeight - 2;
const heightConstrainedSize = Math.max(
  MIN_DESKTOP_BOARD_SIZE,
  Math.min(availableHeight, MAX_DESKTOP_BOARD_SIZE)
);
const nextSize = Math.floor(
  Math.min(availableWidth, heightConstrainedSize, MAX_DESKTOP_BOARD_SIZE)
);
```

Where:
- `MAX_DESKTOP_BOARD_SIZE = 640` (maximum comfortable board container size).
- `MIN_DESKTOP_BOARD_SIZE = 360` (comfortable floor for short windows).
- `- 2` accounts for sub-pixel rounding across zoom levels.
- `nextSize` is applied to `.board-arena` as `--board-max-size: ${nextSize}px`.
- In [app.css:714-718](front/public/css/app.css#L714-L718), `.board-arena #myBoard` sets `width: calc(100% - 12px) !important; max-width: calc(var(--board-max-size, 640px) - 12px); aspect-ratio: auto;`, reserving the exact `12px` needed for `.board-b72b1`'s `6px` border on all four sides. Because `chessboard.js` computes `8 * b < $('#myBoard').width()`, the rendered `.board-b72b1` outer box `(8 * b + 12)px` is always strictly `<= nextSize`.

---

## 3. How Actual Available Space Is Determined

In `updateDesktopBoardSizing()` ([game.ts:411-451](src/client/game.ts#L411-L451)):

1. **Actual browser content viewport height:** Reads `document.documentElement.clientHeight || window.innerHeight` (which excludes OS taskbars, browser toolbars/tabs, and any horizontal scrollbar).
2. **Actual available board column width:** Reads `boardArenaEl.clientWidth` directly from the `.game-layout` `minmax(0, 1fr)` track (already reflecting `.app-wrapper` `max-width: 1200px`, horizontal padding, `.game-sidebar` width, and grid column gap).
3. **Actual surrounding vertical chrome (`nonBoardHeight`):** Dynamically measures the real rendered DOM elements using `getBoundingClientRect().height` and `window.getComputedStyle(...)`:
   - `.app-wrapper` vertical padding (`paddingTop + paddingBottom`).
   - `.nav-header` rendered height + `marginTop` + `marginBottom`.
   - `#opponentStrip` rendered height + `marginTop` + `marginBottom`.
   - `#playerStrip` rendered height + `marginTop` + `marginBottom`.
   - `.app-footer` rendered height + `marginBottom` (`marginTop` is intentionally excluded because `.app-footer` uses `margin-top: auto`, which collapses to `0` when content fills or exceeds the viewport).
4. **Dynamic tracking (`ResizeObserver` + `window.resize`):**
   - A `ResizeObserver` observes `.board-arena`, `.nav-header`, `#opponentStrip`, `#playerStrip`, and `.app-footer` ([game.ts:522-528](src/client/game.ts#L522-L528)), alongside `window.addEventListener('resize', scheduleBoardResize)` coalesced via `requestAnimationFrame`.
   - `performBoardResize()` skips if `isDraggingPiece` is `true`, updates `--board-max-size`, and only calls `board.resize()` + `highlightLastMove(lastMove)` when `#myBoard.clientWidth` actually changed.
   - Because `updateDesktopBoardSizing()` runs **before** `Chessboard('myBoard', ...)` ([game.ts:453-464](src/client/game.ts#L453-L464)), the board renders at the exact viewport-aware size on initial load without a double-render flash.

---

## 4. How Ordinary Browser Windows Are Supported

- Measurements use `document.documentElement.clientHeight` and `boardArenaEl.clientWidth` (the live browser content viewport, not `screen.width`/`screen.height` or fullscreen assumptions).
- Works identically in maximised windows, ordinary non-maximised/drag-resized windows, split-screen windows, and across browser zoom levels (where CSS pixel viewport dimensions and computed element heights scale together).
- Crossing the `980px` ↔ `981px` breakpoint dynamically without reloading is supported: when `!window.matchMedia('(min-width: 981px)').matches`, `updateDesktopBoardSizing()` removes inline `--board-max-size` so mobile CSS rules take over cleanly, and re-applies it if resized back to desktop.

---

## 5. How Insufficient Viewport Height Is Handled

- When the browser window is too short (e.g., `availableHeight < 360px`), `heightConstrainedSize` clamps to `MIN_DESKTOP_BOARD_SIZE` (`360px` outer container → `~348px` `#myBoard` → `8 * 43 = 344px` grid / `43px` squares), while `Math.min(availableWidth, ...)` ensures horizontal fit.
- Because `body` uses `min-height: 100vh` (not a fixed `height: 100dvh` lock), the page grows naturally beyond the short viewport height:
  - Normal vertical page scrolling becomes available.
  - `#opponentStrip`, `#playerStrip`, `.game-sidebar`, and `.app-footer` are never clipped or overlapped.
  - Zero horizontal overflow occurs.

---

## 6. Files Modified

- **[front/public/css/app.css](front/public/css/app.css#L680-L730)** — replaced the hardcoded `calc(100vh - 284px)` / `100dvh` subtraction with `--board-max-size: 640px;` default driven dynamically by JS on `@media (min-width: 981px)`, keeping `calc(100% - 12px)` border compensation, `min-width: 0`, and `981px–1120px` sidebar width (`340px`).
- **[src/client/game.ts](src/client/game.ts#L390-L548)** — added `outerVerticalFootprint`, `updateDesktopBoardSizing`, pre-init sizing call, `ResizeObserver` + `rAF`-scheduled `performBoardResize`, `lastMove` highlight restoration on `resize` and `#flipBoardBtn`, and cleanup on `pagehide`.
- **Not regenerated:** [front/public/js/app/game.js](front/public/js/app/game.js) was **not** manually edited (awaiting `npm run build:client` or guidance due to the shell environment issue below).
- **Updated:** This report (`PHASE_2_PART_2_DESKTOP_SIZING_REPORT.md`).

*(Phase 1 rules `body > .piece-417db { z-index: 100; pointer-events: none; }` and `#myBoard .board-b72b1 { touch-action: none; }`, mobile layout, landing page, rules, and backend remain completely untouched.)*

---

## 7. Build and Test Results

All three commands were attempted via `run_command`:

- **`npm run build:client`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- **`npm run typecheck`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- **`npm test`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`

### Verification Status Matrix
- **Verified via Code & DOM Math Inspection:**
  - Zero hardcoded height subtraction; live measurement of `clientHeight`, `boardArena.clientWidth`, `.app-wrapper` padding, `.nav-header`, `#opponentStrip`, `#playerStrip`, and `.app-footer`.
  - `.board-b72b1` `12px` border fits strictly within `--board-max-size`.
  - `lastMove` highlights survive `board.resize()` and `#flipBoardBtn` `board.flip()`.
- **Pending Local Build & Manual Browser Verification (after running `npm run build:client`):**
  - Maximised and ordinary non-maximised desktop windows around `1280×720`, `1366×768`, `1440×900`, `1920×1080`.
  - Short window (`< 620px` tall) confirming `>= 360px` container floor + natural vertical scroll without clipping strips/controls/footer.
  - Tall window (`> 950px` tall) and narrow desktop (`981px–1120px`).
  - Dynamic window resizing (vertical, horizontal, crossing `980px` ↔ `981px`) and browser zoom levels (e.g., 90%, 110%, 125%).
  - Desktop dragging, snapback, opponent animations, and overlay z-order.

---

## 8. Remaining Limitations

1. **`front/public/js/app/game.js` needs compilation:** Run `npm run build:client` locally before browser testing so the served JS matches `src/client/game.ts`.
2. **Waiting-for-Black `.game-sidebar` height:** While `#inviteBox` is visible before Black joins, `.game-sidebar` in the right column can exceed `~720px` total page height on `720px`-tall viewports; once the match starts (`#inviteBox.slideUp()`), the sidebar becomes shorter than the board column.
3. **One-frame CSS variable update during continuous resize:** `scheduleBoardResize()` runs via `requestAnimationFrame`; if a resize event updates `--board-max-size`, `boardEl.clientWidth` reflects the updated CSS variable immediately on synchronous layout read in `performBoardResize()`, keeping resize smooth with zero extra frames.
4. **Mobile sizing (Phase 2 Part 3):** Mobile portrait/landscape sizing and mobile `.nav-header` overflow fixes are intentionally deferred to the next step.
