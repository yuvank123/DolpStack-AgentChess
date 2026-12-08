# Phase 5 – Part 7 Correction Report: Game Refresh Persistence & In-Game Theme Selector

## 1. Root Cause of the Refresh Redirect

Tracing the full join/reload lifecycle across routes, sockets, and client scripts uncovered three coupled causes for refreshing `/white` or `/black` bouncing players back to `/`:

1. **HTTP route guards rejected the owning player on reload ([src/routes/routes.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/routes/routes.ts)):**
   - `GET /white` unconditionally checked `await games.isLive(code)` and redirected to `/?error=codeInUse`, even when the requester was the existing White player reloading the same game.
   - `GET /black` unconditionally checked `slots.hasOpenSlot(code)` (`!slot.black && !slot.ended`) and redirected to `/?error=invalidCode`, even when the requester was the seated Black player reloading an active match.
2. **Socket `disconnect` immediately terminated the room ([src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts), [src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts)):**
   - Reloading closes the active Socket.IO connection before the new page connects. `GameSlotManager.handleDisconnect()` immediately cancelled waiting games, finished active games as `termination: 'disconnect'`, notified the opponent (`gameOverDisconnect` / `gameOver`), and removed unseated/abandoned slots.
3. **Client always attempted a fresh `joinGame` and redirected on `joinError` ([src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)):**
   - `joinGame` had no reconnection identity (`gameId` + matching `token`) and no move/board state resync (`roomJoined`).
   - `socket.on('joinError', ...)` unconditionally executed `window.location.replace('/?error=' + encodeURIComponent(err))`, kicking the user back to `/` instead of displaying an in-page explanation with a deliberate return link.

---

## 2. Reconnection Implementation

### Backend
- **[src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts):**
  - Extended `PlayerSeat` with `token`, `connected`, and `disconnectTimer`.
  - Added a `RECONNECT_GRACE_MS = 15_000` grace period inside `handleDisconnect()`. Temporary socket drops (such as `F5` reloads or transient network interruptions) mark the seat `connected = false` instead of immediately ending/cancelling the game, and ignore stale disconnects (`seat.socketId !== socketId`) if the player already reconnected.
  - Added `handleLeave()` for explicit exits (`Lobby` / `Play Another Match`), which bypasses the grace period and terminates/cancels the match immediately as before.
  - Updated `join()` to recognize returning White/Black seats by matching `(code, color, token)` via `reconnectSeat()`, cancel any pending grace timer, rebind `socket.id`, and return full `GameSyncState` (`gameId`, `code`, `color`, `role`, `started`, `fen`, verbose move list `moves`, usernames, and connection flags).
  - Enforced `expectedGameId` (`data.gameId`): if a refreshed client sends a `gameId` that has already ended or no longer exists, `join()` returns `'roomExpired'` instead of silently creating a duplicate room.
  - Added `canAccessWhite()`, `canAccessBlack()`, `hasActiveOrWaitingSlot()`, and a bounded `recentlyEnded` map (500 entries) so expired/ended participants see an understandable error dialog instead of being silently bounced home.
- **[src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts):**
  - Wired `setDisconnectTimeoutHandler` so grace-window expiration still triggers `gameOverDisconnect` / `gameOver` for the remaining opponent.
  - Emits `roomJoined` with authoritative state on create/join/reconnect, keeps `startGame` for initial Black join, emits `opponentConnection` (`{ connected: true | false }`) on temporary drops/reconnects, and handles `leaveGame` with acknowledgement callback.
- **[src/routes/routes.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/routes/routes.ts):**
  - Reads the `dolpbrain_token` cookie (`readTokenCookie`) mirrored by the client.
  - Allows `/white?code=...` for the live White owner (`slots.canAccessWhite`) and `/black?code=...` for open slots, seated Black owners, or recently ended participants (`slots.canAccessBlack`).

### Client
- **[src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts) & [front/public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/common.js):**
  - Mirrored `dolpbrain.token` to cookie `dolpbrain_token` (`SameSite=Lax`) inside `getToken()` and on script startup when already present in storage.
  - Added tab-scoped `sessionStorage` helpers (`SESSION_KEY = 'dolpbrain.session'`, `getSavedGameSession`, `saveGameSession`, `clearSavedGameSession`) to retain `{ code, color, gameId }` across reloads.
- **[src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts) & [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js):**
  - Calls `getToken()` and `clearSavedGameSession()` in `go()` before navigating to `/white` or `/black` so a fresh match always starts clean with an up-to-date token cookie.
- **[src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts), [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) & [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html):**
  - Handles `roomJoined` by persisting `gameId` in `sessionStorage`, replaying `moves` onto `Chess` (and verifying against `fen`), restoring board position without jarring animations, highlighting the last move, updating opponent connection status/name, and hiding `#inviteBox` on started matches.
  - Handles `socket` `connect`/`disconnect` events gracefully (`Reconnecting...` / `Match Live` badge updates and automatic `sendJoinOrReconnect()` using `expectedGameId`).
  - Handles `opponentConnection` updates (`Ready` vs `Reconnecting...`).
  - Replaced auto-redirect on `joinError` with `showRoomErrorModal(err)` rendering `#roomErrorModal` (explainable reason + deliberate `Return to Lobby` link).
  - Updated `#exitGameBtn` and `#modalPlayAgainBtn` to invoke `handleIntentionalLeave`, emit `leaveGame`, clear `sessionStorage`, and navigate cleanly to `/`.

---

## 3. Files Modified

1. [src/game/GameSlot.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/game/GameSlot.ts)
2. [src/sockets/io.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/sockets/io.ts)
3. [src/routes/routes.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/routes/routes.ts)
4. [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts)
5. [front/public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/common.js)
6. [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts)
7. [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js)
8. [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html)
9. [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html)
10. [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)
11. [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js)
12. [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css)

---

## 4. In-Game Theme Selector Placement & Behavior

- Placed `[data-theme-dropdown]` inside `.game-utility-bar` in [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html#L16-L60) directly alongside `#soundToggleBtn`.
- Keeps chessboard sizing area, player strips, `#roomCodeDisplay`, and sidebar completely undisturbed; `.game-top-bar` carries `z-index: 30` and `.theme-menu` uses `z-index: 600` so the open dropdown floats above the board header without pushing layout elements or causing desktop/mobile overflow.
- Selecting `Sky Blue & White` or `Black, Brown & White` calls `setTheme()` (via shared `initThemeDropdowns()` in [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts)), immediately updates `document.documentElement.dataset.theme` and `localStorage['dolpbrain.theme']`, keeps homepage/game selectors and cross-tab windows synchronized (via `window` `storage` listener), and never reloads the page, disconnects the socket, or alters `body[data-color]` or board state.
- Added `[data-theme-dropdown]` to `isGuidanceOrFlipControl()` in `game.ts` / `game.js` so switching themes mid-turn does not clear an active piece selection.

---

## 5. Custom Selector Styling & Accessibility

- Replaced the native `<select>` on [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L14-L66) and matched it on [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html#L16-L60) with a custom ARIA listbox dropdown (`.theme-dropdown`, `#themeMenuBtn`, `#themeMenuList`, `.theme-option`).
- **Visual design ([front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L343-L520)):**
  - Trigger displays active dual-square board swatch, theme name, and animated chevron (`▾`).
  - Menu panel uses `--surface-card` (`#1c1c1c` in dark charcoal, `#ffffff` in Sky Blue), `--border-strong` (`#a8794e` warm brown / `#38bdf8` sky blue), `--shadow-lg`, rounded corners (`--radius-md`), option swatches, primary theme titles (`--text-dark`), muted descriptors (`--text-muted`), subtle hover/selected pills (`--surface-hover`, `--surface-pill-sky`), checkmark indicator (`✓`), and custom focus rings with zero browser-default blue highlights (`appearance: none`, `outline: none`, custom `:focus-visible`).
  - Mobile rules (`<= 860px` and `<= 480px`) wrap utility controls cleanly and anchor `.theme-menu` inside viewport bounds down to `320px`.
- **Accessibility:**
  - Trigger exposes `aria-haspopup="listbox"`, `aria-expanded`, `aria-label="Color theme"`, and `aria-controls="themeMenuList"`.
  - Options use `role="option"` and `aria-selected="true|false"`.
  - Full keyboard support: `Enter`/`Space`/`ArrowDown`/`ArrowUp` open & navigate options, `Home`/`End` jump to first/last option, `Enter`/`Space` apply selection and restore focus to `#themeMenuBtn`, `Escape` closes and restores focus, `Tab` closes cleanly, and outside pointer taps dismiss the menu on mouse and touch.

---

## 6. Build and Typecheck Results

- Executed `npm run build:client; npm run typecheck`:
  - **Result:** Failed to execute in the agent sandbox environment:
    `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
- Therefore, `npm run build:client` (`tsc -p tsconfig.client.json`) and `npm run typecheck` (`tsc -p tsconfig.json --noEmit && tsc -p tsconfig.client.json --noEmit`) have **not** run in this environment and cannot be reported as passing until run locally.

---

## 7. Manual Test Status & Limitations

Because the server/browser/shell could not be launched from this environment (`powershell` missing in `%PATH%`), none of the 12 interactive manual test scenarios have been executed live yet. Please verify locally after running `npm run build && npm run typecheck`:

| # | Scenario | Status |
| :--- | :--- | :--- |
| 1 | Create a game (`/white`) and refresh page | Pending local browser verification |
| 2 | Join a game (`/black`) and refresh page | Pending local browser verification |
| 3 | Same room code & perspective (`white`/`black`) restored | Pending local browser verification |
| 4 | Opponent connection preserved / reconnect indicator recovers | Pending local browser verification |
| 5 | Refresh after multiple moves restores FEN, history, PGN, last move | Pending local browser verification |
| 6 | Change theme from in-game top utility bar | Pending local browser verification |
| 7 | Navigate / refresh preserves selected `dolpbrain.theme` | Pending local browser verification |
| 8 | Theme chosen on homepage applies in game & vice versa | Pending local browser verification |
| 9 | Both `/white` and `/black` routes tested | Pending local browser verification |
| 10 | Custom theme menu mouse/touch/keyboard UX on desktop & mobile | Pending local browser verification |
| 11 | Intentional `Lobby` / `Play Another Match` ends room normally | Pending local browser verification |
| 12 | Existing chess interactions (drag/tap/check/legal hints) & sound FX work | Pending local browser verification |
