# Phase 5 – Part 7: Black, Brown & White Theme Implementation Report

## 1. Executive Summary & Scope

Implemented the **Black, Brown & White** (`black-brown-white`) theme across DolpBrain Chess alongside the existing **Sky Blue & White** (`sky-blue-white`) default theme, strictly within Phase 5 Part 7 scope:

- Added persistent `data-theme` management on `document.documentElement` using localStorage key `dolpbrain.theme`.
- Replaced the static homepage theme badge with an accessible `<select id="themeSelect">` switcher.
- Added semantic CSS design tokens in `front/public/css/app.css` so both themes share a single stylesheet without altering Sky Blue & White visuals or modifying `body[data-color]`.
- Updated chessboard square, coordinate notation, selection, legal move guidance, capture, drag, and confetti colors for high contrast on dark walnut and warm ivory squares.
- Preserved all chess rules, drag-and-drop/click-to-move handlers, Socket.IO multiplayer sync, Web Audio sound effects, and Phase 5 responsive layouts.

---

## 2. Theme Architecture (`data-theme`, `dolpbrain.theme`, FOUC Prevention & `body[data-color]` Isolation)

### Files
- [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts#L24-L53)
- [front/public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/common.js#L31-L53)
- [front/views/partials/head.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/partials/head.html#L22)

### Implementation Details
- Defined `type AppTheme = 'sky-blue-white' | 'black-brown-white'`, `THEME_KEY = 'dolpbrain.theme'`, and `DEFAULT_THEME: AppTheme = 'sky-blue-white'`.
- Added global helper functions (consistent with non-module `<script>` compilation in `tsconfig.client.json`):
  - `normalizeTheme(value)`: resolves `'black-brown-white'` directly and falls back to `'sky-blue-white'` for unset, null, or invalid values.
  - `getTheme()`: reads `dolpbrain.theme` safely via `safeGet(THEME_KEY)` and normalizes it.
  - `applyTheme(theme)`: resolves the theme and assigns `document.documentElement.dataset.theme = resolved`.
  - `setTheme(theme)`: applies the theme to `<html>` and persists it safely via `safeSet(THEME_KEY, resolved)` (gracefully no-oping storage writes in restricted/private browsing contexts).
- **FOUC prevention:** `/public/js/app/common.js` is loaded synchronously inside `<head>` via `front/views/partials/head.html` before `<body>` renders, and immediately executes `applyTheme(getTheme())` at script evaluation time so `html[data-theme]` is set prior to first paint on both the homepage and game pages.
- **`body[data-color]` isolation:** `body[data-color]` remains untouched and continues to represent player board perspective (`white` / `black`) on the game page and homepage vs. game page isolation (`body:not([data-color])` / `body[data-color]`). Theme state lives exclusively on `document.documentElement.dataset.theme`.

---

## 3. Homepage Theme Selector (`#themeSelect` & `home.ts`/`home.js`)

### Files
- [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L14-L25)
- [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts#L26-L35)
- [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js#L25-L35)
- [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L341-L368)

### Implementation Details
- Replaced the static `.badge.badge-sky` element in `.nav-actions` with:
  ```html
  <div class="theme-picker">
      <select id="themeSelect" class="badge badge-sky theme-select" aria-label="Color theme">
          <option value="sky-blue-white">Sky Blue &amp; White</option>
          <option value="black-brown-white">Black, Brown &amp; White</option>
      </select>
  </div>
  ```
- Kept existing `.badge.badge-live` ("Live Multiplayer"), `.brand-link`, and `.nav-actions` layout structure intact.
- In `home.ts` / `home.js`:
  - Synced `#themeSelect` to `getTheme()` and called `applyTheme(initialTheme)` on initialization.
  - Bound a `change` listener that calls `setTheme(normalizeTheme(String($themeSelect.val() ?? '')))` and syncs the normalized value back to `#themeSelect`.
- Styled `.theme-picker` and `.theme-select` (`min-width: 0; max-width: 100%;`) alongside `.badge` mobile breakpoints so `.nav-actions` continues to wrap cleanly down to `320px`. Styled `.theme-select option` with `--select-popup-bg` and `--select-popup-text` for legible native dropdown lists in dark mode.

---

## 4. CSS Token System (`:root` vs `:root[data-theme="black-brown-white"]`)

### File
- [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L5-L240)

### Strategy & Token Separation
- `--pure-white: #ffffff` in `:root` was intentionally **not** overridden by `[data-theme="black-brown-white"]` because it originally served dual roles (surface fills and button/active-state text on colored fills).
- Introduced dedicated semantic tokens in `:root` with Sky Blue & White defaults matching all pre-existing visual values, and overrode them under `:root[data-theme="black-brown-white"]`:
  - **Surfaces:** `--surface-card` (`#1c1c1c`), `--surface-glass` (`rgba(28, 28, 28, 0.92)`), `--surface-strip` (`#1c1c1c`), `--surface-feature` (`#1c1c1c`), `--surface-subtle` (`#252220`), `--surface-row-alt` (`rgba(255, 255, 255, 0.04)`), `--surface-input` (`#141414`), `--surface-input-focus` (`#221e1a`), `--surface-pill-sky` (`#2b241e`), `--surface-pill-white` (`#24211e`), `--surface-hover` (`#2c2621`), `--surface-soft-hover` (`#382e25`).
  - **Text & Borders:** `--text-dark` (`#f5f5f5`), `--text-body` (`#d4d4d4`), `--text-muted` (`#a8a29e`), `--text-sky` (`#c9986b`), `--border-light` (`#2d2620`), `--border-medium` (`#3d3228`), `--border-strong` (`#a8794e`), `--placeholder-color` (`#78716c`).
  - **Accents & Interactive States:** `--on-accent` (`#ffffff`), `--accent-primary` (`#8c5e37`), `--accent-primary-hover` (`#a8794e`), `--accent-primary-shadow` (`#5c3c21`), `--btn-sec-border` (`#4a3b2e`), `--btn-sec-shadow` (`#0a0908`), `--focus-ring` (`rgba(168, 121, 78, 0.34)`), `--strip-active-ring` (`rgba(245, 196, 81, 0.28)`).
  - **Status & Overlays:** `--live-bg`/`--live-text`/`--live-border`, `--error-bg`/`--error-border`/`--error-text`, `--modal-backdrop` (`rgba(0, 0, 0, 0.72)`), `--toast-bg` (`#2a241f`), `--toast-text` (`#f5f5f5`), `--toast-border` (`#4a3b2e`), `--select-popup-bg` (`#1c1c1c`), `--select-popup-text` (`#f5f5f5`).

---

## 5. Application Surface & UI Controls Mapping

Updated selectors throughout [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L255-L1925) to consume semantic tokens instead of hardcoded Sky Blue literals or `--pure-white` surface fills:

- **Background & Ambient Glow:** `body` (`--bg-page-gradient`), `body::before` (`--bg-glow-top`), `body::after` (`--bg-glow-bottom`).
- **Header, Brand & Utility Controls:** `.nav-header` (`--surface-glass`), `.brand-logo-icon` & mobile `.corner-brand .brand-logo-icon` (`--logo-gradient`, `--logo-shadow`, `--logo-shadow-sm`), `.badge-white` / `.badge-sky` / `.badge-live` / `.theme-select`.
- **Homepage Card & Inputs:** `.play-card` (top accent stripe `--stripe-gradient`, card `--surface-card`), `.hero-title span` (`--hero-accent-gradient`), `.text-input` (`--surface-input`, `--surface-input-focus`, `--placeholder-color`, `--focus-ring`), `.input-action-btn` (`--surface-card`, `--surface-soft-hover`), `.error-banner` (`--error-*`), `.feature-pill-card` (`--surface-feature`).
- **Buttons:** `.btn-primary` (`--accent-primary`, `--on-accent`, `--accent-primary-shadow`), `.btn-secondary` (`--surface-card`, `--btn-sec-border`, `--btn-sec-shadow`), `.btn-outline-danger`.
- **Game Utility, Player Strips & Sidebar:** Desktop and mobile `.sound-toggle-btn` and `.is-muted` states (`--surface-card`, `--surface-subtle`, `--border-strong`), `.player-strip` and `.active-turn` (`--surface-strip`, `--strip-active-ring`), `.player-avatar.white` / `.player-avatar.black` (`--avatar-*`), `.sidebar-card`, `.share-box`, `.share-link-input`, `.moves-list`, `.move-row:nth-child(even)` (`--surface-row-alt`), `#pgn`, `.guidance-toggle-group`, `.guidance-option.active`.
- **Modals & Toasts:** `.toast` (`--toast-bg`, `--toast-text`, `--toast-border`), `.modal-overlay` (`--modal-backdrop`), `.modal-dialog` (`--surface-card`, `--border-medium`).

---

## 6. Chessboard & Move Guidance Palette Mapping

Updated chessboard and highlight selectors in [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L1251-L1372) using `--board-*` and `--sq-*` tokens:

| Board Element | Sky Blue & White | Black, Brown & White |
| :--- | :--- | :--- |
| Board Frame / Outline | `#ffffff` / `#bae6fd` | `#2a211b` / `#5c432e` |
| Light Squares / Notation | `#ffffff` / `#0284c7` | `#e8dcc8` / `#5c3d24` |
| Dark Squares / Notation | `#38bdf8` / `#ffffff` | `#795438` / `#f3ebdd` |
| Drag / Selection Highlight | `rgba(186, 230, 253, 0.85)` + `#0284c7` | `rgba(245, 196, 81, 0.44)` + `#f5c451` |
| Last Move Source / Target | Sky 200 / Sky 300 alpha | Warm gold `rgba(217, 160, 82, 0.32 / 0.48)` |
| Legal Dots (`guidance-dots`) | `rgba(3, 105, 161, 0.34)` + white rim | `rgba(17, 17, 17, 0.42)` + light rim |
| Legal Tiles (`guidance-tiles`) | `#bbf7d0` / `#4ade80` | `#a7f3d0` / `#22c55e` (with dark green borders) |
| Legal Capture (`legal-capture`) | `#fef08a` / `#fde047` + red ring | `#fde68a` / `#facc15` + red ring |
| King in Check (`king-in-check`) | Crimson radial alert (`#fecaca` → `#b91c1c`) | Preserved crimson radial alert (high contrast on ivory & walnut) |

---

## 7. Confetti & Visual Details

### Files
- [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts#L167-L169)
- [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js#L148-L150)

Updated `launchConfetti()` particle `colors` to branch on `getTheme() === 'black-brown-white'`:
- `black-brown-white`: `['#a8794e', '#c9986b', '#795438', '#e8dcc8', '#f5f5f5', '#8c5e37']`
- `sky-blue-white`: `['#38bdf8', '#0ea5e9', '#0284c7', '#bae6fd', '#ffffff', '#7dd3fc']` (unchanged)

---

## 8. Responsive & Game Logic Preservation Verification

- Inspected desktop and mobile homepage media queries (`<= 1440px` height/laptop breakpoints and `<= 768px`, `<= 600px`, `<= 540px`, `<= 480px`, `<= 375px` in `front/public/css/app.css`) and game responsive blocks:
  - `.theme-select` shares `.badge` responsive compact padding and font scaling rules (`padding: 4px 10px` at `<= 768px`, `4px 9px` at `<= 480px`, `4px 8px` at `<= 375px`) inside `.nav-actions` (`flex-wrap: wrap; min-width: 0; max-width: 100%`).
  - No chess move validation, chessboard sizing formulas, Socket.IO room/move events, Web Audio synthesizer methods, or `body[data-color]` perspective hooks were altered.

---

## 9. Modified Files Inventory

1. [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts) — Added `AppTheme`, `THEME_KEY`, `DEFAULT_THEME`, `normalizeTheme()`, `getTheme()`, `applyTheme()`, `setTheme()`, and synchronous `<head>` boot initialization.
2. [front/public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/common.js) — Matching compiled client script update.
3. [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html) — Replaced static theme badge with `#themeSelect` switcher (`sky-blue-white` and `black-brown-white`).
4. [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts) — Initialized and bound `#themeSelect` change handling.
5. [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js) — Matching compiled client script update.
6. [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts) — Added theme-aware `colors` array in `launchConfetti()`.
7. [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) — Matching compiled client script update.
8. [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css) — Added theme variable system (`:root` + `:root[data-theme="black-brown-white"]`), `.theme-picker`/`.theme-select` styling, and semantic token bindings across homepage, game UI, and chessboard/guidance rules.

---

## 10. Build, Typecheck & Verification Status

- **Command execution (`npm run build:client; npm run typecheck`):** Blocked in this environment because the command runner failed to launch the Windows shell:
  `Command failed to run: exec: "c:\\Users\\ASUS\\OneDrive\\Desktop\\Why-Not\\Interns\\Dolpstack\\Chess\\DolpStack-AgentChess\\powershell": executable file not found in %PATH%.`
  Because the shell did not execute, `npm run build:client`, `npm run typecheck`, and automated Playwright/Vitest runs have **not** been executed in this session; matching JS outputs under `front/public/js/app/` were updated in lockstep and inspected line-by-line against `src/client/*.ts` and `tsconfig.client.json`.
- **Suggested local verification before committing (or Part 8 regression pass):**
  1. Run `npm run build:client` and `npm run typecheck` in your local terminal to confirm clean compilation of `src/client/*.ts` into `front/public/js/app/*.js`.
  2. Test both themes (`Sky Blue & White` and `Black, Brown & White`) in a browser on `/` and `/white?code=...` / `/black?code=...` across desktop (`1366x768`) and mobile (`320px`, `375px`, `390px`) widths, verifying reload persistence without FOUC and legal-move/capture/check visibility.
