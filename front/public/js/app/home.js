"use strict";
(function () {
    var _a;
    const errors = {
        invalidCode: 'Invalid invite code or game already in progress',
        codeInUse: 'That code is already being used by a live game',
        invalidUser: 'Could not identify you, please reload the page',
        server: 'Server error, please try again in a moment',
    };
    const coolNames = [
        'SkyKnight',
        'AquaPawn',
        'BreezeBishop',
        'CloudRook',
        'FrostKing',
        'ZephyrQueen',
        'AzureTactician',
        'SkyGambit',
        'OceanMaster',
        'BluePawn',
        'CirrusRook',
        'GlacierKnight',
    ];
    const prefixCodes = ['sky', 'blitz', 'dolp', 'cloud', 'breeze', 'chess'];
    let selectedTimeControl = 'rapid_10';
    const initialTheme = getTheme();
    applyTheme(initialTheme);
    initThemeDropdowns();
    syncThemeDropdownUI(initialTheme);
    const initialUser = getUsername();
    if (initialUser) {
        $('#usernameInput').val(initialUser);
        $('#nameBadge').text(initialUser);
    }
    const urlParams = new URLSearchParams(window.location.search);
    const prefillCode = urlParams.get('code');
    if (prefillCode) {
        $('#codeInput').val(prefillCode);
    }
    const err = urlParams.get('error');
    if (err) {
        $('#errorMessage').text((_a = errors[err]) !== null && _a !== void 0 ? _a : 'Something went wrong, please try again');
    }
    $('#usernameInput').on('input', () => {
        var _a;
        const val = String((_a = $('#usernameInput').val()) !== null && _a !== void 0 ? _a : '').trim();
        $('#nameBadge').text(val ? val.slice(0, 16) : 'Player');
    });
    $('#randomNameBtn').on('click', () => {
        const randomPick = coolNames[Math.floor(Math.random() * coolNames.length)] + Math.floor(Math.random() * 90 + 10);
        $('#usernameInput').val(randomPick);
        $('#nameBadge').text(randomPick);
    });
    $('#randomCodeBtn').on('click', () => {
        const prefix = prefixCodes[Math.floor(Math.random() * prefixCodes.length)];
        const code = `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
        $('#codeInput').val(code);
        $('#errorMessage').text('');
    });
    function normalizeTimeChoice(val) {
        return val === 'rapid_15' || val === 'blitz_5' ? val : 'rapid_10';
    }
    $('#timeControlGroup .time-option').on('click', function () {
        var _a;
        const nextChoice = normalizeTimeChoice(String((_a = $(this).attr('data-time-control')) !== null && _a !== void 0 ? _a : ''));
        selectedTimeControl = nextChoice;
        $('#timeControlGroup .time-option').each(function () {
            const isSelected = $(this).attr('data-time-control') === nextChoice;
            $(this).toggleClass('is-selected', isSelected).attr('aria-pressed', isSelected ? 'true' : 'false');
        });
    });
    function go(path) {
        var _a, _b;
        const code = String((_a = $('#codeInput').val()) !== null && _a !== void 0 ? _a : '').trim();
        if (!code) {
            $('#errorMessage').text('Please enter or generate a game room code');
            $('#codeInput').focus();
            return;
        }
        const enteredName = String((_b = $('#usernameInput').val()) !== null && _b !== void 0 ? _b : '').trim();
        setUsername(enteredName || 'Guest');
        getToken();
        clearSavedGameSession();
        const query = path === '/white'
            ? '?code=' + encodeURIComponent(code) + '&time=' + encodeURIComponent(selectedTimeControl)
            : '?code=' + encodeURIComponent(code);
        window.location.replace(path + query);
    }
    $('#createGame').on('click', () => go('/white'));
    $('#joinGame').on('click', () => go('/black'));
    $('#codeInput').on('keydown', (e) => {
        if (e.key === 'Enter') {
            go('/white');
        }
    });
})();
