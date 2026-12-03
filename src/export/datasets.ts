export interface Column { name: string; type: 'text' | 'number' | 'boolean' | 'date'; description: string }
export interface Dataset { name: string; sheet: string; sql: string; columns: Column[]; description: string }

const t = (name: string, description: string): Column => ({ name, type: 'text', description });
const n = (name: string, description: string): Column => ({ name, type: 'number', description });
const b = (name: string, description: string): Column => ({ name, type: 'boolean', description });
const d = (name: string, description: string): Column => ({ name, type: 'date', description });

export const DATASETS: Dataset[] = [
  {
    name: 'users', sheet: 'users',
    description: 'One row per player (guest identity). client_token is deliberately NOT exported.',
    sql: 'SELECT id, username, created_at, last_seen_at FROM users ORDER BY created_at, id',
    columns: [
      t('id', 'Primary key (UUID). Joins to games.white_user_id / black_user_id and game_moves.user_id'),
      t('username', 'Display name chosen by the player'),
      d('created_at', 'First time the player was seen'),
      d('last_seen_at', 'Most recent time the player joined a game'),
    ],
  },
  {
    name: 'games', sheet: 'games',
    description: 'One row per game. Slot 1 = white user, slot 2 = black user.',
    sql: `SELECT id, code, white_user_id, black_user_id, status, result, termination,
                 initial_fen, final_fen, pgn, move_count, created_at, started_at, ended_at
          FROM games ORDER BY created_at, id`,
    columns: [
      t('id', 'Primary key (UUID)'),
      t('code', 'Invite code used to create/join the game (reusable after a game ends)'),
      t('white_user_id', 'FK -> users.id (slot 1)'),
      t('black_user_id', 'FK -> users.id (slot 2); empty if nobody joined'),
      t('status', 'waiting | active | finished | cancelled'),
      t('result', 'white_win | black_win | draw (finished games only)'),
      t('termination', 'checkmate | stalemate | insufficient_material | threefold_repetition | fifty_move_rule | draw | disconnect'),
      t('initial_fen', 'Starting position (FEN)'),
      t('final_fen', 'Final position (FEN)'),
      t('pgn', 'Full game in PGN'),
      n('move_count', 'Number of plies played'),
      d('created_at', 'Slot 1 created the game'),
      d('started_at', 'Slot 2 joined; game began'),
      d('ended_at', 'Game finished or cancelled'),
    ],
  },
  {
    name: 'game_moves', sheet: 'game_moves',
    description: 'One row per move (ply). Raw table.',
    sql: `SELECT id, game_id, ply, user_id, color, piece, from_sq, to_sq, promotion, captured, san, uci,
                 fen_before, fen_after, is_capture, is_check, is_checkmate, think_time_ms, created_at
          FROM game_moves ORDER BY id`,
    columns: [
      n('id', 'Primary key'),
      t('game_id', 'FK -> games.id'),
      n('ply', 'Half-move number within the game; 1 = white\'s first move'),
      t('user_id', 'FK -> users.id (who moved)'),
      t('color', 'w | b'),
      t('piece', 'Moved piece: p n b r q k'),
      t('from_sq', 'Origin square, e.g. e2'),
      t('to_sq', 'Destination square, e.g. e4'),
      t('promotion', 'Promotion piece if any'),
      t('captured', 'Captured piece if any'),
      t('san', 'Standard algebraic notation'),
      t('uci', 'UCI notation, e.g. e2e4'),
      t('fen_before', 'Position before the move (FEN)'),
      t('fen_after', 'Position after the move (FEN)'),
      b('is_capture', 'Move captured a piece'),
      b('is_check', 'Move gave check'),
      b('is_checkmate', 'Move delivered checkmate'),
      n('think_time_ms', 'Milliseconds since the previous move (or game start)'),
      d('created_at', 'Server time the move was made'),
    ],
  },
  {
    name: 'move_dataset', sheet: 'move_dataset',
    description: 'ML-ready: game_moves joined with users and games, with the outcome labelled per move.',
    sql: 'SELECT * FROM v_move_dataset ORDER BY game_id, ply',
    columns: [
      t('game_id', 'FK -> games.id'),
      n('ply', 'Half-move number'),
      t('color', 'w | b'),
      t('user_id', 'FK -> users.id'),
      t('username', 'Mover display name'),
      t('piece', 'Moved piece'),
      t('from_sq', 'Origin square'),
      t('to_sq', 'Destination square'),
      t('promotion', 'Promotion piece if any'),
      t('captured', 'Captured piece if any'),
      t('san', 'Standard algebraic notation'),
      t('uci', 'UCI notation'),
      t('fen_before', 'Position before the move (feature input)'),
      t('fen_after', 'Position after the move'),
      b('is_capture', 'Capture flag'),
      b('is_check', 'Check flag'),
      b('is_checkmate', 'Checkmate flag'),
      n('think_time_ms', 'Time spent on the move'),
      d('move_at', 'Server time of the move'),
      t('game_result', 'white_win | black_win | draw; empty if game unfinished'),
      t('game_termination', 'How the game ended'),
      n('game_move_count', 'Total plies in the game'),
      n('mover_outcome', 'Label: 1 = mover\'s side won, 0.5 = draw, 0 = lost; empty if unfinished'),
    ],
  },
];
