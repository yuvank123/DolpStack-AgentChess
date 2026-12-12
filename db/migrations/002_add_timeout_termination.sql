-- Allow 'timeout' termination reason for timed chess games.
ALTER TABLE games DROP CONSTRAINT IF EXISTS games_termination_check;
ALTER TABLE games ADD CONSTRAINT games_termination_check CHECK (
    termination IN (
        'checkmate',
        'stalemate',
        'insufficient_material',
        'threefold_repetition',
        'fifty_move_rule',
        'draw',
        'disconnect',
        'timeout'
    )
);
