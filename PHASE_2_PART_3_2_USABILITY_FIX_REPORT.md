# Phase 2 — Part 3.2: Mobile and PC Chess Usability Improvements Report

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Scope:** Mobile touch-dragging/space recovery and PC ordinary-window & narrow-window board sizing improvements, preserving Phase 1 drag/touch fixes, Phase 2 Part 2 desktop component proportions, Sky Blue & White theme, landing page, chess rules, and backend.

---

## 1. Root Causes Addressed

1. **Tight mobile square sizes (`35px–42px` on `320px–375px` phones):** `.app-wrapper` side padding (`20px–22.5px`) plus `12px` board border (`6px` × 2) consumed `32px–35px` of mobile width before `chessboard.js` rounded down to a multiple of `8`.
2. **20ms `setTimeout` drag throttling (`dragThrottleRate: 20`):** `chessboard-1.0.0.min.js` defaults `dragThrottleRate` to `20ms` (`50 Hz`), introducing visible lag behind fast finger drags on 60Hz–120Hz phones and fast mouse drags on PC.
3. **Un-prevented `touchstart` & missing `<img>` callout rules:** `chessboard.js` `R()` (`touchstart`) did not call `e.preventDefault()`, and `#myBoard .piece-417db` lacked `-webkit-touch-callout: none` / `-webkit-user-drag: none`, permitting long-press image callouts and delayed synthetic `mousedown`/`mouseup`/`click` events after `touchend`.
4. **Cramped board on ordinary non-fullscreen PC windows (`1280×720` / `1366×768`):** `MIN_DESKTOP_BOARD_SIZE = 360` let `updateDesktopBoardSizing()` shrink the PC board down to `352px–376px` (`44px–47px` squares) in ~610px–640px windowed heights, smaller than the sidebar beside it.
5. **Premature 1-column mobile breakpoint at `980px`:** PC browser windows between `861px` and `980px` switched to the single-column mobile layout and lost height-aware board sizing; `768px–860px` windows also lacked height constraint.
6. **`body { overflow-x: hidden; }`:** Forced `overflow-y` to compute to `auto` on `body`; `overflow-x: clip` (with `hidden` fallback) avoids creating a secondary scroll container on `body`.

---

## 2. Exact CSS and JavaScript Changes

### CSS ([front/public/css/app.css](front/public/css/app.css))

1. **`body` overflow fallback + `clip`** ([app.css:63-64](front/public/css/app.css#L63-L64)):
   ```css
   overflow-x: hidden;
   overflow-x: clip;
   ```
2. **Piece touch-callout & native drag suppression** ([app.css:673-678](front/public/css/app.css#L673-L678)):
   ```css
   #myBoard .piece-417db {
     -webkit-touch-callout: none;
     -webkit-user-select: none;
     user-select: none;
     -webkit-user-drag: none;
   }
   ```
3. **Desktop breakpoint lowered from `981px` to `861px` & responsive sidebar floor** ([app.css:680, 733](front/public/css/app.css#L680-L734)):
   - Changed `@media (min-width: 981px)` → `@media (min-width: 861px)`.
   - Adjusted `.game-layout` sidebar track from `clamp(320px, 28vw, 372px)` to `clamp(290px, 28vw, 372px)` (keeping `1280px` at `358px` and `1366px+` at `372px` unchanged, while keeping `861px–1035px` two-column layouts balanced).
   - Added desktop fine-pointer `cursor: grab;` on `.board-arena #myBoard .piece-417db` ([app.css:922-926](front/public/css/app.css#L922-L926)).
4. **Mobile space recovery, header/strip compaction, & `641px–860px` height guard** ([app.css:1303-1659](front/public/css/app.css#L1303-L1659)):
   - Updated `@media (max-width: 980px)` → `@media (max-width: 860px)`.
   - Reduced `body[data-color] .app-wrapper` padding to `clamp(8px, 2vw, 14px) clamp(6px, 2vw, 14px)`.
   - Compacted mobile `.nav-header` (`padding: 8px 12px; margin-bottom: 10px;`, `30px` logo/buttons) and `.player-strip` (`padding: 6px 10px; margin: 6px`, `30px` avatars) to save `~46px` vertically on phones.
   - At `@media (max-width: 640px)`: reduced `.board-b72b1` border from `6px` to `4px` (`border-width: 4px !important;`) and updated `#myBoard` width compensation to `width: calc(100% - 8px) !important; max-width: 632px;`.
   - At `@media (min-width: 641px) and (max-width: 860px)`: capped `.board-arena .player-strip` and `.board-container-wrapper` to `max-width: min(600px, 100%, calc(100dvh - 190px))` (with `100vh` fallback) so `768px` PC/tablet windows fit vertically.
   - At mobile landscape (`@media (max-width: 860px) and (max-height: 540px) and (orientation: landscape)`): updated cap to `clamp(260px, calc(100dvh - 88px), 440px)`.

### JavaScript ([src/client/game.ts](src/client/game.ts) & synced [front/public/js/app/game.js](front/public/js/app/game.js))

1. **Synced desktop breakpoint & raised PC minimum board floor** ([game.ts:392-393](src/client/game.ts#L392-L393)):
   - `MIN_DESKTOP_BOARD_SIZE = 440` (up from `360`; `Math.min(availableWidth, heightConstrainedSize, MAX_DESKTOP_BOARD_SIZE)` still prevents any horizontal overflow).
   - `desktopLayoutQuery = window.matchMedia('(min-width: 861px)')`.
2. **Reduced drag throttle (`dragThrottleRate: 8`)** ([game.ts:458](src/client/game.ts#L458)):
   - Added `dragThrottleRate: 8` to `Chessboard('myBoard', { ... })`.
3. **Conditional `touchstart` `preventDefault()`** ([game.ts:467-471, 495, 540](src/client/game.ts#L467-L540)):
   - Added `onBoardTouchStart` on `#myBoard` (`{ passive: false }`), calling `e.preventDefault()` **only when `isDraggingPiece && e.cancelable`** (after `chessboard.js`'s `.square-55d63` `touchstart` handler `R()` has already run and validated the drag), and cleaned it up on `pagehide`.

---

## 3. Breakpoints Before and After

| Range / Purpose | Before | After |
| --- | --- | --- |
| Two-column PC layout & JS `desktopLayoutQuery` | `>= 981px` | `>= 861px` |
| One-column stacked layout | `<= 980px` | `<= 860px` |
| Tablet / narrow-PC portrait height cap | None (`641px–980px` uncapped) | `641px–860px`: `min(600px, 100%, calc(100dvh - 190px))` |
| Mobile 4px board border (`calc(100% - 8px)`) | None (`6px` border at all widths) | `<= 640px` (`4px` border) |
| Two-row mobile `.nav-header` | `<= 540px` | `<= 540px` (with tighter `8px 10px` padding) |
| Stacked Share URL + Copy button | `<= 420px` | `<= 420px` (unchanged) |
| Stacked Flip/Lobby controls | `<= 359px` | `<= 359px` (unchanged) |
| Mobile landscape height cap | `<= 980px` & `max-height: 540px` (`100dvh - 110px`) | `<= 860px` & `max-height: 540px` (`100dvh - 88px`) |

---

## 4. Board and Square Sizing Calculations

### Mobile Portrait (`<= 640px`, `4px` border → `+8px` outer)
| Width | Wrapper Pad (L+R) | `#myBoard` Width | Grid (`8*b`) | Square (`b`) | Outer Board (`+8`) | Change vs. Before |
| --- | --- | --- | --- | --- | --- | --- |
| **320px** | `12.8px` (`6.4×2`) | `299.2px` | `296px` | **37px** | `304px <= 307.2px` | `+2px/sq` (`35px → 37px`) |
| **360px** | `14.4px` (`7.2×2`) | `337.6px` | `336px` | **42px** | `344px <= 345.6px` | `+2px/sq` (`40px → 42px`) |
| **375px** | `15.0px` (`7.5×2`) | `352.0px` | `344px` | **43px** | `352px <= 360px` | `+1px/sq` (`42px → 43px`) |
| **390px** | `15.6px` (`7.8×2`) | `366.4px` | `360px` | **45px** | `368px <= 374.4px` | `+1px/sq` (`44px → 45px`) |
| **412px** | `16.5px` (`8.2×2`) | `387.5px` | `384px` | **48px** | `392px <= 395.5px` | `+2px/sq` (`46px → 48px`) |
| **430px** | `17.2px` (`8.6×2`) | `404.8px` | `400px` | **50px** | `408px <= 412.8px` | `+2px/sq` (`48px → 50px`) |

### Mobile Landscape (`<= 860px`, `max-height: 540px`)
- E.g. `667×375`: `calc(100dvh - 88px) = 287px` → `#myBoard = 279px` → `8 * 34 = 272px` (`34px` squares, `+3px/sq` vs. before).
- E.g. `844×390`: `calc(100dvh - 88px) = 302px` → `#myBoard = 294px` → `8 * 36 = 288px` (`36px` squares, `+3px/sq` vs. before).

### PC Widths (`768px`–`1366px`)
| Width | Mode | Example Content Height | Board Container | `#myBoard` | Grid (`8*b`) | Square (`b`) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **768px** | 1-col (`641–860px`) | `700px` | `510px` (`100dvh - 190`) | `498px` | `496px` | **62px** | Fits height without vertical overflow. |
| **860px** | 1-col (`641–860px`) | `768px` | `578px` (`100dvh - 190`) | `566px` | `560px` | **70px** | Comfortable until 2-col activates at `861px`. |
| **980px** | **2-col (`>= 861px`)** | `768px` | `514px` | `502px` | `496px` | **62px** | Stays 2-column beside `290px` sidebar! |
| **1024px** | 2-col (`>= 861px`) | `640px` (windowed) | `440px` (`MIN_DESKTOP_BOARD_SIZE`) | `428px` | `424px` | **53px** | Up from `46px` squares; natural light scroll to footer. |
| **1280px** | 2-col (`>= 861px`) | `620px` (windowed) / `720px` | `440px` / `464px` | `428px` / `452px` | `424px` / `448px` | **53px** / **56px** | Up from `43px` in `620px` windowed height. |
| **1366px** | 2-col (`>= 861px`) | `640px` (windowed) / `768px` | `440px` / `512px` | `428px` / `500px` | `424px` / `496px` | **53px** / **62px** | Up from `44px` in `640px` windowed height. |

---

## 5. Drag-Throttle Changes & Supporting Evidence

Inspected [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js#L2):
- Config validator `fe(e)` explicitly accepts any integer `>= 1` for `e.dragThrottleRate` (`function(e){return p(e)&&1<=e}(e.dragThrottleRate)||(e.dragThrottleRate=r)`, where default `r = 20`).
- Both `Y` (`mousemove`) and `K` (`touchmove`) pass `f.dragThrottleRate` into `V(..., f.dragThrottleRate)`.
- Setting `dragThrottleRate: 8` in [src/client/game.ts:458](src/client/game.ts#L458) reduces throttle interval from `20ms` (`50 Hz`) to `8ms` (`~125 Hz`) without modifying `chessboard-1.0.0.min.js`.

---

## 6. Build, Typecheck, and Test Results

All three commands were attempted via `run_command`:
- **`npm run build:client`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- **`npm run typecheck`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- **`npm test`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`

Because `npm run build:client` could not run in this environment, [front/public/js/app/game.js](front/public/js/app/game.js) was manually synchronized to match [src/client/game.ts](src/client/game.ts) verbatim. Please run `npm run build:client`, `npm run typecheck`, and `npm test` locally to confirm clean compilation and unit test passage.

---

## 7. Remaining Risks & Manual Testing Requirements

1. **Real-device & PC browser verification pending:**
   - Test mobile portrait (`320px`, `360px`, `375px`, `390px`, `412px`, `430px`) and landscape on an actual Android/iOS phone: verify smoother `8ms` piece tracking, no long-press "Save Image" callout, no phantom double-snapback on quick taps, zero horizontal overflow, clean `touchcancel` recovery, and normal vertical scrolling outside the board.
   - Test PC widths (`768px`, `860px`, `980px`, `1024px`, `1280px`, `1366px`) in ordinary non-maximised windows: verify `440px` board floor + natural scrolling on short windows, 2-column layout at `861px–980px`, `cursor: grab`, desktop dragging visibility, board flipping, last-move highlights, and Part 2 desktop component proportions.
2. **Fingertip occlusion on small squares:** `chessboard.js` centers `body > .piece-417db` under `(pageX, pageY)`. Larger squares (`+1px–2px/sq`) and `8ms` tracking improve accuracy without altering drop-target alignment; if fingertip occlusion remains noticeable on very small phones, a subtle touch-only scale/offset could be evaluated separately.
3. **2-column sidebar width at `861px–1035px`:** Sidebar narrows down to `290px` (`clamp(290px, 28vw, 372px)`), leaving `511px+` for the board; verify `.share-input-row` and `.sidebar-actions` remain comfortable at `861px`.
