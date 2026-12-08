(function () {
  const errors: Record<string, string> = {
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

  const initialTheme = getTheme();
  applyTheme(initialTheme);
  initThemeDropdowns();
  syncThemeDropdownUI(initialTheme);

  const initialUser = getUsername();
  if (initialUser) {
    $('#usernameInput').val(initialUser);
    $('#nameBadge').text(initialUser);
  }

  // Check URL query parameters for pre-filled code or error
  const urlParams = new URLSearchParams(window.location.search);
  const prefillCode = urlParams.get('code');
  if (prefillCode) {
    $('#codeInput').val(prefillCode);
  }

  const err = urlParams.get('error');
  if (err) {
    $('#errorMessage').text(errors[err] ?? 'Something went wrong, please try again');
  }

  // Update badge as user types
  $('#usernameInput').on('input', () => {
    const val = String($('#usernameInput').val() ?? '').trim();
    $('#nameBadge').text(val ? val.slice(0, 16) : 'Player');
  });

  // Random nickname generator
  $('#randomNameBtn').on('click', () => {
    const randomPick = coolNames[Math.floor(Math.random() * coolNames.length)] + Math.floor(Math.random() * 90 + 10);
    $('#usernameInput').val(randomPick);
    $('#nameBadge').text(randomPick);
  });

  // Random room code generator
  $('#randomCodeBtn').on('click', () => {
    const prefix = prefixCodes[Math.floor(Math.random() * prefixCodes.length)];
    const code = `${prefix}-${Math.floor(100 + Math.random() * 900)}`;
    $('#codeInput').val(code);
    $('#errorMessage').text('');
  });

  function go(path: string) {
    const code = String($('#codeInput').val() ?? '').trim();
    if (!code) {
      $('#errorMessage').text('Please enter or generate a game room code');
      $('#codeInput').focus();
      return;
    }
    const enteredName = String($('#usernameInput').val() ?? '').trim();
    setUsername(enteredName || 'Guest');
    // Ensure guest token cookie is synced before navigating and clear prior tab room session.
    getToken();
    clearSavedGameSession();
    window.location.replace(path + '?code=' + encodeURIComponent(code));
  }

  $('#createGame').on('click', () => go('/white'));
  $('#joinGame').on('click', () => go('/black'));

  // Enter key trigger
  $('#codeInput').on('keydown', (e: any) => {
    if (e.key === 'Enter') {
      go('/white');
    }
  });
})();
