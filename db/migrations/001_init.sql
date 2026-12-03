-- DolpBrain Chess: core schema
-- users 1 --- * games (as white / as black) ; games 1 --- * game_moves ; users 1 --- * game_moves

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Anonymous guest identity: random token kept in the player's browser.
    -- Swap for a real auth subject (email/OAuth id) when you add login.
    client_token  text        NOT NULL UNIQUE,
    username      varchar(32) NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE games (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code           varchar(64) NOT NULL,                 -- invite code players type in
    white_user_id  uuid        NOT NULL REFERENCES users(id),
    black_user_id  uuid                 REFERENCES users(id),   -- NULL until slot 2 is filled
    status         text        NOT NULL DEFAULT 'waiting'
                   CHECK (status IN ('waiting','active','finished','cancelled')),
    result         text        CHECK (result IN ('white_win','black_win','draw')),
    termination    text        CHECK (termination IN
                   ('checkmate','stalemate','insufficient_material','threefold_repetition',
                    'fifty_move_rule','draw','disconnect')),
    initial_fen    text        NOT NULL,
    final_fen      text,
    pgn            text,
    move_count     integer     NOT NULL DEFAULT 0,
    created_at     timestamptz NOT NULL DEFAULT now(),
    started_at     timestamptz,
    ended_at       timestamptz,
    CHECK (black_user_id IS NULL OR black_user_id <> white_user_id),
    CHECK ((status = 'finished') = (result IS NOT NULL))
);

-- An invite code can only be in use by one live game at a time (codes are reusable afterwards).
CREATE UNIQUE INDEX games_live_code_uniq ON games (code) WHERE status IN ('waiting','active');
CREATE INDEX games_white_idx ON games (white_user_id);
CREATE INDEX games_black_idx ON games (black_user_id);
CREATE INDEX games_created_idx ON games (created_at);

CREATE TABLE game_moves (
    id             bigserial PRIMARY KEY,
    game_id        uuid        NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    ply            integer     NOT NULL CHECK (ply >= 1),          -- 1 = white's first move
    user_id        uuid        NOT NULL REFERENCES users(id),
    color          char(1)     NOT NULL CHECK (color IN ('w','b')),
    piece          char(1)     NOT NULL CHECK (piece IN ('p','n','b','r','q','k')),
    from_sq        char(2)     NOT NULL,
    to_sq          char(2)     NOT NULL,
    promotion      char(1)     CHECK (promotion IN ('n','b','r','q')),
    captured       char(1)     CHECK (captured IN ('p','n','b','r','q')),
    san            varchar(16) NOT NULL,                           -- e.g. Nf3, O-O, exd5+
    uci            varchar(5)  NOT NULL,                           -- e.g. g1f3, e7e8q
    fen_before     text        NOT NULL,
    fen_after      text        NOT NULL,
    is_capture     boolean     NOT NULL,
    is_check       boolean     NOT NULL,
    is_checkmate   boolean     NOT NULL,
    think_time_ms  integer     CHECK (think_time_ms >= 0),
    created_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (game_id, ply)
);
CREATE INDEX game_moves_user_idx ON game_moves (user_id);

-- Flat, ML-friendly view: one row per move with game + player context and the outcome
-- from the mover's point of view (1 = mover's side won, 0.5 = draw, 0 = lost, NULL = unfinished).
CREATE VIEW v_move_dataset AS
SELECT
    m.game_id,
    m.ply,
    m.color,
    m.user_id,
    u.username,
    m.piece, m.from_sq, m.to_sq, m.promotion, m.captured,
    m.san, m.uci,
    m.fen_before, m.fen_after,
    m.is_capture, m.is_check, m.is_checkmate,
    m.think_time_ms,
    m.created_at AS move_at,
    g.result      AS game_result,
    g.termination AS game_termination,
    g.move_count  AS game_move_count,
    CASE
        WHEN g.result IS NULL THEN NULL
        WHEN g.result = 'draw' THEN 0.5
        WHEN (g.result = 'white_win' AND m.color = 'w')
          OR (g.result = 'black_win' AND m.color = 'b') THEN 1.0
        ELSE 0.0
    END AS mover_outcome
FROM game_moves m
JOIN games g ON g.id = m.game_id
JOIN users u ON u.id = m.user_id;
