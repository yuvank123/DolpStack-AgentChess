# Phase 5 – Part 7 Correction 2 Report: Prevent Rejoining Finished Matches

## 1. Root Cause

Tracing [src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts), [src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts), [src/routes/routes.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/routes/routes.ts), and [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts) revealed why Player A could return to a finished match via Chrome Back and make another move:

1. **History entry kept behind `/` and BFCache / `back_forward` restoration ([src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)):**
   - `handleIntentionalLeave()` previously navigated using `window.location.assign('/')`, leaving `/white?code=...` directly behind `/` in Chrome's history stack so Chrome Back returned straight to the old game URL.
   - There was no `popstate` history sentinel to convert browser Back during an active match into an intentional `leaveGame`, nor a `pageshow` (`event.persisted`) / `back_forward` navigation check to lock cached/stale game pages.
2. **Cleared `sessionStorage` bypassed `expectedGameId` check and allowed room recreation on the server ([src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts)):**
   - Because leaving cleared `dolpbrain.session`, reloading `/white?code=...` on Back/reopen emitted `joinGame` with `gameId: undefined`.
   - `GameSlotManager.join()` only checked `roomExpired` when `expectedGameId` was provided, and `if (existingSlot && !existingSlot.ended)` skipped `existingSlot.ended === true` without blocking recreation—falling through to `createWaiting(code, ...)` and overwriting `this.slots.set(code, newSlot)` with a fresh game under the same room code!
3. **Missing FEN/reason on post-game `applyMove` rejection ([src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts), [src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts)):**
   - When `slot.ended` was `true`, `applyMove()` returned `{ ok: false, reason: 'gameOver' }` without `fen`, so `io.ts` did not emit `'moveRejected'` to snap the client board back.

---

## 2. Backend Changes

- **[src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts):**
  - Added `endedGameIds: Set<string>` (bounded to `MAX_ENDED_GAME_IDS = 2000`) alongside `recentlyEnded` (`MAX_RECENT_ENDED = 500`) inside `recordRecentlyEnded()`.
  - Updated `join()` to enforce three server-side finished-match barriers in order:
    1. If `expectedGameId` is present and matches `endedGameIds`, a missing slot, an ended slot, or a mismatched `gameId`, reject with `{ ok: false, error: 'roomExpired' }`.
    2. If `existingSlot` exists with `existingSlot.ended === true`, reject participants (`white.token` or `black?.token`) with `'roomExpired'` and non-participants with `'codeInUse'` / `'invalidCode'` rather than overwriting the ended slot while the winner is still on the page.
    3. If `!existingSlot` and `recentlyEnded.get(code)` matches `whiteToken === data.token || blackToken === data.token`, reject with `{ ok: false, error: 'roomExpired' }` even when `gameId` is omitted (e.g., reopening old URL or sending raw `{ code, token }`).
  - Updated `applyMove()` so `if (slot.ended)` includes `fen: slot.chess.fen()` (`reason: 'gameOver'`), and `if (!slot.black)` includes `fen: slot.chess.fen()`.
- **[src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts):**
  - Updated `socket.on('move', ...)` error handling to emit `moveRejected` with `{ fen: out.fen, reason: out.reason }` whenever `out.fen` is present or `out.reason` is `'gameOver'` / `'noGame'`.
- **[src/routes/routes.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/routes/routes.ts):**
  - Preserved `canAccessWhite` / `canAccessBlack` checks; active owners can reload, while finished participants visiting `/white` or `/black` fall into `game.html` where `joinGame` strictly rejects with `'roomExpired'` and renders `#roomErrorModal`.

---

## 3. Browser Navigation Handling

- **[src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts) & [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js):**
  - **Leave redirects with `replace`:** `performIntentionalLeave()` uses `window.location.replace('/')` (also wired on `#roomErrorLobbyBtn`) instead of `assign('/')`, avoiding leaving the finished match right behind `/` in session history.
  - **Back button guard (`popstate`):** `installBackNavigationGuard()` calls `history.replaceState({ dolpbrainGameGuard: 'exit' }, ...)` + `history.pushState({ dolpbrainGameGuard: 'active' }, ...)` once per match (skipped on reload when `history.state.dolpbrainGameGuard === 'active'`, so `F5` refreshes never push duplicate entries or trigger `popstate`). Pressing Chrome Back pops to `'exit'`, triggering `popstate` -> `performIntentionalLeave()` (`leaveGame` sent to server + `location.replace('/')`).
  - **BFCache & Back/Forward load protection:**
    - `isBackForwardNavigation()` checks `PerformanceNavigationTiming.type === 'back_forward'` (with `performance.navigation.type === 2` fallback). If entered via history without an active saved session, `blockedHistoryRestore = true` locks the board and opens `#roomErrorModal('roomExpired')` without sending `joinGame`.
    - `window.addEventListener('pageshow', ...)` inspects `event.persisted`: if restored from Chrome BFCache after leaving, after `gameOver`, or without a saved session, it sets `blockedHistoryRestore = true` and opens `#roomErrorModal('roomExpired')`; otherwise it re-verifies with `sendJoinOrReconnect()`.
  - `pagehide` / `beforeunload` are **not** treated as `leaveGame`, keeping active-match refreshes seamless within the 15s grace window.

---

## 4. Session Cleanup & Invalidation

- `clearSavedGameSession()` (`sessionStorage.removeItem('dolpbrain.session')`) runs on:
  - Intentional leave (`Lobby`, `Play Another Match`, or Chrome Back via `popstate`).
  - Match completion (`socket.on('gameOver')` and `socket.on('gameOverDisconnect')`).
  - Fatal/expired room rejection (`showRoomErrorModal`) and post-game `moveRejected` (`reason === 'gameOver' | 'noGame'`).
  - Starting/joining a fresh game from the homepage (`home.ts` / `home.js`).
- Valid `dolpbrain.session` (`{ code, color, gameId }`) is preserved across `F5` refreshes during active matches and verified server-side against `slot.gameId`, `!slot.ended`, and `seat.token`.

---

## 5. Finished-Match Protection Summary

- Both `canInteractWithPiece()` and `onDragStart()` enforce `if (game.game_over() || !gameHasStarted || gameOver || isIntentionalLeave) return false;`, preventing local board interaction on locked/cached pages.
- On `moveRejected` with `reason === 'gameOver'` or `'noGame'`, the client reloads the authoritative `fen`, locks `gameOver = true`, and clears `dolpbrain.session`.
- Server `GameSlotManager` permanently rejects rejoining finished matches regardless of whether the client provides `gameId`, omits `gameId`, uses an old `token` + `code`, or restores stale DOM state.

---

## 6. Files Modified

1. [src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts)
2. [src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts)
3. [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)
4. [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js)
5. [tests/GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) *(new pure in-memory Vitest suite)*

---

## 7. Build & Typecheck Results

- Attempted `npm run build:client; npm run typecheck; npx vitest run tests/GameSlot.test.ts`:
  - **Result:** Command execution failed in the agent sandbox because Windows `powershell` is not resolvable in `%PATH%`:
    `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- Compilation (`tsc`), typecheck, and Vitest execution were **not** able to run inside this sandbox and must be executed locally.

---

## 8. Test Scenarios (Expected Client vs Server Behavior — Pending Live Execution)

| Scenario | Client Behavior (Expected) | Server Behavior (Expected) | Verification Status |
| :--- | :--- | :--- | :--- |
| **A. Player A leaves using Leave Game (`Lobby`)** | `performIntentionalLeave()` clears `dolpbrain.session`, locks board (`gameOver = true`), emits `leaveGame`, navigates via `location.replace('/')`. | `handleLeave()` removes Player A's socket, immediately calls `abortDisconnectedMatch()`, marks `slot.ended = true`, records `endedGameIds` + `recentlyEnded`, emits `gameOverDisconnect` + `gameOver` to Player B. | Pending live run; backend covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) |
| **B. Player A leaves using Chrome Back** | `popstate` fires on leaving `HISTORY_GUARD_ACTIVE`, invoking `performIntentionalLeave()` (`leaveGame` emit + `clearSavedGameSession()` + `location.replace('/')`). | Same immediate `handleLeave()` flow: match marked permanently finished (`black_win` / `disconnect`), Player B notified immediately. | Pending live browser test |
| **C. Player A refreshes while match is active** | `F5` skips `popstate`, preserves `dolpbrain.session`; reload sends `joinGame` with `expectedGameId`; `roomJoined` restores FEN, moves, last move, and perspective. | `handleDisconnect()` holds seat for 15s (`opponentConnection({ connected: false })`); `reconnectSeat()` cancels timer, rebinds socket, syncs moves/FEN, emits `opponentConnection({ connected: true })`. | Pending live browser test; covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) |
| **D. Player A refreshes after Player B leaves** | `gameOver` already cleared `dolpbrain.session`; reload emits `joinGame` -> receives `joinError('roomExpired')`, locks board, shows `#roomErrorModal` ("Match Expired or Ended"). | `join()` hits `existingSlot.ended` / `recentlyEnded` match -> rejects with `'roomExpired'`. | Pending live browser test; covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) |
| **E. Player A presses Back and then Forward** | Back runs `performIntentionalLeave()` + `location.replace('/')`. If Forward triggers BFCache (`pageshow.persisted`) or `back_forward` reload, missing session triggers `showRoomErrorModal('roomExpired')` immediately. | Even if `joinGame` were emitted, `join()` rejects via `existingSlot.ended` / `recentlyEnded` / `endedGameIds` (`'roomExpired'`). | Pending live browser test |
| **F. Player A reopens the old game URL** | Page loads `game.html`, emits `joinGame`, receives `joinError('roomExpired')`, locks board and shows `#roomErrorModal` with `Return to Lobby`. | `join()` rejects via `existingSlot.ended` / `recentlyEnded` participant token match (`'roomExpired'`); never creates duplicate game. | Pending live browser test; covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) |
| **G. Player A reconnects via old room code & token** | Cannot bypass `#roomErrorModal` or `isIntentionalLeave` UI lock. | Raw `joinGame({ code, token })` without `gameId` is rejected with `'roomExpired'` by `existingSlot.ended` / `recentlyEnded`. | Covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) (not yet executed) |
| **H. Player B attempts another move after Player A leaves** | `gameOver = true` blocks drag/tap in `canInteractWithPiece` & `onDragStart`; if a move were emitted anyway, `moveRejected` resets board and locks UI. | `applyMove()` sees `slot.ended === true`, returns `{ ok: false, reason: 'gameOver', fen }`; `io.ts` emits `moveRejected`. | Covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) (not yet executed) |
| **I. Player temporarily disconnects & reconnects within 15s** | `socket.on('disconnect')` sets `#liveBadge` to `Reconnecting...`; `socket.on('connect')` calls `sendJoinOrReconnect()` with `currentGameId`. | `handleDisconnect()` retains slot for `RECONNECT_GRACE_MS = 15_000`; `reconnectSeat()` clears timer and restores live state. | Covered in [GameSlot.test.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/tests/GameSlot.test.ts) (not yet executed) |

---

## 9. Remaining Limitations

- **Runtime command execution blocked in sandbox:** Because `powershell` was unavailable in `%PATH%`, `npm run build:client`, `npm run typecheck`, `npx vitest run tests/GameSlot.test.ts`, and live Chrome two-tab manual tests have **not** executed yet in this environment.
- **In-memory `recentlyEnded` scope:** `recentlyEnded` and `endedGameIds` reside in `GameSlotManager` memory (bounded to 500 codes / 2000 game IDs) and assume single-process deployment (as Socket.IO room state in `GameSlotManager` is already single-process in-memory); restarting the Node process clears in-memory history.
- **Same `(code, token)` reuse cooldown:** While a finished `(code, token)` entry stays in `recentlyEnded`, that same player token cannot create a brand-new room under the exact same room code without another room/token or generating a different room code (other players using fresh tokens can reuse the code once the finished slot clears).
