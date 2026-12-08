# DolpBrain Chess (TypeScript + PostgreSQL)

Multiplayer chess over Socket.IO. Every user, game and move is stored in Postgres and can be exported to Excel/CSV for analysts and ML.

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
- **v_move_dataset** – view joining all three, with a per-move outcome label (1 / 0.5 / 0) for ML.

Moves are validated server-side with chess.js; the server is the source of truth and rejected moves resync the client.

## Run
```bash
winget uninstall Cloudflare.cloudflared #for deleting VM deployement
cp .env.example .env          # set DATABASE_URL (and DATABASE_SSL=true for most hosted Postgres)
docker compose up -d db       # optional: local Postgres
npm install
npm run dev                   # migrations run automatically on start
# production
npm run build && npm start
```
Open `http://localhost:3037`, enter a name + code, click **Create game**; the opponent uses **Join game** with the same code.

## Export for analysts / ML engineers
`npm run export` (or `npm run export:prod`) writes to `EXPORT_DIR/<timestamp>/`:
`dolpbrain_chess_data.xlsx` (sheets: data_dictionary, users, games, game_moves, move_dataset) plus one CSV per dataset.
Sheets split automatically at 1,000,000 rows. Prefer the CSVs (or query `v_move_dataset` directly) for model training.

Set `EXPORT_EVERY_MINUTES` to run it on a timer inside the server, or schedule `npm run export:prod` with cron.

### Push to Google Sheets
Each export replaces the tabs `data_dictionary`, `users`, `games`, `game_moves`, `move_dataset` in one Google Sheet.
1. Google Cloud Console -> create/select a project -> **APIs & Services -> Library -> Google Sheets API -> Enable**.
2. **IAM & Admin -> Service Accounts -> Create**, then open it -> **Keys -> Add key -> JSON** (downloads a file).
3. Save that file as `secrets/google-service-account.json` (git-ignored). Never commit it or paste it in chat.
4. Create a Google Sheet, click **Share**, add the service account's `client_email` (from the JSON) as **Editor**.
5. In `.env` set `GOOGLE_SERVICE_ACCOUNT_JSON=./secrets/google-service-account.json` and `GOOGLE_SHEET_ID=<id from the sheet URL>`.
6. Run `npm run export`. Share the sheet with your analyst and ML engineer as usual.

Limits: Google Sheets caps a spreadsheet at 10M cells, so for very large move histories use the CSVs / `v_move_dataset` for training.

(Optional) Microsoft Excel Online upload is also supported through the `MS_*` variables.

## Tests
`TEST_DATABASE_URL=postgres://... npm test` (the test DB schema is wiped on each run).

## Recent Improvements
- Responsive chess interface for desktop and mobile.
- Two selectable themes: Sky Blue & White and Black, Brown & White.
- Drag-and-drop and click-to-move chess interactions.
- Legal move indicators, capture highlighting, and king-in-check highlighting.
- Improved sound controls and match information interface.
- Improved multiplayer reconnection and finished-match protection.
