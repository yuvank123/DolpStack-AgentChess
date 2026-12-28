# DolpBrain Chess (TypeScript + PostgreSQL)

Multiplayer chess application built with TypeScript, Socket.IO, and PostgreSQL. User, game, and move data is stored in PostgreSQL and automatically synchronized to Google Sheets using the **Google Sheets API** for analytics and ML datasets. Data can also be exported to Excel/CSV.

### 🚀 Live on Render — Currently in Testing
- Hosted on **Render** with a **Node.js** backend and **PostgreSQL** database.
- Currently undergoing initial production testing for multiplayer gameplay, real-time synchronization, chess clocks, reconnection, and Google Sheets integration.
- *Note: Occasional downtime or unexpected behaviour may occur during testing.*

## Screenshots

### Home Page (Walnut Theme)
![DolpBrain Chess Home Page](docs/screenshots/home.png)

### Active Gameplay (Lime & Black Theme)
![DolpBrain Chess Active Gameplay](docs/screenshots/gameplay.png)

## Features & Stack
- **Backend:** Node.js (`>=20`), TypeScript, Express, Socket.IO, `chess.js`, PostgreSQL (`pg`)
- **Frontend:** Handlebars templates, responsive desktop & mobile UI, **Lime & Black** and **Walnut** themes
- **Gameplay:** Drag-and-drop and click-to-move, legal-move dots/tiles, capture and check highlights, sound effects, move history & PGN copy, reconnection & finished-match protection
- **Time Controls:** Server-authoritative chess clocks (`Rapid 10|0`, `Rapid 15|0`, `Blitz 5|0`)

## Architecture
```
 connected:user1 <--> GameSlot <--> connected:user2        (src/game/GameSlot.ts)
        \               |               /
         \         UserTable (users)   /                    (src/db/repositories.ts)
          `-> games -> game_moves  <-'
```
- **users** – guest identity (browser token + username). One row per player.
- **games** – slot 1 = `white_user_id`, slot 2 = `black_user_id`; status, result, termination, PGN, FENs, timestamps.
- **game_moves** – one row per ply: mover, SAN/UCI, FEN before/after, capture/check/mate flags, think time.
- **v_move_dataset** – view joining all three, with a per-move outcome label (`1` / `0.5` / `0`) for ML.

Moves and clocks are validated server-side; the server is the source of truth and rejected moves resync the client.

## Run Locally
```bash
cp .env.example .env          # set DATABASE_URL (and DATABASE_SSL=true for hosted Postgres)
docker compose up -d db       # optional: local Postgres
npm install
npm run dev                   # migrations run automatically on start

# production build
npm run build && npm start
```
Open `http://localhost:3037`, enter a name, room code and time control, click **Create as White**, and have the opponent click **Join as Black** with the same code.

## Export & Google Sheets Sync
**Google Sheets API is used to synchronize game data.**

- PostgreSQL is the primary database; when a game ends, data is automatically synchronized to Google Sheets via the **Google Sheets API** using Google Cloud Service Account authentication.
- Manual and scheduled exports are also available in Excel (`.xlsx`) and CSV format via `npm run export` (`npm run export:prod` in production) or `EXPORT_EVERY_MINUTES`, written to `EXPORT_DIR/<timestamp>/`.

Setup for Google Sheets sync:
1. Enable **Google Sheets API** in Google Cloud Console and create a Service Account JSON key (`secrets/google-service-account.json`, git-ignored).
2. Share the target Google Sheet as **Editor** with the service account's `client_email`.
3. Set `GOOGLE_SERVICE_ACCOUNT_JSON` (file path locally, or raw JSON on Render) and `GOOGLE_SHEET_ID` in `.env`.

(Optional) OneDrive/SharePoint Excel upload is supported via `MS_*` variables.

## Tests
`TEST_DATABASE_URL=postgres://... npm test` *(wipes and recreates the test schema on each run)*
