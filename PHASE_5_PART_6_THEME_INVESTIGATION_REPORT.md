# Phase 5 — Part 6: Theme Investigation & Design Report

**Branch:** `feature/ui-ux-improvement`  
**Mode:** Read-only investigation & design plan (no CSS, HTML, TS, JS, or theme files modified; no commits made)

---

## 1. Existing Theme Architecture

Inspected [front/views/partials/head.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/partials/head.html), [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html), [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html), [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts), [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts), [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts), and [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css):

- **Current theme count:** One default theme exists (**Sky Blue & White**). No theme switcher, theme registry, or `data-theme` attribute exists in the codebase yet.
- **Homepage indicator ([front/views/index.html#L15](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L15)):** Currently renders a static `<span class="badge badge-sky">Sky Blue & White</span>` inside `.nav-actions` (plus `"Sky Blue"` copy in `.hero-title` and `.app-footer`).
- **`body[data-color]` role:** `game.html` sets `<body data-color="{{color}}">` (`"white"` or `"black"`) purely to identify player perspective on the match page. CSS uses `body[data-color]` vs `body:not([data-color])` to isolate game styles from homepage styles. Theme selection **must not** overload `data-color`; using `data-theme` on `document.documentElement` (`<html>`) avoids all selector conflicts.
- **CSS variable setup ([app.css#L5-L42](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L5-L42)):** `:root` defines `--sky-50`..`--sky-900`, `--pure-white`, `--card-bg`, `--card-sky`, `--text-dark`, `--text-body`, `--text-muted`, `--text-sky`, `--border-light`, `--border-medium`, `--border-strong`, `--shadow-sm`/`md`/`lg`/`tactile`, `--radius-*`, and `--font-family`.

---

## 2. Theme Initialization and Persistence Flow (Existing & Planned)

- **Existing storage pattern ([src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts)):**
  - `common.js` loads synchronously inside `<head>` (`partials/head.html#L22`) before `<body>` is parsed.
  - Uses `safeGet(key)` / `safeSet(key, value)` wrapping `localStorage` with `try/catch` safety, matching existing keys `dolpbrain.token`, `dolpbrain.username`, `dolpbrain.sound`, and `dolpbrain.guidance`.
- **Planned theme registration/boot flow (proposed for Part 7):**
  - Register theme IDs (`'sky-blue-white'` default, `'black-brown-white'` new) in `common.ts` under `dolpbrain.theme`.
  - On `<head>` parse inside `common.ts`, read saved theme and set `document.documentElement.dataset.theme` immediately so both `index.html` and `/white` / `/black` render the chosen theme on initial paint without FOUC (flash of unstyled/wrong-theme content).
  - Default behavior when unset or unrecognized remains `'sky-blue-white'`, leaving existing Sky Blue & White untouched.

---

## 3. Relevant Files and Functions

| File | Current Role | Planned Part 7 Involvement |
| --- | --- | --- |
| [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts) & [front/public/js/app/common.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/common.js) | `safeGet`, `safeSet`, token/username persistence | Add `THEME_KEY = 'dolpbrain.theme'`, `getTheme()`, `setTheme()`, `applyTheme()`, early boot call |
| [front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html#L14-L20) | Static `Sky Blue & White` badge in `.nav-actions` | Upgrade theme badge into interactive theme selector button/control (`#themeToggleBtn`) while preserving mobile responsiveness |
| [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts) & [front/public/js/app/home.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/home.js) | Nickname & room code form logic | Bind `#themeToggleBtn` click handler + label sync via `common.ts` helpers |
| [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css) | `:root` palette + light-mode hardcoded values | Semantic CSS tokens in `:root` (default Sky Blue) + `[data-theme="black-brown-white"]` overrides |
| [src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts#L169) & [front/public/js/app/game.js](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/js/app/game.js) | Chess gameplay, UI state, `launchConfetti()` colors | Theme-aware `launchConfetti()` particle palette (CSS handles all DOM & board styling) |
| [front/views/game.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/game.html) | Game markup (uses `common.js` + `app.css`) | Minimal/no markup changes unless optional subtle theme text/toggle needed |

---

## 4. UI Color Dependencies

Audited across [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css):

### Key Architectural Finding: `--pure-white` Token Dual-Use Conflict
Currently `--pure-white` (`#ffffff`) is used simultaneously for:
1. **Card/button background surfaces:** `.play-card`, `.sidebar-card`, `.btn-secondary`, `.btn-icon`, `.sound-toggle-btn`, `.text-input:focus`, `.badge-white`, `.share-link-input`, `#pgn`, `.modal-dialog`, `.input-action-btn`.
2. **Light foreground text on colored/dark backgrounds:** `.btn-primary`, `.avatar-black`, `.guidance-option.active`, `.toast`, `.brand-logo-icon`.

Redefining `--pure-white` directly for dark mode would break foreground text readability. Introducing dedicated **surface tokens** (`--surface-card`, `--surface-subtle`, `--surface-glass`, `--on-accent`) resolves this cleanly while keeping existing Sky Blue defaults identical.

### Hardcoded Colors & Translucent Surfaces Requiring Theme Tokens
- **Main background (`app.css#L57-L97`):** `body` `linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 45%, #f8fbfe 80%, #ffffff 100%)` and `body::before`/`body::after` sky `rgba(...)` glows.
- **Navigation & strips (`L191`, `L597`, `L608`):** `.nav-header` `rgba(255, 255, 255, 0.88)`, `.player-strip` `rgba(255, 255, 255, 0.9)`, `.player-strip.active-turn` `rgba(56, 189, 248, 0.25)` focus ring.
- **Homepage hero & cards (`L370`, `L451`, `L537`):** `.hero-title span` gradient, `.text-input::placeholder` (`#94a3b8`), `.feature-pill-card` (`rgba(255, 255, 255, 0.85)`).
- **Buttons & shadows (`L270-L337`):** Hardcoded `rgba(14, 165, 233, ...)` shadows on `.btn-primary`, `.btn-secondary`, `.brand-logo-icon`.
- **Badges & alerts (`L137-L141`, `L495-L497`):** `.badge-live` (`#ecfdf5`, `#059669`, `#a7f3d0`) and `.error-banner` (`#fef2f2`, `#fecaca`, `#dc2626`) need higher-contrast dark-surface equivalents on `#1C1C1C`.
- **Move history (`L1353-L1375`):** `.move-row:nth-child(even)` (`rgba(255, 255, 255, 0.6)`), `.move-cell.black-move` (`var(--sky-700)` -> too dark on `#1C1C1C`).
- **Sound controls (`L739-L802`, `L1628-L1666`):** `.sound-toggle-btn` and `.is-muted` backgrounds/borders.
- **Modals & Toasts (`L1474`, `L1505`):** `.toast` (`background: var(--text-dark); color: var(--pure-white);` would invert poorly if `--text-dark` becomes `#F5F5F5` without dedicated `--toast-bg`/`--toast-text`!), `.modal-overlay` (`rgba(15, 23, 42, 0.4)`).

---

## 5. Chessboard Color Dependencies

- **CSS-controlled (all board squares & guidance indicators live in [app.css#L1024-L1160](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css#L1024-L1160)):**
  - `.board-b72b1`: white `6px` border, `#ffffff` fill, sky-blue box shadow (`rgba(14, 165, 233, 0.28)` + `var(--sky-200)`).
  - `.white-1e1d7` / `.black-3c85d` & `.notation-322f9`: light pure white + sky-600 notation; dark sky-400 + white notation.
  - `.highlight1-32417` / `.highlight2-9c5d2`: drag highlights (`sky-600`, `rgba(186, 230, 253, 0.65)`).
  - `.last-move-source` / `.last-move-target`: translucent sky blues (`rgba(186, 230, 253, 0.5)`, `rgba(125, 211, 252, 0.65)`).
  - `.selected-square`: `rgba(186, 230, 253, 0.85)` + `inset 0 0 0 3px var(--sky-600)`.
  - `.legal-move-dest`: Dots (`rgba(3, 105, 161, 0.34)` + white ring) and Green Tiles (`#bbf7d0` / `#4ade80` + green inset).
  - `.legal-capture`: `#fef08a` / `#fde047` fill + `rgba(220, 38, 38, 0.88)` circular ring (`::after`).
  - `.king-in-check`: radial crimson gradient (`#fecaca` -> `#ef4444` -> `#b91c1c`).
- **JavaScript-controlled visuals:**
  - Board square colors and all Phase 3 indicators are **100% CSS-driven** (JS only toggles semantic classes).
  - Piece sprites use `/public/img/chesspieces/wikipedia/{piece}.png` (Wikipedia PNGs include dark outlines on white pieces and internal white accents on black pieces, maintaining strong visibility on both warm ivory `#E8DCC8` and walnut `#795438`).
  - `launchConfetti()` in [src/client/game.ts#L169](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts#L169) is the only JS-hardcoded color list (`colors = ['#38bdf8', ...]`).

---

## 6. Proposed Palette ("Black, Brown & White")

Contrast-checked adjustments starting from the proposed baseline:

| Role | Proposed Hex / Value | Contrast / Visibility Notes |
| --- | --- | --- |
| Main background | `#111111` (subtle gradient `#111111` -> `#181411`) | Deep near-black base with faint warm glow |
| Cards / panels | `#1C1C1C` (`--surface-card`), nested `#252220` (`--surface-subtle`) | Clear elevation above `#111111` |
| Borders | `#332B24` (subtle), `#4A3B2E` (medium), `#A8794E` (strong) | Crisp warm framing without harsh glare |
| Primary text | `#F5F5F5` | `~15.4:1` on `#1C1C1C` (WCAG AAA) |
| Secondary text | `#A8A29E` (or `#A3A3A3`) | `~6.4:1` on `#1C1C1C` (WCAG AA/AAA) |
| Accent brown (borders/icons) | `#A8794E` | Matches warm brown direction for borders/icons |
| Accent brown (small text/links/black moves) | `#C9986B` | `~6.4:1` on `#1C1C1C` (fixes `#A8794E`'s `4.3:1` small-text borderlines) |
| Primary button fill (`Create Game`, active pills) | `#8C5E37` (hover `#A8794E`, shadow `#5E3D22`) with `#FFFFFF` text | `~5.4:1` contrast with white text (passes AA, whereas `#F5F5F5` on `#A8794E` is only `~3.4:1`) |
| Light chess square & notation | `#E8DCC8` fill, `#5C3D24` notation | Warm ivory (`~6.8:1` notation contrast) |
| Dark chess square & notation | `#795438` fill, `#F3EBDD` notation | Rich walnut brown (`~6.1:1` notation contrast) |
| Board outer frame | `#2A211B` border + `#4A3B2E` outline | Integrates walnut/ivory board into dark `#111111` arena |
| Last-move highlight (`source` / `target`) | `rgba(217, 160, 82, 0.34)` / `rgba(217, 160, 82, 0.50)` | Warm amber wash distinct from walnut `#795438` & ivory `#E8DCC8` |
| Selected square & drag | `rgba(245, 196, 81, 0.44)` + `inset 0 0 0 3px #F5C451` | High-luminance gold-amber rim distinct from last move |
| Legal move Dots | `rgba(17, 17, 17, 0.42)` dot + `1.5px rgba(255, 255, 255, 0.6)` rim | Clearly visible over both `#E8DCC8` ivory and `#795438` brown |
| Legal move Green Tiles | `#A7F3D0` (on light) / `#22C55E` (on dark) + `#15803D` border | Distinct green hue contrasting cleanly with brown/ivory/gold |
| Legal capture (`.legal-capture`) | `#FDE68A` / `#FACC15` fill + `rgba(220, 38, 38, 0.92)` red ring (`::after`) | Keeps Priority #2 red-gold capture unmistakable over `#795438` |
| King in check (`.king-in-check`) | Existing crimson radial `#FECACA` -> `#EF4444` -> `#B91C1C` | Keeps Priority #1 high-visibility alert intact |

---

## 7. Existing Theme Protection Strategy

1. **Zero change to default look:** Keep existing Sky Blue & White values as the default `:root` token values in `app.css`. Override variables only under `:root[data-theme="black-brown-white"]` (and a small number of explicit rule overrides like dark `.badge-live` / `.error-banner`).
2. **Isolate `data-color` vs `data-theme`:** Never alter `body[data-color]` behavior on `/white` and `/black`.
3. **Preserve homepage layout & mobile fixes:** Theme control upgrades inside `.nav-actions` must reuse `.badge` / `.nav-actions` responsive wrapping rules from Phase 5 Part 3 (`<= 768px`, `<= 480px`, `<= 375px`) with `min-width: 0` so neither desktop compactness (`1366×768`) nor `320px` mobile navigation regresses.
4. **Preserve preferences:** `dolpbrain.token`, `dolpbrain.username`, `dolpbrain.sound`, and `dolpbrain.guidance` keys stay untouched alongside new `dolpbrain.theme`.

---

## 8. Step-by-Step Implementation Plan for Part 7

1. **Extend [src/client/common.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/common.ts) (and sync `front/public/js/app/common.js`):**
   - Add `THEME_KEY = 'dolpbrain.theme'`, supported theme type (`'sky-blue-white' | 'black-brown-white'`), `getTheme()`, `applyTheme()`, `setTheme()`, and immediate boot call (`applyTheme(getTheme())`) in `<head>`.
2. **Tokenize [front/public/css/app.css](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/public/css/app.css):**
   - Replace hardcoded Sky Blue surface/border/shadow/toast/modal/board/highlight literals with semantic `:root` custom properties defaulting cleanly to exact current Sky Blue & White values.
   - Add `:root[data-theme="black-brown-white"]` variable definitions + dark-theme badge/error contrast refinements.
3. **Add Homepage Theme Selector ([front/views/index.html](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/front/views/index.html), [src/client/home.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/home.ts), `home.js`):**
   - Convert the static `.badge.badge-sky` element into an accessible `#themeToggleBtn` button (e.g. `🎨 Theme: Sky Blue` / `🎨 Theme: Black & Brown` or clean toggle pill fitting within `<= 320px` header wrap budget), wired to persist via `setTheme()` and update immediately across `index.html` and subsequent `/white` / `/black` loads.
4. **Optional Game-Page Polish ([src/client/game.ts](file:///c:/Users/ASUS/OneDrive/Desktop/Why-Not/Interns/Dolpstack/Chess/DolpStack-AgentChess/src/client/game.ts)):**
   - Read current theme in `launchConfetti()` for theme-matching celebration confetti colors; add optional compact theme toggle/indicator only if desired, without altering Part 1–4 layout dimensions.
5. **Verify & Compile:**
   - Run `npm run typecheck` and `npm run build:client`, inspect both themes across homepage (`1440px`–`320px`) and `/white` & `/black` game pages (all indicator priority states: last move, selection, Dots, Green Tiles, captures, *en passant*, check).

---

## 9. Risks and Unresolved Questions

1. **Homepage theme selector UI placement & label length:** Converting the static `"Sky Blue & White"` badge into an interactive button at `320px` must keep the button label concise (e.g., `Theme: Sky Blue` / `Theme: Walnut Dark` or `🎨 Sky Blue` / `🎨 Black & Brown`) so `.nav-actions` still fits cleanly inside `274px` on `320px` phones.
2. **Theme toggle availability on game page:** Needs confirmation whether theme switching is homepage-only (applied cleanly to `/white` & `/black` on load via `dolpbrain.theme`) or if a toggle control should also be exposed on `game.html`.
3. **Theme-colored copy on homepage:** Currently `.hero-title` reads `"Play Chess in Sky Blue"` and `.app-footer` reads `"Sky Blue & White Theme"`; keeping copy static vs updating dynamically per active theme should be confirmed in Part 7.
4. **Green Tiles vs Warm Brown contrast:** Live visual testing on both desktop and mobile screens will confirm whether `#A7F3D0` / `#22C55E` legal tiles feel crisp and harmonious beside `#795438` dark squares and `#FDE68A`/`#FACC15` captures.
