# Phase 3 — Part 3: Capture Highlighting & King-in-Check Indicators

**Branch:** `feature/ui-ux-improvement`  
**Status:** Implemented (awaiting review; no commits made; click-to-move intentionally deferred)

---

## 1. Summary of Changes

Implemented visual capture destination indicators (`.legal-capture`) and checked-king indicators (`.king-in-check`) on top of the Phase 3 Part 2 piece-selection and legal-move guidance architecture, without implementing click-to-move or modifying chess rules, turn enforcement, backend logic, or socket events.

### Modified Files
- [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)
- [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) (manually synchronized with `src/client/game.ts`)
- [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css)

---

## 2. Capture Destination Detection

- Added `legalCaptureSquares: string[]` state alongside `legalTargetSquares: string[]` in [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts) and [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js).
- Updated `getLegalTargetsForSquare(square)` to inspect `game.moves({ square, verbose: true })` and classify each destination into `captures` vs. non-capture `moves`:
  - A move is classified as a capture when `Boolean(move.captured)` is true or `move.flags` contains `'c'` (normal capture) or `'e'` (*en passant*).
  - Ordinary quiet moves (`'n'`, `'b'`, `'k'`, `'q'`) are never classified as captures.
  - Destinations are deduplicated using `captureSet` and `moveSet` (`Set<string>`), ensuring capture promotions produce a single `.legal-capture` square and that capture squares do not also receive `.legal-move-dest`.
- `renderSelectionAndLegalMoves()` clears `selected-square`, `legal-move-dest`, and `legal-capture` across `#myBoard .square-55d63`, then applies `.selected-square`, `.legal-move-dest` (non-capture legal squares), and `.legal-capture` (capture destination squares).
- `clearSelection()` resets `selectedSquare`, `legalTargetSquares`, and `legalCaptureSquares` and re-renders.

---

## 3. Capture Highlighting Visual Design

In [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L1017-L1044):

- **Light & dark square fills (both Dots and Green Tiles styles):**
  - Light squares (`.white-1e1d7.legal-capture`): warm yellow (`#fef08a`) with an inset red edge (`inset 0 0 0 2px rgba(220, 38, 38, 0.78)`).
  - Dark squares (`.black-3c85d.legal-capture`): saturated yellow (`#fde047`) with an inset dark-red edge (`inset 0 0 0 2px rgba(185, 28, 28, 0.85)`).
- **Non-obscuring capture ring overlay (`::after`):**
  - `#myBoard.guidance-dots .square-55d63.legal-capture::after` and `#myBoard.guidance-tiles .square-55d63.legal-capture::after` render an `84% × 84%` transparent-center circular ring (`border: 3px solid rgba(220, 38, 38, 0.88)`, `pointer-events: none`, `z-index: 2`).
  - Keeping the center transparent leaves target pieces unobstructed on desktop and mobile while also clearly highlighting empty *en passant* destination squares and replacing the small center dot from `.legal-move-dest::after` in Dots mode.
  - Yellow + red remains visually distinct from both sky-blue selection (`rgba(186, 230, 253, 0.85)` / `var(--sky-600)`) and green legal tiles (`#bbf7d0` / `#4ade80`).

---

## 4. King-in-Check Detection & Highlighting

- Added `getCheckedKingSquare()` and `renderCheckHighlight()` using existing `chess.js` state (`gameOver`, `game.game_over()`, `game.in_check()`, `game.in_checkmate()`, `game.turn()`, and `game.board()`):
  - Returns `null` when `gameOver || game.game_over() || !game.in_check() || game.in_checkmate()`.
  - Because `chess.js` v0.10.3 returns `game.in_check() === true` during checkmate, guarding `!game.in_checkmate()` and `!game.game_over()` ensures checkmate and finished games are not treated or highlighted as ordinary check states.
  - Otherwise inspects `game.turn()` (`'w'` or `'b'`) and scans the 8×8 array returned by `game.board()` (rank index `0..7` mapped to ranks `8..1`, file index `0..7` mapped to files `'a'..'h'`) to locate the square of the checked king.
- `renderCheckHighlight()` removes `.king-in-check` from all `.square-55d63` elements and adds `.king-in-check` only to the active checked king square (`#myBoard .square-<sq>`), regardless of whether any piece is currently selected.
- Styled `.king-in-check` in [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L1046-L1059) with a radial crimson/red gradient (lighter `#fecaca` core transitioning to `#ef4444` and `#b91c1c`) plus an inset `#b91c1c` border so the checked king sprite remains legible while standing out clearly.

---

## 5. Visual Priority Order & CSS Specificity

Styles in [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L969-L1059) follow the required visual priority order (highest to lowest):

1. **`.king-in-check` (highest):** Placed last in the highlight section with matching `(1, 4, 0)` specificity selectors for light/dark squares across `#myBoard.guidance-dots` and `#myBoard.guidance-tiles` (plus `#myBoard .square-55d63.king-in-check`), overriding `.selected-square`, `.legal-capture`, `.legal-move-dest`, and last-move highlights.
2. **`.legal-capture`:** Placed after `.selected-square` and `.legal-move-dest` in both `#myBoard.guidance-dots` and `#myBoard.guidance-tiles`, overriding normal `.legal-move-dest` dots/tiles.
3. **`.selected-square`:** Placed after `.legal-move-dest`.
4. **`.legal-move-dest`:** Dots (`#myBoard.guidance-dots`) and Green Tiles (`#myBoard.guidance-tiles`).
5. **`.last-move-source` / `.last-move-target` (lowest).**

---

## 6. Refresh Lifecycle Coverage

Check and selection/capture indicators refresh across all required events:

- **Piece selected / selection changed:** `selectSquare()` calls `renderSelectionAndLegalMoves()`.
- **Player makes a move:** `onDrop()` calls `clearSelection()` and `updateStatus()` (which ends with `renderCheckHighlight()`); `onSnapEnd()` also calls `renderCheckHighlight()` after `board.position(game.fen())`.
- **Opponent makes a move:** `socket.on('newMove')` calls `clearSelection()`, updates `game` and `board.position()`, and calls `updateStatus()` (refreshing check highlight).
- **Move rejected:** `socket.on('moveRejected')` calls `clearSelection()`, reloads `data.fen`, and calls `updateStatus()`.
- **Board flipped:** Both initial black orientation (`if (playerColor === 'black') { board.flip(); } updateStatus();`) and `$('#flipBoardBtn')` click handler call `renderSelectionAndLegalMoves()` and `renderCheckHighlight()`.
- **Board resized:** `performBoardResize()` calls `renderSelectionAndLegalMoves()` and `renderCheckHighlight()` after `board.resize()`.
- **Game ends:** `socket.on('gameOver')` and `socket.on('gameOverDisconnect')` set `gameOver = true`, call `clearSelection()`, and call `updateStatus()` (which clears `.king-in-check` via `getCheckedKingSquare()` returning `null`).

---

## 7. Build & Verification Status

Attempted command verification in `c:\Users\ASUS\OneDrive\Desktop\Why-Not\Interns\Dolpstack\Chess\DolpStack-AgentChess`:

- `npm run build:client`: failed to execute in this shell environment with:
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- `npm run typecheck`: failed to execute in this shell environment with the same `powershell` executable lookup error.

Because `npm run build:client` could not run here, [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) was manually synchronized to match [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts). Live browser rendering, interactive drag/selection flows, and TypeScript compilation have not been executed in this session and should be verified locally before committing.

---

## 8. Out of Scope / Deferred

- **Click-to-move** (Phase 3 — Part 4) was intentionally not implemented.
- Chess rules, move validation, turn management, backend logic, socket events, and guidance style toggle mechanics were left unchanged.
