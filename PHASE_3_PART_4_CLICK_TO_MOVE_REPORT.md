# Phase 3 — Part 4: Click-to-Move Implementation Report

**Branch:** `feature/ui-ux-improvement`  
**Status:** Implemented (awaiting review; no commits made)

---

## 1. Files Modified

- [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts#L386-L472)
- [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js#L336-L413) (manually synchronized with `src/client/game.ts`)

---

## 2. Shared Move Helper (`tryPlayerMove`)

Refactored move validation and submission into a shared helper `tryPlayerMove(source, target, syncBoard = true)` used by both click-to-move (`handleSquareTap`) and drag-and-drop (`onDrop`):

- Validates `source`, `target`, `source !== target`, and `canInteractWithPiece(source)` (enforcing `!game.game_over() && gameHasStarted && !gameOver`, piece ownership matching `playerColor`, and active turn matching `game.turn()`).
- Validates and applies the move using `game.move({ from: source, to: target, promotion: 'q' })`, returning `false` on illegal moves.
- Detects captures via `hadTargetPiece || Boolean(moveResult.captured)` (preserving capture sound playback for normal and *en passant* captures).
- Clears piece selection and guidance highlights via `clearSelection()`.
- Plays `soundFX.playCapture()` / `soundFX.playMove()` and `soundFX.playCheck()` when `game.in_check()` is true.
- Emits `socket.emit('move', theMove)` with `{ from: source, to: target, promotion: 'q' }`.
- Updates last-move indicator via `highlightLastMove(theMove)` and refreshes UI status and `.king-in-check` via `updateStatus()`.
- Synchronizes visual board state via `board.position(game.fen())` when `syncBoard` is `true` (click-to-move), while `onDrop` passes `syncBoard = false` because `chessboard.js` performs its native drop snap followed by `onSnapEnd()` calling `board.position(game.fen())` and `renderCheckHighlight()`.

---

## 3. Click-to-Move Interaction Handling

Updated `handleSquareTap(square)` to support all click/tap states alongside existing guidance and check indicators:

- **Selecting a friendly piece:** When no piece is selected and `canInteractWithPiece(square)` is `true`, selects `square` (`selectSquare(square)`), displaying `.selected-square`, `.legal-move-dest`, and `.legal-capture` (plus existing `.king-in-check` priority).
- **Clicking a legal destination or capture:** When `selectedSquare` is set and the clicked square is empty or holds an opponent piece, calls `tryPlayerMove(selectedSquare, square)`. Legal moves and legal captures (including castling, *en passant*, and promotion) submit through the shared helper, clear selection, and sync the board.
- **Clicking another friendly piece:** When `selectedSquare` is set and `canInteractWithPiece(square)` is `true` on a different square, switches selection cleanly (`selectSquare(square)`) and refreshes destinations.
- **Clicking the selected piece again:** Deselects (`clearSelection()`) and clears legal-move/capture indicators.
- **Clicking an illegal destination:** `tryPlayerMove` returns `false`; no move is submitted or emitted, and `clearSelection()` clears the active selection consistently with `onDrop` snapback behaviour.
- **Clicking outside the board:** Preserved existing `onDocumentMouseDown` and `onDocumentTouchStart` handling, which resets `activePress` and calls `clearSelection()` when clicking outside `#myBoard` (excluding `#guidanceToggleRow` and `#flipBoardBtn`) without cancelling normal clicks or page scrolling.

---

## 4. Touch and Drag Compatibility

- Reuses the existing custom pointer/touch tracking (`activePress`, `TAP_MOVE_THRESHOLD_PX = 8`, `onDocumentMouseDown`, `onWindowMouseMove`, `onWindowMouseUp`, `onDocumentTouchStart`, `onWindowTouchMove`, `onWindowTouchEnd`, `onTouchCancel`).
- **Tap vs. drag threshold:** Movement within `8px` ending on the initial square triggers `handleSquareTap(press.square)`; movement exceeding `TAP_MOVE_THRESHOLD_PX` marks `press.moved = true` so drag-and-drop handles the interaction via `onDrop` without firing tap actions.
- **Duplicate-event suppression:** Touch timestamps (`lastTouchTimestamp`) continue suppressing synthetic mouse events within `600ms` of `touchstart`/`touchend`.
- **Drag-and-drop & board state sync:** Dragging still runs through `onDragStart` -> `onDrop` -> `tryPlayerMove(source, target, false)` -> `onSnapEnd()`. Tapping the currently selected piece returns `'snapback'` from `onDrop` when `source === target` (leaving selection intact for `handleSquareTap` to toggle cleanly).
- **Scrolling & touch cancellation:** `onBoardTouchStart` / `onBoardTouchMove` only prevent default when `isDraggingPiece` is true; scrolling outside the board remains unblocked, and `onTouchCancel` clears `activePress`, selection, and drag state safely.
- **Flip & resize resilience:** `getSquareFromTarget` (`.closest('.square-55d63').getAttribute('data-square')`) and `getSquareFromPoint(clientX, clientY)` resolve live DOM `data-square` coordinates across board flips (`#flipBoardBtn` / Black orientation) and `performBoardResize()`.

---

## 5. Promotion Behaviour

- Preserves the existing automatic Queen promotion (`promotion: 'q'`) identically across both drag-and-drop and click-to-move (`theMove = { from: source, to: target, promotion: 'q' }`).
- No promotion dialog was introduced.

---

## 6. Multiplayer Safety

- `canInteractWithPiece(source)` enforces `playerColor`, `game.turn()`, `gameHasStarted`, `!gameOver`, and `!game.game_over()` before both piece selection and `tryPlayerMove` submission.
- Opponent pieces cannot be selected or moved via click-to-move.
- Backend logic and Socket.IO event names/payloads (`'move'`, `'newMove'`, `'moveRejected'`, `'startGame'`, `'gameOver'`, `'gameOverDisconnect'`) are unchanged, and existing server rejection (`moveRejected`) and opponent move (`newMove`) handlers continue clearing active selection and resynchronizing board state.

---

## 7. Build and Typecheck Results

Attempted in `c:\Users\ASUS\OneDrive\Desktop\Why-Not\Interns\Dolpstack\Chess\DolpStack-AgentChess`:

- `npm run build:client`: failed to execute in this shell environment with:
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- `npm run typecheck`: failed to execute in this shell environment with the same `powershell` executable lookup error.

Because `npm run build:client` could not execute in this environment, [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) was manually synchronized with [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts).

---

## 8. Manual Testing Requirements

Before committing, run locally in a working shell and test interactively across desktop and mobile:

1. Run `npm run typecheck` and `npm run build:client` (confirm generated JS matches).
2. **Click-to-move flows (Dots & Green Tiles):**
   - Select friendly piece -> click legal empty destination -> verify move, sound, last-move highlight, status, and opponent sync.
   - Select friendly piece -> click legal capture square (standard & *en passant*) -> verify capture sound, board removal of captured piece, and check highlight update.
   - Select friendly piece -> click another friendly piece -> verify selection switches and destinations refresh.
   - Select friendly piece -> click same piece again -> verify deselection.
   - Select friendly piece -> click illegal empty square or non-capturable opponent piece -> verify no move emitted and selection clears.
   - Click outside `#myBoard` -> verify selection clears without breaking UI buttons or mobile scroll.
   - Test Queen promotion and castling (`e1->g1`, `e8->c8`) via click-to-move.
3. **Interoperability & mobile checks:**
   - Mix click selection with drag-and-drop (drag a selected piece; drag an unselected piece after clicking elsewhere).
   - Flip board (`#flipBoardBtn`) and resize window mid-selection and during click-to-move.
   - Verify on touch devices: single tap selects/moves once (no duplicate move), dragging > `8px` drags without firing tap logic, scrolling outside the board works normally, and touch cancel resets state.

---

## 9. Remaining Limitations

- Automated compilation (`npm run build:client`), TypeScript checking (`npm run typecheck`), and live browser/touch execution were not run in this session because `run_command` could not locate `powershell` in `%PATH%`.
- Promotion remains fixed to Queen (`promotion: 'q'`) per current application design until a future promotion UI part is requested.
