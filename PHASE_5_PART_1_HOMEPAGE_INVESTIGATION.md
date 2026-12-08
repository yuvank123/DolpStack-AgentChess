# Phase 5 — Part 1: Homepage UI/UX Investigation

**Branch:** `feature/ui-ux-improvement`  
**Mode:** Read-only investigation (no source, CSS, HTML, TS, JS, or backend files modified; no commits made)

---

## 1. Current Homepage Structure and Component Hierarchy

Verified from [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html), [front/views/partials/head.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/partials/head.html), [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts), and [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css):

Inside `<body>` (note: **no** `data-color` attribute, unlike `game.html`):
1. **`.app-wrapper`** ([app.css#L173-L184](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L173-L184)):
   - **`<header class="nav-header">`** ([index.html#L9-L21](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L9-L21)):
     - `<a href="/" class="brand-link">`: `.brand-logo-icon` (`🐬`) + `.brand-title` (`DolpBrain <span>Chess</span>`)
     - `.nav-actions`: `<span class="badge badge-sky">Sky Blue & White</span>` (theme indicator pill) and `<span class="badge badge-live"><span class="pulse-dot"></span> Live Multiplayer</span>` (online/multiplayer indicator pill)
   - **`<main class="home-container">`** ([index.html#L24-L116](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L24-L116)):
     - `.home-hero`: `.hero-pill` (`♟️ Instant 1v1 Arena`), `h1.hero-title` (`Play Chess in <span>Sky Blue</span>`), `p.hero-subtitle`
     - `.play-card`:
       - `.form-group` 1: `Your Nickname` label + `#nameBadge`, `.input-wrapper` (`#usernameInput` + absolute `#randomNameBtn` `🎲 Random`)
       - `.form-group` 2: `Game Room Code` label + `Share with opponent`, `.input-wrapper` (`#codeInput` + absolute `#randomCodeBtn` `🎲 Generate`)
       - `.button-grid`: `#createGame` (`♔ Create Game (White)`) and `#joinGame` (`♚ Join Game (Black)`)
       - `#errorMessage` (`.error-banner`, hidden when `:empty`)
     - `.features-strip`: three `.feature-pill-card` items (`Clean & Playful`, `Instant Setup`, `FIDE Standard`)
   - **`<footer class="app-footer">`**: Static footer text ([index.html#L119-L121](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L119-L121)).

---

## 2. Root Cause of Desktop Scrolling

Summing the exact base CSS vertical box heights on `index.html` (no desktop compact overrides apply because the page lacks `body[data-color]`):

- `.app-wrapper` top/bottom padding ([app.css#L180](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L180)): `24px + 24px = 48px`
- `.nav-header` (`padding: 14px 24px` + `44px` icon + `2px` border + `margin-bottom: 28px`): `~102px`
- `.home-hero` (`.hero-pill` `~30px` + `14px` margin + `h1.hero-title` `2.75rem`/`~51px` + `12px` margin + 2-line `p.hero-subtitle` `~54px` + `margin-bottom: 28px`): `~189px`
- `.play-card` (`padding: 36px 32px` + `4px` border + two `.form-group` blocks with `24px` bottom margins and `57px` inputs + `10px` top margin + `57px` `.button-grid` height + tactile `4px` shadow): `~381px`
- `.features-strip` (`margin-top: 32px` + `~142px` card height): `~174px`
- `.app-footer` (`padding: 24px 0 8px` + `~20px` text): `~52px`

**Estimated total vertical height:** **`~946px`** (`~966px+` when `#errorMessage` is visible).
- On **1366×768** laptops (~`650px–700px` browser viewport height) and **1440×900** desktops (~`780px–820px` viewport height), the page exceeds the initial viewport by **`~130px–300px`**, pushing `.features-strip` and `.app-footer` below the fold and forcing vertical scrolling despite minimal content.

---

## 3. Root Cause of Mobile Theme-Button Overflow

1. **Zero mobile media queries target `index.html`:** All mobile breakpoints in `front/public/css/app.css` (`<= 860px`, `<= 640px`, `<= 540px`, `<= 420px`) are scoped to `body[data-color]` or game-page classes (`.game-layout`, `.board-arena`, `.game-sidebar`).
2. **Non-wrapping flex header & actions:**
   - `.nav-header` ([app.css#L186-L197](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L186-L197)) uses `display: flex; justify-content: space-between; padding: 14px 24px;` **without `flex-wrap: wrap`**.
   - `.nav-actions` ([app.css#L238-L242](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L238-L242)) uses `display: flex; gap: 12px;` **without `flex-wrap: wrap` or `min-width: 0`**.
3. **Uncompressible inline sizing:**
   - `.brand-link` (`44px` icon + `12px` gap + `1.35rem` `"DolpBrain Chess"`) requires `~236px`.
   - `.badge-sky` (`"SKY BLUE & WHITE"` uppercase with `padding: 6px 14px`, `font-size: 0.825rem`) requires `~140px+`.
   - Combined single-row width with the live badge exceeds `540px`, so on `320px`, `375px`, `390px`, `430px` (and even narrow tablet widths `< ~640px`), `.nav-actions` overflows past `.nav-header`'s right border and is clipped by `body { overflow-x: clip; }`.

---

## 4. Root Cause of Online-Player Indicator Overflow

- The second `.nav-actions` badge (`<span class="badge badge-live"><span class="pulse-dot"></span> Live Multiplayer</span>`, [index.html#L16-L19](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L16-L19)) shares the same non-wrapping `.nav-header` / `.nav-actions` flex container.
- At `<= 480px–640px`, `.brand-link` (`~236px`) + `.badge-sky` (`~142px`) + `gap: 12px` + `.badge-live` (`~168px` with `8px` `.pulse-dot` and uppercase text) totals `~558px` inside a card whose inner width is `232px` (at `320px`) to `342px` (at `430px`).
- As the rightmost flex child inside a non-wrapping row, the live indicator (`badge-live`) is pushed completely outside `.nav-header` beyond the right viewport edge.

---

## 5. Main Content Responsiveness Findings

Inspecting `home.html` and `app.css` across `1440px`, `1366px`, `1024px`, `900px`, `768px`, `430px`, `390px`, `375px`, `320px`, and mobile landscape:

1. **`.app-wrapper` horizontal padding (`20px` L/R):** Wastes `40px` on `320px–430px` phones.
2. **`.home-hero` typography:** `.hero-title` (`2.75rem`) and `.hero-subtitle` (`1.125rem`) lack smaller mobile clamp sizing; wraps onto 2–3 lines on `320px–390px`, increasing vertical push.
3. **`.play-card` padding (`36px 32px`):** Consumes `64px` horizontally, leaving only `212px` usable inner width at `320px` and `282px` at `390px`.
4. **`.form-label` crowding:** `.form-label` (`justify-content: space-between`, no `flex-wrap: wrap`) crowds `#nameBadge` against `Your Nickname` (and `Share with opponent` against `Game Room Code`) on `320px–375px`.
5. **`.text-input` + `.input-action-btn` text overlap:**
   - `.input-action-btn` (`🎲 Random` ~`95px`, `🎲 Generate` ~`105px`) is `position: absolute; right: 8px;`.
   - `.text-input` only specifies `padding: 14px 18px` (`18px` right padding), so user text in `#usernameInput` and `#codeInput` overlaps underneath `#randomNameBtn` / `#randomCodeBtn` at narrow widths (`320px–430px`) or longer inputs!
6. **`.button-grid` horizontal overflow on mobile:**
   - `.button-grid` uses `grid-template-columns: 1fr 1fr; gap: 16px;` with **no mobile 1-column media query**.
   - `.btn` sets `white-space: nowrap;`, `.button-grid .btn` uses `padding: 16px 20px; font-size: 1.05rem;`.
   - `Create Game (White)` + `Join Game (Black)` side-by-side require `~476px` minimum, causing **both buttons to overflow `.play-card` and clip horizontally at `320px`, `375px`, `390px`, and `430px`**.
7. **`.features-strip` crushed 3-column grid on mobile:**
   - `.features-strip` uses `grid-template-columns: repeat(3, 1fr); gap: 16px;` with **no mobile media query**.
   - At `320px–430px`, each card shrinks to `~82px–118px` wide (`36px` internal padding -> `~44px–80px` text box), breaking titles and descriptions into cramped multi-line vertical columns.

---

## 6. Relevant CSS Selectors and Exact File Locations

All in [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css):

- Root tokens & base layout: `:root` (`L5–L42`), `html`/`body` (`L52–L97`), `.app-wrapper` (`L173–L184`)
- Badges: `.badge` (`L112–L122`), `.badge-sky` (`L124–L128`), `.badge-white` (`L130–L135`), `.badge-live` & `.pulse-dot` (`L137–L166`)
- Navigation bar (homepage active): `.nav-header` (`L186–L197`), `.brand-link` (`L199–L205`), `.brand-logo-icon` (`L207–L223`), `.brand-title` (`L225–L236`), `.nav-actions` (`L238–L242`)
- Buttons: `.btn` (`L248–L263`), `.btn-primary` (`L266–L282`), `.btn-secondary` (`L285–L302`)
- Homepage containers & forms: `.home-container` (`L343–L350`), `.home-hero`..`.hero-subtitle` (`L352–L381`), `.play-card` (`L383–L402`), `.form-group`..`.input-action-btn` (`L404–L483`), `.button-grid` (`L485–L496`), `.error-banner` (`L498–L515`), `.features-strip`..`.feature-desc` (`L533–L574`)
- Footer: `.app-footer` (`L1588–L1604`)
- Script bindings: [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts#L26-L86) and [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js#L25-L74)

---

## 7. Shared CSS Risks Affecting the Chess Game

| Selector | Shared With Game Page? | Risk if Edited Broadly | Safe Scoping Pattern |
| --- | --- | --- | --- |
| `.app-wrapper` | Yes | Changing padding/max-width breaks `updateDesktopBoardSizing()` and Phase 2 mobile board fit | Scope homepage overrides with `body:not([data-color]) .app-wrapper` |
| `.badge`, `.badge-sky`, `.badge-white`, `.badge-live` | Yes (`#perspectiveBadge`, `#opponentStatusBadge`, `#turnIndicatorBadge`, `#liveBadge`) | Altering base font/padding shifts game strips & sidebar status card | Scope under `body:not([data-color]) .nav-header .badge` |
| `.brand-logo-icon`, `.brand-title` | Yes (`.corner-brand` on game page) | Resizing unscoped classes alters game corner branding if specific rule doesn't override | Scope under `body:not([data-color]) .nav-header ...` |
| `.btn`, `.btn-primary`, `.btn-secondary` | Yes (`#flipBoardBtn`, `#exitGameBtn`, `#copyShareLinkBtn`, modal CTAs) | Changing base `.btn` spacing breaks sidebar/modal buttons | Scope changes to `.button-grid .btn` or `body:not([data-color])` |
| `.app-footer` | Yes | Altering base footer spacing affects `outerVerticalFootprint(appFooterEl)` in desktop board sizing | Scope under `body:not([data-color]) .app-footer` |
| `.nav-header`, `.brand-link`, `.nav-actions` | No longer in `game.html` (kept in JS fallback selector only) | Safe for `game.html`, still clearest if paired with `body:not([data-color])` | Scope mobile overrides cleanly |
| `.home-*`, `.play-card`, `.form-*`, `.input-*`, `.button-grid`, `.features-strip`, `.feature-*` | **No** (100% homepage-only) | Zero game-page impact | Direct edits safe |

---

## 8. Existing Theme Architecture Findings

1. **Current palette mechanism:**
   - `:root` in [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L5-L42) defines sky-blue tokens (`--sky-50`..`--sky-900`, `--pure-white`, `--card-bg`, `--card-sky`, `--text-*`, `--border-*`, `--shadow-*`, `--shadow-tactile`).
   - However, many colors remain hardcoded outside `:root` tokens:
     - `body` gradient (`#f0f9ff`, `#e0f2fe`, `#f8fbfe`, `#ffffff`) & `body::before`/`::after` radial clouds
     - `.hero-title span`, `.badge-live` (`#ecfdf5`, `#059669`), `.error-banner` (`#fef2f2`, `#dc2626`)
     - Game board/highlight colors: `.black-3c85d` (`var(--sky-400)`), `.last-move-*`, `.selected-square`, `.legal-move-dest` (`#bbf7d0`, `#4ade80`, `rgba(3,105,161,0.34)`), `.legal-capture` (`#fef08a`, `#fde047`), `.king-in-check` (`#fecaca`, `#ef4444`, `#b91c1c`)
     - Game surfaces: `.nav-header` (`rgba(255,255,255,0.88)`), `.player-strip` (`rgba(255,255,255,0.9)`), `.move-row:nth-child(even)`, `.modal-overlay`, `#confettiCanvas` palette in [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts#L151).
2. **Persistence & Early Initialization:**
   - `front/views/partials/head.html` loads [public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts) synchronously before `<body>` renders, which already provides `safeGet` / `safeSet` (`localStorage` with private-mode safety) used by `dolpbrain.token`, `dolpbrain.username`, `dolpbrain.sound`, and `dolpbrain.guidance`.
   - `index.html` currently only renders a static `<span class="badge badge-sky">Sky Blue & White</span>` badge (no interactive theme toggle exists yet, even though the CTO/testing flow may swap it into a theme selector).

---

## 9. Recommended Implementation Plan for Parts 2–5

1. **Part 2 — Homepage Desktop Compactness (`>= 769px` / `900px–1440px`):**
   - Scope vertical spacing refinements under `body:not([data-color])` (`.app-wrapper`, `.nav-header`, `.home-hero`, `.play-card`, `.features-strip`, `.app-footer`) so the entire homepage fits comfortably inside standard desktop/laptop viewports (`1366×768`, `1440×900`, `1024×768`) without requiring scrolling, while preserving readability and visual breathing room.
2. **Part 3 — Homepage Mobile Navigation & Header Fix (`<= 768px` / `320px–430px`):**
   - Add `body:not([data-color])` mobile media queries for `.nav-header` and `.nav-actions` with wrapping/compact badge sizing and `min-width: 0` so neither the theme badge/control nor the live multiplayer badge ever overflows `.nav-header` or clips off-screen.
3. **Part 4 — Homepage Main Content & Input Responsiveness (`320px–768px` + Landscape):**
   - Add `padding-right` clearance on `.text-input` so input text never collides with `.input-action-btn` (or make `.input-wrapper` flex cleanly on narrow mobile).
   - Collapse `.button-grid` to `1fr` on mobile (`<= 540px`), allow `.form-label` wrapping, collapse `.features-strip` to `1fr` on mobile (`<= 640px`), and tighten `.play-card` / `.app-wrapper` mobile padding.
4. **Part 5 — Homepage & Game Regression Verification:**
   - Verify all viewports (`1440px`, `1366px`, `1024px`, `900px`, `768px`, `430px`, `390px`, `375px`, `320px`, plus laptop short-height `1366×768` and mobile landscape), homepage functionality (`#randomNameBtn`, `#randomCodeBtn`, `#createGame`, `#joinGame`), and zero regression on `/white` and `/black` game pages.

---

## 10. Recommended Viewport-Specific Fixes

- **`1440px` / `1366px` / `1024px` / `900px` (Desktop):**
  - Target total page height `<= 650px–680px` under `body:not([data-color])`:
    - Compact `.app-wrapper` vertical padding (`14px 20px`), `.nav-header` (`padding: 10px 18px; margin-bottom: 16px`), `.home-hero` (`margin-bottom: 14px`, compact `h1.hero-title` `clamp(1.75rem, 3vw, 2.25rem)`), `.play-card` (`padding: 20px 24px`, `.form-group` `margin-bottom: 14px`, `.text-input` `padding: 11px 115px 11px 14px`), `.features-strip` (`margin-top: 16px`, `padding: 12px 14px`), `.app-footer` (`padding: 12px 0 4px`).
- **`768px` (Tablet):**
  - Allow `.nav-header` / `.nav-actions` `flex-wrap: wrap`, keep `.button-grid` `1fr 1fr` (check fit at `~700px` inner width), keep `.features-strip` 3-column with comfortable padding (`14px`).
- **`430px` / `390px` / `375px` / `320px` (Mobile Portrait):**
  - Reduce `body:not([data-color]) .app-wrapper` padding to `12px 10px`.
  - Allow `.nav-header` and `.nav-actions` to wrap cleanly with compact badge padding (`4px 10px`, `0.72rem`) so theme & live badges sit side-by-side cleanly on row 2 without horizontal overflow even at `320px`.
  - Switch `.button-grid` and `.features-strip` to `grid-template-columns: 1fr` (`<= 600px`), reduce `.play-card` padding to `18px 14px`, allow `.form-label` wrapping, and reserve sufficient `.text-input` right padding (`108px–118px`) for `🎲 Random` / `🎲 Generate`.
- **Mobile Landscape (`max-height: 540px`):**
  - Natural vertical scrolling with single-column `.button-grid` / `.features-strip` below `600px` width or 2-column `.button-grid` when width `>= 601px`, zero horizontal overflow.

---

## 11. Separate Recommendations for Future "Theme 1: Black, Brown & White"

*(For future implementation after Homepage Parts 2–5 are complete; do not implement yet.)*

1. **Theme Storage & Early Boot:** Store selected theme in `localStorage` under `dolpbrain.theme` (`'sky'` default vs `'black-brown-white'`) via `common.ts` and apply `data-theme="black-brown-white"` on `document.documentElement` inside `common.js` (loaded in `<head>`) to prevent unstyled flashes on both `index.html` and `game.html`.
2. **Semantic CSS Token Refactor in `front/public/css/app.css`:**
   - Replace hardcoded surface, gradient, text, border, board-square, and highlight colors with semantic `:root` custom properties (`--bg-page-gradient`, `--bg-card`, `--bg-card-subtle`, `--board-light`, `--board-dark`, `--board-border`, `--btn-primary-bg`, `--btn-primary-shadow`, `--highlight-selected-bg`, `--highlight-legal-dot`, `--highlight-legal-tile-light`, `--highlight-legal-tile-dark`, `--highlight-capture-ring`, `--highlight-check-bg`).
3. **Black, Brown & White Palette Targets:**
   - **Overall interface:** Deep charcoal/black (`#0b0b0c` / `#121214`) page background, dark slate-black cards (`#18181b` / `#1f1f23`) with crisp warm white (`#fafafa`) and warm wood-brown (`#a16207` / `#8b5a2b`) borders & primary accents.
   - **Chessboard squares:** Crisp White (`#f8f6f2` or `#ffffff`) light squares paired with warm Brown (`#8b5a2b` / `#7c4d25`) dark squares and matching warm brown/dark border.
   - **Piece & Guidance Contrast Verification Required Later:**
     - `.legal-move-dest` dots (`rgba(255,255,255,0.48)` on brown or muted translucent slate ring) and tiles must remain high-contrast on both `#ffffff` and `#8b5a2b`.
     - `.selected-square` (bright amber/gold or cool ice-white border), `.legal-capture` (distinct crimson-gold ring that never blends into brown squares!), and `.king-in-check` (intense red radial alert) must stay unmistakable over brown squares and black pieces.
4. **Copy & Assets Check:** Update static theme-specific copy (`Sky Blue & White Theme` badge/footer/hero strings in `index.html` / `game.html` / `<title>`) and `launchConfetti()` particle colors in `src/client/game.ts` if themed.
