// Content script for chess.com: when the game on the page is over, shows a floating
// "Review" button that opens the game in chessmen: chess review in a new tab.
(() => {
  const ID_RE = /\/game\/(?:(live|daily)\/)?(\d+)/;
  let curId = null, finished = false, lastCheck = 0, btn = null;
  // true once we've seen this game still going and then end: then you were (almost surely)
  // playing it, and chess.com puts your side at the bottom of the board
  let sawPlay = false, sawEnd = false;

  // When the extension is reloaded or updated, this copy of the script keeps running in chess.com
  // tabs that were already open, but it's cut off from the extension: chrome.runtime is gone, so
  // getURL / sendMessage would throw. Then it stops watching the page, and a button that's already
  // showing offers to reload the page instead (which loads the new copy of the script).
  const connected = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch { return false; } };
  let stopped = false;
  function disconnect() {
    if (stopped) return;
    stopped = true; obs.disconnect(); clearInterval(timer);
    if (btn) {
      btn.title = 'chessmen was updated: reload this page to use it';
      btn.querySelector('span').textContent = 'Reload page to review';
    }
  }

  const gameRef = () => {
    const m = location.pathname.match(ID_RE);
    return m ? { type: m[1] || '', id: m[2] } : null;
  };

  // chess.com's own JSON for a game: headers, moves (TCN-encoded) and clocks
  async function fetchGame(ref) {
    for (const type of ref.type ? [ref.type] : ['live', 'daily']) {
      try {
        const r = await fetch(`/callback/${type}/game/${ref.id}`, { credentials: 'include' });
        if (!r.ok) continue;
        const j = await r.json();
        if (j && j.game) return { type, game: j.game };
      } catch {}
    }
    return null;
  }

  async function check(force = false) {
    if (!connected()) { disconnect(); return; }
    const ref = gameRef();
    if (!ref) { curId = null; finished = false; hide(); return; }
    if (ref.id !== curId) { curId = ref.id; finished = false; sawPlay = sawEnd = false; hide(); force = true; }
    if (finished) { show(); return; }
    const now = Date.now();
    if (!force && now - lastCheck < 3000) return;
    lastCheck = now;
    const g = await fetchGame(ref);
    if (ref.id !== curId) return; // navigated away meanwhile
    if (g && (g.game.isFinished || (g.game.pgnHeaders && g.game.pgnHeaders.Result && g.game.pgnHeaders.Result !== '*'))) {
      finished = true; sawEnd = sawPlay; show();
    } else if (g) sawPlay = true;
  }

  // only what the review page needs (chess.com's game data has a lot more in it)
  const slim = g => g && { moveList: g.moveList, moveTimestamps: g.moveTimestamps, pgnHeaders: g.pgnHeaders };

  function boardFlipped() {
    const b = document.querySelector('wc-chess-board, chess-board, #board-single, #board-layout-chessboard .board');
    return !!(b && b.classList.contains('flipped'));
  }

  function show() {
    if (btn) { if (!btn.isConnected) document.body.appendChild(btn); return; }
    if (!connected()) { disconnect(); return; } // (the game can end while fetchGame is waiting)
    btn = document.createElement('button');
    btn.title = 'Review this game in chessmen: chess review';
    btn.innerHTML = `<img src="${chrome.runtime.getURL('icons/icon48.png')}" alt=""><span>Review</span>`;
    Object.assign(btn.style, {
      position: 'fixed', right: '20px', bottom: '20px', zIndex: 2147483647,
      display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 14px 8px 8px',
      background: '#1b1e25', color: '#fff', border: '2px solid #7b6cf6', borderRadius: '14px',
      font: '600 15px/1 system-ui, sans-serif', cursor: 'pointer', boxShadow: '0 4px 14px rgba(0,0,0,.45)',
    });
    btn.querySelector('img').style.cssText = 'width:32px;height:32px;display:block';
    btn.addEventListener('click', async () => {
      if (!connected()) { location.reload(); return; }
      const ref = gameRef(); if (!ref) return;
      const span = btn.querySelector('span'); span.textContent = 'Opening…';
      const g = await fetchGame(ref);
      const flip = boardFlipped(), h = (g && g.game.pgnHeaders) || {};
      const me = sawEnd ? (flip ? h.Black : h.White) || '' : '';
      try {
        const sent = chrome.runtime.sendMessage({
          type: 'review',
          payload: { id: ref.id, type: g ? g.type : ref.type, flip, me, game: g ? slim(g.game) : null },
        });
        if (sent && sent.catch) sent.catch(() => {}); // no reply is expected
      } catch { disconnect(); return; } // cut off while the game was loading
      setTimeout(() => { if (!stopped) span.textContent = 'Review'; }, 1500);
    });
    document.body.appendChild(btn);
  }
  function hide() { if (btn) btn.remove(); }

  // chess.com is a single-page app: watch for navigation and for the game-over dialog
  let lastUrl = location.href;
  const obs = new MutationObserver(() => {
    if (location.href !== lastUrl) { lastUrl = location.href; check(true); return; }
    if (!finished && curId && document.querySelector('.game-over-modal-content, [class*="game-over"], .game-result-component')) check();
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  // fallback in case the dialog's markup changes: look again now and then during a game
  const timer = setInterval(() => { if (curId && !finished) check(); }, 15000);
  check(true);
})();
