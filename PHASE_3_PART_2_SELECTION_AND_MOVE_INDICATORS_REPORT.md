# Phase 3 — Part 2: Piece Selection & Legal Move Indicators Report

**Project:** DolpBrain Chess  
**Branch:** `feature/ui-ux-improvement`  
**Scope:** Piece selection (desktop click & mobile touch tap), legal destination indicators (`.selected-square`, `.legal-move-dest`), and live Dots / Green Tiles style toggle. Click-to-move, capture-specific colors, king-in-check highlighting, chess rules, and backend remain untouched.

---

## 1. Files Modified

1. **[front/views/game.html](front/views/game.html#L134-L140)** — added compact `#guidanceToggleRow` (`Dots` / `Green Tiles` buttons) inside the existing Match Action Controls `.sidebar-card`.
2. **[front/public/css/app.css](front/public/css/app.css#L977-L1006)** (and [lines 1190–1239](front/public/css/app.css#L1190-L1239)) — added `.selected-square`, `#myBoard.guidance-dots .square-55d63.legal-move-dest::after`, `#myBoard.guidance-tiles` light/dark green tile overrides, and `.guidance-toggle-*` styles.
3. **[src/client/game.ts](src/client/game.ts#L16-L31)** (also [lines 285–372](src/client/game.ts#L285-L372), [lines 549–777](src/client/game.ts#L549-L777), and [lines 812–875](src/client/game.ts#L812-L875)) — implemented selection state, legal move calculation, tap/drag discrimination, guidance style persistence (`dolpbrain.guidance` in `localStorage`), and indicator clearing/re-rendering.
4. **[front/public/js/app/game.js](front/public/js/app/game.js)** — synchronized with `src/client/game.ts` because `npm run build:client` could not execute in this shell environment.
5. **Created:** This report (`PHASE_3_PART_2_SELECTION_AND_MOVE_INDICATORS_REPORT.md`).

---

## 2. Selection Implementation

- **Eligibility check (`canInteractWithPiece`):** Verifies `!game.game_over() && gameHasStarted && !gameOver`, confirms `game.get(square)` exists, and verifies both `piece.color === myColor` and `game.turn() === myColor` (`playerColor === 'black' ? 'b' : 'w'`). Opponent pieces, empty squares, out-of-turn pieces, and pre-start/post-game boards cannot be selected.
- **Tap & click handling (`handleSquareTap`):**
  - Selecting a friendly piece sets `selectedSquare = square`, computes `legalTargetSquares`, and calls `renderSelectionAndLegalMoves()`.
  - Tapping the same `selectedSquare` again calls `clearSelection()` (deselect).
  - Tapping another friendly piece switches `selectedSquare` to the new piece and updates destinations.
  - Tapping an empty square, opponent piece, or outside `#myBoard` (excluding `#guidanceToggleRow` and `#flipBoardBtn`) clears selection without executing any move (click-to-move is reserved for Part 3).
- **Clearing & refreshing lifecycle:** Selection and indicators clear on `onDrop` (when `source !== target` or on off-board/cancelled drops), `socket.on('newMove')`, `socket.on('moveRejected')`, `socket.on('gameOver')`, `socket.on('gameOverDisconnect')`, and `onTouchCancel`.

---

## 3. Legal-Move Calculation

- `getLegalTargetsForSquare(square)` calls `game.moves({ square, verbose: true })` from vendored `chess.js` v0.10.3 ([game.ts:294-305](src/client/game.ts#L294-L305)).
- Uses a `Set<string>` on `move.to` to deduplicate destination squares (important for promotion moves where `verbose: true` returns 4 entries per target square for `q`, `r`, `b`, `n`).
- Applies semantic classes `.selected-square` and `.legal-move-dest` via `renderSelectionAndLegalMoves()` without modifying `last-move-source` / `last-move-target`.

---

## 4. Dots and Green Tiles Styling

- **Board mode class (`#myBoard.guidance-dots` / `#myBoard.guidance-tiles`):** Controlled by `applyGuidanceStyle(style)` ([game.ts:549-558](src/client/game.ts#L549-L558)), defaulting to `'dots'` and persisted client-side under `dolpbrain.guidance` via `safeGet` / `safeSet`.
- **Dots (`#myBoard.guidance-dots .square-55d63.legal-move-dest::after`):** Centered `28% × 28%` circular dot (`pointer-events: none; z-index: 2`) with `rgba(3, 105, 161, 0.34)` fill and `rgba(255, 255, 255, 0.45)` outer ring, legible on both white and sky-blue squares.
- **Green Tiles (`#myBoard.guidance-tiles`):** Distinct light (`#bbf7d0`) and dark (`#4ade80`) green backgrounds with subtle inset border using specificity `(1, 3, 0)` + `!important` so they override `.white-1e1d7`, `.black-3c85d`, and `.last-move-*` cleanly.
- **Live style switching:** Clicking `#guidanceDotsBtn` or `#guidanceTilesBtn` is ignored by the outside-board deselect handler (`isGuidanceOrFlipControl`), so toggling styles updates all visible indicators immediately without clearing `selectedSquare`.

---

## 5. Mobile Touch and Desktop Drag Compatibility

- **Why mobile cannot rely on `click`:** As identified in Phase 3 Part 1, `onBoardTouchStart` calls `e.preventDefault()` when `isDraggingPiece` is `true`, suppressing synthetic `click` events on friendly piece taps.
- **Unified tap vs. drag detection (`activePress`, `TAP_MOVE_THRESHOLD_PX = 8`):**
  - `mousedown` / `touchstart` records `{ square, startX, startY, moved: false, isTouch, touchId }` via `closest('.square-55d63')`.
  - `mousemove` / `touchmove` marks `moved = true` if pointer/finger travel exceeds `8px`.
  - `mouseup` / `touchend` resolves the release square using `document.elementFromPoint(...)` (critical on touch because `touchend.target` remains the `touchstart` element, and safe because `body > .piece-417db` has `pointer-events: none`).
  - If `!moved` and `releaseSquare === press.square`, `handleSquareTap(press.square)` runs; if `moved` is `true`, `clearSelection()` runs so dragging never accidentally selects a piece.
  - When `source === target` in `onDrop`, `onDrop` does not clear `selectedSquare`, allowing `handleSquareTap` to toggle an already-selected piece off cleanly on release.
  - `lastTouchTimestamp` (`600ms` guard) prevents delayed synthetic mouse events after `touchend` on empty/opponent squares from double-firing.
  - All added `document` and `window` listeners are removed in `cleanupTouchListeners()` on `pagehide`.

---

## 6. Resize and Flip Behaviour

- `performBoardResize()` ([game.ts:730-750](src/client/game.ts#L730-L750)) and `$('#flipBoardBtn').on('click', ...)` ([game.ts:851-858](src/client/game.ts#L851-L858)) both call `renderSelectionAndLegalMoves()` right after `highlightLastMove(lastMove)` whenever `chessboard.js` `q()` rebuilds the 64 `.square-55d63` DOM elements.
- `#flipBoardBtn` is excluded in `isGuidanceOrFlipControl()` so flipping the board preserves and re-renders active selection and move indicators at their flipped coordinates.

---

## 7. Build and Typecheck Results

Attempted via `run_command`:
- **`npm run build:client`** — **Failed to execute (Environment Issue):**
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- **`npm run typecheck`** — **Failed to execute (Environment Issue):**
  Same `powershell: executable file not found in %PATH%` error.

Because `npm run build:client` could not run here, [front/public/js/app/game.js](front/public/js/app/game.js) was manually synchronized with [src/client/game.ts](src/client/game.ts). Please run `npm run build:client` and `npm run typecheck` locally to verify compilation.

---

## 8. Remaining Limitations & Manual Tests

### Manual Verification Required
1. **Desktop mouse selection & drag coexistence:**
   - Click a friendly piece → selected ring + Dots appear; click again → clears; click another friendly piece → switches; click empty/opponent/outside board → clears without moving.
   - Drag a piece > `8px` and drop legally, illegally, or back on origin square → piece is **not** left selected.
2. **Mobile touch selection & drag coexistence:**
   - Tap a friendly piece → selects immediately without opening image callout; tap again → deselects; tap another friendly piece → switches; tap empty/opponent/outside board → clears.
   - Touch and drag across board → drags smoothly with zero unwanted scroll and does not leave selection active.
   - Trigger `touchcancel` mid-drag → clears selection, restores origin piece, and next tap/drag works.
3. **Style toggle (`Dots` ↔ `Green Tiles`):**
   - Defaults to `Dots`; switching to `Green Tiles` while a piece is selected immediately converts visible dots to green tiles without losing selection.
4. **Resize, flip & game state:**
   - Flip board (`#flipBoardBtn`) and resize browser window while a piece is selected → selection, legal indicators, and last-move highlights remain aligned.
   - Verify opponent turn, before game start, `newMove`, `moveRejected`, and `gameOver` all block/clear selection properly.

### Known Scope Limitations (Intentional for Part 2)
- Clicking a highlighted legal destination square currently **clears selection** rather than moving the piece (click-to-move will be added in Part 3).
- Capture destinations currently use the same `.legal-move-dest` styling as normal moves, and checked kings do not yet have a red highlight (both belong to Part 3).
