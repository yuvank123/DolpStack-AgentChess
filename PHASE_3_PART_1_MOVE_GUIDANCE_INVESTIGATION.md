# Phase 3 — Part 1: Move Guidance & Click-to-Move Investigation

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Task Mode:** Read-Only Investigation (no existing source, CSS, JS, library, or dependency files modified)

---

## 1. Existing Architecture and Relevant Files

- **[src/client/game.ts](src/client/game.ts)** (and compiled [front/public/js/app/game.js](front/public/js/app/game.js)) — owns the `Chess()` instance (`chess.js`), the `Chessboard('myBoard', ...)` UI instance (`chessboard.js`), drag/touch lifecycle (`onDragStart`, `onDrop`, `onSnapEnd`, `onSnapbackEnd`, `onBoardTouchStart`, `onBoardTouchMove`, `onTouchCancel`), `highlightLastMove()`, `updateStatus()`, resize/flip handlers, and Socket.IO event listeners.
- **[front/public/js/chess-0.10.3.min.js](front/public/js/chess-0.10.3.min.js)** — vendored client `chess.js` v0.10.3 rules engine (no second rules engine needed).
- **[front/public/js/chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js)** & **[front/public/css/chessboard-1.0.0.min.css](front/public/css/chessboard-1.0.0.min.css)** — vendored `chessboard.js` v1.0.0 board renderer and mouse/touch drag controller.
- **[front/public/css/app.css](front/public/css/app.css)** — defines board colors (`.white-1e1d7`, `.black-3c85d`), drag highlights (`.highlight1-32417`, `.highlight2-9c5d2`), and last-move highlights (`.last-move-source`, `.last-move-target`) at [lines 923–981](front/public/css/app.css#L923-L981).
- **[front/views/game.html](front/views/game.html)** — mounts `#myBoard`, `#flipBoardBtn`, and status/move-history UI.

---

## 2. Existing Move Lifecycle

A player move currently flows through these exact functions in [src/client/game.ts](src/client/game.ts) and [chessboard-1.0.0.min.js](front/public/js/chessboard-1.0.0.min.js):

1. **Selecting / Starting a drag:**
   - Mouse `mousedown` (`D()`) or touch `touchstart` (`R()`) on `.square-55d63` invokes `chessboard.js` `I(source, piece, pageX, pageY)`.
   - `I()` calls `onDragStart(_source, piece)` ([game.ts:266-273](src/client/game.ts#L266-L273)).
   - `onDragStart` returns `false` if `game.game_over() || !gameHasStarted || gameOver`, if `piece` doesn't match `playerColor`, or if `piece` doesn't match `game.turn()`. Otherwise it sets `isDraggingPiece = true`.
   - `chessboard.js` hides the source square's static `<img>`, adds `.highlight1-32417`, and moves `body > .piece-417db` under the pointer.
   - *(Note: No click-to-select handler currently exists.)*
2. **Validating a move:**
   - On `mouseup` (`L()`) or `touchend` (`U()`), `chessboard.js` calls `N(target)` → `onDrop(source, target)` ([game.ts:275-297](src/client/game.ts#L275-L297)).
   - `onDrop` resets `isDraggingPiece = false`, immediately returns `'snapback'` if `isCancellingTouch || target === 'offboard'`, builds `theMove = { from: source, to: target, promotion: 'q' }`, and calls `game.move(theMove)` (`chess.js` v0.10.3).
   - If `moveResult === null`, `onDrop` returns `'snapback'` and `chessboard.js` animates the piece back to `source`.
3. **Submitting a move:**
   - If legal, `onDrop` plays move/capture/check Web Audio FX and emits `socket.emit('move', theMove)` ([game.ts:294](src/client/game.ts#L294)), then calls `highlightLastMove(theMove)` and `updateStatus()`.
4. **Updating the board after a move:**
   - **Local move:** `chessboard.js` finishes `snapSpeed` (`30ms`) and calls `onSnapEnd()` ([game.ts:299-302](src/client/game.ts#L299-L302)), which runs `board.position(game.fen())` (syncing castling rook moves, en passant captures, and queen promotions).
   - **Opponent move:** `socket.on('newMove', move)` ([game.ts:560-577](src/client/game.ts#L560-L577)) applies `game.move(move)`, animates `board.position(game.fen())`, calls `highlightLastMove(move)`, plays sound FX, and calls `updateStatus()`.
   - **Server rejection:** `socket.on('moveRejected', data)` ([game.ts:579-583](src/client/game.ts#L579-L583)) loads `game.load(data.fen)`, calls `board.position(data.fen)`, and calls `updateStatus()`.

---

## 3. Legal-Move Retrieval Approach (Using Existing `chess.js` v0.10.3)

Confirmed directly in [front/public/js/chess-0.10.3.min.js](front/public/js/chess-0.10.3.min.js):

1. **Retrieving legal destinations for a selected square:**
   - Call `game.moves({ square: sourceSquare, verbose: true })`.
   - `chess.js` generates pseudo-legal moves for `square` and filters out any move leaving the side-to-move's king in check (`!X(t)`), returning an array of move objects: `{ color, from, to, flags, piece, san, captured? }`.
2. **Distinguishing normal moves vs. captures:**
   - `FLAGS` in `chess-0.10.3.min.js` defines `NORMAL: "n"`, `CAPTURE: "c"`, `BIG_PAWN: "b"`, `EP_CAPTURE: "e"`, `PROMOTION: "p"`, `KSIDE_CASTLE: "k"`, `QSIDE_CASTLE: "q"`.
   - A move is a capture if `Boolean(move.captured)` or `move.flags.indexOf('c') !== -1 || move.flags.indexOf('e') !== -1` (crucial because on *en passant* (`e`), `game.get(move.to)` is `null`, yet `move.captured` and `'e'` flag are set!).
   - **Promotion deduplication:** When a pawn reaches the 1st/8th rank, `verbose: true` returns 4 objects per target square (one each for `q`, `r`, `b`, `n`). Deduplicating by `move.to` (e.g., via a `Map<string, boolean>` mapping `to -> isCapture`) prevents duplicate indicator application.
3. **Finding the checked king's square:**
   - `game.in_check()` returns `true` when `game.turn()` (`'w'` or `'b'`) is in check.
   - `game.board()` returns an 8×8 grid (`row 0` = rank 8 down to `row 7` = rank 1; `col 0` = file `a` to `col 7` = file `h`) of `null | { type, color }`.
   - Scanning `game.board()` for `cell && cell.type === 'k' && cell.color === game.turn()` yields the exact algebraic square (`'abcdefgh'[col] + (8 - row)`).
4. **Selection & clearing:**
   - Store `selectedSquare: string | null = null` and `moveGuidanceStyle: 'dots' | 'tiles' = 'dots'` (configurable later without touching move logic).
   - Clear selection and remove guidance CSS classes whenever: the user clicks the same square again, clicks an illegal square or outside `#myBoard`, completes a move (`onDrop` / click-to-move), receives `newMove` / `moveRejected` / `gameOver` / `gameOverDisconnect`, or cancels a touch (`onTouchCancel`).

---

## 4. Highlighting Implementation Approach

### CSS Structure & Specificity Findings ([front/public/css/app.css](front/public/css/app.css#L933-L975))

- Base square colors and last-move highlights currently use **`!important`**:
  - `.white-1e1d7` / `.black-3c85d` (`background-color: ... !important;`)
  - `.last-move-source` / `.last-move-target` (`background-color: ... !important;`)
- Inside each `.square-55d63` (`position: relative;`), `chessboard.js` renders optional `.notation-322f9` (`position: absolute`) and `<img class="piece-417db">` (`width: b px; height: b px;`, `position: static`).

### Cleanest CSS Implementation (Zero DOM Node Injection inside Squares)

1. **Selected square (`.selected-square`):**
   - `#myBoard .square-55d63.selected-square` with Sky Blue inset ring + subtle tint (visually consistent with `.highlight1-32417`).
2. **Normal legal destinations — shared semantic class `.legal-move-dest`, styled by board mode class:**
   - Attach a mode class to `#myBoard` (e.g., `guidance-dots` by default, or `guidance-tiles` in the future).
   - **Dots mode (`#myBoard.guidance-dots .square-55d63.legal-move-dest::after`):**
     - `content: ''; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 28%; height: 28%; border-radius: 50%; pointer-events: none; z-index: 2;`
     - Semi-transparent slate/navy-sky fill (`rgba(15, 23, 42, 0.24)` with subtle light ring `0 0 0 1px rgba(255, 255, 255, 0.25)`) ensures clear visibility on **both** pure white (`.white-1e1d7`) and sky blue (`.black-3c85d`) tiles, as well as `.last-move-source` / `.last-move-target`.
   - **Green tile mode (`#myBoard.guidance-tiles .square-55d63.legal-move-dest`):**
     - Uses specificity `(2, 2, 0)` (`#myBoard.guidance-tiles .square-55d63.legal-move-dest`) + `!important` on `background-color` / inset `box-shadow` so it cleanly overrides `.white-1e1d7`, `.black-3c85d`, and `.last-move-*`!
3. **Capture destinations (`.legal-capture`):**
   - Because an opponent `<img class="piece-417db">` fills 100% of a capture square, a small center dot would be hidden behind or obscured by the piece.
   - Style `#myBoard .square-55d63.legal-capture` with a warm amber/coral-red background tint (`!important`) **plus** `#myBoard .square-55d63.legal-capture::after` (`content: ''; position: absolute; inset: 4px; border-radius: 50%; border: 3px solid ...; pointer-events: none; z-index: 2;`) so the capture ring remains unmistakable around the target piece in **both** dots and green-tile modes!
4. **King in check (`.king-in-check`):**
   - `#myBoard .square-55d63.king-in-check`: radial red danger glow + `#dc2626` inset border (`!important`). Using `background: radial-gradient(...)` / `box-shadow` keeps the red check indicator obvious even if the player selects their checked king (`.selected-square`).

Using CSS classes + `::after` pseudo-elements instead of appending child `<div>` dots avoids any interference with `chessboard.js`'s `T()`/`.find('.piece-417db')` DOM manipulation.

---

## 5. Click-to-Move Implementation Approach

### Critical Discovery: Mobile `touchstart` `preventDefault()` Suppresses `click`!

- In [src/client/game.ts:467-471](src/client/game.ts#L467-L471), `onBoardTouchStart` calls `e.preventDefault()` whenever `isDraggingPiece` is `true` (to prevent long-press image callouts and ghost mouse events).
- **Consequence:** When a user **taps** a friendly piece on a mobile phone, `chessboard.js` `R()` → `onDragStart()` sets `isDraggingPiece = true`, and `onBoardTouchStart` calls `e.preventDefault()` — which **prevents the browser from firing a synthetic `click` event**!
- Meanwhile, tapping an empty square or opponent piece does *not* set `isDraggingPiece = true`, so `click` *does* fire there.
- Therefore, click-to-move **cannot** rely solely on a DOM `click` listener; it will fail on mobile piece selection unless tap handling integrates with touch/pointer release!

### Clean Unified Interaction Design (Without a Second Move Pathway)

1. **Shared move helper:** Extract `tryPlayerMove(source: string, target: string): boolean` inside `src/client/game.ts` containing the existing validation, `soundFX`, `socket.emit('move', theMove)`, `highlightLastMove(theMove)`, and `updateStatus()` logic.
   - `onDrop(source, target)` delegates to `tryPlayerMove(source, target)` (returning `'snapback'` if `false`).
   - Click-to-move also calls `tryPlayerMove(selectedSquare, clickedSquare)`, and when it returns `true`, calls `board.position(game.fen())` so `chessboard.js` slides the piece smoothly through the exact same board update path.
2. **Unified tap/click detection on `#myBoard`:**
   - Record press origin (`pressOrigin = { x, y, square, time }`) on `mousedown` / `touchstart` inside `#myBoard` (reading `closest('.square-55d63')?.getAttribute('data-square')`).
   - On `mouseup` / `touchend` (with a `recentTouchTime` guard so a synthetic `mouseup`/`click` after `touchend` on empty/opponent squares never double-fires):
     - If pointer moved `<= ~8px` (a tap/click rather than a drag) and landed on the same `square`: invoke `handleSquareTap(square)`.
     - **Important interaction with `onDrop(sq, sq)`:** When tapping a friendly piece `e2`, `chessboard.js` runs `N('e2')` → `onDrop('e2', 'e2')` → `'snapback'` (`60ms` 0-pixel animation, setting `l = false`). `handleSquareTap('e2')` runs cleanly right at release without moving the piece.
     - *(Note: If the user actually dragged `e2 → e4` > 8px, `onDrop('e2', 'e4')` executes the move normally and `handleSquareTap` does not run.)*
3. **State transitions in `handleSquareTap(square)`:**
   - Guard: if `game.game_over() || !gameHasStarted || gameOver`, clear selection and return.
   - Check piece at `square` via `game.get(square)` (`{ type, color } | null`) and whether `isMyTurn` (`(playerColor === 'white' && game.turn() === 'w') || (playerColor === 'black' && game.turn() === 'b')`).
   - If `!isMyTurn`: clear selection and return (cannot select or move out of turn).
   - If `selectedSquare === null`:
     - If `square` holds a friendly piece (`piece.color === myTurnColor`), select `square` and render legal moves / captures.
   - If `selectedSquare !== null`:
     - **Clicked same square (`square === selectedSquare`):** deselect (`clearSelection()`).
     - **Clicked another friendly piece (`piece && piece.color === myTurnColor`):** switch selection to `square` and render its legal moves.
     - **Clicked a legal destination (or capture square):** call `tryPlayerMove(selectedSquare, square)`; if `true`, clear selection and call `board.position(game.fen())`.
     - **Clicked an illegal empty square or illegal opponent square:** clear selection (`clearSelection()`).
   - **Clicked outside `#myBoard` (`document` `mousedown` / `touchstart` outside `boardEl`):** clear selection (`clearSelection()`).

---

## 6. Potential Conflicts and Edge Cases

1. **Board DOM rebuilds (`board.resize()` & `board.flip()`):**
   - `chessboard.js` `q()` wipes all `.square-55d63` DOM elements on `resize` and `flip()`.
   - `performBoardResize()` and `$('#flipBoardBtn')` must re-apply not only `highlightLastMove(lastMove)`, but also `renderCheckHighlight()` and `renderMoveGuidance()` (re-highlighting `selectedSquare` + legal destinations from JS state!).
2. **`onDragStart` vs. `selectedSquare`:**
   - When a user drags piece `d2` while `e2` was selected, `onDragStart('d2', ...)` should update `selectedSquare = 'd2'` and display `d2`'s legal moves during the drag; `onDrop` then clears `selectedSquare` (if legal move succeeds, or on offboard/illegal drop).
   - **Careful with tap vs. drag on same square:** When `e2` is *already* selected and the user taps `e2` again to deselect it, `onDragStart('e2', ...)` fires on `mousedown`/`touchstart`! Tracking `wasAlreadySelectedOnPress` before `onDragStart` updates state ensures tapping an already-selected square toggles it **off** rather than re-selecting it!
3. **Touch cancellation (`onTouchCancel`):**
   - Must clear `selectedSquare` / `pressOrigin` and re-sync guidance/check state so an interrupted touch never leaves stale move dots or selection stuck.
4. **Opponent moves & server rejection:**
   - `socket.on('newMove')` and `socket.on('moveRejected')` must clear any active `selectedSquare` / move guidance and refresh `updateCheckHighlight()` (and on `gameOver` / `gameOverDisconnect`, clear selection while keeping checkmate king highlight visible if in checkmate!).
5. **Pre-existing `isCapture` detail in `onDrop`:**
   - Currently `game.ts:279` checks `const isCapture = !!game.get(target);` before `game.move(theMove)` (which misses *en passant* capture sound, whereas `moveResult.captured` detects all captures). This is worth noting if capture sound parity is desired, though not altering chess rules.
6. **Promotion (`promotion: 'q'`):**
   - Existing `onDrop` always promotes to `'q'`. Deduplicating `game.moves({ square, verbose: true })` by `to` ensures promotion squares show one clean indicator and `tryPlayerMove` promotes identically to drag-and-drop.
7. **Touch feedback vs. CSS `transition`:**
   - `::after` dot/capture indicators should have `pointer-events: none;` so they never block click/touch target resolution.

---

## 7. Recommended Implementation Breakdown

1. **Part 2A — Move Guidance & Check Highlighting (CSS + `game.ts` state):**
   - Add `.selected-square`, `.legal-move-dest` (`guidance-dots` and `guidance-tiles` modes), `.legal-capture`, and `.king-in-check` styles in [front/public/css/app.css](front/public/css/app.css).
   - Add `getCheckedKingSquare()`, `renderBoardHighlights()` (restoring last move, check highlight, selected square, and legal destinations), and `getLegalTargetsForSquare(sq)` in [src/client/game.ts](src/client/game.ts), wired into `onDragStart`, `onDrop`, `performBoardResize`, `#flipBoardBtn`, `newMove`, `moveRejected`, and `gameOver`.
2. **Part 2B — Click-to-Move Integration (`game.ts`):**
   - Extract shared `tryPlayerMove(source, target)` used by both `onDrop` and click-to-move.
   - Implement `pressOrigin` + unified mouse/touch tap detection on `#myBoard`, outside-board deselection, friendly-piece switching, same-square toggle-off, and `onTouchCancel` cleanup.
3. **Part 2C — Rebuild & Regression Testing:**
   - Run `npm run build:client` and `npm run typecheck`, then verify desktop & mobile click-to-move, drag-and-drop coexistence, dots vs. green-tile CSS modes, captures (including en passant), check/checkmate highlighting, flip, and resize.

---

## 8. Risks and Files Likely to Require Modification

### Files Likely to Require Modification in Implementation Phase
- **[src/client/game.ts](src/client/game.ts)** — move guidance state, legal-move queries via `chess.js`, check highlighting, unified `tryPlayerMove()`, tap/click selection & deselection handlers, and resize/flip re-rendering.
- **[front/public/js/app/game.js](front/public/js/app/game.js)** — regenerated via `npm run build:client`.
- **[front/public/css/app.css](front/public/css/app.css)** — CSS rules for `.selected-square`, `.guidance-dots`, `.guidance-tiles`, `.legal-capture`, and `.king-in-check` (and mobile scaling of dot/capture ring borders if needed).

*(No changes required to `chessboard-1.0.0.min.js`, `chess-0.10.3.min.js`, `front/views/*.html`, or backend/server files.)*

### Risks
1. **Double-triggering on mobile tap (`touchend` + delayed `click`):** Must cleanly deduplicate touch taps from compatibility `mouseup`/`click` events on empty and opponent squares so tapping doesn't select and immediately deselect, or fire twice.
2. **60ms `snapback` race on click-to-move:** When tapping a friendly piece `e2`, `chessboard.js` runs `a.animate(..., 60ms)` then `T()` on `e2`. Clicking a destination `e4` within 60ms works cleanly if `tryPlayerMove` calls `board.position(game.fen())`, though `a` from the 60ms snapback should finish or be stopped cleanly (`board.position` triggers `O()`, which uses a new temporary `<img>`). Testing rapid double-taps (`e2` → `e4` < 60ms) is recommended.
3. **CSS `!important` overrides:** Existing `.white-1e1d7`, `.black-3c85d`, and `.last-move-*` rules in `app.css` use `!important`; guidance tile/capture/check rules must use higher specificity (`#myBoard ...`) so highlights never get masked by square backgrounds.
4. **Confirmed vs. Assumption Note:** All APIs (`chess.js` `moves({ square, verbose: true })`, `board()`, `in_check()`, `FLAGS`), `chessboard.js` DOM lifecycle (`T()`, `q()`, `I()`, `N()`), and `onBoardTouchStart` `e.preventDefault()` behavior are **confirmed from source inspection**; rapid tap-tap timing (< 60ms) and dot/capture visual contrast on real mobile/desktop screens require **runtime verification** during implementation.
