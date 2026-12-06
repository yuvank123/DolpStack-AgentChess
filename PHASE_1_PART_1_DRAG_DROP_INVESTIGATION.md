# Phase 1 — Part 1: Chess Piece Drag-and-Drop Investigation

**Project:** DolpBrain Chess  
**Branch Context:** `feature/ui-ux-improvement`  
**Task Mode:** Read-Only Investigation (no source, CSS, JS, library, or dependency files modified)

---

## 1. Project Files Inspected

The following files in the repository were directly inspected:

- [package.json](package.json) — dependencies, build scripts (`build:client`, `build`, `typecheck`, `test`).
- [tsconfig.client.json](tsconfig.client.json) — TypeScript client build configuration (`src/client/**/*.ts` → `front/public/js/app`).
- [src/server.ts](src/server.ts) and [src/routes/routes.ts](src/routes/routes.ts) — Express/Handlebars setup and `/white`, `/black` view routes.
- [front/views/partials/head.html](front/views/partials/head.html) — stylesheets and client script includes.
- [front/views/game.html](front/views/game.html) — game page DOM hierarchy (`#confettiCanvas`, `.app-wrapper`, `.board-container-wrapper`, `#myBoard`, `#gameOverModal`, `#toastContainer`).
- [src/client/game.ts](src/client/game.ts) and compiled [front/public/js/app/game.js](front/public/js/app/game.js) — `Chessboard('myBoard', ...)` configuration, `onDragStart`, `onDrop`, `onSnapEnd`, resize, and Socket.IO handlers.
- [src/client/common.ts](src/client/common.ts), [front/public/js/app/common.js](front/public/js/app/common.js), [src/client/home.ts](src/client/home.ts), [front/public/js/app/home.js](front/public/js/app/home.js) — verified no drag/touch/board logic resides outside `game.ts`.
- [front/public/css/app.css](front/public/css/app.css) — full 1012-line application stylesheet (layout, stacking contexts, `z-index`, `overflow`, chessboard overrides).
- [front/public/css/chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css) — vendor chessboard CSS.
- [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js) — vendor chessboard JS (drag preview creation, mouse/touch handlers, throttle, drop/snapback/animation logic).
- [front/public/js/jquery-3.7.0.min.js](front/public/js/jquery-3.7.0.min.js) — vendor jQuery event registration (`ce.event.add` / `addEventListener`).
- [front/public/js/chess-0.10.3.min.js](front/public/js/chess-0.10.3.min.js) — client chess rules engine (verified presence and global `Chess`).

---

## 2. Chessboard Library and Version

- **Board UI / Drag-and-Drop Library:** **chessboard.js v1.0.0** (vendored locally at `front/public/js/chessboard-1.0.0.min.js` and `front/public/css/chessboard-1.0.0.min.css`, not installed via npm).
- **DOM / Event Dependency:** **jQuery v3.7.0** (vendored at `front/public/js/jquery-3.7.0.min.js`; required by chessboard.js v1.0.0, which checks `jQuery >= 1.8.3`).
- **Move Validation / Rules Engine (Client):** **chess.js v0.10.3** (`front/public/js/chess-0.10.3.min.js`). *(Server-side uses `chess.js` `^1.4.0` from `package.json`.)*
- **Client Build Pipeline:** `npm run build:client` runs `tsc -p tsconfig.client.json`, compiling `src/client/**/*.ts` into `front/public/js/app/*.js` (specifically `src/client/game.ts` → `front/public/js/app/game.js`).

---

## 3. Current Drag-and-Drop Architecture

### Chessboard Initialization ([src/client/game.ts](src/client/game.ts#L378-L389))

```ts
board = Chessboard('myBoard', {
  draggable: true,
  position: 'start',
  onDragStart,
  onDrop,
  onSnapEnd,
  pieceTheme: '/public/img/chesspieces/wikipedia/{piece}.png',
});
```

- `onDragStart(_source, piece)` ([game.ts](src/client/game.ts#L262-L268)) blocks dragging if the game is over, hasn't started, the piece doesn't match `playerColor`, or it isn't that color's turn.
- `onDrop(source, target)` ([game.ts](src/client/game.ts#L270-L289)) validates the move with `game.move(...)`, returns `'snapback'` if illegal, or emits `'move'` via Socket.IO.
- `onSnapEnd()` ([game.ts](src/client/game.ts#L291-L293)) syncs `board.position(game.fen())`.
- `dragThrottleRate`, `snapSpeed`, `snapbackSpeed`, `moveSpeed`, and `dropOffBoard` use chessboard.js defaults (`20` ms, `30` ms, `60` ms, `200` ms, `'snapback'`).

### DOM Structure Created by `game.html` + `chessboard-1.0.0.min.js`

```text
body (position: relative; overflow-x: hidden; margin: 0)
├── canvas#confettiCanvas (position: fixed; z-index: 998; pointer-events: none)
├── div.app-wrapper (position: relative; z-index: 1)          <-- STACKING CONTEXT (z-index: 1)
│   ├── header.nav-header
│   ├── main.game-layout
│   │   ├── div.board-arena
│   │   │   ├── div#opponentStrip.player-strip
│   │   │   ├── div.board-container-wrapper (position: relative)
│   │   │   │   └── div#myBoard
│   │   │   │       └── div.chessboard-63f37
│   │   │   │           └── div.board-b72b1 (overflow: hidden !important; background: #fff !important)
│   │   │   │               └── 8 × div.row-5277c
│   │   │   │                   └── 8 × div.square-55d63 (.white-1e1d7 / .black-3c85d)
│   │   │   │                       ├── [div.notation-322f9]
│   │   │   │                       └── [img.piece-417db]
│   │   │   └── div#playerStrip.player-strip
│   │   └── aside.game-sidebar
│   └── footer.app-footer
├── div#gameOverModal.modal-overlay (position: fixed; z-index: 999)
├── div#toastContainer.toast-container (position: fixed; z-index: 1000)
└── img.piece-417db#<uuid> (appended directly to <body> by chessboard.js!)
    (position: absolute; z-index: auto [not set]; display: none when idle)
```

### Drag Lifecycle in `chessboard-1.0.0.min.js`

1. **Initialization:** Appends a hidden floating `<img class="piece-417db">` (`a`) directly to `<body>` (`z("body").append(y("wP", !0, e))`).
2. **Mouse bindings:**
   - `z("body").on("mousedown mousemove", ".piece-417db", j)` where `j(e)` calls `e.preventDefault()` (suppresses browser native HTML5 image-ghost drag).
   - `r.on("mousedown", ".square-55d63", D)` starts drag via `I(square, piece, e.pageX, e.pageY)`.
   - `z(window).on("mousemove", Y).on("mouseup", L)` where `Y` is throttled by `V(..., 20)`.
3. **Touch bindings** (only when `"ontouchstart" in document.documentElement`):
   - `r.on("touchstart", ".square-55d63", R)` starts drag via `I(square, piece, changedTouches[0].pageX, changedTouches[0].pageY)`.
   - `z(window).on("touchmove", K).on("touchend", U)` where `K` is throttled by `V(..., 20)`.
   - No Pointer Events (`pointerdown`/`pointermove`/`pointerup`/`setPointerCapture`) and no `touchcancel` listener exist.
4. **Drag Start `I()`:** If `onDragStart` does not return `false`:
   - Sets internal closure flag `l = true` (`isDragging`), caches all square `.offset()` rectangles in `w`, updates `a`'s `src` and sets `{ display: "", position: "absolute", left: pageX - b/2, top: pageY - b/2 }`, adds `.highlight1-32417` to the source square, and hides the square's static `<img class="piece-417db">` via `.css("display", "none")`.
5. **Drag Move `M(x, y)`:** Updates `a`'s `left`/`top`, hit-tests `(x, y)` against cached square bounds `w` (`E(x, y)`), and toggles `.highlight2-9c5d2` on hovered squares.
6. **Drop / Snapback `N(target)`:** Calls `onDrop`, animates `a` to either origin (`snapback`) or target (`drop`), sets `l = false`, then calls `T()` (`drawPositionInstant()`) to render the piece back inside `.square-55d63` and sets `a` to `display: none`.

---

## 4. Desktop Issue — Root Cause and Evidence

### Confirmed Root Cause

**CSS stacking-context inversion:** The dragged piece preview (`a`, `<img class="piece-417db">`) is appended directly to `<body>` as a sibling *outside* `.app-wrapper` with `position: absolute` and no `z-index` (`z-index: auto`), while `.app-wrapper` creates a stacking context at `z-index: 1`. As a result, `.app-wrapper`—and every opaque element inside it, including the chessboard and its squares—paints **on top of** the dragged piece.

### Evidence from Source Code

1. **`.app-wrapper` creates a `z-index: 1` stacking context:**
   In [front/public/css/app.css](front/public/css/app.css#L151-L161):
   ```css
   .app-wrapper {
     position: relative;
     z-index: 1;
     ...
   }
   ```
   `body` ([app.css](front/public/css/app.css#L50-L62)) has `position: relative; overflow-x: hidden;` and no `z-index`, so `body` does not form a stacking context; `.app-wrapper` forms a `z-index: 1` stacking context in the root (`html`) stacking context (intended to sit above `body::before` and `body::after` which have `z-index: 0` at lines 75 & 88).

2. **Dragged piece is on `<body>` with `z-index: auto`:**
   In [front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js#L2):
   - Creation: `z("body").append(y("wP",!0,e)),a=z("#"+e)`
   - Activation (`I`): `a.attr("src",P(r)).css({display:"",position:"absolute",left:n-b/2,top:t-b/2})`
   - Neither `chessboard-1.0.0.min.js`, [chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css#L2), nor [app.css](front/public/css/app.css) sets a `z-index` on `.piece-417db` or `body > .piece-417db`.
   - Under CSS painting order, positioned elements with `z-index: auto` (stacking level `0`) paint **behind** sibling stacking contexts with positive `z-index` (`.app-wrapper` at `z-index: 1`), regardless of DOM order.

3. **Why it disappears over the board and reappears outside:**
   - Inside `.app-wrapper`, `.board-b72b1` (`background: var(--pure-white) !important;`, [app.css:656](front/public/css/app.css#L656)) and `.white-1e1d7` / `.black-3c85d` (`background-color: var(--pure-white) !important;` / `var(--sky-400) !important;`, [app.css:660-669](front/public/css/app.css#L660-L669)) have opaque backgrounds, completely obscuring `a` whenever the cursor is over the board (and similarly over `.player-strip`, `.sidebar-card`, or `.nav-header`).
   - `.app-wrapper` itself has no background (`transparent`), so when the cursor moves outside the board over empty sky-gradient space, nothing opaque inside `.app-wrapper` covers `a`, making the dragged piece visible again.
   - When released on a tile, `T()` renders a new `<img class="piece-417db">` inside `.square-55d63` (which is *inside* `.app-wrapper`), making the piece visible again.
   - **Additional finding:** Animated moves via `O()` (`animateMove`) and `S()` (`animateSparePieceToSquare`) in `chessboard-1.0.0.min.js` also append temporary `<img class="piece-417db">` elements directly to `<body>` without `z-index`, so opponent move animations and snapbacks suffer from the exact same occlusion.

4. **Confirmed non-cause (`overflow: hidden`):**
   - `.board-b72b1 { overflow: hidden !important; }` ([app.css:655](front/public/css/app.css#L655)) only clips descendants of `.board-b72b1`. Because `a` is a child of `<body>`, `overflow: hidden` on `.board-b72b1` does **not** clip the dragged piece.
   - `body { overflow-x: hidden; }` ([app.css:61](front/public/css/app.css#L61)) only clips horizontally outside the viewport.

---

## 5. Mobile Issue — Root Cause and Evidence

### Confirmed Root Causes (Multiple Contributing Mechanisms)

1. **No `touch-action` CSS anywhere on the chessboard:**
   - [chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css#L2) sets `user-select: none` and `-webkit-touch-callout: none` on `.square-55d63`, but does **not** set `touch-action`.
   - [app.css](front/public/css/app.css) does **not** set `touch-action` on any selector.
   - Consequently, `.board-b72b1` and `.square-55d63` default to `touch-action: auto`, allowing the browser to initiate vertical/horizontal scroll panning immediately on touch movement.

2. **`touchstart` handler (`R`) does not call `preventDefault()`:**
   - In [chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js#L2):
     ```js
     function R(e){if(f.draggable){var r=z(this).attr("data-square");oe(r)&&c.hasOwnProperty(r)&&(e=e.originalEvent,I(r,c[r],e.changedTouches[0].pageX,e.changedTouches[0].pageY))}}
     ```
   - `R` never calls `e.preventDefault()`.

3. **`touchmove` listener (`K`) is attached via jQuery on `window` as a passive listener:**
   - `chessboard-1.0.0.min.js` binds: `var e=z(window); ... e.on("touchmove",K).on("touchend",U)`.
   - In [jquery-3.7.0.min.js](front/public/js/jquery-3.7.0.min.js#L2), `ce.event.add` attaches native listeners via `t.addEventListener&&t.addEventListener(d,a)` with **no options object** (`{ passive: false }` is never passed).
   - In modern mobile browsers (Chrome/Android, Safari/iOS), `touchstart` and `touchmove` listeners on `window` (as well as `document` and `body`) default to **`passive: true`**. Therefore, calling `e.preventDefault()` inside `K` is **ignored by the browser** and cannot cancel scrolling.

4. **`touchmove` (`K`) is wrapped in an asynchronous `setTimeout` throttle (`V`):**
   - In `chessboard-1.0.0.min.js`:
     ```js
     function V(e,r,n){function t(){o=0,a&&(a=!1,s())}var o=0,a=!1,i=[],s=function(){o=window.setTimeout(t,r),e.apply(n,i)};return function(e){i=arguments,o?a=!0:s()}}
     var K=V(function(e){l&&(e.preventDefault(),M(e.originalEvent.changedTouches[0].pageX,e.originalEvent.changedTouches[0].pageY))},f.dragThrottleRate);
     ```
   - Only the very first call (when `o === 0`) executes synchronously (and still fails on `window` due to passive default). Every throttled call during the 20ms window is deferred to `window.setTimeout(t, 20)`. Calling `e.preventDefault()` asynchronously inside `setTimeout` occurs after event dispatch completes and **cannot prevent browser scrolling**.

5. **`touchcancel` is unhandled — interrupted drags leave the board in a broken state:**
   - When the browser initiates scrolling, it fires `touchcancel` on the touch target and stops dispatching `touchend`.
   - `chessboard-1.0.0.min.js` binds only `touchmove` and `touchend` on `window`, with **no `touchcancel` handler**.
   - If `touchcancel` occurs after `I()` starts a drag:
     - Internal closure flag `l` (`isDragging`) stays `true`.
     - The origin square's static piece (`#g[h] .piece-417db`) stays `display: none` (invisible).
     - `.highlight1-32417` / `.highlight2-9c5d2` stay stuck on squares.
     - The `<body>`-level drag preview `a` remains visible/stuck until another interaction triggers `N()`.

6. **Also affected by Issue A on mobile:**
   - Even when `touchmove` tracks the finger, `a` has `z-index: auto` behind `.app-wrapper` (`z-index: 1`), so the dragged piece would also be invisible over the board on mobile until Issue A is fixed.

### Confirmed Findings vs. Runtime Verification Needed

- **Confirmed from source code:**
  - `touch-action` is absent from all CSS files.
  - `R` (`touchstart`) omits `preventDefault()`.
  - `K` (`touchmove`) is bound via jQuery `.on()` on `window` without `{ passive: false }`, and jQuery 3.7.0 calls `addEventListener(d, a)` without options.
  - `K` wraps `e.preventDefault()` inside `V(..., 20)` (`setTimeout`-based throttle).
  - No `touchcancel` listener exists in `chessboard-1.0.0.min.js`.
  - `.app-wrapper` has `position: relative; z-index: 1;`, while `body > .piece-417db` has no `z-index`.
- **Requires runtime verification in Part 2 (on real mobile Safari/Chrome & DevTools):**
  - Exact interaction between CSS `touch-action: none` on `.board-b72b1` vs. iOS Safari elastic rubber-banding when dragging near the board edge.
  - Whether a user on very small viewports expects to scroll the page by swiping on empty squares of the board (vs. only outside the board).
  - Verification that `"ontouchstart" in document.documentElement` is `true` on target mobile/touch browsers at initial page load (note: toggling Chrome DevTools device mode *after* page load requires a page reload for `chessboard.js` to bind touch handlers).

---

## 6. Recommended Fixes for Desktop

**Minimal CSS fix in [front/public/css/app.css](front/public/css/app.css):**

Add a rule targeting the `<body>`-level floating piece element created by `chessboard.js`:

```css
/* Ensure dragged and animated chessboard pieces render above .app-wrapper (z-index: 1)
   while staying below #confettiCanvas (998), #gameOverModal (999), and #toastContainer (1000). */
body > .piece-417db {
  z-index: 100;
  pointer-events: none;
}
```

- **Why this works:** `body > .piece-417db` sits in the root stacking context at `z-index: 100`, strictly above `.app-wrapper` (`z-index: 1`) and below celebration/modal/toast layers (`998`–`1000`). Static pieces inside squares (`.square-55d63 > .piece-417db`) are unaffected.
- **Why `pointer-events: none` is safe and helpful:** `chessboard.js` performs square hit-testing using `pageX`/`pageY` coordinates against cached square offsets (`E(x, y)`), not `e.target`, and setting `pointer-events: none` ensures the floating image never interferes with mouse/hover events on underlying elements.
- **Bonus fix:** Also makes snapback animations, drop animations, and opponent `newMove` animations (`O()`) visible over the board.

---

## 7. Recommended Fixes for Mobile

Use a **layered CSS + non-competing JS approach** across [front/public/css/app.css](front/public/css/app.css) and [src/client/game.ts](src/client/game.ts) (without rewriting or replacing `chessboard.js`'s drag logic):

1. **Scope `touch-action: none` strictly to the chessboard in [front/public/css/app.css](front/public/css/app.css):**
   ```css
   #myBoard .board-b72b1 {
     touch-action: none;
   }
   ```
   - **Do NOT apply `touch-action: none` to `html`, `body`, or `.app-wrapper`.**
   - Scoping to `#myBoard .board-b72b1` prevents browser compositor scrolling, pinch-zoom, and pull-to-refresh when touching the board, while preserving normal page scrolling everywhere outside the board (header, player strips, sidebar, move history `.moves-list`, footer, margins, and lobby page).
   - *(Note: If preserving scroll on empty squares is strongly desired over preventing accidental board-edge scroll, an alternative is scoping `touch-action: none` to `#myBoard .square-55d63 .piece-417db` instead of `#myBoard .board-b72b1`, though `#myBoard .board-b72b1` is more reliable because `chessboard.js` binds `touchstart` on `.square-55d63` and hides the square's `<img>` at drag start.)*

2. **Add a non-passive `touchmove` scroll-prevention guard in [src/client/game.ts](src/client/game.ts):**
   - Track active drag state in `game.ts` (`let isDraggingPiece = false;`):
     - Set `isDraggingPiece = true` at the end of `onDragStart` when the drag is permitted (i.e., when `onDragStart` does not return `false`).
     - Clear `isDraggingPiece = false` in `onDrop`, `onSnapEnd`, and on `touchend` / `touchcancel` / `mouseup` on `window`. (Note: on illegal/off-board drops, `onDrop` returns `'snapback'` and `onSnapEnd` is not called by `chessboard.js`, so clearing in `onDrop` as well as `touchend`/`mouseup` is essential; `onSnapbackEnd` can also be hooked if needed.)
   - Register a native `touchmove` listener on `#myBoard` (or `document` / `window` with `{ passive: false }`):
     ```ts
     boardEl.addEventListener('touchmove', (e: TouchEvent) => {
       if (isDraggingPiece && e.cancelable) {
         e.preventDefault();
       }
     }, { passive: false });
     ```
   - **Why this does not create a competing drag implementation:** It does not move pieces, compute squares, or call `board.position`—it solely calls `e.preventDefault()` synchronously on a non-passive listener during an active `chessboard.js` drag, complementing `touch-action: none` (particularly for iOS Safari / WebKit where `touch-action` alone can sometimes permit rubber-band scrolling) and overcoming `chessboard.js`'s passive, throttled `window` listener.

3. **Handle `touchcancel` in [src/client/game.ts](src/client/game.ts) to prevent stuck board state:**
   - Because `l` (`isDragging`) is a private closure variable inside `chessboard.js`, merely calling `board.position(game.fen(), false)` would leave `l === true` and `a` visible if `touchcancel` fires.
   - Attaching a `touchcancel` listener in `game.ts` when `isDraggingPiece` is `true` that clears `isDraggingPiece = false` and triggers `$(window).trigger($.Event('mouseup', { pageX: -99999, pageY: -99999 }))` routes cleanly through `chessboard.js`'s own `L` → `N('offboard')` snapback cleanup, resetting `l = false`, clearing square highlights, hiding `a`, and restoring the origin piece via `T()`.

4. **Desktop visibility fix (`body > .piece-417db { z-index: 100; }`)** also makes the dragged piece visible on mobile.

---

## 8. Files That Will Need Modification in Part 2

1. **[front/public/css/app.css](front/public/css/app.css)** — add `z-index: 100; pointer-events: none;` on `body > .piece-417db`, and scoped `touch-action: none;` on `#myBoard .board-b72b1`.
2. **[src/client/game.ts](src/client/game.ts)** — add `isDraggingPiece` tracking, non-passive `{ passive: false }` `touchmove` `preventDefault()` guard, and `touchcancel` recovery.
3. **[front/public/js/app/game.js](front/public/js/app/game.js)** — regenerated automatically by running `npm run build:client` (or `npm run build`).

*(No changes required to `chessboard-1.0.0.min.js`, `chessboard-1.0.0.min.css`, `jquery-3.7.0.min.js`, `package.json`, `front/views/*.html`, or any server/rules files.)*

---

## 9. Possible Risks and Side Effects

1. **Scrolling from inside the board on narrow mobile screens:** With `touch-action: none` on `#myBoard .board-b72b1`, swiping starting directly inside the 8×8 board (even on an empty square or opponent's piece) will not scroll the page. Users scroll normally via the header, player strips above/below the board, sidebar below the board, and outer padding. (If testing reveals this feels restrictive on small phones, `touch-action: none` can be narrowed to `#myBoard .piece-417db` instead, relying on the `{ passive: false }` `touchmove` handler during active drags.)
2. **Stale `isDraggingPiece` flag edge case:** If `isDraggingPiece` were ever left `true` after a drag ends, `touchmove` inside `#myBoard` would keep calling `preventDefault()` (harmless if `#myBoard .board-b72b1` already has `touch-action: none`, critical if narrowed to `.piece-417db`). Clearing `isDraggingPiece` in `onDrop`, `onSnapEnd`, `onSnapbackEnd`, `touchend`, `touchcancel`, and `mouseup` prevents it from getting stuck.
3. **Synthetic `mouseup` on `touchcancel`:** Triggering `mouseup` with off-board coordinates (`-99999, -99999`) invokes `chessboard.js`'s `L()` → `N('offboard')` → `onDrop(source, 'offboard')` → `game.move(...)` (returns `null` → `'snapback'`). Must verify during Part 2 that `onDrop` does not emit anything or play audio on `'offboard'` (confirmed in `game.ts:270-274`: `game.move({ from, to: 'offboard', promotion: 'q' })` returns `null` immediately at line 274 before `soundFX` or `socket.emit`).
4. **DevTools touch emulation reload requirement:** `chessboard.js` checks `"ontouchstart" in document.documentElement` once at initialization. When testing mobile in desktop DevTools, the page must be **reloaded after enabling device/touch emulation** for touch handlers to bind.
5. **Hybrid/touch-screen laptops without `ontouchstart`:** On desktop browsers where `"ontouchstart" in document.documentElement` is `false` (or mouse-only), `chessboard.js` only binds mouse events; this is an upstream limitation of `chessboard.js` v1.0.0.
6. **Multi-touch / scroll-offset caching:** `chessboard.js` caches square `.offset()` positions (`w`) once at `mousedown`/`touchstart`. Preventing page scroll during an active drag keeps those cached offsets accurate for drop target detection.

---

## 10. Testing Checklist for Part 2

### Desktop Verification
- [ ] Drag white and black pieces (pawns, knights, kings, etc.) across light squares, dark squares, occupied squares, and board borders — piece remains visible on top of all squares throughout drag.
- [ ] Drag a piece outside the board over `.player-strip`, `.game-sidebar`, `.nav-header`, and empty background — piece stays visible above UI cards and below `#gameOverModal` / `.toast-container`.
- [ ] Drop on a legal square — piece lands cleanly, sound plays, last-move highlight updates, Socket.IO move syncs to opponent.
- [ ] Drop on an illegal square or off-board — piece visibly animates snapping back to origin square.
- [ ] Observe opponent's incoming move (`newMove`) — piece animates visibly over the board.
- [ ] Test both White and Black perspectives (`board.flip()` on load and `#flipBoardBtn`).

### Mobile Verification (Real Android Chrome & iOS Safari + DevTools Touch Emulation with Reload)
- [ ] Touch and hold a valid piece on your turn and drag across ranks/files — piece moves smoothly under finger, remains visible over the board, and **page does not scroll**.
- [ ] Release on a legal square, an illegal square, and outside the board — legal move completes; illegal/off-board drops snap back cleanly.
- [ ] Touch an opponent's piece, touch out of turn, or touch before game starts — piece cannot be dragged and board state stays intact.
- [ ] Scroll vertically via `.nav-header`, `.player-strip`, `.game-sidebar`, `.moves-list` (internal scroll), `.app-footer`, and lobby (`/`) — normal scrolling works without interference.
- [ ] Interrupt an active touch drag (`touchcancel`, e.g., notification shade / multi-finger gesture / browser interruption) — origin piece is restored visibly, highlights clear, and subsequent drags still work.

### Build & Regression Verification
- [ ] Run `npm run build:client` / `npm run build` and `npm run typecheck`.
- [ ] Run `npm test` to confirm no regressions.

---

## 11. Scope Confirmation

- **No source files (`src/**`), CSS (`front/public/css/**`), HTML views (`front/views/**`), or client/vendor JS (`front/public/js/**`) were modified.**
- **No dependencies were installed, removed, or updated** (`package.json` and `package-lock.json` untouched).
- **No chess rules, turn management, multiplayer, or backend logic was modified.**
- **No work from Phase 1 Part 2 or any other phase was started.**
- Only this investigation report (`PHASE_1_PART_1_DRAG_DROP_INVESTIGATION.md`) was created as requested.
