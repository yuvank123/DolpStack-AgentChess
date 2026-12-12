"use strict";
(function () {
    var _a, _b, _c;
    const playerColor = document.body.dataset.color === 'black' ? 'black' : 'white';
    const isWhite = playerColor === 'white';
    const code = (_a = new URLSearchParams(window.location.search).get('code')) !== null && _a !== void 0 ? _a : '';
    const requestedTimeParam = (_b = new URLSearchParams(window.location.search).get('time')) !== null && _b !== void 0 ? _b : '';
    const requestedTimeControl = requestedTimeParam === 'rapid_15' || requestedTimeParam === 'blitz_5' ? requestedTimeParam : 'rapid_10';
    const initialClockPresetMs = requestedTimeControl === 'rapid_15' ? 15 * 60000 : requestedTimeControl === 'blitz_5' ? 5 * 60000 : 10 * 60000;
    let gameHasStarted = false;
    let gameOver = false;
    let endMessage = '';
    let currentGameId;
    let isIntentionalLeave = false;
    let opponentConnected = true;
    let hasRequestedJoinOnCurrentSocket = false;
    const game = new Chess();
    const $status = $('#status');
    const $pgn = $('#pgn');
    let board = null;
    let isDraggingPiece = false;
    let isCancellingTouch = false;
    let lastMove;
    const GUIDANCE_STYLE_KEY = 'dolpbrain.guidance';
    let guidanceStyle = safeGet(GUIDANCE_STYLE_KEY) === 'tiles' ? 'tiles' : 'dots';
    let selectedSquare = null;
    let legalTargetSquares = [];
    let legalCaptureSquares = [];
    let activePress = null;
    let lastTouchTimestamp = 0;
    const TAP_MOVE_THRESHOLD_PX = 10;
    class SoundFX {
        constructor() {
            this.ctx = null;
            this.enabled = true;
            this.enabled = safeGet('dolpbrain.sound') !== 'muted';
            this.updateBtn();
        }
        toggle() {
            this.enabled = !this.enabled;
            safeSet('dolpbrain.sound', this.enabled ? 'enabled' : 'muted');
            this.updateBtn();
            showToast(this.enabled ? 'Sound FX Enabled 🔊' : 'Sound FX Muted 🔇');
        }
        updateBtn() {
            const $btn = $('#soundToggleBtn');
            const $icon = $('#soundToggleIcon');
            const $label = $('#soundToggleLabel');
            if ($icon.length && $label.length) {
                $icon.text(this.enabled ? '🔊' : '🔇');
                $label.text(this.enabled ? 'Sound On' : 'Muted');
            }
            else {
                $btn.text(this.enabled ? '🔊 Sound On' : '🔇 Muted');
            }
            $btn
                .toggleClass('is-muted', !this.enabled)
                .toggleClass('is-enabled', this.enabled)
                .attr('aria-pressed', this.enabled ? 'true' : 'false')
                .attr('aria-label', this.enabled ? 'Sound On. Click to mute sound effects' : 'Sound Muted. Click to enable sound effects')
                .attr('title', this.enabled ? 'Sound On (click to mute)' : 'Sound Muted (click to unmute)');
        }
        initCtx() {
            if (!this.enabled)
                return null;
            if (!this.ctx) {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (AudioCtx)
                    this.ctx = new AudioCtx();
            }
            if (this.ctx && this.ctx.state === 'suspended') {
                this.ctx.resume();
            }
            return this.ctx;
        }
        playMove() {
            const ctx = this.initCtx();
            if (!ctx)
                return;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(160, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 0.08);
            gain.gain.setValueAtTime(0.14, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.08);
        }
        playCapture() {
            const ctx = this.initCtx();
            if (!ctx)
                return;
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'square';
            osc.frequency.setValueAtTime(220, ctx.currentTime);
            osc.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.1);
            gain.gain.setValueAtTime(0.12, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.1);
        }
        playCheck() {
            const ctx = this.initCtx();
            if (!ctx)
                return;
            const now = ctx.currentTime;
            [520, 660].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, now + idx * 0.09);
                gain.gain.setValueAtTime(0.16, now + idx * 0.09);
                gain.gain.exponentialRampToValueAtTime(0.01, now + (idx + 1) * 0.09);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.09);
                osc.stop(now + (idx + 1) * 0.09);
            });
        }
        playFanfare() {
            const ctx = this.initCtx();
            if (!ctx)
                return;
            const now = ctx.currentTime;
            [523.25, 659.25, 783.99].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, now + idx * 0.12);
                gain.gain.setValueAtTime(0.2, now + idx * 0.12);
                gain.gain.exponentialRampToValueAtTime(0.01, now + (idx + 1) * 0.18);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now + idx * 0.12);
                osc.stop(now + (idx + 1) * 0.18);
            });
        }
    }
    const soundFX = new SoundFX();
    function launchConfetti() {
        const canvas = document.getElementById('confettiCanvas');
        if (!canvas)
            return;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return;
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        const colors = getTheme() === 'black-brown-white'
            ? ['#c9986b', '#d9aa7e', '#795438', '#e8dcc8', '#f1ebe0']
            : ['#7cb518', '#8fcb22', '#1e3556', '#cbd2c8', '#e9e7e0'];
        const particles = [];
        for (let i = 0; i < 90; i++) {
            particles.push({
                x: window.innerWidth * 0.5,
                y: window.innerHeight * 0.4,
                vx: (Math.random() - 0.5) * 14,
                vy: (Math.random() - 0.8) * 16,
                size: Math.random() * 8 + 6,
                color: colors[Math.floor(Math.random() * colors.length)],
                rotation: Math.random() * 360,
                vr: (Math.random() - 0.5) * 10,
            });
        }
        let frame = 0;
        function step() {
            if (!ctx)
                return;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            let alive = false;
            for (const p of particles) {
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.35;
                p.vx *= 0.98;
                p.rotation += p.vr;
                if (p.y < canvas.height + 20) {
                    alive = true;
                    ctx.save();
                    ctx.translate(p.x, p.y);
                    ctx.rotate((p.rotation * Math.PI) / 180);
                    ctx.fillStyle = p.color;
                    ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
                    ctx.restore();
                }
            }
            frame++;
            if (alive && frame < 200) {
                requestAnimationFrame(step);
            }
            else {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
            }
        }
        requestAnimationFrame(step);
    }
    function showToast(text) {
        const $toast = $('<div class="toast"></div>').text(text);
        $('#toastContainer').append($toast);
        setTimeout(() => {
            $toast.fadeOut(300, () => { $toast.remove(); });
        }, 2200);
    }
    function copyToClipboard(text, successMsg) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => showToast(successMsg)).catch(() => {
                fallbackCopy(text, successMsg);
            });
        }
        else {
            fallbackCopy(text, successMsg);
        }
    }
    function fallbackCopy(text, successMsg) {
        const $temp = $('<textarea>').val(text).appendTo('body').select();
        document.execCommand('copy');
        $temp.remove();
        showToast(successMsg);
    }
    $('#roomCodeDisplay').text(code || 'game');
    const myName = getUsername() || (isWhite ? 'White Player' : 'Black Player');
    $('#playerNameDisplay').text(myName);
    $('#sidebarPlayerName').text(myName);
    $('#playerClockName').text(myName);
    $('#playerClockColor').text(isWhite ? 'White' : 'Black');
    const nowMonotonic = () => typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    let clockWhiteMs = isWhite ? initialClockPresetMs : 10 * 60000;
    let clockBlackMs = isWhite ? initialClockPresetMs : 10 * 60000;
    let clockActiveColor = null;
    let clockRunning = false;
    let clockAnchorPerfMs = nowMonotonic();
    let clockTickInterval = null;
    function formatClockMs(ms) {
        const clamped = Math.max(0, ms);
        if (clamped === 0)
            return '00:00';
        if (clamped < 10000) {
            const tenthsTotal = Math.ceil(clamped / 100);
            const secs = Math.floor(tenthsTotal / 10);
            const tenth = tenthsTotal % 10;
            return `0:0${secs}.${tenth}`;
        }
        const totalSeconds = Math.ceil(clamped / 1000);
        const mins = Math.floor(totalSeconds / 60);
        const secs = totalSeconds % 60;
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    function updateClockNode($container, $display, remainingMs, isActive) {
        const showUrgency = gameHasStarted || gameOver;
        const isCritical = showUrgency && remainingMs <= 20000;
        const isWarning = showUrgency && !isCritical && remainingMs <= 60000;
        $display.text(formatClockMs(remainingMs));
        $container
            .toggleClass('clock-active', isActive)
            .toggleClass('clock-warning', isWarning)
            .toggleClass('clock-critical', isCritical);
    }
    function renderClocks() {
        const elapsed = clockRunning && clockActiveColor ? Math.max(0, nowMonotonic() - clockAnchorPerfMs) : 0;
        const whiteMs = clockRunning && clockActiveColor === 'w' ? Math.max(0, clockWhiteMs - elapsed) : clockWhiteMs;
        const blackMs = clockRunning && clockActiveColor === 'b' ? Math.max(0, clockBlackMs - elapsed) : clockBlackMs;
        const myMs = isWhite ? whiteMs : blackMs;
        const oppMs = isWhite ? blackMs : whiteMs;
        const myColorCode = isWhite ? 'w' : 'b';
        const oppColorCode = isWhite ? 'b' : 'w';
        updateClockNode($('#playerClock'), $('#playerClockDisplay'), myMs, clockRunning && clockActiveColor === myColorCode);
        updateClockNode($('#opponentClock'), $('#opponentClockDisplay'), oppMs, clockRunning && clockActiveColor === oppColorCode);
    }
    function stopClockTicker() {
        if (clockTickInterval !== null) {
            window.clearInterval(clockTickInterval);
            clockTickInterval = null;
        }
    }
    function freezeClocks() {
        if (clockRunning && clockActiveColor) {
            const elapsed = Math.max(0, nowMonotonic() - clockAnchorPerfMs);
            if (clockActiveColor === 'w')
                clockWhiteMs = Math.max(0, clockWhiteMs - elapsed);
            else
                clockBlackMs = Math.max(0, clockBlackMs - elapsed);
        }
        clockRunning = false;
        clockActiveColor = null;
        stopClockTicker();
        renderClocks();
    }
    function applyServerClock(clock) {
        if (!clock)
            return;
        clockWhiteMs = Math.max(0, Number(clock.whiteRemainingMs) || 0);
        clockBlackMs = Math.max(0, Number(clock.blackRemainingMs) || 0);
        clockAnchorPerfMs = nowMonotonic();
        const shouldRun = Boolean(clock.running && clock.activeColor && !gameOver && !isIntentionalLeave);
        clockActiveColor = shouldRun ? clock.activeColor : null;
        clockRunning = shouldRun;
        stopClockTicker();
        if (clockRunning) {
            clockTickInterval = window.setInterval(renderClocks, 100);
        }
        renderClocks();
    }
    renderClocks();
    if (isWhite) {
        $('#perspectiveBadge').text('♔ Playing White').attr('class', 'badge badge-sky');
        $('#playerAvatar').text('♔').addClass('avatar-white');
        $('#playerRoleDisplay').text('White');
        $('#opponentAvatar').text('♚').addClass('avatar-black');
        $('#opponentRoleDisplay').text('Black');
    }
    else {
        $('#perspectiveBadge').text('♚ Playing Black').attr('class', 'badge badge-white');
        $('#playerAvatar').text('♚').addClass('avatar-black');
        $('#playerRoleDisplay').text('Black');
        $('#opponentAvatar').text('♔').addClass('avatar-white');
        $('#opponentRoleDisplay').text('White');
    }
    const joinLink = window.location.origin + '/black?code=' + encodeURIComponent(code);
    $('#shareLinkInput').val(joinLink);
    function renderMovesList() {
        const history = game.history();
        const $container = $('#formattedMovesList');
        if (!history || history.length === 0) {
            $container.html('<div class="moves-empty" id="emptyMovesText">No moves yet</div>');
            return;
        }
        $container.empty();
        const latestIdx = history.length - 1;
        for (let i = 0; i < history.length; i += 2) {
            const moveNum = Math.floor(i / 2) + 1;
            const whiteMove = history[i] || '';
            const blackMove = history[i + 1] || '';
            const whiteClass = i === latestIdx ? 'move-cell white-move latest-move' : 'move-cell white-move';
            const blackClass = i + 1 === latestIdx && blackMove ? 'move-cell black-move latest-move' : 'move-cell black-move';
            const $row = $(`
        <div class="move-row">
          <span class="move-number">${moveNum}</span>
          <span class="${whiteClass}">${whiteMove}</span>
          <span class="${blackClass}">${blackMove}</span>
        </div>
      `);
            $container.append($row);
        }
        $container.scrollTop($container.prop('scrollHeight'));
    }
    function highlightLastMove(move) {
        lastMove = move && move.from && move.to ? { from: move.from, to: move.to } : undefined;
        $('#myBoard .square-55d63').removeClass('last-move-source last-move-target');
        if (lastMove) {
            $('#myBoard .square-' + lastMove.from).addClass('last-move-source');
            $('#myBoard .square-' + lastMove.to).addClass('last-move-target');
        }
    }
    function canInteractWithPiece(square) {
        if (game.game_over() || !gameHasStarted || gameOver || isIntentionalLeave)
            return false;
        const piece = game.get(square);
        if (!piece)
            return false;
        const myColor = playerColor === 'black' ? 'b' : 'w';
        return piece.color === myColor && game.turn() === myColor;
    }
    function getLegalTargetsForSquare(square) {
        const moves = game.moves({ square, verbose: true });
        const captureSet = new Set();
        const moveSet = new Set();
        for (const move of moves) {
            const isCapture = Boolean(move.captured) ||
                (typeof move.flags === 'string' && (move.flags.includes('c') || move.flags.includes('e')));
            if (isCapture) {
                captureSet.add(move.to);
            }
            else {
                moveSet.add(move.to);
            }
        }
        const captures = Array.from(captureSet);
        const nonCaptures = [];
        moveSet.forEach((sq) => {
            if (!captureSet.has(sq)) {
                nonCaptures.push(sq);
            }
        });
        return { moves: nonCaptures, captures };
    }
    function renderSelectionAndLegalMoves() {
        $('#myBoard .square-55d63').removeClass('selected-square legal-move-dest legal-capture');
        if (!selectedSquare)
            return;
        $('#myBoard .square-' + selectedSquare).addClass('selected-square');
        for (const targetSq of legalTargetSquares) {
            $('#myBoard .square-' + targetSq).addClass('legal-move-dest');
        }
        for (const captureSq of legalCaptureSquares) {
            $('#myBoard .square-' + captureSq).addClass('legal-capture');
        }
    }
    function clearSelection() {
        if (!selectedSquare && legalTargetSquares.length === 0 && legalCaptureSquares.length === 0)
            return;
        selectedSquare = null;
        legalTargetSquares = [];
        legalCaptureSquares = [];
        renderSelectionAndLegalMoves();
    }
    function selectSquare(square) {
        selectedSquare = square;
        const targets = getLegalTargetsForSquare(square);
        legalTargetSquares = targets.moves;
        legalCaptureSquares = targets.captures;
        renderSelectionAndLegalMoves();
    }
    function getCheckedKingSquare() {
        if (gameOver || game.game_over() || !game.in_check() || game.in_checkmate()) {
            return null;
        }
        const checkedColor = game.turn();
        const boardState = game.board();
        const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        for (let rankIdx = 0; rankIdx < boardState.length; rankIdx++) {
            const row = boardState[rankIdx];
            for (let fileIdx = 0; fileIdx < row.length; fileIdx++) {
                const piece = row[fileIdx];
                if (piece && piece.type === 'k' && piece.color === checkedColor) {
                    return files[fileIdx] + String(8 - rankIdx);
                }
            }
        }
        return null;
    }
    function renderCheckHighlight() {
        $('#myBoard .square-55d63').removeClass('king-in-check');
        const checkedKingSquare = getCheckedKingSquare();
        if (checkedKingSquare) {
            $('#myBoard .square-' + checkedKingSquare).addClass('king-in-check');
        }
    }
    function tryPlayerMove(source, target, syncBoard = true) {
        if (!source || !target || source === target || !canInteractWithPiece(source)) {
            return false;
        }
        const hadTargetPiece = !!game.get(target);
        const theMove = { from: source, to: target, promotion: 'q' };
        const moveResult = game.move(theMove);
        if (moveResult === null) {
            return false;
        }
        const isCapture = hadTargetPiece || Boolean(moveResult.captured);
        clearSelection();
        if (isCapture) {
            soundFX.playCapture();
        }
        else {
            soundFX.playMove();
        }
        if (game.in_check()) {
            soundFX.playCheck();
        }
        socket.emit('move', theMove);
        highlightLastMove(theMove);
        updateStatus();
        if (syncBoard && board && typeof board.position === 'function') {
            board.position(game.fen());
        }
        return true;
    }
    function handleSquareTap(square) {
        if (selectedSquare) {
            if (selectedSquare === square) {
                clearSelection();
                return;
            }
            if (canInteractWithPiece(square)) {
                selectSquare(square);
                return;
            }
            if (!tryPlayerMove(selectedSquare, square)) {
                clearSelection();
            }
            return;
        }
        if (!canInteractWithPiece(square)) {
            clearSelection();
            return;
        }
        selectSquare(square);
    }
    function onDragStart(source, piece) {
        if (game.game_over() || !gameHasStarted || gameOver || isIntentionalLeave)
            return false;
        if ((playerColor === 'black' && piece.search(/^w/) !== -1) ||
            (playerColor === 'white' && piece.search(/^b/) !== -1))
            return false;
        if ((game.turn() === 'w' && piece.search(/^b/) !== -1) ||
            (game.turn() === 'b' && piece.search(/^w/) !== -1))
            return false;
        if (selectedSquare && selectedSquare !== source) {
            clearSelection();
        }
        isDraggingPiece = true;
    }
    function onDrop(source, target) {
        isDraggingPiece = false;
        if (isCancellingTouch || target === 'offboard') {
            clearSelection();
            return 'snapback';
        }
        if (source === target) {
            return 'snapback';
        }
        if (!tryPlayerMove(source, target, false)) {
            clearSelection();
            return 'snapback';
        }
    }
    function onSnapEnd() {
        isDraggingPiece = false;
        board.position(game.fen());
        renderCheckHighlight();
    }
    function onSnapbackEnd() {
        isDraggingPiece = false;
    }
    function updateStatus() {
        let status;
        const isBlackTurn = game.turn() === 'b';
        const moveColor = isBlackTurn ? 'Black' : 'White';
        const isMyTurn = (playerColor === 'white' && !isBlackTurn) || (playerColor === 'black' && isBlackTurn);
        const currentMoveNum = Math.floor(game.history().length / 2) + 1;
        $('#moveCounterLabel').text('MOVE ' + currentMoveNum);
        if (endMessage) {
            status = endMessage;
        }
        else if (game.in_checkmate()) {
            status = 'Game over, ' + moveColor + ' is in checkmate.';
        }
        else if (game.in_draw()) {
            status = 'Game over, drawn position';
        }
        else if (gameOver) {
            status = 'Opponent disconnected, you win!';
        }
        else if (!gameHasStarted) {
            status = playerColor === 'white' ? 'Waiting for black to join' : 'Joining...';
        }
        else {
            status = isMyTurn ? 'Your turn' : moveColor + ' to move';
            if (game.in_check()) {
                status += ', check';
            }
        }
        $status.text(status);
        $pgn.text(game.pgn());
        renderMovesList();
        if (gameOver) {
            $('#playerStrip, #opponentStrip').removeClass('active-turn');
            $('#turnIndicatorBadge').text('Game Finished').attr('class', 'badge badge-white');
        }
        else if (!gameHasStarted) {
            $('#turnIndicatorBadge').text('Waiting...').attr('class', 'badge badge-white');
            $('#opponentStatusBadge').html('<span class="pulse-dot"></span> Waiting...');
        }
        else {
            if (opponentConnected) {
                $('#opponentStatusBadge').html('<span class="pulse-dot"></span> Ready').attr('class', 'badge badge-live');
            }
            else {
                $('#opponentStatusBadge').html('<span class="pulse-dot"></span> Reconnecting...').attr('class', 'badge badge-sky');
            }
            if (isMyTurn) {
                $('#playerStrip').addClass('active-turn');
                $('#opponentStrip').removeClass('active-turn');
                $('#turnIndicatorBadge').text('Your Turn ✨').attr('class', 'badge badge-sky');
            }
            else {
                $('#opponentStrip').addClass('active-turn');
                $('#playerStrip').removeClass('active-turn');
                $('#turnIndicatorBadge').text('Opponent Turn ⏳').attr('class', 'badge badge-white');
            }
        }
        renderCheckHighlight();
    }
    function describe(over) {
        const winner = over.result === 'white_win' ? 'White' : over.result === 'black_win' ? 'Black' : '';
        switch (over.termination) {
            case 'checkmate': return 'Checkmate, ' + winner + ' wins.';
            case 'timeout': return winner ? 'Time out, ' + winner + ' wins.' : 'Game over, draw.';
            case 'disconnect': return 'Opponent disconnected, ' + winner + ' wins.';
            case 'stalemate': return 'Game over, stalemate.';
            case 'insufficient_material': return 'Game over, draw (insufficient material).';
            case 'threefold_repetition': return 'Game over, draw (threefold repetition).';
            case 'fifty_move_rule': return 'Game over, draw (fifty-move rule).';
            default: return 'Game over, draw.';
        }
    }
    function showGameOverModal(msg, result) {
        $('#modalDescription').text(msg);
        const didIWin = (result === 'white_win' && playerColor === 'white') ||
            (result === 'black_win' && playerColor === 'black');
        if (didIWin) {
            $('#modalIcon').text('🏆');
            $('#modalTitle').text('Victory!');
            launchConfetti();
            soundFX.playFanfare();
        }
        else if (result === 'draw') {
            $('#modalIcon').text('🤝');
            $('#modalTitle').text('Drawn Game');
        }
        else {
            $('#modalIcon').text('👏');
            $('#modalTitle').text('Good Game!');
        }
        $('#gameOverModal').addClass('open');
    }
    const MAX_DESKTOP_BOARD_SIZE = 640;
    const MIN_DESKTOP_BOARD_SIZE = 360;
    const desktopLayoutQuery = window.matchMedia('(min-width: 861px)');
    const appWrapperEl = document.querySelector('.app-wrapper');
    const navHeaderEl = document.querySelector('.game-top-bar, .nav-header');
    const gameLayoutEl = document.querySelector('.game-layout');
    const boardArenaEl = document.querySelector('.board-arena');
    const opponentStripEl = document.getElementById('opponentStrip');
    const playerStripEl = document.getElementById('playerStrip');
    const appFooterEl = document.querySelector('.app-footer');
    const boardEl = document.getElementById('myBoard');
    let appliedDesktopBoardSize = null;
    function outerVerticalFootprint(el, includeTopMargin = true) {
        if (!el)
            return 0;
        const style = window.getComputedStyle(el);
        const marginTop = includeTopMargin ? (parseFloat(style.marginTop) || 0) : 0;
        const marginBottom = parseFloat(style.marginBottom) || 0;
        return el.getBoundingClientRect().height + marginTop + marginBottom;
    }
    function updateDesktopBoardSizing() {
        if (!boardArenaEl)
            return;
        if (!desktopLayoutQuery.matches) {
            if (appliedDesktopBoardSize !== null) {
                boardArenaEl.style.removeProperty('--board-max-size');
                appliedDesktopBoardSize = null;
            }
            return;
        }
        const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
        const availableWidth = boardArenaEl.clientWidth;
        if (viewportHeight <= 0 || availableWidth <= 0)
            return;
        const wrapperStyle = appWrapperEl ? window.getComputedStyle(appWrapperEl) : null;
        const wrapperPadY = wrapperStyle
            ? (parseFloat(wrapperStyle.paddingTop) || 0) + (parseFloat(wrapperStyle.paddingBottom) || 0)
            : 0;
        const layoutStyle = gameLayoutEl ? window.getComputedStyle(gameLayoutEl) : null;
        const layoutPadY = layoutStyle
            ? (parseFloat(layoutStyle.paddingTop) || 0) + (parseFloat(layoutStyle.paddingBottom) || 0)
            : 0;
        const arenaStyle = window.getComputedStyle(boardArenaEl);
        const arenaGap = parseFloat(arenaStyle.rowGap || arenaStyle.gap) || 0;
        const nonBoardHeight = wrapperPadY +
            layoutPadY +
            arenaGap * 2 +
            outerVerticalFootprint(navHeaderEl) +
            outerVerticalFootprint(opponentStripEl) +
            outerVerticalFootprint(playerStripEl) +
            outerVerticalFootprint(appFooterEl) +
            4;
        const availableHeight = viewportHeight - nonBoardHeight;
        const heightConstrainedSize = Math.max(MIN_DESKTOP_BOARD_SIZE, Math.min(availableHeight, MAX_DESKTOP_BOARD_SIZE));
        const nextSize = Math.floor(Math.min(availableWidth, heightConstrainedSize, MAX_DESKTOP_BOARD_SIZE));
        if (nextSize > 0 && nextSize !== appliedDesktopBoardSize) {
            appliedDesktopBoardSize = nextSize;
            boardArenaEl.style.setProperty('--board-max-size', `${nextSize}px`);
        }
    }
    updateDesktopBoardSizing();
    board = Chessboard('myBoard', {
        draggable: true,
        dragThrottleRate: 8,
        position: 'start',
        onDragStart,
        onDrop,
        onSnapEnd,
        onSnapbackEnd,
        pieceTheme: '/public/img/chesspieces/wikipedia/{piece}.png',
    });
    function applyGuidanceStyle(style) {
        guidanceStyle = style;
        safeSet(GUIDANCE_STYLE_KEY, style);
        if (boardEl) {
            boardEl.classList.toggle('guidance-dots', style === 'dots');
            boardEl.classList.toggle('guidance-tiles', style === 'tiles');
        }
        $('#guidanceDotsBtn').toggleClass('active', style === 'dots');
        $('#guidanceTilesBtn').toggleClass('active', style === 'tiles');
    }
    applyGuidanceStyle(guidanceStyle);
    function getSquareFromTarget(target) {
        if (!(target instanceof Element))
            return null;
        const squareEl = target.closest('.square-55d63');
        return squareEl ? squareEl.getAttribute('data-square') : null;
    }
    function getSquareFromPoint(clientX, clientY) {
        if (typeof document.elementsFromPoint === 'function') {
            const stack = document.elementsFromPoint(clientX, clientY);
            for (const el of stack) {
                const sq = getSquareFromTarget(el);
                if (sq)
                    return sq;
            }
        }
        const el = document.elementFromPoint(clientX, clientY);
        return getSquareFromTarget(el);
    }
    function isGuidanceOrFlipControl(target) {
        if (!(target instanceof Element))
            return false;
        return Boolean(target.closest('#guidanceToggleRow') ||
            target.closest('#flipBoardBtn') ||
            target.closest('#soundToggleBtn') ||
            target.closest('[data-theme-dropdown]'));
    }
    function findTouchById(list, id) {
        if (id === null)
            return null;
        for (let i = 0; i < list.length; i++) {
            if (list[i].identifier === id)
                return list[i];
        }
        return null;
    }
    function onDocumentMouseDown(e) {
        if (Date.now() - lastTouchTimestamp < 600)
            return;
        if (e.button !== 0)
            return;
        if (isGuidanceOrFlipControl(e.target))
            return;
        if (!boardEl || !(e.target instanceof Node) || !boardEl.contains(e.target)) {
            activePress = null;
            clearSelection();
            return;
        }
        const square = getSquareFromTarget(e.target);
        activePress = square
            ? { square, startX: e.clientX, startY: e.clientY, moved: false, isTouch: false, touchId: null }
            : null;
    }
    function onWindowMouseMove(e) {
        if (!activePress || activePress.isTouch || activePress.moved)
            return;
        if (Math.hypot(e.clientX - activePress.startX, e.clientY - activePress.startY) > TAP_MOVE_THRESHOLD_PX) {
            activePress.moved = true;
        }
    }
    function onWindowMouseUp(e) {
        var _a;
        isDraggingPiece = false;
        if (Date.now() - lastTouchTimestamp < 600)
            return;
        if (!activePress || activePress.isTouch)
            return;
        const press = activePress;
        activePress = null;
        if (press.moved) {
            clearSelection();
            return;
        }
        const releaseSquare = (_a = getSquareFromPoint(e.clientX, e.clientY)) !== null && _a !== void 0 ? _a : getSquareFromTarget(e.target);
        if (releaseSquare === press.square) {
            handleSquareTap(press.square);
        }
        else {
            clearSelection();
        }
    }
    function onDocumentTouchStart(e) {
        lastTouchTimestamp = Date.now();
        if (isGuidanceOrFlipControl(e.target))
            return;
        if (!boardEl || !(e.target instanceof Node) || !boardEl.contains(e.target)) {
            activePress = null;
            clearSelection();
            return;
        }
        if (e.touches.length !== 1) {
            activePress = null;
            return;
        }
        const touch = e.touches[0];
        const square = getSquareFromTarget(e.target);
        activePress = square
            ? { square, startX: touch.clientX, startY: touch.clientY, moved: false, isTouch: true, touchId: touch.identifier }
            : null;
    }
    function onWindowTouchMove(e) {
        var _a;
        if (!activePress || !activePress.isTouch || activePress.moved)
            return;
        const touch = (_a = findTouchById(e.changedTouches, activePress.touchId)) !== null && _a !== void 0 ? _a : findTouchById(e.touches, activePress.touchId);
        if (!touch)
            return;
        if (Math.hypot(touch.clientX - activePress.startX, touch.clientY - activePress.startY) > TAP_MOVE_THRESHOLD_PX) {
            activePress.moved = true;
        }
    }
    function onWindowTouchEnd(e) {
        lastTouchTimestamp = Date.now();
        isDraggingPiece = false;
        if (!activePress || !activePress.isTouch)
            return;
        const touch = findTouchById(e.changedTouches, activePress.touchId);
        if (!touch)
            return;
        const press = activePress;
        activePress = null;
        if (press.moved) {
            clearSelection();
            return;
        }
        const releaseSquare = getSquareFromPoint(touch.clientX, touch.clientY);
        if (releaseSquare === press.square) {
            handleSquareTap(press.square);
        }
        else {
            clearSelection();
        }
    }
    function onBoardTouchStart(e) {
        if (isDraggingPiece && e.cancelable) {
            e.preventDefault();
        }
    }
    function onBoardTouchMove(e) {
        if (isDraggingPiece && e.cancelable) {
            e.preventDefault();
        }
    }
    function onTouchCancel() {
        activePress = null;
        clearSelection();
        if (!isDraggingPiece)
            return;
        isDraggingPiece = false;
        isCancellingTouch = true;
        try {
            $(window).trigger($.Event('mouseup', { pageX: NaN, pageY: NaN }));
        }
        finally {
            isCancellingTouch = false;
        }
    }
    if (boardEl) {
        boardEl.addEventListener('touchstart', onBoardTouchStart, { passive: false });
        boardEl.addEventListener('touchmove', onBoardTouchMove, { passive: false });
    }
    document.addEventListener('mousedown', onDocumentMouseDown);
    document.addEventListener('touchstart', onDocumentTouchStart, { passive: true });
    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('touchmove', onWindowTouchMove, { passive: true });
    window.addEventListener('touchend', onWindowTouchEnd);
    window.addEventListener('touchcancel', onTouchCancel);
    let lastBoardWidth = boardEl ? boardEl.clientWidth : 0;
    let resizeRafId = null;
    function performBoardResize() {
        resizeRafId = null;
        if (isDraggingPiece) {
            return;
        }
        updateDesktopBoardSizing();
        if (!board || typeof board.resize !== 'function' || !boardEl) {
            return;
        }
        const currentWidth = boardEl.clientWidth;
        if (currentWidth <= 0 || currentWidth === lastBoardWidth) {
            return;
        }
        lastBoardWidth = currentWidth;
        board.resize();
        if (lastMove) {
            highlightLastMove(lastMove);
        }
        renderSelectionAndLegalMoves();
        renderCheckHighlight();
    }
    function scheduleBoardResize() {
        if (resizeRafId !== null)
            return;
        resizeRafId = window.requestAnimationFrame(performBoardResize);
    }
    let layoutObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
        layoutObserver = new ResizeObserver(scheduleBoardResize);
        [gameLayoutEl, boardArenaEl, boardEl, navHeaderEl, opponentStripEl, playerStripEl, appFooterEl].forEach((el) => {
            if (el)
                layoutObserver === null || layoutObserver === void 0 ? void 0 : layoutObserver.observe(el);
        });
    }
    if (document.fonts && typeof ((_c = document.fonts.ready) === null || _c === void 0 ? void 0 : _c.then) === 'function') {
        document.fonts.ready.then(scheduleBoardResize);
    }
    function cleanupTouchListeners() {
        if (boardEl) {
            boardEl.removeEventListener('touchstart', onBoardTouchStart);
            boardEl.removeEventListener('touchmove', onBoardTouchMove);
        }
        document.removeEventListener('mousedown', onDocumentMouseDown);
        document.removeEventListener('touchstart', onDocumentTouchStart);
        window.removeEventListener('mousemove', onWindowMouseMove);
        window.removeEventListener('mouseup', onWindowMouseUp);
        window.removeEventListener('touchmove', onWindowTouchMove);
        window.removeEventListener('touchend', onWindowTouchEnd);
        window.removeEventListener('touchcancel', onTouchCancel);
        window.removeEventListener('resize', scheduleBoardResize);
        window.removeEventListener('orientationchange', scheduleBoardResize);
        document.removeEventListener('visibilitychange', renderClocks);
        stopClockTicker();
        if (layoutObserver) {
            layoutObserver.disconnect();
            layoutObserver = null;
        }
        if (resizeRafId !== null) {
            window.cancelAnimationFrame(resizeRafId);
            resizeRafId = null;
        }
    }
    window.addEventListener('pagehide', cleanupTouchListeners, { once: true });
    if (playerColor === 'black') {
        board.flip();
    }
    updateStatus();
    window.addEventListener('resize', scheduleBoardResize);
    window.addEventListener('orientationchange', scheduleBoardResize);
    document.addEventListener('visibilitychange', renderClocks);
    function showRoomErrorModal(errCode) {
        var _a;
        const messages = {
            roomExpired: {
                title: 'Match Expired or Ended',
                desc: 'This game room has already ended or expired. You can return to the lobby to start a new match.',
            },
            invalidCode: {
                title: 'Room Not Found',
                desc: 'This invite code is invalid or no longer open for joining.',
            },
            codeInUse: {
                title: 'Room Code In Use',
                desc: 'That room code is already being used by another live game.',
            },
            invalidUser: {
                title: 'Session Unavailable',
                desc: 'Could not verify your guest player session. Return to the lobby and try again.',
            },
            server: {
                title: 'Connection Error',
                desc: 'A server error interrupted this room. Please return to the lobby and start again.',
            },
        };
        const info = (_a = messages[errCode]) !== null && _a !== void 0 ? _a : {
            title: 'Room Unavailable',
            desc: 'Unable to reconnect to this match. Return to the lobby to create or join a new room.',
        };
        clearSavedGameSession();
        gameOver = true;
        clearSelection();
        $('#status').text(info.title);
        $('#liveBadge').html('Offline').attr('class', 'badge badge-white');
        $('#roomErrorTitle').text(info.title);
        $('#roomErrorDescription').text(info.desc);
        $('#roomErrorModal').addClass('open');
    }
    const HISTORY_GUARD_ACTIVE = 'active';
    const HISTORY_GUARD_EXIT = 'exit';
    let blockedHistoryRestore = false;
    function isBackForwardNavigation() {
        try {
            const entries = performance.getEntriesByType('navigation');
            if (entries.length > 0 && entries[0].type === 'back_forward') {
                return true;
            }
            const legacy = performance.navigation;
            return Boolean(legacy && legacy.type === 2);
        }
        catch {
            return false;
        }
    }
    function installBackNavigationGuard() {
        if (!code)
            return;
        try {
            const st = window.history.state;
            if (!st || st.dolpbrainGameGuard !== HISTORY_GUARD_ACTIVE) {
                window.history.replaceState({ dolpbrainGameGuard: HISTORY_GUARD_EXIT }, '', window.location.href);
                window.history.pushState({ dolpbrainGameGuard: HISTORY_GUARD_ACTIVE }, '', window.location.href);
            }
        }
        catch {
        }
    }
    function sendJoinOrReconnect() {
        if (!code || isIntentionalLeave || blockedHistoryRestore)
            return;
        hasRequestedJoinOnCurrentSocket = true;
        const saved = getSavedGameSession(code, playerColor);
        const expectedGameId = currentGameId !== null && currentGameId !== void 0 ? currentGameId : (saved ? saved.gameId : undefined);
        socket.emit('joinGame', {
            code,
            color: playerColor === 'white' ? 'w' : 'b',
            token: getToken(),
            username: getUsername(),
            gameId: expectedGameId,
            timeControl: isWhite ? requestedTimeControl : undefined,
        });
    }
    function performIntentionalLeave() {
        if (isIntentionalLeave)
            return;
        isIntentionalLeave = true;
        gameOver = true;
        freezeClocks();
        clearSelection();
        clearSavedGameSession();
        let navigated = false;
        const goHome = () => {
            if (navigated)
                return;
            navigated = true;
            window.location.replace('/');
        };
        if (socket && socket.connected) {
            socket.emit('leaveGame', goHome);
            setTimeout(goHome, 250);
        }
        else {
            goHome();
        }
    }
    function handleIntentionalLeave(e) {
        e.preventDefault();
        performIntentionalLeave();
    }
    socket.on('roomJoined', (state) => {
        currentGameId = state.gameId;
        saveGameSession({ code: state.code, color: playerColor, gameId: state.gameId });
        $('#liveBadge').html('<span class="pulse-dot"></span> Match Live').attr('class', 'badge badge-live');
        const oppName = playerColor === 'white' ? state.blackUsername : state.whiteUsername;
        if (oppName) {
            $('#opponentNameDisplay').text(oppName);
        }
        opponentConnected = playerColor === 'white' ? Boolean(state.blackConnected) : Boolean(state.whiteConnected);
        if (state.role === 'reconnected') {
            gameHasStarted = Boolean(state.started);
            if (gameHasStarted) {
                $('#inviteBox').hide();
            }
            clearSelection();
            game.reset();
            if (Array.isArray(state.moves)) {
                for (const m of state.moves) {
                    game.move(m);
                }
            }
            if (state.fen && game.fen() !== state.fen) {
                game.load(state.fen);
            }
            board.position(game.fen(), false);
            const prevMove = Array.isArray(state.moves) && state.moves.length > 0
                ? state.moves[state.moves.length - 1]
                : undefined;
            highlightLastMove(prevMove);
            applyServerClock(state.clock);
            updateStatus();
            showToast('Reconnected to match 🔄');
            return;
        }
        if (state.role === 'joined') {
            gameHasStarted = Boolean(state.started);
            if (gameHasStarted) {
                $('#inviteBox').hide();
            }
            applyServerClock(state.clock);
            updateStatus();
            return;
        }
        applyServerClock(state.clock);
    });
    socket.on('newMove', (move) => {
        clearSelection();
        const isCapture = !!game.get(move.to);
        game.move(move);
        board.position(game.fen());
        highlightLastMove(move);
        if (isCapture) {
            soundFX.playCapture();
        }
        else {
            soundFX.playMove();
        }
        if (game.in_check()) {
            soundFX.playCheck();
        }
        updateStatus();
    });
    socket.on('moveRejected', (data) => {
        clearSelection();
        if (data && data.fen) {
            game.load(data.fen);
            board.position(data.fen);
        }
        if (data && (data.reason === 'gameOver' || data.reason === 'noGame')) {
            gameOver = true;
            clearSavedGameSession();
        }
        if (data && data.clock) {
            applyServerClock(data.clock);
        }
        updateStatus();
    });
    socket.on('clockSync', (clock) => {
        applyServerClock(clock);
    });
    socket.on('startGame', (info) => {
        gameHasStarted = true;
        opponentConnected = true;
        if (info) {
            const oppName = playerColor === 'white' ? info.blackUsername : info.whiteUsername;
            if (oppName)
                $('#opponentNameDisplay').text(oppName);
            if (info.clock)
                applyServerClock(info.clock);
        }
        $('#inviteBox').slideUp();
        showToast('Match Started! Best of luck! ♟️');
        updateStatus();
    });
    socket.on('opponentConnection', (data) => {
        opponentConnected = Boolean(data && data.connected);
        if (data && data.username) {
            $('#opponentNameDisplay').text(data.username);
        }
        if (!gameOver && gameHasStarted) {
            updateStatus();
            showToast(opponentConnected ? 'Opponent reconnected 🔄' : 'Opponent reconnecting...');
        }
    });
    socket.on('gameOver', (over) => {
        gameOver = true;
        freezeClocks();
        clearSelection();
        clearSavedGameSession();
        endMessage = describe(over);
        updateStatus();
        showGameOverModal(endMessage, over.result);
    });
    socket.on('gameOverDisconnect', () => {
        gameOver = true;
        freezeClocks();
        clearSelection();
        clearSavedGameSession();
        updateStatus();
    });
    socket.on('joinError', (err) => {
        showRoomErrorModal(err);
    });
    socket.on('disconnect', () => {
        hasRequestedJoinOnCurrentSocket = false;
        if (!gameOver && !isIntentionalLeave && !blockedHistoryRestore) {
            $('#liveBadge').html('<span class="pulse-dot"></span> Reconnecting...').attr('class', 'badge badge-sky');
        }
    });
    socket.on('connect', () => {
        if (!hasRequestedJoinOnCurrentSocket && !isIntentionalLeave && !blockedHistoryRestore) {
            sendJoinOrReconnect();
        }
    });
    window.addEventListener('popstate', (e) => {
        const st = e.state;
        if (st && st.dolpbrainGameGuard === HISTORY_GUARD_ACTIVE)
            return;
        performIntentionalLeave();
    });
    window.addEventListener('pageshow', (e) => {
        if (!e.persisted)
            return;
        if (isIntentionalLeave || gameOver || blockedHistoryRestore || !getSavedGameSession(code, playerColor)) {
            blockedHistoryRestore = true;
            showRoomErrorModal('roomExpired');
            return;
        }
        hasRequestedJoinOnCurrentSocket = false;
        if (socket && socket.connected) {
            sendJoinOrReconnect();
        }
    });
    initThemeDropdowns();
    syncThemeDropdownUI(getTheme());
    $('#exitGameBtn, #modalPlayAgainBtn').on('click', handleIntentionalLeave);
    $('#roomErrorLobbyBtn').on('click', (e) => {
        e.preventDefault();
        clearSavedGameSession();
        window.location.replace('/');
    });
    $('#soundToggleBtn').on('click', () => {
        soundFX.toggle();
    });
    $('#flipBoardBtn').on('click', () => {
        board.flip();
        if (lastMove) {
            highlightLastMove(lastMove);
        }
        renderSelectionAndLegalMoves();
        renderCheckHighlight();
        showToast('Flipped board view 🔄');
    });
    $('#guidanceDotsBtn').on('click', () => {
        applyGuidanceStyle('dots');
    });
    $('#guidanceTilesBtn').on('click', () => {
        applyGuidanceStyle('tiles');
    });
    $('#copyRoomBtn, #copyShareLinkBtn, #copyInviteActionBtn').on('click', () => {
        copyToClipboard(joinLink, 'Invite link copied to clipboard! 📋');
    });
    $('#copyPgnBtn, #modalCopyPgnBtn').on('click', () => {
        const pgnText = game.pgn() || 'No moves played yet';
        copyToClipboard(pgnText, 'PGN notation copied to clipboard! 📋');
    });
    $('#gameOverModal').on('click', (e) => {
        if (e.target === e.currentTarget) {
            $('#gameOverModal').removeClass('open');
        }
    });
    if (isBackForwardNavigation() && !getSavedGameSession(code, playerColor)) {
        blockedHistoryRestore = true;
        showRoomErrorModal('roomExpired');
    }
    else {
        installBackNavigationGuard();
        if (code && socket.connected) {
            sendJoinOrReconnect();
        }
    }
})();
