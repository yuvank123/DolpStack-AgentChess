# Phase 2 — Part 3.1: Mobile & PC Usability Investigation

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Task Mode:** Read-Only Investigation (no source, CSS, JS, library, or dependency files modified)

---

## 1. Confirmed Findings from Source Inspection

Inspected [src/client/game.ts](src/client/game.ts), [front/public/js/app/game.js](front/public/js/app/game.js), [front/public/css/app.css](front/public/css/app.css), [front/public/css/chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css), [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js), and [front/views/game.html](front/views/game.html):

1. **Compiled JS parity confirmed:** [front/public/js/app/game.js](front/public/js/app/game.js) (580 lines) matches [src/client/game.ts](src/client/game.ts) (645 lines), including `updateDesktopBoardSizing()`, `ResizeObserver`, `lastMove` restoration, `onBoardTouchMove`, and `onTouchCancel`.
2. **Board & square sizing mechanics (`chessboard-1.0.0.min.js`):**
   - `i.resize()` reads `e = parseInt($('#myBoard').width(), 10)`, computes `b = Math.floor((e - 1) / 8)`, sets `.board-b72b1` inline width to `8 * b`, sets each `.square-55d63` and piece `<img>` to `b × b` px, and adds `.board-b72b1`'s `6px` border on all 4 sides (`content-box`) → outer size `(8 * b + 12) × (8 * b + 12)` px.
   - Because `app.css` subtracts `12px` from `#myBoard` (`width: calc(100% - 12px) !important;`) **and** applies `.app-wrapper` horizontal padding (`clamp(10px, 3vw, 18px)` on each side), mobile screens lose `32px–48px` of horizontal width outside the actual 8×8 square grid.
3. **Hard `MIN_DESKTOP_BOARD_SIZE = 360` & footer subtraction on PC (`src/client/game.ts:392, 431-445`):**
   - On desktop (`>= 981px`), `updateDesktopBoardSizing()` subtracts `.app-wrapper` padding + `.nav-header` + `#opponentStrip` + `#playerStrip` + `.app-footer` (`~254px`) from `clientHeight`.
   - In an ordinary non-fullscreen `1366×768` or `1280×720` PC browser window (where browser tabs/address bar/OS taskbar leave `~600px–640px` content height), `availableHeight` drops to **`344px–384px`**, shrinking the PC chessboard down to **`352px–376px`** (`44px–47px` squares) right next to a **`358px–372px` wide sidebar**!
4. **Mobile layout activates at `<= 980px` (`app.css:1296`):**
   - Any PC browser window `<= 980px` wide (e.g., `768px`–`980px` split-screen) switches to the 1-column mobile layout, disables `updateDesktopBoardSizing()` (`!desktopLayoutQuery.matches`), and lets the board expand to `628px` (`636px` outer) with **no height constraint**, causing vertical overflow and pushing the sidebar off-screen.
5. **No `preventDefault()` on `touchstart` and no touch-callout protection on `<img>` (`chessboard-1.0.0.min.js` & `app.css`):**
   - `chessboard.js` `R(e)` (`touchstart`) does not call `e.preventDefault()`, and `game.ts` only attaches `touchmove` (`{ passive: false }`), `touchend`, and `touchcancel`—not `touchstart`.
   - `chessboard-1.0.0.min.css` applies `-webkit-touch-callout: none; user-select: none;` to `.square-55d63`, but `.piece-417db` (`<img>`) has no `-webkit-touch-callout: none`, `-webkit-user-drag: none`, or `draggable="false"` attribute.
6. **`dragThrottleRate` defaults to `20ms` via `setTimeout` (`chessboard-1.0.0.min.js`):**
   - `Chessboard('myBoard', ...)` in `game.ts` omits `dragThrottleRate`, so `chessboard.js` uses `r = 20` ms for both `Y` (`mousemove`) and `K` (`touchmove`) via `setTimeout` (`V`).
7. **`body { overflow-x: hidden; }` (`app.css:63`):**
   - Setting `overflow-x: hidden` with `overflow-y: visible` on `body` forces `overflow-y` to compute to `auto` per CSS spec, which can create subtle WebKit/Blink scroll-container quirks on mobile.
8. **`ResizeObserver` & `touchcancel` safety:**
   - `performBoardResize()` skips when `isDraggingPiece === true` (`game.ts:499`), so `ResizeObserver` does not rebuild the board mid-drag.
   - `onTouchCancel()` clears `isDraggingPiece = false` immediately and triggers `chessboard.js` snapback (`60ms` animation); `l` resets to `false` synchronously.

---

## 2. Likely Causes of Poor Touch Usability (Mobile)

*(Confirmed structural factors vs. hypotheses requiring real-device verification)*

1. **Squares are tighter than optimal on `320px–375px` phones (Confirmed from math):**
   - Combining `.app-wrapper` side padding (`20px–22.5px`) + `12px` board border + integer multiple-of-8 floor reduces squares to `35px` (`320px`), `40px` (`360px`), and `42px` (`375px`)—below the ~44px–48px comfortable touch target size.
2. **Fingertip occludes the dragged piece (`chessboard.js` `M()` — Confirmed from code, visual impact needs device check):**
   - `a.css({ left: pageX - b/2, top: pageY - b/2 })` centers the `40px–44px` piece directly under the fingertip, hiding the piece and target square under the finger during touch dragging.
3. **20ms `setTimeout` drag throttling causes noticeable touch lag (Confirmed from code):**
   - Modern mobile displays refresh at 60Hz (`16.6ms`) or 90Hz/120Hz (`8.3–11.1ms`). `V(..., 20)` drops/delays touchmove frames via `setTimeout`, making the piece noticeably trail behind fast finger movement.
4. **Missing `touchstart` `preventDefault()` & `<img>` touch-callout suppression (Confirmed from code, OS behavior varies by iOS/Android):**
   - Holding a piece briefly before moving (common on mobile) or touching an un-draggable piece can trigger iOS/Android long-press image callouts/selection, and quick taps/drags queue synthetic `mousedown`/`mouseup`/`click` events after `touchend` (causing double-snapback flicker or phantom re-selection on the landing square).
5. **Tight above-the-fold vertical stack on `360–375px` phones with browser URL bar open (Confirmed from height math, needs device screenshot comparison):**
   - `.nav-header` wraps onto 2 rows at `<= 540px` (`~98px` + `14px` margin = `112px`). Combined with `#opponentStrip` (`~60px`), `332px–348px` board, and `#playerStrip` (`~60px`), total height is `~580px–591px`, pushing `#playerStrip` (or bottom rank) near/below the fold when the mobile address bar is expanded (`~550px–575px` usable height).
6. **Multi-touch `changedTouches[0]` jump (Confirmed in `chessboard.js`):**
   - If a user's palm or second finger touches the screen while dragging, `changedTouches[0]` in `K` (`touchmove`) can momentarily jump the preview to the second touch point.

---

## 3. Likely Causes of Poor PC Mouse Usability

1. **Board becomes too small (`~352px–380px`, `44px–47px` squares) in ordinary non-fullscreen PC windows (`1280×720` / `1366×768` — Confirmed from formula):**
   - Subtracting `~254px` (including `.app-footer`) from `~610px–640px` browser content height shrinks the board smaller than the `372px` sidebar, leaving large empty horizontal margins around a cramped board.
2. **Mobile layout activates prematurely at `<= 980px` (`768px–980px` PC windows — Confirmed from CSS):**
   - Resizing a PC browser to half-screen (`~800px–960px` wide) triggers `@media (max-width: 980px)`, drops the sidebar below the board, disables height-aware sizing, and creates a `636px` tall board that overflows short PC windows vertically.
3. **20ms `setTimeout` throttling on mouse drag (`dragThrottleRate: 20` — Confirmed from code):**
   - Mouse movement (`Y`) is throttled at `20ms` (`50 Hz`) instead of smooth `~4–8ms` updates, making fast mouse drags feel slightly sluggish on 60Hz–144Hz monitors.
4. **No `grab` / `grabbing` cursor feedback on draggable pieces (Confirmed from CSS):**
   - `.square-55d63` / `.piece-417db` shows the default pointer cursor instead of indicating draggable pieces (visual polish).

---

## 4. Actual Board and Square Sizing Calculations

Formula in `chessboard.js`: `boardGrid = 8 * floor((myBoardWidth - 1) / 8)`, `outerBoard = boardGrid + 12px` (`6px` border × 2).

| Width | Orientation / Mode | Active Rule | Outer Pad (L+R) | `#myBoard` Width | Grid (`8*b`) | Square (`b`) | Outer Board (`+12`) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **320px** | Mobile Portrait | `<= 980px` | `20px` | `288px` | `280px` | **35px** | `292px` | Tight for finger touch (`< 44px`). |
| **360px** | Mobile Portrait | `<= 980px` | `21.6px` | `326px` | `320px` | **40px** | `332px` | `28px` outer margin+border eats square size. |
| **375px** | Mobile Portrait | `<= 980px` | `22.5px` | `340px` | `336px` | **42px** | `348px` | Borderline touch target size. |
| **390px** | Mobile Portrait | `<= 980px` | `23.4px` | `354px` | `352px` | **44px** | `364px` | Acceptable; gains `+2px/sq` with leaner border/pad. |
| **412px** | Mobile Portrait | `<= 980px` | `24.7px` | `375px` | `368px` | **46px** | `380px` | Comfortable. |
| **430px** | Mobile Portrait | `<= 980px` | `25.8px` | `392px` | `384px` | **48px** | `396px` | Comfortable. |
| **480px** | Mobile Portrait | `<= 980px` | `28.8px` | `439px` | `432px` | **54px** | `444px` | Comfortable. |
| **640px** | Large Mobile / Small Tablet | `<= 980px` | `36px` | `592px` | `584px` | **73px** | `596px` | Large; may overflow vertically if height `< 760px`. |
| **768px** | Tablet / Half-Screen PC | `<= 980px` | `36px` | `628px` | `624px` | **78px** | `636px` | Uncapped height; overflows vertically on `768×700`. |
| **980px** | Narrow PC Window | `<= 980px` | `36px` | `628px` | `624px` | **78px** | `636px` | Activates mobile 1-column stack at desktop width! |
| **1024px** | PC (`1024×768` / `1024×640`) | `>= 981px` | `40px` | `372px–498px`* | `368px–496px` | **46px–62px** | `380px–508px` | *At `640px` content height: only `372px` (`46px` sq)! |
| **1280px** | PC (`1280×720` / `1280×600`) | `>= 981px` | `40px` | `348px–452px`* | `344px–448px` | **43px–56px** | `356px–460px` | *At `600px` windowed height: shrinks to `43px` squares! |
| **667–844px** | Mobile Landscape (`h=375–390`) | `<= 980px & max-h: 540px` | `20px–36px` | `253px–268px` | `248px–264px` | **31px–33px** | `260px–276px` | Very small squares (`31–33px`) in phone landscape. |

---

## 5. Event-Handling and Performance Concerns

1. **Throttling lag (`dragThrottleRate: 20`):** `V(..., 20)` uses `setTimeout`, causing 50Hz choppy drag updates on both mobile and PC.
2. **Non-prevented `touchstart` & compatibility mouse events:** Absence of `e.preventDefault()` on `#myBoard` `touchstart` when dragging starts lets mobile browsers dispatch delayed synthetic `mousedown`/`mouseup`/`click` events after `touchend` and allows long-press image callouts on `.piece-417db`.
3. **Passive listener warnings:** `chessboard.js` binds `$(window).on('touchmove', K)` passively, logging DevTools interventions on every touchmove (cosmetic, while `game.ts`'s `#myBoard` listener actually handles scroll prevention).
4. **No competing drag implementation:** `game.ts` does not duplicate `chessboard.js` positioning; improvements should adjust `Chessboard` config (`dragThrottleRate`), CSS (`touch-callout`, border/padding, breakpoints), and `touchstart` `preventDefault()` rather than replacing `chessboard.js`'s drag engine.
5. **Rapid re-drag during `60ms` snapback:** After an illegal drop or `touchcancel`, `chessboard.js` runs a `60ms` `jQuery.animate()` whose `complete` callback calls `T()`. Starting a new drag within `60ms` is an upstream `chessboard.js` edge case (note: `snapbackSpeed` is configurable).
6. **CSS & `ResizeObserver` conflict check:** No direct conflict between `@media (min-width: 981px)` and `@media (max-width: 980px)` rules, except that the `980px` threshold is too wide for PC windows (`860px–980px`), and `768px–980px` lacks height awareness.

---

## 6. Recommended Improvements (Separated into CSS and JavaScript)

### CSS Recommendations ([front/public/css/app.css](front/public/css/app.css))

1. **Maximize mobile square size on `<= 640px` without shrinking board usability:**
   - Reduce mobile `.app-wrapper` side padding to `clamp(6px, 2vw, 14px)` (saving `8px–12px` width on `320px–390px` phones).
   - Reduce `.board-b72b1` border on `<= 640px` from `6px` to `4px` (and update `#myBoard` width compensation from `calc(100% - 12px)` to `calc(100% - 8px)` at `<= 640px`), gaining another `+4px` (`+12px–16px` total → pushing `360px` phones to `42px` squares and `375px` phones to `44px` squares!).
2. **Compact mobile `.nav-header` (`<= 540px`) to free vertical viewport space:**
   - Trim header vertical padding (`8px 10px`), margin-bottom (`10px`), and `.nav-actions` spacing so the header + opponent strip + full board + current-player strip fit above the fold on `360×640` / `375×667` phones even with the browser URL bar expanded.
3. **Lower the 1-column mobile breakpoint from `980px` to `860px` (or `820px`) & constrain `640px–860px` height:**
   - Keeps `861px–980px` half-screen PC windows in the 2-column desktop layout (`minmax(0, 1fr) clamp(280px, 30vw, 330px)`), preventing PC windows from collapsing into mobile mode.
   - Add a `max-height` cap on `<= 860px` portrait boards (e.g., `max-width: min(580px, 100%)`) so `768px` tablets/windows don't get an oversized `636px` board that overflows short screens.
4. **Improve mobile landscape usability (`max-height: 540px and orientation: landscape`):**
   - For wider landscape phones (`>= 600px` wide × `<= 540px` tall), either use a compact 2-column grid (board left, compact strips/controls right) or subtract only `~76px` (`calc(100dvh - 80px)` with compact single-row header) so squares stay `~38px–42px` instead of `31px–33px`.
5. **Touch feedback & image callout prevention + desktop cursor polish:**
   - Add `-webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-user-drag: none;` to `#myBoard .piece-417db`.
   - Change `body` `overflow-x: hidden;` to `overflow-x: clip;` (with `overflow-x: hidden` on `html` or fallback) to avoid making `body` an unintended scroll container.
   - On desktop (`>= 981px` / `(pointer: fine)`), add `cursor: grab;` on `#myBoard .piece-417db` (for visual selection clarity).
   - *(Optional touch-visibility experiment to verify on device)*: slightly offsetting `body > .piece-417db` or scaling it `1.12×` during active drag via a `.is-dragging-touch` class on `body` helps keep the dragged piece visible around the fingertip—must be tested carefully so drop alignment still feels intuitive!

### JavaScript Recommendations ([src/client/game.ts](src/client/game.ts))

1. **Reduce `dragThrottleRate` (and optionally `snapbackSpeed`):**
   - Pass `dragThrottleRate: 8` (or `4`) in `Chessboard('myBoard', { ... })` so both desktop mouse and mobile touch dragging update smoothly at 60Hz–120Hz instead of 50Hz (`20ms`).
2. **Prevent synthetic mouse events & long-press callouts on mobile `touchstart`:**
   - Add a `{ passive: false }` `touchstart` listener on `boardEl` (`#myBoard`) that calls `e.preventDefault()` **only when `isDraggingPiece` is `true`** (after `chessboard.js`'s `R()` → `onDragStart()` has validated the piece), and also guard against multi-touch (`e.touches.length > 1` or ignore non-primary touch).
3. **Improve PC board size floor & footer priority (`updateDesktopBoardSizing`):**
   - Raise `MIN_DESKTOP_BOARD_SIZE` from `360` to `440` (or `460`, bounded by `availableWidth`) so ordinary `1280×720` / `1366×768` non-fullscreen PC windows never shrink the chessboard down to phone-sized `43px` squares; let the page scroll naturally to the footer when window height is tight.
   - Match `desktopLayoutQuery` to `(min-width: 861px)` if the breakpoint is adjusted from `980px` to `860px`.
4. **Update CSS/JS border deduction sync (if mobile border changes to `4px`):**
   - No JS calculation change needed on mobile (`<= 860px`) because `chessboard.js` reads `#myBoard`'s CSS width directly (`calc(100% - 8px)`).

---

## 7. Risks of Each Recommendation

| Recommendation | Risk / Tradeoff | Mitigation |
| --- | --- | --- |
| Reduce mobile padding & board border (`4px`) | Slightly thinner white frame on phones (`4px` vs `6px`). | Preserves Sky Blue & White theme while gaining `+12px–16px` width (`+2px/square`). |
| Lower `dragThrottleRate` to `8ms` | Slightly more frequent `M()` calls during fast drags. | `M()` updates only two CSS properties and checks `64` cached numbers—negligible CPU cost. |
| `e.preventDefault()` on `boardEl` `touchstart` when `isDraggingPiece` | Suppresses synthetic `click`/`mousedown` inside `#myBoard` during valid piece touches. | `chessboard.js` does not rely on `click`; empty squares / non-draggable touches still aren't prevented, and touch-drag stops double-snapback ghosts. |
| Raise `MIN_DESKTOP_BOARD_SIZE` (`360` → `440–460`) | On short PC windows (`< ~720px` content height), `.app-footer` (and possibly `#playerStrip` bottom margin) sits just below the fold requiring light scroll. | Explicitly aligns with user preference: comfortable board size > forcing cramped `43px` squares into short windows. |
| Lower desktop breakpoint (`980px` → `860px`) | At `861px–980px`, sidebar (`~280px–300px`) leaves `~510px–590px` for the board. | `minmax(0, 1fr)` + `updateDesktopBoardSizing()` keeps board cleanly sized (`510px–580px`) without vertical overflow. |
| `body` `overflow-x: clip` | Unsupported in very old browsers (pre-2021 Safari < 16). | Keep `overflow-x: hidden;` as fallback before `overflow-x: clip;`. |
| Visual `transform` offset on `body > .piece-417db` during touch | Visual piece center differs from actual drop coordinate (`pageX, pageY`), which can confuse drop square aiming. | Only consider after testing larger squares + `8ms` throttle + `touchstart` fix first; highlight (`highlight2-9c5d2`) already shows target square. |

---

## 8. Proposed Implementation Sequence

1. **Step 1 — Touch responsiveness & `touchstart` fix (`src/client/game.ts` + `npm run build:client`):**
   - Set `dragThrottleRate: 8` in `Chessboard` config; add `{ passive: false }` `touchstart` `preventDefault()` when `isDraggingPiece` is true; raise `MIN_DESKTOP_BOARD_SIZE` to `440` (and exclude footer from forcing cramped squares on short PC windows if desired, or test `440` floor first).
2. **Step 2 — Mobile square-size & header/landscape CSS polish (`front/public/css/app.css`):**
   - Trim mobile wrapper padding & mobile board border (`4px` / `calc(100% - 8px)`), compact `<= 540px` header vertical height, add `-webkit-touch-callout: none` / `-webkit-user-drag: none` on `#myBoard .piece-417db`, and use `overflow-x: clip` fallback.
3. **Step 3 — Narrow PC breakpoint tuning (`front/public/css/app.css` + `src/client/game.ts`):**
   - Adjust desktop/mobile breakpoint (`860px` vs `980px`) and `640px–860px` height cap so narrow PC windows stay comfortable.
4. **Step 4 — Device & Browser Verification:**
   - Test on the actual Android/iOS phone (portrait, landscape, fast drag, short tap, long press, outside-board scroll) and on PC browser (fullscreen, normal resized window, `768px–1280px` widths).
