import { Chess } from './lib/chess.js';
import { OPENINGS } from './openings.js';

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const uciOf = m => m.from + m.to + (m.promotion || '');
const uciObj = u => { const o = { from: u.slice(0, 2), to: u.slice(2, 4) }; if (u[4]) o.promotion = u[4]; return o; };

// Opening book keyed by position (not move order), so transpositions still count as book.
// Maps every position reached along a book line to the name of the opening that ends there
// ('' for positions in the middle of a line). The lines are merged into a tree first, so each
// shared move is only played once; built while idle after startup, or on first use.
let BOOK = null;
function book() {
  if (BOOK) return BOOK;
  const root = { kids: new Map(), name: '' };
  for (const [name, line] of OPENINGS) {
    let node = root;
    for (const san of line.split(' ')) {
      if (!node.kids.has(san)) node.kids.set(san, { kids: new Map(), name: '' });
      node = node.kids.get(san);
    }
    node.name = name;
  }
  const map = new Map(), ch = new Chess();
  const walk = node => {
    for (const [san, kid] of node.kids) {
      try { ch.move(san); } catch { continue; }
      const k = posKey(ch.fen());
      if (kid.name || !map.has(k)) map.set(k, kid.name || map.get(k) || '');
      walk(kid);
      ch.undo();
    }
  };
  walk(root);
  return (BOOK = map);
}

/* ---------------- classification look ---------------- */
// chessmen's own look: rounded-square badges, standard annotation symbols (!!, !, ?!, ?, ??)
// and its own icons and colours.
const CLS = {
  brilliant: { label: 'Brilliant', color: '#e15fcf', sym: '!!', phrase: 'is brilliant' },
  great: { label: 'Great', color: '#4ea4f6', sym: '!', phrase: 'is a great move' },
  best: { label: 'Best', color: '#2fc483', icon: 'crown', phrase: 'is best' },
  excellent: { label: 'Excellent', color: '#5fbf96', icon: 'chevrons', phrase: 'is excellent' },
  good: { label: 'Good', color: '#7fa596', icon: 'check', phrase: 'is good' },
  book: { label: 'Book', color: '#9a8fc8', icon: 'book', phrase: 'is a book move' },
  inaccuracy: { label: 'Inaccuracy', color: '#e3b93f', sym: '?!', phrase: 'is an inaccuracy' },
  mistake: { label: 'Mistake', color: '#ee8434', sym: '?', phrase: 'is a mistake' },
  miss: { label: 'Miss', color: '#ef6496', icon: 'slash', phrase: 'is a miss' },
  blunder: { label: 'Blunder', color: '#e2444a', sym: '??', phrase: 'is a blunder' },
  forced: { label: 'Forced', color: '#868e9c', icon: 'lock', phrase: 'is forced' },
};
const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];
const LIST_BADGES = new Set(['brilliant', 'great', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder']);
const ICONS = {
  crown: '<path d="M5.6 16.4L4.6 8.3l4.2 3.3L12 5.9l3.2 5.7 4.2-3.3-1 8.1z" fill="#fff"/><rect x="5.6" y="17.3" width="12.8" height="1.9" rx=".9" fill="#fff"/>',
  chevrons: '<path d="M7.4 12.6L12 8l4.6 4.6M7.4 17.2L12 12.6l4.6 4.6" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="M7 12.5l3.3 3.3L17.2 9" stroke="#fff" stroke-width="2.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '<path d="M7.2 5.6h8.6c.8 0 1.4.6 1.4 1.4v11.4H8.6c-.8 0-1.4-.6-1.4-1.4z" fill="#fff"/><path d="M13.2 5.6v5.2l1.3-1 1.3 1V5.6" fill="CLR"/>',
  slash: '<circle cx="12" cy="12" r="5.4" stroke="#fff" stroke-width="2.3" fill="none"/><path d="M8.3 15.7l7.4-7.4" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/>',
  lock: '<rect x="7.2" y="11" width="9.6" height="7.4" rx="1.6" fill="#fff"/><path d="M9.4 11V9.3a2.6 2.6 0 0 1 5.2 0V11" stroke="#fff" stroke-width="2" fill="none"/>',
};
function badgeSVG(cls, size = 20) {
  const c = CLS[cls];
  const inner = c.sym
    ? `<text x="12" y="${c.sym.length > 1 ? 16.2 : 16.8}" text-anchor="middle" font-size="${c.sym.length > 1 ? 11.5 : 14}" font-weight="900" fill="#fff" font-family="Arial,Helvetica,sans-serif" letter-spacing="-0.5">${c.sym}</text>`
    : ICONS[c.icon].replace('CLR', c.color);
  return `<svg class="badge" width="${size}" height="${size}" viewBox="0 0 24 24" aria-label="${c.label}"><rect x=".5" y=".5" width="23" height="23" rx="6.5" fill="${c.color}"/>${inner}</svg>`;
}
// arrows on the board: the engine's best move, a line being explored, and the move that was played
const ARROW = { best: '#2fc483', line: '#4ea4f6', played: '#e2444a' };

/* ---------------- engine (Stockfish 18 lite, WebAssembly worker) ---------------- */
const ENGINE_START_MS = 60e3; // give up on an engine that hasn't started after a minute
const ENGINE_FAIL_MSG = 'The chess engine stopped working. Reload the page (F5) and try again. If it keeps happening, try an up-to-date Chrome, Edge or Firefox.';
// shown in the header when any engine fails to start or crashes
function engineFailed() {
  const el = document.getElementById('engineState'); if (!el) return;
  el.textContent = 'Engine failed — reload the page'; el.classList.remove('ok'); el.classList.add('bad');
}
class Engine {
  constructor({ hash = 64 } = {}) {
    this.hash = hash;
    this.worker = new Worker('lib/stockfish-18-lite-single.js');
    this.handler = null;
    this.running = false;
    this.worker.onmessage = e => {
      const t = typeof e.data === 'string' ? e.data : String(e.data);
      for (const l of t.split('\n')) if (l && this.handler) this.handler(l.trim());
    };
    this.queue = Promise.resolve();
    // Rejects if the worker crashes (or never gets going), so nothing waits on it forever.
    this.dead = new Promise((_, rej) => {
      this.die = msg => { this.die = () => {}; this.handler = null; this.running = false; try { this.worker.terminate(); } catch {} rej(new Error(msg)); };
      this.worker.onerror = e => { e.preventDefault(); this.die('engine crashed'); };
    });
    this.dead.catch(() => {});
    const slow = setTimeout(() => this.die('engine did not start'), ENGINE_START_MS);
    this.ready = Promise.race([this._init(), this.dead]).finally(() => clearTimeout(slow));
    this.ready.catch(engineFailed);
  }
  send(c) { this.worker.postMessage(c); }
  _until(pred) { return new Promise(res => { this.handler = l => { if (pred(l)) { this.handler = null; res(l); } }; }); }
  async _init() {
    let p = this._until(l => l === 'uciok'); this.send('uci'); await p;
    this.send('setoption name Hash value ' + this.hash);
    p = this._until(l => l === 'readyok'); this.send('isready'); await p;
  }
  stop() { if (this.running) this.send('stop'); }
  // clear the hash table so the same game always gets the same analysis
  newGame() {
    const run = async () => {
      await this.ready;
      const p = this._until(l => l === 'readyok'); this.send('ucinewgame'); this.send('isready');
      await Promise.race([p, this.dead]);
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
  // fen = the position to analyse. If base + moves are given, the engine is sent the whole
  // move history instead, so it can see repetitions (and avoid / aim for them).
  analyse(fen, { depth = 15, multipv = 2, onInfo, cancelled, base, moves } = {}) {
    const run = async () => {
      await this.ready;
      if (cancelled && cancelled()) return null;
      this.running = true;
      const turn = fen.split(' ')[1];
      const lines = [];
      const done = new Promise(res => {
        this.handler = l => {
          if (l.startsWith('info') && l.includes(' pv ') && l.includes(' score ')) {
            if (/ (lowerbound|upperbound)/.test(l)) return;
            const d = +(/ depth (\d+)/.exec(l) || [0, 0])[1];
            const k = +(/ multipv (\d+)/.exec(l) || [0, 1])[1];
            const sm = / score (cp|mate) (-?\d+)/.exec(l);
            if (!sm) return;
            let v = +sm[2]; if (turn === 'b') v = -v;
            const pv = l.split(' pv ')[1].trim().split(/\s+/).slice(0, 12);
            lines[k - 1] = { depth: d, cp: sm[1] === 'cp' ? v : null, mate: sm[1] === 'mate' ? v : null, pv };
            if (onInfo) onInfo(lines.filter(Boolean));
          } else if (l.startsWith('bestmove')) { this.handler = null; res(l.split(/\s+/)[1]); }
        };
      });
      this.send('setoption name MultiPV value ' + multipv);
      this.send(base && moves && moves.length ? `position fen ${base} moves ${moves.join(' ')}` : 'position fen ' + fen);
      this.send(depth ? 'go depth ' + depth : 'go infinite');
      let best;
      try { best = await Promise.race([done, this.dead]); } catch (e) { engineFailed(); throw e; }
      this.running = false;
      return { lines: lines.filter(Boolean), best };
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }
}
const engine = new Engine(); // explores lines you play on the board

// Game analysis runs on several single-threaded engines at once, each taking the next
// position. (Measured: 8 engines ≈ 4.5× faster than one; the multi-threaded Stockfish
// build was slower at these depths and gave different answers from run to run.)
const POOL_SIZE = clamp((navigator.hardwareConcurrency || 2) - 1, 1, 8);
let pool = null;
const getPool = () => (pool ||= Array.from({ length: POOL_SIZE }, () => new Engine({ hash: 16 })));
const stopPool = () => { if (pool) pool.forEach(e => e.stop()); };
// after a crash, throw the pool away so the next analysis starts fresh engines
const resetPool = () => { if (pool) pool.forEach(e => e.die('pool reset')); pool = null; };

/* ---------------- sound (synthesized with Web Audio, no files) ---------------- */
let actx = null, muted = store.get('cr.mute', false);
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
// a short "wood on wood" knock: filtered noise burst + falling sine thump
function knock(t, { freq = 170, dur = 0.07, gain = 0.5, noise = 0.6, band = 900 } = {}) {
  const c = actx, len = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const src = c.createBufferSource(); src.buffer = buf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = band; bp.Q.value = 1.2;
  const ng = c.createGain(); ng.gain.value = gain * noise;
  src.connect(bp).connect(ng).connect(c.destination); src.start(t);
  const o = c.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(freq * 1.6, t); o.frequency.exponentialRampToValueAtTime(freq, t + dur);
  const og = c.createGain(); og.gain.setValueAtTime(gain, t); og.gain.exponentialRampToValueAtTime(0.001, t + dur * 1.6);
  o.connect(og).connect(c.destination); o.start(t); o.stop(t + dur * 1.7);
}
function tone(t, f, dur, gain = 0.15, type = 'sine') {
  const c = actx, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
}
// (No recorded sound files: every sound is made here, so the app ships nothing with its own licence.)
function playSound(kind) {
  if (muted || !kind) return;
  const c = audio(); if (!c) return;
  const t = c.currentTime + 0.005;
  switch (kind) {
    case 'move': knock(t); break;
    case 'capture': knock(t, { freq: 130, gain: 0.7, band: 1500, noise: 0.95, dur: 0.09 }); knock(t + 0.035, { freq: 230, gain: 0.3, band: 2400, dur: 0.05 }); break;
    case 'castle': knock(t); knock(t + 0.11, { freq: 200, gain: 0.4 }); break;
    case 'check': knock(t, { gain: 0.4 }); tone(t + 0.01, 880, 0.2, 0.11, 'triangle'); break;
    case 'promote': knock(t); tone(t + 0.02, 660, 0.12, 0.09); tone(t + 0.1, 990, 0.2, 0.09); break;
    case 'end': knock(t); [523, 659, 784].forEach((f, i) => tone(t + 0.05 + i * 0.09, f, 0.5, 0.1, 'triangle')); break;
  }
}
function soundKind(m) {
  if (m.san.includes('#')) return 'end';
  if (m.san.includes('+')) return 'check';
  if (m.san.startsWith('O-O')) return 'castle';
  if (m.promotion) return 'promote';
  if (m.captured) return 'capture';
  return 'move';
}

/* ---------------- animation ---------------- */
const ANIM_MS = 160;
const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
function moveAnims(m, fwd) {
  const list = [];
  if (fwd) {
    const cap = m.captured ? { c: m.color === 'w' ? 'b' : 'w', t: m.captured, sq: (m.flags || '').includes('e') ? m.to[0] + m.from[1] : m.to } : null;
    list.push({ from: m.from, to: m.to, cap });
  } else list.push({ from: m.to, to: m.from });
  if (m.piece === 'k' && Math.abs(m.from.charCodeAt(0) - m.to.charCodeAt(0)) === 2) {
    const r = m.to[1], ks = m.to[0] === 'g', rf = (ks ? 'h' : 'a') + r, rt = (ks ? 'f' : 'd') + r;
    list.push(fwd ? { from: rf, to: rt } : { from: rt, to: rf });
  }
  return list;
}
const fxFor = (m, fwd) => ({ anims: moveAnims(m, fwd), sound: fwd ? soundKind(m) : 'move' });
function animate(list) {
  if (reduceMotion) return;
  const scale = boardEl.clientWidth / 800;
  for (const a of list) {
    const img = boardEl.querySelector(`.sq[data-sq="${a.to}"] .pc:not(.fade)`); if (!img) continue;
    const [x1, y1] = sqCenter(a.from), [x2, y2] = sqCenter(a.to);
    img.style.transition = 'none'; img.style.zIndex = 4;
    img.style.transform = `translate(${(x1 - x2) * scale}px, ${(y1 - y2) * scale}px)`;
    img.getBoundingClientRect(); // commit start position
    img.style.transition = `transform ${ANIM_MS}ms cubic-bezier(.3,.7,.4,1)`;
    img.style.transform = '';
    img.addEventListener('transitionend', () => { img.style.zIndex = ''; }, { once: true });
  }
}

/* ---------------- state ---------------- */
const S = {
  game: null, results: [], shown: null, review: null, stats: null,
  ply: 0, variation: null, selected: null,
  flipped: false, showArrow: store.get('cr.arrow', false),
  view: 'load', tab: store.get('cr.tab', 'chesscom'),
  // what's in the search box: the last name searched (cr.q.*), else your account (cr.u.*).
  // Searching a name doesn't make it yours: you confirm that with "Yes, that's me".
  uname: Object.fromEntries(['chesscom', 'lichess'].map(t => [t, store.get('cr.q.' + t, '') || store.get('cr.u.' + t, '')])),
  pgnText: '', list: [], listMsg: '', listFor: '', listUser: '', // listUser: whose games the list shows
  depth: store.get('cr.depth', 18),
  analysing: false, runToken: null, progress: 0,
  live: null, error: '',
  retry: null, // retrying a mistake from the review (see startRetry)
};

/* ---------------- PGN parsing ---------------- */
// A new game starts at a tag line ([White "..."], any tag) that follows move text, or after
// a line that ends with a result (1-0, 0-1, 1/2-1/2, *), so files without [Event] tags or
// with no tags at all still split correctly.
function splitPgns(text) {
  const games = []; let cur = [], hasMoves = false;
  const close = () => { if (cur.length) games.push(cur.join('\n')); cur = []; hasMoves = false; };
  for (const line of text.replace(/\r/g, '').split('\n')) {
    const isTag = /^\s*\[[A-Za-z]\w*\s+"/.test(line);
    if (isTag && hasMoves) close();
    cur.push(line);
    if (!isTag && line.trim()) {
      hasMoves = true;
      if (/(^|\s)(1-0|0-1|1\/2-1\/2|\*)\s*$/.test(line)) close();
    }
  }
  close();
  return games.map(s => s.trim()).filter(s => /\d\.\s*\S/.test(s) || /\[/.test(s));
}
function parseGame(raw) {
  const text = raw.replace(/\r/g, '').trim();
  const headers = {};
  // tags can share a line ([White "A"][Black "B"]). Comments are matched too and left as
  // they are, so {[Note "x"]} in the move text isn't taken for a tag, while a brace inside a
  // tag's value ([Event "Blitz {x}"]) doesn't start a comment.
  let body = text.replace(/\{[^}]*\}|\[([A-Za-z]\w*)\s+"((?:[^"\\]|\\.)*)"\]/g, (all, k, v) => {
    if (k === undefined) return all;
    headers[k] = v.replace(/\\"/g, '"'); return ' ';
  });
  const clocks = [...body.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map(m => m[1]);
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let prev; do { prev = body; body = body.replace(/\([^()]*\)/g, ' '); } while (body !== prev);
  body = body.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ');
  // "1. ... e5" (Black to move first) leaves a lone "..." behind: it isn't a move
  const tokens = body.split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*|\.+|…)$/.test(t));
  const startFen = headers.FEN || START_FEN;
  const ch = new Chess(startFen);
  const moves = [], fens = [ch.fen()];
  for (let tok of tokens) {
    tok = tok.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/e\.p\.$/, '');
    if (!tok) continue;
    if (/^(--|Z0|0000|null)$/i.test(tok)) throw new Error(`This PGN has a null move (${moveLabel(ch.fen(), tok)}), which is only used in analysis notes. Remove it and the moves after it, then try again.`);
    let mv;
    try { mv = ch.move(tok); } catch { throw new Error(`Couldn't read the move ${moveLabel(ch.fen(), tok)}: it isn't legal in that position.`); }
    moves.push({ color: mv.color, from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, promotion: mv.promotion, san: mv.san, flags: mv.flags });
    fens.push(ch.fen());
  }
  if (!moves.length) throw new Error('No moves found in this PGN.');
  let opening = headers.Opening || '';
  if (!opening && headers.ECOUrl) opening = decodeURIComponent(headers.ECOUrl.split('/').pop()).replace(/-\d+\..*$/, '').replace(/-/g, ' ');
  const tc = (headers.TimeControl || '').split('+')[0];
  return {
    headers, moves, fens, startFen, sans: moves.map(m => m.san), opening,
    clocks: clocks.length === moves.length ? clocks : null,
    initClock: /^\d+$/.test(tc) ? +tc : null,
    white: headers.White || 'White', black: headers.Black || 'Black',
    whiteElo: headers.WhiteElo && headers.WhiteElo !== '?' ? headers.WhiteElo : '',
    blackElo: headers.BlackElo && headers.BlackElo !== '?' ? headers.BlackElo : '',
    result: headers.Result || (text.match(/(1-0|0-1|1\/2-1\/2)\s*$/) || [])[1] || '*',
  };
}

/* ---------------- evaluation math ---------------- */
const cpWp = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
const lineWp = l => (l.mate != null ? (l.mate > 0 ? 100 : 0) : cpWp(l.cp));
const posWp = r => (!r ? 50 : r.term ? r.wp : r.lines[0] ? lineWp(r.lines[0]) : 50);
const fmtCp = (cp, dp = 2) => (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(dp);
function lineEval(l) {
  if (!l) return null;
  if (l.mate != null) return { wp: l.mate > 0 ? 100 : 0, text: 'M' + Math.abs(l.mate), bar: 'M' + Math.abs(l.mate), white: l.mate > 0 };
  return { wp: cpWp(l.cp), text: fmtCp(l.cp), bar: (Math.abs(l.cp) / 100).toFixed(1), white: l.cp >= 0 };
}
function resEval(r) {
  if (!r) return null;
  if (r.term === 'mate') return { wp: r.wp, text: r.wp > 50 ? '1-0' : '0-1', bar: r.wp > 50 ? '1-0' : '0-1', white: r.wp > 50 };
  if (r.term === 'draw') return { wp: 50, text: '½-½', bar: '½', white: true };
  return lineEval(r.lines[0]);
}
// position identity for repetition: board, side to move, castling rights, en passant
const posKey = fen => fen.split(' ').slice(0, 4).join(' ');
// ply i of game g is a draw by threefold repetition or the 50-move rule
function isRuleDraw(g, i) {
  const fen = g.fens[i];
  if (+fen.split(' ')[4] >= 100) return true;
  const k = posKey(fen); let n = 0;
  for (let j = 0; j <= i; j++) if (posKey(g.fens[j]) === k && ++n >= 3) return true;
  return false;
}
async function evalPosition(g, i, depth, eng = engine, cancelled) {
  const fen = g.fens[i], ch = new Chess(fen);
  if (ch.isCheckmate()) return { term: 'mate', wp: ch.turn() === 'w' ? 0 : 100, lines: [] };
  // A repetition / 50-move draw only ends the game if it's the final position. If play went
  // on (the draw wasn't claimed, as in many over-the-board games), analyse it normally: the
  // engine still sees the move history, so it knows the draw is available.
  const last = i === g.fens.length - 1;
  if (ch.isStalemate() || ch.isInsufficientMaterial() || (last && isRuleDraw(g, i))) return { term: 'draw', wp: 50, lines: [] };
  // fresh hash for every position, so each result depends only on the position + depth
  await eng.newGame();
  const r = await eng.analyse(fen, { depth, multipv: 2, cancelled, base: g.startFen, moves: g.moves.slice(0, i).map(uciOf) });
  if (!r) return null; // cancelled before it started
  return { lines: r.lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10) })) };
}

function isSacrifice(fenAfter, m) {
  const piece = m.promotion || m.piece;
  if (piece === 'p' || piece === 'k') return false;
  const capVal = m.captured ? PIECE_VAL[m.captured] : 0;
  // material the opponent can win on that square, playing out the whole exchange
  // (so exchange sacrifices, x-rays and pinned defenders are all counted correctly)
  return see(new Chess(fenAfter), m.to) - capVal >= 2;
}
// Static exchange evaluation: what the side to move gains by capturing on `sq`, each side
// always using its least valuable piece and free to stop when continuing would lose.
const ATT_ORDER = { p: 1, n: 3, b: 3.1, r: 5, q: 9, k: 100 };
function see(ch, sq, depth = 0) {
  if (depth > 12) return 0;
  const caps = ch.moves({ verbose: true }).filter(x => x.to === sq && x.captured);
  if (!caps.length) return 0;
  const x = caps.reduce((a, b) => (ATT_ORDER[b.piece] < ATT_ORDER[a.piece] ? b : a));
  const gain = PIECE_VAL[x.captured] + (x.promotion ? PIECE_VAL[x.promotion] - 1 : 0);
  ch.move(x);
  const v = Math.max(0, gain - see(ch, sq, depth + 1));
  ch.undo();
  return v;
}

// Each position gets one fixed-depth search, which can misjudge sharp positions. When the
// move actually played was the engine's own top choice, the next position's eval saw one
// move further, so use it instead (working back from the end keeps the evals consistent).
// Returns a copy of the results with the top line's score corrected this way; this is what
// the eval bar, graph and move labels show. The raw results are kept for the cache.
function adjustResults(g, res) {
  const out = res.slice();
  for (let i = g.moves.length - 1; i >= 0; i--) {
    const r = res[i], b = r && !r.term && r.lines && r.lines[0], nx = out[i + 1];
    if (!b || !nx || b.pv[0] !== uciOf(g.moves[i])) continue;
    const stm = g.fens[i].split(' ')[1]; // side to move at position i
    let cp = null, mate = null, pv = [b.pv[0]];
    if (nx.term === 'mate') mate = stm === 'w' ? 1 : -1;
    else if (nx.term === 'draw') cp = 0;
    else if (nx.lines && nx.lines[0]) {
      const n0 = nx.lines[0];
      pv = [b.pv[0], ...n0.pv].slice(0, 10);
      if (n0.mate != null) {
        // mate counts the mating side's moves: one more if that side is the one to move here
        const matingIsStm = (n0.mate > 0) === (stm === 'w');
        mate = n0.mate + (matingIsStm ? Math.sign(n0.mate) : 0);
      } else cp = n0.cp;
    } else continue;
    out[i] = { ...r, lines: [{ ...b, cp, mate, pv }, ...r.lines.slice(1)] };
  }
  return out;
}

// most win chance (in %) a book move may give away and still be "book": 7% is about 0.75
// pawns in an equal position. At depth 18 mainlines (Najdorf, Italian, Ruy Lopez…) stay
// book; dubious gambits are flagged: Englund 1...e5 (~7.3), King's Gambit 2.f4 (~7.8),
// Latvian 2...f5 (~8.2) as inaccuracies, Halloween 4.Nxe5 and 1.g4 (~13) as mistakes.
// Raise to about 9 to let the King's Gambit / Englund / Latvian count as book again.
const BOOK_MAX_LOSS = 7;
function classifyGame(g, res) {
  const out = [];
  const wp = adjustResults(g, res).map(posWp);
  let inBook = true, opening = '';
  const BK = book();
  for (let i = 0; i < g.moves.length; i++) {
    const m = g.moves[i], white = m.color === 'w';
    const pov = x => (white ? x : 100 - x);
    const before = res[i];
    const bl = before.lines || [], best = bl[0];
    const uci = uciOf(m);
    const wpBest = pov(wp[i]), wpAfter = pov(wp[i + 1]);
    // the engine's choice, or a move that turned out clearly better than what it expected
    const mates = m.san.includes('#');
    const engineBest = !!best && best.pv[0] === uci;
    const isBest = engineBest || mates || wpAfter - wpBest >= 2;
    const loss = isBest ? 0 : Math.max(0, wpBest - wpAfter);
    let cls = null;
    // The book lists every named line, dubious gambits and traps included, so a book move
    // only counts as "book" if the engine finds it sound too. One that gives away more than
    // BOOK_MAX_LOSS is judged like any other move, and ends the book for the rest of the game
    // (the opening's name is still kept, so "Halloween Gambit" etc. still shows).
    const bk = inBook ? BK.get(posKey(g.fens[i + 1])) : undefined;
    if (bk) opening = bk;
    if (bk !== undefined && loss < BOOK_MAX_LOSS) cls = 'book';
    else inBook = false;
    // the only legal move: nothing to judge (left out of accuracy, see gameStats)
    if (!cls && new Chess(g.fens[i]).moves().length === 1) cls = 'forced';
    if (!cls) {
      // a sacrifice is brilliant unless the game was already won anyway, except when the
      // sacrifice is the engine's choice and it keeps a forced mate going
      const al = res[i + 1] && res[i + 1].lines && res[i + 1].lines[0];
      const keepsMate = isBest && !!al && al.mate != null && (al.mate > 0) === white;
      const sac = (isBest || loss < 2) && (wpBest < 97 || keepsMate) && wpAfter >= 45 && isSacrifice(g.fens[i + 1], m);
      const recapture = i > 0 && g.moves[i - 1].captured && g.moves[i - 1].to === m.to;
      if (sac) cls = 'brilliant';
      else if (engineBest && !mates && bl[1] && pov(lineWp(best)) - pov(lineWp(bl[1])) >= 15 && wpAfter >= 35 && !recapture && !new Chess(g.fens[i]).inCheck()) cls = 'great';
      else if (isBest) cls = 'best';
      else if (loss < 2) cls = 'excellent';
      else if (loss < 5) cls = 'good';
      else if (loss < 10) cls = 'inaccuracy';
      else if (loss < 20) cls = 'mistake';
      else cls = 'blunder';
      if (['inaccuracy', 'mistake', 'blunder'].includes(cls) && i > 0 && out[i - 1].loss >= 10 && wpBest >= 60 && wpAfter >= 30 && loss >= 8) cls = 'miss';
    }
    let bestSan = null;
    if (best) { try { bestSan = new Chess(g.fens[i]).move(uciObj(best.pv[0])).san; } catch {} }
    // a move labelled "Book" doesn't cost accuracy, even if the engine slightly prefers another
    const acc = isBest || cls === 'book' ? 100 : clamp(103.1668 * Math.exp(-0.04354 * loss) - 3.1669, 0, 100);
    out.push({ cls, loss, acc, isBest, bestUci: best ? best.pv[0] : null, bestSan, opening });
  }
  return out;
}
function gameStats(g, review) {
  const st = {};
  for (const c of ['w', 'b']) {
    const accs = review.filter((r, i) => g.moves[i].color === c && r.cls !== 'forced').map(r => r.acc);
    const counts = Object.fromEntries(ORDER.map(k => [k, 0]));
    review.forEach((r, i) => { if (g.moves[i].color === c) counts[r.cls]++; });
    let acc = null;
    if (accs.length) {
      const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
      const harm = accs.length / accs.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
      acc = 0.75 * mean + 0.25 * harm;
    }
    st[c] = { acc, counts };
  }
  return st;
}

/* ---------------- position helpers ---------------- */
const baseP = () => (S.variation ? S.variation.base : S.ply);
const inVar = () => S.view !== 'train' && S.variation && S.variation.idx > 0;
const training = () => S.view === 'train';
function curFen() {
  if (training()) return T.card ? T.fen : START_FEN;
  if (S.retry) return S.retry.fen;
  if (!S.game) return START_FEN;
  return S.variation ? S.variation.fens[S.variation.idx] : S.game.fens[S.ply];
}
function curLastMove() {
  if (training()) return T.card ? T.last : null;
  if (S.retry) return S.retry.last;
  if (!S.game) return null;
  if (inVar()) return S.variation.moves[S.variation.idx - 1];
  const p = baseP(); return p > 0 ? S.game.moves[p - 1] : null;
}
// evals to display: corrected ones once analysis is done, raw ones while it runs
const shown = () => S.shown || S.results;
function curReview() { if (!S.review || inVar() || training() || S.retry) return null; const p = baseP(); return p > 0 ? S.review[p - 1] : null; }
function curLines() {
  if (training() || S.retry) return null; // they'd give the answer away
  if (inVar()) return S.live && S.live.fen === curFen() ? S.live.lines : null;
  const r = shown()[baseP()]; return r ? r.lines : null;
}
function curEval() {
  if (!S.game || training() || S.retry) return null; // no eval while training: it would give the answer away
  if (inVar()) {
    const ch = new Chess(curFen());
    if (ch.isCheckmate()) return resEval({ term: 'mate', wp: ch.turn() === 'w' ? 0 : 100 });
    if (ch.isStalemate() || ch.isInsufficientMaterial()) return resEval({ term: 'draw' });
    const l = curLines(); return l && l[0] ? lineEval(l[0]) : null;
  }
  return resEval(shown()[baseP()]);
}
function moveLabel(fenBefore, san) {
  const [, turn, , , , full] = fenBefore.split(' ');
  return `${full}${turn === 'w' ? '.' : '...'} ${san}`;
}
function formatLine(fen, sans) {
  let [, turn, , , , full] = fen.split(' '); full = +full;
  const out = [];
  sans.forEach((s, i) => {
    if (turn === 'w') out.push(`${full}. ${s}`); else { out.push(i === 0 ? `${full}... ${s}` : s); full++; }
    turn = turn === 'w' ? 'b' : 'w';
  });
  return out.join(' ');
}
function pvSans(fen, pv, max = 8) {
  const c = new Chess(fen), sans = [];
  for (const u of pv.slice(0, max)) { try { sans.push(c.move(uciObj(u)).san); } catch { break; } }
  return sans;
}

/* ---------------- board ---------------- */
const boardEl = $('#board'), arrowsEl = $('#arrows');
let squares = [];
function buildBoard() {
  boardEl.querySelectorAll('.sq').forEach(n => n.remove());
  squares = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const file = S.flipped ? 7 - col : col, rank = S.flipped ? row + 1 : 8 - row;
    const sq = 'abcdefgh'[file] + rank;
    const el = document.createElement('div');
    el.className = 'sq ' + ((file + rank) % 2 === 0 ? 'l' : 'd');
    el.dataset.sq = sq;
    el._coords = (col === 0 ? `<span class="coord r">${rank}</span>` : '') + (row === 7 ? `<span class="coord f">${'abcdefgh'[file]}</span>` : '');
    boardEl.insertBefore(el, arrowsEl);
    squares.push(el);
  }
}
function sqCenter(sq) {
  const f = sq.charCodeAt(0) - 97, r = +sq[1];
  const col = S.flipped ? 7 - f : f, row = S.flipped ? r - 1 : 8 - r;
  return [col * 100 + 50, row * 100 + 50];
}
function sqAt(x, y) {
  const rc = boardEl.getBoundingClientRect();
  const col = Math.floor((x - rc.left) / rc.width * 8), row = Math.floor((y - rc.top) / rc.height * 8);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  const f = S.flipped ? 7 - col : col, r = S.flipped ? row + 1 : 8 - row;
  return 'abcdefgh'[f] + r;
}
function renderBoard(anims) {
  const animating = !!(anims && anims.length) && !reduceMotion;
  const capAt = {};
  if (animating) for (const a of anims) if (a.cap) capAt[a.cap.sq] = a.cap;
  const ch = new Chess(curFen());
  const last = curLastMove(), rv = curReview();
  const hlColor = rv ? CLS[rv.cls].color : null;
  const targets = S.selected ? ch.moves({ square: S.selected, verbose: true }).map(m => m.to) : [];
  const checkSq = ch.inCheck() ? findKing(ch, ch.turn()) : null;
  for (const el of squares) {
    const sq = el.dataset.sq, p = ch.get(sq);
    let h = '';
    // the last move's squares are highlighted; the square it went to is framed in its grade's colour
    if (last && (sq === last.from || sq === last.to)) h += `<div class="hl"></div>`;
    if (hlColor && last && sq === last.to) h += `<div class="hlto" style="--g:${hlColor}"></div>`;
    if (sq === S.selected) h += '<div class="hl sel"></div>';
    if (sq === checkSq) h += '<div class="check"></div>';
    h += el._coords;
    if (capAt[sq]) h += `<img class="pc fade" src="lib/pieces/${capAt[sq].c}${capAt[sq].t.toUpperCase()}.svg" draggable="false" alt="">`;
    if (p) h += `<img class="pc" src="lib/pieces/${p.color}${p.type.toUpperCase()}.svg" draggable="false" alt="">`;
    if (targets.includes(sq)) h += p ? '<div class="ring"></div>' : '<div class="dot"></div>';
    if (rv && last && sq === last.to) h += `<div class="sqbadge"${animating ? ` style="animation-delay:${ANIM_MS - 20}ms"` : ''}>${badgeSVG(rv.cls, 40)}</div>`;
    el.innerHTML = h;
  }
  renderArrows();
  if (animating) animate(anims);
}
function findKing(ch, color) {
  const b = ch.board();
  for (const row of b) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
}
function arrowSVG(from, to, color) {
  const [x1, y1] = sqCenter(from), [x2, y2] = sqCenter(to);
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const w = 15, hw = 38, head = 40;
  const sx = x1 + ux * 18, sy = y1 + uy * 18, ex = x2 - ux * head, ey = y2 - uy * head, tx = x2 - ux * 6, ty = y2 - uy * 6;
  const pts = [[sx + px * w / 2, sy + py * w / 2], [ex + px * w / 2, ey + py * w / 2], [ex + px * hw / 2, ey + py * hw / 2], [tx, ty],
    [ex - px * hw / 2, ey - py * hw / 2], [ex - px * w / 2, ey - py * w / 2], [sx - px * w / 2, sy - py * w / 2]];
  return `<polygon points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="${color}" opacity=".82"/>`;
}
function renderArrows() {
  let h = '';
  if (training()) {
    for (const a of T.card ? T.arrows : []) h += arrowSVG(a.u.slice(0, 2), a.u.slice(2, 4), a.color);
    arrowsEl.innerHTML = h; return;
  }
  if (S.retry) {
    for (const a of S.retry.arrows) h += arrowSVG(a.u.slice(0, 2), a.u.slice(2, 4), a.color);
    arrowsEl.innerHTML = h; return;
  }
  const rv = curReview();
  if (rv && rv.bestUci && !['best', 'brilliant', 'great', 'book', 'forced'].includes(rv.cls)) {
    const u = rv.bestUci; h += arrowSVG(u.slice(0, 2), u.slice(2, 4), ARROW.best);
  }
  if (S.showArrow) {
    const l = curLines();
    if (l && l[0] && l[0].pv[0]) { const u = l[0].pv[0]; h += arrowSVG(u.slice(0, 2), u.slice(2, 4), ARROW.line); }
  }
  arrowsEl.innerHTML = h;
}

/* drag & click to explore */
let drag = null;
boardEl.addEventListener('pointerdown', e => {
  const canMove = training() ? !!T.card && (T.phase === 'ask' || T.phase === 'wrong')
    : S.retry ? ['ask', 'wrong', 'shown'].includes(S.retry.phase) : S.game && !S.analysing;
  if (!canMove || e.button !== 0 || promoEl) return;
  const sq = sqAt(e.clientX, e.clientY); if (!sq) return;
  const ch = new Chess(curFen());
  if (S.selected && S.selected !== sq && ch.moves({ square: S.selected, verbose: true }).some(m => m.to === sq)) { doMove(S.selected, sq); return; }
  const p = ch.get(sq);
  if (p && p.color === ch.turn()) {
    const wasSel = S.selected === sq;
    S.selected = sq; renderBoard();
    const img = boardEl.querySelector(`.sq[data-sq="${sq}"] .pc`);
    if (!img) return;
    const ghost = img.cloneNode(); ghost.className = 'ghost';
    const size = boardEl.clientWidth / 8; ghost.style.width = ghost.style.height = size + 'px';
    ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
    document.body.appendChild(ghost); img.style.opacity = '0';
    drag = { from: sq, ghost, wasSel, moved: false };
    boardEl.setPointerCapture(e.pointerId);
  } else if (S.selected) { S.selected = null; renderBoard(); }
});
boardEl.addEventListener('pointermove', e => {
  if (!drag) return;
  drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; drag.moved = true;
});
const endDrag = e => {
  if (!drag) return;
  const d = drag; drag = null; d.ghost.remove();
  const to = sqAt(e.clientX, e.clientY);
  const ch = new Chess(curFen());
  if (to && to !== d.from && ch.moves({ square: d.from, verbose: true }).some(m => m.to === to)) { doMove(d.from, to, false); return; }
  if (d.wasSel && to === d.from && !d.moved) S.selected = null;
  renderBoard();
};
boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', endDrag);
// Trackpads send many small wheel events per swipe: add them up and step at most one move
// per WHEEL_GAP ms, so one flick moves a few moves rather than racing to the end.
const WHEEL_STEP = 60, WHEEL_GAP = 80;
let wheelAcc = 0, wheelLast = 0, wheelStepAt = 0;
boardEl.addEventListener('wheel', e => {
  // the trainer has no moves to step through, and a retry shouldn't end by accident: scroll normally
  if (!S.game || training() || S.retry) return;
  e.preventDefault();
  const now = performance.now();
  if (now - wheelLast > 250) wheelAcc = 0; // a new gesture
  wheelLast = now;
  wheelAcc += e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
  if (Math.abs(wheelAcc) < WHEEL_STEP || now - wheelStepAt < WHEEL_GAP) return;
  step(wheelAcc > 0 ? 1 : -1);
  wheelAcc = 0; wheelStepAt = now;
}, { passive: false });

/* promotion picker: the four pieces stacked on the promotion square's file, like on most chess sites */
let promoEl = null;
function closePromo() { if (promoEl) { promoEl.remove(); promoEl = null; } }
function askPromotion(from, to, color, slide) {
  closePromo();
  const [x, y] = sqCenter(to), atTop = y < 400;
  const wrap = document.createElement('div');
  wrap.className = 'promo-wrap';
  wrap.innerHTML = `<div class="promo${atTop ? '' : ' up'}" style="left:${(x - 50) / 8}%">${['q', 'n', 'r', 'b']
    .map(t => `<button data-promo="${t}" title="${{ q: 'Queen', n: 'Knight', r: 'Rook', b: 'Bishop' }[t]}"><img src="lib/pieces/${color}${t.toUpperCase()}.svg" alt="" draggable="false"></button>`).join('')}</div>`;
  wrap.addEventListener('click', e => {
    const b = e.target.closest('[data-promo]');
    closePromo();
    if (b) doMove(from, to, slide, b.dataset.promo); else { S.selected = null; renderBoard(); }
  });
  boardEl.appendChild(wrap);
  promoEl = wrap;
}

function doMove(from, to, slide = true, promo = null) {
  const fen = curFen(), ch = new Chess(fen), p = ch.get(from);
  const o = { from, to };
  if (p && p.type === 'p' && (to[1] === '8' || to[1] === '1')) {
    if (!promo) { askPromotion(from, to, p.color, slide); return; }
    o.promotion = promo;
  }
  let mv; try { mv = ch.move(o); } catch { S.selected = null; renderBoard(); return; }
  S.selected = null;
  if (training()) { trainMove(mv, ch.fen(), slide); return; }
  if (S.retry) { retryMove(mv, ch.fen(), slide); return; }
  const rec = { color: mv.color, from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, promotion: mv.promotion, san: mv.san, flags: mv.flags };
  const fx = { anims: slide ? moveAnims(rec, true) : moveAnims(rec, true).slice(1), sound: soundKind(rec) };
  const same = gm => gm && gm.from === mv.from && gm.to === mv.to && (gm.promotion || '') === (mv.promotion || '');
  if (!S.variation || S.variation.idx === 0) {
    const p0 = baseP();
    if (same(S.game.moves[p0])) { S.variation = null; S.ply = p0 + 1; onPosChange(fx); return; }
    S.variation = { base: p0, moves: [rec], fens: [fen, ch.fen()], idx: 1 };
  } else {
    const v = S.variation; v.moves.length = v.idx; v.fens.length = v.idx + 1; v.moves.push(rec); v.fens.push(ch.fen()); v.idx++;
  }
  if (S.view === 'summary') S.view = 'review';
  onPosChange(fx);
}

/* ---------------- live engine (for explored lines) ---------------- */
let liveTok = 0, liveRaf = 0;
function updateLive() {
  const tok = ++liveTok;
  // never touch the engine while the game itself is being analysed: stopping it would
  // cut the current position's search short and save a shallow result
  if (S.analysing || training() || S.retry) return; // the trainer (and retry) use the engine itself to check moves
  if (!inVar()) { engine.stop(); return; }
  const fen = curFen();
  if (new Chess(fen).isGameOver()) { engine.stop(); return; }
  if (S.live && S.live.fen !== fen) S.live = null;
  engine.stop();
  const v = S.variation;
  engine.analyse(fen, {
    depth: 22, multipv: 2, cancelled: () => tok !== liveTok,
    base: S.game.startFen, moves: [...S.game.moves.slice(0, v.base), ...v.moves.slice(0, v.idx)].map(uciOf),
    onInfo: lines => {
      if (tok !== liveTok) return;
      S.live = { fen, lines, depth: lines[0] ? lines[0].depth : 0 };
      if (!liveRaf) liveRaf = requestAnimationFrame(() => { liveRaf = 0; renderEval(); renderArrows(); const el = $('#elines'); if (el) el.innerHTML = linesHTML(); const vc = $('#vchip'), ev = curEval(); if (vc) vc.innerHTML = ev ? chip(ev) : ''; });
    },
  }).catch(() => { const el = $('#elines'); if (el && tok === liveTok) el.innerHTML = `<div class="eline muted">${esc(ENGINE_FAIL_MSG)}</div>`; });
}

/* ---------------- side widgets ---------------- */
function renderEval() {
  $('#evalbar').style.visibility = training() || S.retry ? 'hidden' : '';
  const e = curEval(), fill = $('#evalfill'), txt = $('#evaltext');
  const wp = e ? e.wp : 50;
  fill.style.height = wp + '%';
  fill.style.top = S.flipped ? '0' : ''; fill.style.bottom = S.flipped ? '' : '0';
  if (!e) { txt.textContent = ''; return; }
  txt.textContent = e.bar;
  const atWhite = e.white;
  // label sits at the end of the bar belonging to the side that is better
  const atBottom = atWhite !== S.flipped;
  txt.className = 'evaltext ' + (atWhite ? 'on-w' : 'on-b') + (atBottom ? ' bot' : ' top');
}
function fmtClock(c) {
  if (c == null) return '';
  let secs;
  if (typeof c === 'number') secs = c;
  else { const p = c.split(':').map(Number); secs = p.reduce((a, b) => a * 60 + b, 0); }
  const h = Math.floor(secs / 3600), m = Math.floor(secs % 3600 / 60), s = secs % 60;
  const ss = secs < 20 ? s.toFixed(1).padStart(4, '0') : String(Math.floor(s)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function clockAt(color) {
  const g = S.game; if (!g || !g.clocks || training()) return null;
  const p = baseP(); let c = g.initClock;
  for (let i = 0; i < p; i++) if (g.moves[i].color === color) c = g.clocks[i];
  return c;
}
function materialDiff(fen) {
  const ch = new Chess(fen); let d = 0;
  for (const row of ch.board()) for (const p of row) if (p) d += (p.color === 'w' ? 1 : -1) * PIECE_VAL[p.type];
  return d;
}
function renderPlayers() {
  const g = training() ? null : S.game;
  const fen = curFen(), turn = fen.split(' ')[1], diff = materialDiff(fen);
  const bar = color => {
    let name = g ? (color === 'w' ? g.white : g.black) : (color === 'w' ? 'White' : 'Black');
    if (training() && T.card) name = color === T.card.color ? 'You' : 'Opponent';
    const elo = g ? (color === 'w' ? g.whiteElo : g.blackElo) : '';
    const adv = color === 'w' ? diff : -diff;
    const clk = clockAt(color);
    const acc = g && S.stats && S.stats[color].acc != null ? `<span class="pacc">${S.stats[color].acc.toFixed(1)}</span>` : '';
    return `<div class="avatar ${color}"><img src="lib/pieces/${color}P.svg" alt=""></div>
      <div class="pname">${esc(name)}</div>${elo ? `<div class="prating">(${esc(elo)})</div>` : ''}
      ${adv > 0 ? `<div class="padv">+${adv}</div>` : ''}${acc}
      ${clk != null ? `<div class="clock ${color}${g && turn === color ? ' active' : ''}">${fmtClock(clk)}</div>` : ''}`;
  };
  $('#playerTop').innerHTML = bar(S.flipped ? 'w' : 'b');
  $('#playerBottom').innerHTML = bar(S.flipped ? 'b' : 'w');
}

function drawGraph() {
  const el = $('#graph'); if (!el || !S.game) return;
  const W = el.clientWidth || 400, H = el.clientHeight || 90, n = S.game.fens.length;
  const xs = i => (n <= 1 ? 0 : i / (n - 1) * W);
  const pts = [];
  const R = shown();
  for (let i = 0; i < n; i++) if (R[i]) pts.push([xs(i), H - posWp(R[i]) / 100 * H]);
  let h = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
  if (pts.length) {
    h += `<path d="M0,${H} ${pts.map(p => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0].toFixed(1)},${H} Z" fill="#e8e6f1"/>`;
  }
  h += `<line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#6b7180" stroke-width="1" stroke-dasharray="3 3"/>`;
  const cx = xs(baseP());
  h += `<line x1="${cx}" y1="0" x2="${cx}" y2="${H}" stroke="#8b7ff7" stroke-width="2"/>`;
  if (S.review) S.review.forEach((r, i) => {
    if (!['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(r.cls)) return;
    const x = xs(i + 1), y = H - posWp(R[i + 1]) / 100 * H;
    h += `<circle cx="${x.toFixed(1)}" cy="${clamp(y, 5, H - 5).toFixed(1)}" r="4.5" fill="${CLS[r.cls].color}" stroke="#1b1e25" stroke-width="1.5"/>`;
  });
  el.innerHTML = h + '</svg>';
}

/* ---------------- panel ---------------- */
const panel = $('#panelBody');
const avatarHTML = () => `<div class="coach-av"><img src="lib/pieces/wN.svg" alt=""></div>`;
const chip = e => `<span class="chip ${e.white ? 'w' : 'b'}">${esc(e.text)}</span>`;

function linesHTML() {
  const l = curLines(), fen = curFen();
  if (!l || !l.length) {
    if (inVar() && !new Chess(fen).isGameOver()) return '<div class="eline muted">Engine thinking…</div>';
    return '';
  }
  return l.slice(0, 2).map(x => {
    const e = lineEval(x);
    return `<div class="eline">${chip(e)}<span>${esc(formatLine(fen, pvSans(fen, x.pv)))}</span></div>`;
  }).join('') + (inVar() && S.live ? `<div class="edepth">depth ${S.live.depth}</div>` : '');
}

function coachHTML() {
  const g = S.game;
  if (S.retry) return retryHTML();
  if (inVar()) {
    const v = S.variation;
    return `<div class="coach">${avatarHTML()}<div class="bubble">
      <div class="ctitle"><span>Exploring a line</span><span id="vchip" class="chipwrap">${curEval() ? chip(curEval()) : ''}</span></div>
      <div class="csub vline">${esc(formatLine(v.fens[0], v.moves.slice(0, v.idx).map(m => m.san)))}</div>
      <button class="btn-sm" data-action="backToGame">Back to game</button></div></div>`;
  }
  const p = baseP();
  if (p === 0) {
    const op = g.opening || (S.review && S.review.length ? S.review.filter(r => r.opening).map(r => r.opening).pop() : '');
    return `<div class="coach">${avatarHTML()}<div class="bubble"><div class="ctitle"><span>${esc(op || 'Starting position')}</span></div>
      <div class="csub">Step through with ← → or click any move.</div></div></div>`;
  }
  const m = g.moves[p - 1], r = S.review ? S.review[p - 1] : null;
  const lbl = moveLabel(g.fens[p - 1], m.san);
  if (!r) return `<div class="coach">${avatarHTML()}<div class="bubble"><div class="ctitle"><span><b>${esc(lbl)}</b></span></div></div></div>`;
  const C = CLS[r.cls];
  let sub = '';
  if (m.san.includes('#')) sub = 'Checkmate.';
  else if (r.cls === 'brilliant') sub = 'A strong sacrifice — the engine agrees it works.';
  else if (r.cls === 'great') sub = 'The only good move here. Every alternative was clearly worse.';
  else if (r.cls === 'book') sub = esc(r.opening || 'A well-known opening move.');
  else if (r.cls === 'forced') sub = 'The only legal move.';
  else if (r.cls === 'miss') sub = `The opponent's last move was an error, and this doesn't punish it. Best was <b>${esc(r.bestSan)}</b>.`;
  else if (!r.isBest && r.bestSan) sub = `The best move was <b>${esc(r.bestSan)}</b>.`;
  const white = m.color === 'w';
  const R = shown();
  const al = R[p] && R[p].lines ? R[p].lines[0] : null;
  const bl = R[p - 1] && R[p - 1].lines ? R[p - 1].lines[0] : null;
  const matesFor = (l, w) => l && l.mate != null && (l.mate > 0) === w;
  if (!r.isBest && matesFor(al, !white) && !matesFor(bl, !white)) sub += ' This allows a forced mate.';
  if (!r.isBest && matesFor(bl, white) && !matesFor(al, white)) sub += ` There was a forced mate in ${Math.abs(bl.mate)}.`;
  const ev = resEval(R[p]);
  return `<div class="coach">${avatarHTML()}<div class="bubble" style="--g:${C.color}">
    <div class="ctitle">${badgeSVG(r.cls, 24)}<span><b>${esc(m.san)}</b> <span style="color:${C.color}">${C.phrase}</span></span>${ev ? chip(ev) : ''}</div>
    ${sub ? `<div class="csub">${sub}</div>` : ''}
    ${canRetry() ? '<div class="tbtns"><button class="btn-sm go" data-action="retry" title="Find a better move yourself (R)">Retry</button></div>' : ''}</div></div>`;
}

function movesHTML() {
  const g = S.game; let h = '<div class="moves" id="moves">';
  const startBlack = g.moves[0].color === 'b';
  let i = 0, num = +g.fens[0].split(' ')[5];
  const cell = k => {
    if (k >= g.moves.length) return '<span></span>';
    const r = S.review ? S.review[k] : null;
    const cur = !inVar() && baseP() === k + 1 ? ' cur' : '';
    const b = r && LIST_BADGES.has(r.cls) ? badgeSVG(r.cls, 16) : '';
    return `<span class="mv${cur}" data-ply="${k + 1}">${b}${esc(g.moves[k].san)}</span>`;
  };
  if (startBlack) { h += `<div class="mrow"><span class="mnum">${num}.</span><span class="mv dim">…</span>${cell(0)}</div>`; i = 1; num++; }
  for (; i < g.moves.length; i += 2, num++) h += `<div class="mrow"><span class="mnum">${num}.</span>${cell(i)}${cell(i + 1)}</div>`;
  return h + `<div class="result">${esc(g.result)}</div></div>`;
}

function summaryHTML() {
  const g = S.game, st = S.stats;
  const op = g.opening || (S.review.filter(r => r.opening).map(r => r.opening).pop() || '');
  let rows = '';
  const cnt = (c, k) => `<span class="cn${st[c].counts[k] ? '' : ' zero'}">${st[c].counts[k]}</span>`;
  for (const k of ORDER) if (k !== 'forced' || st.w.counts[k] + st.b.counts[k]) rows += `<div class="crow">
    <span class="cl">${badgeSVG(k, 20)}<span>${CLS[k].label}</span></span>${cnt('w', k)}${cnt('b', k)}</div>`;
  const acc = (c, name) => {
    const a = st[c].acc;
    return `<div class="accbox"><div class="accwho"><span class="pdot ${c}"></span><span>${esc(name)}</span></div>
      <div class="accnum">${a != null ? a.toFixed(1) : '–'}</div><div class="accbar"><i style="width:${a != null ? a.toFixed(1) : 0}%"></i></div></div>`;
  };
  return `<div class="summary">
    <div id="graph" class="graph" title="Click to jump to a move"></div>
    <div class="sec-h">Accuracy</div>
    <div class="acc-row">${acc('w', g.white)}${acc('b', g.black)}</div>
    <div class="counts"><div class="crow chead"><span></span><span>White</span><span>Black</span></div>${rows}</div>
    ${op ? `<div class="opening"><span class="muted">Opening</span> ${esc(op)}</div>` : ''}
    ${trainSummaryHTML()}
    <button class="btn-main" data-action="startReview">Start Review</button>
  </div>`;
}

function loadHTML() {
  const t = S.tab;
  const tabs = [['chesscom', 'Chess.com'], ['lichess', 'Lichess'], ['pgn', 'PGN / File']]
    .map(([k, l]) => `<button class="tab${t === k ? ' on' : ''}" data-tab="${k}">${l}</button>`).join('');
  let body = '';
  if (t === 'pgn') {
    body = `<textarea id="pgnText" placeholder="Paste a PGN here…" spellcheck="false">${esc(S.pgnText)}</textarea>
      <div class="row"><button class="btn-sm" data-action="file">Open .pgn file</button><button class="btn-main small" data-action="analyzePgn">Analyze</button></div>`;
  } else {
    body = `<div class="row"><input id="uname" placeholder="${t === 'chesscom' ? 'Chess.com' : 'Lichess'} username" value="${esc(S.uname[t])}" autocomplete="off" spellcheck="false">
      <button class="btn-main small" data-action="fetch">Find games</button></div>`;
  }
  const showList = S.list.length && S.listFor === t;
  const list = showList ? `<div class="glist">${S.list.map((g, i) => gameItemHTML(g, i)).join('')}</div>` : '';
  // whose games these are, and whether that's you (only your games feed the opening trainer)
  let who = '';
  if (showList && S.listUser && t !== 'pgn') {
    const mine = store.get('cr.u.' + t, ''), lu = esc(S.listUser);
    if (!mine) who = `<div class="msg acct">Is <b>${lu}</b> you? <button class="btn-sm" data-action="setMe">Yes, that's me</button>
      <span class="muted small">Your own games then go to the opening trainer, and the board turns to your side.</span></div>`;
    else if (mine.toLowerCase() === S.listUser.toLowerCase()) who = `<div class="msg acct ok">These are your games. <button class="linkbtn" data-action="clearMe">Not me</button></div>`;
    else who = `<div class="msg acct">These are <b>${lu}</b>'s games. You are <b>${esc(mine)}</b>. <button class="linkbtn" data-action="setMe">Actually, I'm ${lu}</button></div>`;
  }
  const depths = [[12, 'Fast'], [15, 'Standard'], [18, 'Deep'], [20, 'Maximum']]
    .map(([d, l]) => `<option value="${d}"${S.depth === d ? ' selected' : ''}>${l} (depth ${d})</option>`).join('');
  return `<div class="load">
    <div class="tabs">${tabs}</div>${body}
    ${S.listMsg && S.listFor === t ? `<div class="msg">${esc(S.listMsg)}</div>` : ''}
    ${S.error ? `<div class="msg err">${esc(S.error)}</div>` : ''}
    ${who}${list}
    <label class="depth">Analysis <select id="depthSel">${depths}</select></label>
    <p class="hint">Tip: you can also drop a .pgn file anywhere on this page. Everything runs locally with Stockfish 18.</p>
  </div>`;
}
function gameItemHTML(g, i) {
  const me = (S.listUser || '').toLowerCase(); // win / loss as seen by the player whose games these are
  let out = '';
  const res = g.result;
  if (me && (g.white.toLowerCase() === me || g.black.toLowerCase() === me)) {
    const isW = g.white.toLowerCase() === me;
    out = res === '1/2-1/2' ? 'draw' : (res === '1-0') === isW ? 'win' : res === '*' ? '' : 'loss';
  }
  const sym = { win: '+', loss: '−', draw: '=' }[out] || '';
  const date = g.date ? g.date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
  return `<div class="gitem" data-game="${i}">
    <span class="gtc">${esc(g.tc || '')}</span>
    <div class="gpl"><div><i class="pdot w"></i>${esc(g.white)} <span class="muted">${g.wr ? '(' + esc(g.wr) + ')' : ''}</span></div>
      <div><i class="pdot b"></i>${esc(g.black)} <span class="muted">${g.br ? '(' + esc(g.br) + ')' : ''}</span></div></div>
    <div class="gres"><span class="rs ${out}">${sym}</span><span class="muted">${esc(res === '1/2-1/2' ? '½-½' : res)}</span><span class="muted small">${esc(date)}</span></div>
  </div>`;
}

function renderPanel() {
  const v = S.view;
  $('#newBtn').hidden = (v === 'load' && !S.game) || v === 'train';
  if (v === 'train') panel.innerHTML = trainHTML();
  else if (v === 'load') panel.innerHTML = loadHTML();
  else if (v === 'analyzing') {
    const n = S.game.fens.length;
    panel.innerHTML = `<div class="analyzing">${avatarHTML()}<div class="an-title">Analyzing your game…</div>
      <div class="prog"><div id="progFill" style="width:${S.progress / n * 100}%"></div></div>
      <div class="an-sub" id="progText">Position ${S.progress} of ${n} · depth ${S.depth}</div>
      <div id="graph" class="graph"></div>
      <button class="btn-sm" data-action="cancel">Cancel</button></div>`;
    drawGraph();
  } else if (v === 'summary') { panel.innerHTML = summaryHTML(); drawGraph(); }
  else if (v === 'review') {
    const old = $('#moves'), st = old ? old.scrollTop : 0;
    panel.innerHTML = `<div class="review">${coachHTML()}<div id="elines" class="elines">${linesHTML()}</div>
      <div id="graph" class="graph"></div>${movesHTML()}</div>`;
    drawGraph();
    const mv = $('#moves'); if (mv) { mv.scrollTop = st; const c = mv.querySelector('.mv.cur'); if (c) scrollIntoViewIfNeeded(c, mv); }
  }
  renderNav();
}
function scrollIntoViewIfNeeded(el, box) {
  const er = el.getBoundingClientRect(), br = box.getBoundingClientRect();
  if (er.top < br.top) box.scrollTop -= br.top - er.top + 8;
  else if (er.bottom > br.bottom) box.scrollTop += er.bottom - br.bottom + 8;
}
function renderNav() {
  const dis = !S.game || training();
  document.querySelectorAll('#navBar button[data-nav]').forEach(b => { b.disabled = dis; });
  $('#mistakeBtn').disabled = dis || !S.review || !S.review.some((_, k) => isMistake(k));
  const due = dueCount(), tb = $('#trainBtn');
  tb.innerHTML = training() ? 'Close trainer' : `Trainer${due ? `<span class="dueN">${due}</span>` : ''}`;
  tb.title = training() ? '' : due ? `${due} opening card${due > 1 ? 's' : ''} to review` : 'Opening trainer';
  tb.disabled = S.analysing;
  $('#arrowBtn').classList.toggle('on', S.showArrow);
  $('#soundBtn').innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/>${muted
    ? '<path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'
    : '<path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linecap="round"/>'}</svg>`;
  $('#soundBtn').classList.toggle('muted', muted);
}
function toggleSound() { muted = !muted; store.set('cr.mute', muted); renderNav(); if (!muted) playSound('move'); }
function renderAll() { renderBoard(); renderPlayers(); renderEval(); renderPanel(); }
function onPosChange(fx) {
  closePromo();
  renderBoard(fx && fx.anims); renderPlayers(); renderEval(); updateLive();
  if (fx) playSound(fx.sound);
  if (S.view === 'review') renderPanel(); else drawGraph();
}

/* ---------------- navigation ---------------- */
function step(d) {
  if (!S.game || training()) return;
  if (S.retry) { const k = S.retry.k; endRetry(); S.ply = k; } // stepping leaves the retry
  let fx = null;
  if (S.variation) {
    const v = S.variation;
    if (d > 0 && v.idx < v.moves.length) { fx = fxFor(v.moves[v.idx], true); v.idx++; }
    else if (d < 0) {
      if (v.idx > 0) { fx = fxFor(v.moves[v.idx - 1], false); v.idx--; }
      if (v.idx === 0) { S.variation = null; S.ply = v.base; }
    } else return;
  } else {
    if (d > 0 && S.ply < S.game.moves.length) {
      fx = fxFor(S.game.moves[S.ply], true); S.ply++;
      if (S.ply === S.game.moves.length && S.game.result !== '*') fx.sound = 'end';
    } else if (d < 0 && S.ply > 0) { S.ply--; fx = fxFor(S.game.moves[S.ply], false); }
    else return;
  }
  S.selected = null; onPosChange(fx);
}
function goPly(p) {
  if (!S.game || training()) return;
  p = clamp(p, 0, S.game.moves.length);
  if (S.retry) { endRetry(); S.variation = null; S.selected = null; S.ply = p; buildBoard(); onPosChange(); return; }
  if (!S.variation && Math.abs(p - S.ply) === 1) { step(p - S.ply); return; }
  S.variation = null; S.selected = null; S.ply = p; onPosChange();
}
// the side whose mistakes "next mistake" jumps between: you if we know your username,
// otherwise whoever is at the bottom of the board
const reviewSide = () => (S.game && myColor(S.game)) || (S.flipped ? 'b' : 'w');
const isMistake = k => !!S.review && TRAIN_CLS.includes(S.review[k].cls) && S.game.moves[k].color === reviewSide();
// jump to the position right after the next (dir 1) or previous (dir -1) mistake
// (past the last one it starts again from the first)
function jumpMistake(dir = 1) {
  if (!S.review || training()) return false;
  // while retrying, the board shows the position before the mistake: count from the mistake itself
  const p = S.retry ? S.retry.k + 1 : baseP(), n = S.game.moves.length;
  const find = k => { while (k >= 0 && k < n && !isMistake(k)) k += dir; return k; };
  let k = find(dir > 0 ? p : p - 2); // move k leads to ply k + 1
  if (k < 0 || k >= n) k = find(dir > 0 ? 0 : n - 1);
  if (k < 0 || k >= n) return false;
  endRetry();
  if (S.view === 'summary') S.view = 'review';
  goPly(k + 1);
  if (S.view === 'review') renderPanel();
  return true;
}
/* ---------------- retry a mistake ---------------- */
// From the review: back to the position before a mistake, to find a better move yourself.
// The engine's lines and the eval bar are hidden meanwhile. A move counts as right like in the
// trainer: the engine's choice, its 2nd choice if about as good, or any move it checks and finds
// about as good (CHECK_TOL).
const retryAnswers = k => {
  const res = S.results[k], lines = (res && res.lines) || [];
  if (!lines[0]) return [];
  const pov = x => (S.game.moves[k].color === 'w' ? x : 100 - x), bestWp = pov(lineWp(lines[0]));
  return lines.filter(l => bestWp - pov(lineWp(l)) <= ALT_TOL).map(l => l.pv[0]).filter(u => u !== uciOf(S.game.moves[k]));
};
function canRetry() {
  if (S.view !== 'review' || inVar() || S.retry || S.analysing) return false;
  const r = curReview();
  return !!r && TRAIN_CLS.includes(r.cls) && retryAnswers(baseP() - 1).length > 0;
}
const retryStartFen = R => S.game.fens[R.k];
const retryPrev = R => (R.k ? S.game.moves[R.k - 1] : null);
function startRetry() {
  if (!canRetry()) return;
  const k = baseP() - 1, g = S.game, color = g.moves[k].color;
  closePromo(); liveTok++; engine.stop();
  S.variation = null; S.selected = null; S.ply = k;
  S.retry = { k, color, phase: 'ask', answers: retryAnswers(k), arrows: [], san: '', tok: null, shown: false, flipBefore: S.flipped };
  S.retry.fen = retryStartFen(S.retry); S.retry.last = retryPrev(S.retry);
  // face the side that has to find the move
  if (S.flipped !== (color === 'b')) { S.flipped = color === 'b'; buildBoard(); }
  renderBoard(S.retry.last ? moveAnims(S.retry.last, true) : null); renderPlayers(); renderEval(); renderPanel();
}
// leave retry mode (the caller puts the board where it wants it)
function endRetry() {
  const R = S.retry; if (!R) return;
  S.retry = null; closePromo();
  if (S.flipped !== R.flipBefore) { S.flipped = R.flipBefore; buildBoard(); }
}
function retryWrong(mv) {
  const R = S.retry;
  R.phase = 'wrong'; R.fen = retryStartFen(R); R.last = retryPrev(R);
  R.arrows = mv ? [{ u: uciOf(mv), color: ARROW.played }] : [];
  renderBoard(); renderPlayers(); renderPanel();
}
function retryRight() { S.retry.phase = 'right'; S.retry.arrows = []; renderPanel(); }
function retryMove(mv, fenAfter, slide) {
  const R = S.retry, uci = uciOf(mv);
  const anims = slide ? moveAnims(mv, true) : moveAnims(mv, true).slice(1);
  R.fen = fenAfter; R.last = mv; R.arrows = []; R.san = mv.san;
  renderBoard(anims); renderPlayers(); playSound(soundKind(mv));
  if (R.phase === 'shown') { if (R.answers.includes(uci)) retryRight(); else retryWrong(mv); return; }
  if (uci === uciOf(S.game.moves[R.k])) { retryWrong(mv); return; } // the move from the game
  if (R.answers.includes(uci) || new Chess(fenAfter).isCheckmate()) { retryRight(); return; }
  // some other move: compare it with the engine's choice, both searched the same way
  R.phase = 'checking'; renderPanel();
  const tok = R.tok = {}, cancelled = () => S.retry !== R || R.tok !== tok;
  const best = new Chess(retryStartFen(R)); best.move(uciObj(R.answers[0]));
  Promise.all([wpAfterMove(fenAfter, R.color, cancelled), wpAfterMove(best.fen(), R.color, cancelled)]).then(([mine, theirs]) => {
    if (cancelled()) return;
    if (mine != null && theirs != null && theirs - mine < CHECK_TOL) { R.answers.push(uci); retryRight(); }
    else retryWrong(mv);
  }, () => {
    // the engine crashed: the move can't be checked, so take it back
    if (cancelled()) return;
    R.phase = 'ask'; R.fen = retryStartFen(R); R.last = retryPrev(R);
    renderBoard(); renderPlayers(); renderPanel();
  });
}
function retryAction(a) {
  const R = S.retry;
  if (a === 'retry') startRetry();
  else if (!R) return;
  else if (a === 'retryShow') {
    R.tok = null; R.phase = 'shown'; R.shown = true; R.fen = retryStartFen(R); R.last = retryPrev(R);
    R.arrows = [{ u: R.answers[0], color: ARROW.best }];
    renderBoard(); renderPlayers(); renderPanel();
  } else if (a === 'retryBack') { endRetry(); goPly(R.k + 1); renderPanel(); }
  else if (a === 'retryNext') { endRetry(); S.ply = R.k + 1; if (!jumpMistake(1)) goPly(R.k + 1); }
}
function retryHTML() {
  const R = S.retry, g = S.game, side = R.color === 'w' ? 'White' : 'Black';
  const played = g.moves[R.k].san, cls = S.review[R.k].cls;
  let bestSan = ''; try { bestSan = new Chess(retryStartFen(R)).move(uciObj(R.answers[0])).san; } catch {}
  const back = '<button class="btn-sm" data-action="retryBack">Back to game</button>';
  const show = '<button class="btn-sm" data-action="retryShow">Show answer</button>';
  const more = S.review.some((_, k) => k !== R.k && isMistake(k));
  let title, sub, btns;
  if (R.phase === 'ask') {
    title = `<span>Retry: find a better move for ${side}</span>`;
    sub = `In the game ${side} played <b>${esc(played)}</b> here, ${CLS[cls].phrase.replace(/^is /, '')}.`;
    btns = show + back;
  } else if (R.phase === 'checking') {
    title = '<span>Checking your move…</span>';
    sub = `<b>${esc(R.san)}</b> isn't the engine's first choice, so it's checking whether it's just as good.`;
    btns = back;
  } else if (R.phase === 'right') {
    title = `${badgeSVG('best', 24)}<span><b>${esc(R.san)}</b> ${R.shown ? 'is the move' : 'is right!'}</span>`;
    sub = R.san !== bestSan ? `The engine's top choice was <b>${esc(bestSan)}</b>, but yours is about as good.` : R.shown ? '' : 'That\'s the engine\'s choice.';
    btns = (more ? '<button class="btn-sm go" data-action="retryNext" data-primary>Next mistake</button>' : '') + back;
  } else if (R.phase === 'wrong') {
    title = `${badgeSVG('miss', 24)}<span><b>${esc(R.san)}</b> isn't it</span>`;
    sub = R.san === played ? 'That\'s the move from the game. Try another one.' : 'Not as good as the best move here. Try another one.';
    btns = show + back;
  } else {
    title = `<span>The move here is <b>${esc(bestSan)}</b></span>`;
    sub = 'Play it on the board.';
    btns = back;
  }
  return `<div class="coach">${avatarHTML()}<div class="bubble"><div class="ctitle">${title}</div>
    ${sub ? `<div class="csub">${sub}</div>` : ''}<div class="tbtns">${btns}</div></div></div>`;
}
function flip() {
  closePromo(); S.flipped = !S.flipped; buildBoard(); renderBoard(); renderPlayers(); renderEval();
  if (S.view === 'summary') renderPanel(); // the "add to trainer" button names the side at the bottom
}

/* ---------------- analysis flow ---------------- */
// Analyse every position of game on the engine pool: each engine keeps taking the next
// unanalysed position until none are left. Returns the results (unfinished if cancelled).
async function analyseAll(game, depth, cancelled, onResult) {
  const n = game.fens.length, res = new Array(n);
  let next = 0;
  await Promise.all(getPool().map(async eng => {
    while (next < n && !cancelled()) {
      const i = next++;
      const r = await evalPosition(game, i, depth, eng, cancelled);
      if (cancelled()) return;
      res[i] = r;
      if (onResult) onResult(i, r);
    }
  }));
  return res;
}
async function startAnalysis(game, flipForBlack = false) {
  stopScan('Scan stopped because a game analysis started.'); // both need the engine pool
  S.runToken = null; engine.stop(); stopPool(); S.retry = null;
  if (training()) { T.card = null; T.session = null; }
  S.game = game; S.results = new Array(game.fens.length); S.shown = null; S.review = null; S.stats = null;
  S.ply = 0; S.variation = null; S.selected = null; S.live = null; S.error = '';
  S.flipped = flipForBlack; S.view = 'analyzing'; S.progress = 0; S.trainNote = null;
  buildBoard(); renderAll();
  const key = CACHE_PREFIX + hash(game.fens.join('|') + '|' + S.depth);
  const cached = store.get(key, null);
  if (cached && cached.length === game.fens.length) { S.results = cached; finishAnalysis(); return; }
  const token = S.runToken = {};
  S.analysing = true; renderNav();
  const n = game.fens.length, depth = S.depth;
  const onResult = (i, r) => {
    S.results[i] = r; S.progress++;
    if (S.view === 'analyzing') {
      const f = $('#progFill'), t = $('#progText');
      if (f) f.style.width = (S.progress / n * 100) + '%';
      if (t) t.textContent = `Position ${S.progress} of ${n} · depth ${depth}`;
      drawGraph();
    }
    if (i === baseP()) renderEval();
  };
  try { await analyseAll(game, depth, () => S.runToken !== token, onResult); }
  catch {
    if (S.runToken !== token) return;
    resetPool(); cancelAnalysis(); S.error = ENGINE_FAIL_MSG; renderPanel();
    return;
  }
  if (S.runToken !== token) return;
  S.analysing = false;
  saveResults(key, S.results);
  finishAnalysis();
}
// Bump the version when saved results from older builds should no longer be trusted
// (v1 could save searches that were cut short by navigating during analysis; v3 analyses
// every position with a fresh hash table, so its numbers differ slightly from v2's; v4 analyses
// repetitions that the players played on through instead of scoring them as draws).
const CACHE_PREFIX = 'cr.res4.';
function purgeOldCache() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cr.res') && !k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
  } catch {}
  store.set('cr.keys', store.get('cr.keys', []).filter(k => k.startsWith(CACHE_PREFIX)));
}
function saveResults(key, results) {
  const keys = store.get('cr.keys', []).filter(k => k !== key);
  keys.push(key);
  while (keys.length > 60) store.del(keys.shift());
  if (!store.set(key, results)) { while (keys.length > 1) { store.del(keys.shift()); if (store.set(key, results)) break; } }
  store.set('cr.keys', keys);
}
function finishAnalysis() {
  S.analysing = false;
  S.shown = adjustResults(S.game, S.results);
  S.review = classifyGame(S.game, S.results);
  S.stats = gameStats(S.game, S.review);
  // your own games (the username matches) feed the opening trainer automatically
  const col = myColor(S.game);
  if (col) S.trainNote = addGameToTrainer(S.game, S.results, S.review, col);
  S.view = 'summary';
  renderAll();
}
function cancelAnalysis() {
  S.runToken = null; S.analysing = false; engine.stop(); stopPool(); S.retry = null;
  S.game = null; S.results = []; S.shown = null; S.review = null; S.stats = null; S.view = 'load';
  S.flipped = false; // the empty board faces White again, whichever game was cancelled
  buildBoard(); renderAll();
}

function loadPgnText(text) {
  S.error = '';
  // whatever happens next, a list left over from an earlier multi-game file no longer applies
  if (S.listFor === 'pgn') { S.list = []; S.listMsg = ''; }
  const games = splitPgns(text);
  if (!games.length) { S.error = 'That doesn\'t look like a PGN.'; renderPanel(); return; }
  if (games.length > 1) {
    S.tab = 'pgn'; S.listFor = 'pgn'; S.listMsg = `${games.length} games in this file — pick one.`;
    S.list = games.map(pgn => {
      const hd = k => (pgn.match(new RegExp(`\\[${k}\\s+"([^"]*)"\\]`)) || [])[1] || '';
      const d = hd('UTCDate') || hd('Date');
      return { pgn, white: hd('White') || 'White', black: hd('Black') || 'Black', wr: hd('WhiteElo'), br: hd('BlackElo'), result: hd('Result') || (pgn.match(/(1-0|0-1|1\/2-1\/2)\s*$/) || [])[1] || '*', tc: hd('TimeControl'), date: d && !d.includes('?') ? new Date(d.replace(/\./g, '-')) : null };
    }).reverse();
    S.view = 'load'; renderPanel(); return;
  }
  try { startAnalysis(parseGame(games[0])); }
  catch (err) { S.error = err.message; S.view = 'load'; renderPanel(); }
}

/* ---------------- fetching games ---------------- */
async function fetchGames() {
  const t = S.tab, u = (S.uname[t] || '').trim();
  if (!u) return;
  S.listFor = t; S.listUser = ''; S.list = []; S.listMsg = 'Loading games…'; S.error = ''; renderPanel();
  try {
    S.list = await fetchList(t, u);
    S.listMsg = S.list.length ? '' : 'No games found.';
    // the name as the site spells it (Hikaru, not hikaru), from the games themselves
    const g0 = S.list[0];
    S.listUser = (g0 && [g0.white, g0.black].find(n => n.toLowerCase() === u.toLowerCase())) || u;
    // only fills the search box next time: it becomes "you" when you click "Yes, that's me"
    store.set('cr.q.' + t, u);
  } catch (e) {
    S.listMsg = ''; S.error = e.message || 'Could not load games (are you online?).';
  }
  if (S.view === 'load') renderPanel();
}
// the user's recent games on Chess.com (t = 'chesscom') or Lichess, newest first
async function fetchList(t, u) {
  let list;
  try {
    if (t === 'chesscom') {
      const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}/games/archives`);
      if (r.status === 404) throw new Error('Chess.com user not found.');
      if (!r.ok) throw new Error('Chess.com returned ' + r.status);
      const arch = (await r.json()).archives || [];
      let games = [];
      for (const url of arch.slice(-3).reverse()) {
        const mr = await fetch(url);
        if (!mr.ok) {
          if (games.length) break; // show what we have so far
          throw new Error(mr.status === 429 ? 'Chess.com is rate-limiting requests. Wait a minute and try again.' : 'Chess.com returned ' + mr.status);
        }
        const m = await mr.json();
        games = games.concat((m.games || []).filter(g => g.pgn && (g.rules || 'chess') === 'chess').reverse());
        if (games.length >= 30) break;
      }
      list = games.slice(0, 40).map(g => ({
        pgn: g.pgn, white: g.white.username, black: g.black.username, wr: g.white.rating, br: g.black.rating,
        result: (g.pgn.match(/\[Result\s+"([^"]*)"\]/) || [])[1] || '*', tc: g.time_class, date: g.end_time ? new Date(g.end_time * 1000) : null,
      }));
    } else {
      const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(u)}?max=30&pgnInJson=true&clocks=true&opening=true`, { headers: { Accept: 'application/x-ndjson' } });
      if (r.status === 404) throw new Error('Lichess user not found.');
      if (r.status === 429) throw new Error('Lichess is rate-limiting requests. Wait a minute and try again.');
      if (!r.ok) throw new Error('Lichess returned ' + r.status);
      const lines = (await r.text()).split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(g => g.variant === 'standard' && g.pgn);
      const nm = p => (p.user && p.user.name) || (p.aiLevel ? 'Stockfish level ' + p.aiLevel : 'Anonymous');
      list = lines.map(g => ({
        pgn: g.pgn, white: nm(g.players.white), black: nm(g.players.black), wr: g.players.white.rating, br: g.players.black.rating,
        // the PGN's own Result tag is authoritative (aborted / unfinished games are "*")
        result: (g.pgn.match(/\[Result\s+"([^"]*)"\]/) || [])[1] || (g.winner ? (g.winner === 'white' ? '1-0' : '0-1') : ['draw', 'stalemate', 'outoftime'].includes(g.status) ? '1/2-1/2' : '*'),
        tc: g.speed, date: g.createdAt ? new Date(g.createdAt) : null,
      }));
    }
  } catch (e) {
    // fetch() itself failing (offline, blocked) gives an unhelpful "Failed to fetch"
    throw e instanceof TypeError ? new Error('Could not load games (are you online?).') : e;
  }
  return list;
}

/* ---------------- opening trainer (spaced repetition) ---------------- */
// Each card is an opening position from one of your own games where you played an inaccuracy
// or worse; you have to find the engine's move (or its second choice, if that's about as good,
// or any move the engine finds about as good when you try it). Cards follow an Anki-style
// schedule: new and missed cards come back after 1 and then 10 minutes, then after a day, and
// every correct answer after that stretches the gap (about ×2.5; less for cards you often miss).
const TR_KEY = 'cr.trainer';
const TR = (() => { const t = store.get(TR_KEY, null); return t && Array.isArray(t.cards) && Array.isArray(t.seen) ? t : { cards: [], seen: [] }; })();
// Your cards matter more than saved analyses (those can be redone), so if storage is full,
// delete saved analyses, oldest first, until the cards fit.
function saveTR() {
  if (TR.seen.length > 3000) TR.seen = TR.seen.slice(-3000);
  if (store.set(TR_KEY, TR)) return true;
  const keys = store.get('cr.keys', []);
  while (keys.length) {
    store.del(keys.shift()); store.set('cr.keys', keys);
    if (store.set(TR_KEY, TR)) return true;
  }
  return false;
}
const MIN = 60e3, DAY = 864e5;
const LEARN_STEPS = [MIN, 10 * MIN];
const LEARN_AHEAD = 5 * MIN;   // a learning card due this soon is shown now rather than waited for
const OPENING_MOVES = 12;      // cards come from each side's first 12 moves
const ALT_TOL = 3;             // the engine's 2nd choice is saved as an answer too if within 3% win chance
const CHECK_TOL = 5;           // any other move you try counts if the review wouldn't call it an
                               // inaccuracy (it gives up less than 5% win chance, like "Good" or better)
const SCAN_DEPTH = 16;
const TRAIN_CLS = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const NEW_PER_DAY = 10;        // new cards start at up to 10 a day, worst errors first, so a big scan
                               // (one of 30 games can add 60 cards) doesn't all land on the same day
const SEVERITY = { blunder: 4, miss: 3, mistake: 2, inaccuracy: 1 };
const T = { card: null, fen: '', last: null, phase: 'home', arrows: [], result: null, snap: null, checkTok: null, session: null, scan: null, prev: null, endMsg: '', io: null };
let scanTok = null;

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// "Include inaccuracies" (the smallest errors) can be switched off: those cards are then kept but not trained
let trainInacc = store.get('cr.trainInacc', true);
const activeCard = c => c.cls !== 'inaccuracy' || trainInacc;
// new cards started today (TR.newDay counts them, and starts over each day)
const newLeftToday = () => Math.max(0, NEW_PER_DAY - (TR.newDay && TR.newDay.date === localDate() ? TR.newDay.n : 0));
function countNewStarted() {
  const d = localDate();
  if (!TR.newDay || TR.newDay.date !== d) TR.newDay = { date: d, n: 0 };
  TR.newDay.n++;
}
// the cards due now: ones you've seen before (soonest due first), then new ones within today's
// allowance (worst errors first)
function dueCards(now = Date.now()) {
  const due = TR.cards.filter(c => activeCard(c) && c.due <= now);
  const old = due.filter(c => c.reps).sort((a, b) => a.due - b.due);
  const fresh = due.filter(c => !c.reps).sort((a, b) => (SEVERITY[b.cls] || 0) - (SEVERITY[a.cls] || 0) || a.added - b.added);
  return old.concat(fresh.slice(0, newLeftToday()));
}
const dueCount = () => dueCards().length;
// cards you missed in a session: they come back once the others are done, without the wait
const learnAhead = (now = Date.now()) => TR.cards.filter(c => activeCard(c) && c.reps && c.state === 'learn' && c.due > now && c.due <= now + LEARN_AHEAD).sort((a, b) => a.due - b.due);
function fmtWhen(ms) {
  const d = ms - Date.now();
  if (d <= 30e3) return 'now';
  if (d < 3600e3) return `in ${Math.max(1, Math.round(d / MIN))} min`;
  if (d < DAY) return `in ${Math.round(d / 3600e3)} h`;
  const n = Math.round(d / DAY); return `in ${n} day${n > 1 ? 's' : ''}`;
}
function schedule(c, grade) { // grade: 'again' | 'good' | 'easy'
  const now = Date.now();
  c.reps++; c.lastReview = now;
  if (grade === 'again') {
    if (c.state === 'review') { c.lapses++; c.ease = Math.max(1.3, c.ease - 0.2); c.interval = Math.max(1, Math.round(c.interval / 2)); }
    c.state = 'learn'; c.step = 0; c.due = now + LEARN_STEPS[0];
    return;
  }
  if (c.state === 'learn') {
    if (grade === 'easy' || c.step + 1 >= LEARN_STEPS.length) {
      c.state = 'review';
      c.interval = grade === 'easy' ? Math.max(4, c.interval) : Math.max(1, c.interval);
      c.due = now + c.interval * DAY;
    } else { c.step++; c.due = now + LEARN_STEPS[c.step]; }
    return;
  }
  if (grade === 'easy') c.ease += 0.15;
  c.interval = Math.max(c.interval + 1, Math.round(c.interval * c.ease * (grade === 'easy' ? 1.3 : 1)));
  c.due = now + c.interval * DAY;
}

/* where cards come from */
// your Chess.com / Lichess usernames: the last ones "Find games" found on those tabs
// (not whatever is typed in the box, so a typo or a name that doesn't exist isn't used)
const accounts = () => ['chesscom', 'lichess'].map(t => [t, String(store.get('cr.u.' + t, '') || '').trim()]).filter(([, u]) => u);
// the colour you played in game g, going by those usernames
function myColor(g) {
  const names = accounts().map(([, u]) => u.toLowerCase());
  if (names.includes(g.white.toLowerCase())) return 'w';
  if (names.includes(g.black.toLowerCase())) return 'b';
  return null;
}
const gameDate = g => { const d = g.headers.UTCDate || g.headers.Date || ''; return d.includes('?') ? '' : d; };
const gameId = g => hash([g.sans.join(' '), g.white, g.black, gameDate(g), g.headers.UTCTime || ''].join('|'));
function cardsFromGame(g, res, review, color) {
  const out = [];
  if (g.startFen !== START_FEN) return out;
  const pov = x => (color === 'w' ? x : 100 - x);
  for (let i = 0; i < review.length && Math.floor(i / 2) < OPENING_MOVES; i++) {
    const m = g.moves[i], r = review[i];
    if (m.color !== color || !TRAIN_CLS.includes(r.cls)) continue;
    const lines = (res[i] && res[i].lines) || [];
    if (!lines[0]) continue;
    const bestWp = pov(lineWp(lines[0]));
    // the move you played is the mistake, so it's never an answer (it can look close to the
    // engine's choice in the first search and still be judged a mistake a move deeper)
    const answers = lines.filter(l => bestWp - pov(lineWp(l)) <= ALT_TOL).map(l => l.pv[0]).filter(u => u !== uciOf(m));
    if (!answers.length) continue;
    out.push({
      fen: g.fens[i], color, bestWp, bestSan: r.bestSan,
      answers,
      played: m.san, playedUci: uciOf(m), cls: r.cls, sans: g.sans.slice(0, i), prev: i ? g.moves[i - 1] : null,
      opening: r.opening || g.opening || '',
      vs: color === 'w' ? g.black : g.white, date: gameDate(g),
    });
  }
  return out;
}
// adds new cards (a position already in the trainer is kept as it is); returns how many were new
function addCards(list) {
  let added = 0;
  for (const c of list) {
    const id = hash(posKey(c.fen));
    const ex = TR.cards.find(x => x.id === id);
    if (ex) { ex.count++; continue; }
    TR.cards.push({ id, ...c, count: 1, state: 'learn', step: 0, interval: 0, ease: 2.5, reps: 0, lapses: 0, due: Date.now(), added: Date.now() });
    added++;
  }
  return added;
}
function markSeen(id) { if (!TR.seen.includes(id)) TR.seen.push(id); }
// add a reviewed game's opening mistakes for `color`; returns a line for the summary screen
function addGameToTrainer(g, res, review, color) {
  const id = gameId(g);
  const cards = cardsFromGame(g, res, review, color);
  // a game added once already (e.g. by a scan) doesn't count its positions a second time
  const fresh = TR.seen.includes(id) ? cards.filter(c => !TR.cards.some(x => x.id === hash(posKey(c.fen)))) : cards;
  const added = addCards(fresh);
  markSeen(id); saveTR(); renderNav();
  const side = color === 'w' ? 'White' : 'Black';
  if (added) return `${added} opening position${added > 1 ? 's' : ''} where you (${side}) went wrong ${added > 1 ? 'were' : 'was'} added to your trainer.`;
  if (cards.length) return `Your opening mistakes from this game are already in your trainer.`;
  return `Clean opening for you (${side}): nothing to add to the trainer.`;
}
function trainSummaryHTML() {
  if (!S.game || S.game.startFen !== START_FEN) return '';
  if (S.trainNote) return `<div class="tnote">${esc(S.trainNote)} <button class="linkbtn" data-action="trainOpen">Open trainer</button></div>`;
  return `<button class="btn-sm tadd" data-action="trainAdd">Add my opening mistakes to the trainer (I was ${S.flipped ? 'Black' : 'White'})</button>`;
}

/* scanning your recent games */
async function scanGames() {
  if (scanTok || S.analysing) return;
  const accts = accounts(); if (!accts.length) return;
  const tok = scanTok = {}, live = () => scanTok === tok;
  T.scan = { running: true, msg: 'Loading your recent games…', done: 0, total: 0, added: 0, err: '' };
  renderTrainHome();
  let items = [];
  for (const [t, u] of accts) {
    try { items = items.concat(await fetchList(t, u)); }
    catch (e) { T.scan.err += `${t === 'chesscom' ? 'Chess.com' : 'Lichess'}: ${e.message} `; }
    if (!live()) return;
  }
  const todo = [];
  for (const it of items) {
    let g; try { g = parseGame(it.pgn); } catch { continue; }
    const col = myColor(g), id = gameId(g);
    if (col && g.startFen === START_FEN && !TR.seen.includes(id) && !todo.some(x => x.id === id)) todo.push({ g, col, id });
  }
  T.scan.total = todo.length;
  for (const { g, col, id } of todo) {
    T.scan.msg = `Analysing the opening of game ${T.scan.done + 1} of ${todo.length}…`; renderTrainHome();
    // only the opening matters: each side's first OPENING_MOVES moves
    const n = Math.min(g.moves.length, OPENING_MOVES * 2);
    const gg = { ...g, moves: g.moves.slice(0, n), sans: g.sans.slice(0, n), fens: g.fens.slice(0, n + 1) };
    let res;
    try { res = await analyseAll(gg, SCAN_DEPTH, () => !live()); }
    catch {
      if (!live()) return;
      scanTok = null; resetPool();
      Object.assign(T.scan, { running: false, msg: '', err: ENGINE_FAIL_MSG });
      renderTrainHome(); renderNav();
      return;
    }
    if (!live()) return;
    T.scan.added += addCards(cardsFromGame(gg, res, classifyGame(gg, res), col));
    markSeen(id); saveTR();
    T.scan.done++; renderNav();
  }
  scanTok = null;
  const a = T.scan.added;
  T.scan.running = false;
  T.scan.msg = todo.length ? `Scanned ${todo.length} new game${todo.length > 1 ? 's' : ''}: ${a ? `${a} new card${a > 1 ? 's' : ''} added.` : 'no new opening mistakes found.'}`
      + (a > NEW_PER_DAY ? ` New cards start at up to ${NEW_PER_DAY} a day, worst errors first.` : '')
    : items.length ? 'No new games: your recent games have all been scanned already.' : T.scan.err ? '' : 'No games found.';
  renderTrainHome(); renderNav();
}
function stopScan(msg) {
  if (!scanTok) return;
  scanTok = null;
  if (T.scan) { T.scan.running = false; T.scan.msg = msg; }
  renderTrainHome();
}
const renderTrainHome = () => { if (training() && !T.card) renderPanel(); };

/* training */
function openTrainer() {
  if (training() || S.analysing) return;
  if (S.retry) { const k = S.retry.k; endRetry(); S.ply = k + 1; }
  closePromo(); liveTok++; engine.stop();
  T.prev = { view: S.view, flipped: S.flipped, variation: S.variation };
  S.variation = null; S.selected = null; S.view = 'train';
  T.card = null; T.session = null; T.phase = 'home'; T.endMsg = '';
  renderAll();
}
function closeTrainer() {
  const p = T.prev || { view: 'load', flipped: false, variation: null };
  T.card = null; T.session = null; T.checkTok = null; T.prev = null; T.io = null; closePromo();
  S.view = S.game && p.view !== 'analyzing' ? p.view : 'load';
  S.flipped = p.flipped; S.variation = S.game ? p.variation : null; S.selected = null;
  buildBoard(); renderAll(); updateLive();
}
function startSession(cram) {
  T.session = { cram, done: 0, right: 0, seen: new Set() }; T.endMsg = '';
  nextCard();
}
function pickCard(skipId) {
  const s = T.session;
  // don't show the card just answered again straight away unless it's the only one
  const pick = list => list.find(c => c.id !== skipId) || list[0];
  if (s.cram) return pick(cramCards(s));
  return pick(dueCards()) || pick(learnAhead());
}
// practising ahead: every card not done yet in this session, soonest due first, no daily limit
const cramCards = s => TR.cards.filter(c => activeCard(c) && !s.seen.has(c.id)).sort((a, b) => a.due - b.due);
function nextCard() {
  if (!T.session) { endSession(); return; }
  const c = pickCard(T.card && T.card.id);
  if (c) showCard(c); else endSession();
}
function endSession() {
  const s = T.session;
  T.endMsg = s && s.done ? `Session done: ${s.right} of ${s.done} right.` : '';
  T.session = null; T.card = null; T.phase = 'home'; T.arrows = []; T.checkTok = null; closePromo();
  renderAll();
}
function showCard(c) {
  T.card = c; T.phase = 'ask'; T.arrows = []; T.result = null; T.snap = null; T.checkTok = null;
  T.fen = c.fen; T.last = c.prev;
  S.selected = null; closePromo();
  S.flipped = c.color === 'b'; buildBoard();
  // play the opponent's last move into the position
  renderBoard(c.prev ? moveAnims(c.prev, true) : null); renderPlayers(); renderEval(); renderPanel();
  if (c.prev) playSound(soundKind(c.prev));
}
function trainMove(mv, fenAfter, slide) {
  const c = T.card, uci = uciOf(mv);
  const anims = slide ? moveAnims(mv, true) : moveAnims(mv, true).slice(1);
  if (T.phase === 'wrong') { // after a miss: playing the right move on the board, for practice
    if (!c.answers.includes(uci)) { renderBoard(); return; }
    T.fen = fenAfter; T.last = mv; T.arrows = []; T.phase = 'practised';
    renderBoard(anims); renderPlayers(); playSound(soundKind(mv)); renderPanel();
    return;
  }
  T.fen = fenAfter; T.last = mv;
  renderBoard(anims); renderPlayers(); playSound(soundKind(mv));
  // the move you played in the game is the mistake this card is about
  if (uci === playedUci(c)) { trainResult(false, mv); return; }
  if (c.answers.includes(uci) || new Chess(fenAfter).isCheckmate()) { trainResult(true, mv); return; }
  // Some other move: ask the engine whether it's about as good. Your move and the saved answer
  // are searched the same way, one after the other, so they're compared like for like.
  T.phase = 'checking'; T.result = { ok: null, san: mv.san }; renderPanel();
  const tok = T.checkTok = {}, cancelled = () => T.checkTok !== tok;
  const best = new Chess(c.fen); best.move(uciObj(c.answers[0]));
  Promise.all([wpAfterMove(fenAfter, c.color, cancelled), wpAfterMove(best.fen(), c.color, cancelled)]).then(([mine, theirs]) => {
    if (cancelled()) return;
    const ok = mine != null && theirs != null && theirs - mine < CHECK_TOL;
    if (ok) c.answers.push(uci);
    trainResult(ok, mv);
  }, () => {
    // the engine crashed: the move can't be checked, so take it back and let them try again
    if (cancelled()) return;
    T.checkTok = null; T.phase = 'ask'; T.result = null; T.fen = c.fen; T.last = c.prev;
    renderBoard(); renderPlayers(); renderPanel();
  });
}
// win chance (%) for `color` after a move that led to fenAfter, by a fixed-depth search
async function wpAfterMove(fenAfter, color, cancelled) {
  const ch = new Chess(fenAfter);
  if (ch.isCheckmate()) return 100;
  if (ch.isGameOver()) return 50;
  const r = await engine.analyse(fenAfter, { depth: SCAN_DEPTH, multipv: 1, cancelled });
  const l = r && r.lines[0];
  return l ? (color === 'w' ? lineWp(l) : 100 - lineWp(l)) : null;
}
function playedUci(c) {
  if (!c.playedUci) { try { c.playedUci = uciOf(new Chess(c.fen).move(c.played)); } catch { c.playedUci = ''; } }
  return c.playedUci;
}
// cards saved by older versions could list the move you played among the answers: drop it
{
  let changed = false;
  for (const c of TR.cards) {
    const keep = c.answers.filter(u => u !== playedUci(c));
    if (keep.length !== c.answers.length) { c.answers = keep; changed = true; }
  }
  const valid = TR.cards.filter(c => c.answers.length);
  if (valid.length !== TR.cards.length) { TR.cards = valid; changed = true; }
  if (changed) saveTR();
}
function trainResult(ok, mv) {
  const c = T.card, s = T.session, wasNew = !c.reps;
  s.done++; if (ok) s.right++;
  s.seen.add(c.id);
  T.result = { ok, san: mv ? mv.san : null };
  if (ok) {
    T.phase = 'right';
    T.snap = s.cram ? null : { ...c }; // so "Too easy" can redo the scheduling
    if (!s.cram) schedule(c, 'good');
  } else {
    T.phase = 'wrong';
    schedule(c, 'again'); // even when practising ahead: a miss brings the card back soon
    // back to the question, with your move in red and the answer in green
    T.fen = c.fen; T.last = c.prev;
    T.arrows = [...(mv ? [{ u: uciOf(mv), color: ARROW.played }] : []), { u: c.answers[0], color: ARROW.best }];
    renderBoard(); renderPlayers();
  }
  if (wasNew && c.reps) countNewStarted(); // a new card started today (practising ahead counts once it's scheduled)
  saveTR(); renderPanel(); renderNav();
}
function deleteCard(id) {
  TR.cards = TR.cards.filter(c => c.id !== id); saveTR();
  renderPanel(); renderNav();
}

/* backup: export / import the cards as a file */
// Cards live in this browser's storage only, and the Chrome extension and the local server
// (Start chessmen.bat) each have their own, so a backup file is how they move between them.
function exportTrainer() {
  // 'chess-review' is the app's id in backup files from before it was renamed: kept, so backups match
  const data = { app: 'chess-review', kind: 'trainer', version: 1, exported: new Date().toISOString(),
    accounts: Object.fromEntries(accounts()), cards: TR.cards, seen: TR.seen };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `chessmen-cards-${localDate()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
  const n = TR.cards.length;
  T.io = { ok: true, text: `Exported ${n} card${n === 1 ? '' : 's'} as ${a.download} (look in your Downloads folder).` };
}
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const str = v => (typeof v === 'string' ? v : '');
// A card from a backup file, rebuilt from its moves so a damaged or hand-edited file can't
// break the trainer: the moves must lead to the card's position, and the answers must be legal
// there. null if the card can't be used.
function cardFromBackup(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.sans) || (c.color !== 'w' && c.color !== 'b')) return null;
  const ch = new Chess(); let prev = null;
  try {
    for (const san of c.sans) {
      const mv = ch.move(String(san));
      prev = { color: mv.color, from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, promotion: mv.promotion, san: mv.san, flags: mv.flags };
    }
  } catch { return null; }
  const fen = ch.fen();
  if (posKey(str(c.fen)) !== posKey(fen) || ch.turn() !== c.color) return null;
  let played; try { played = ch.move(str(c.played)); ch.undo(); } catch { return null; }
  const legal = new Set(ch.moves({ verbose: true }).map(uciOf));
  const answers = [...new Set(Array.isArray(c.answers) ? c.answers : [])].filter(u => legal.has(u) && u !== uciOf(played));
  if (!answers.length) return null;
  return {
    id: hash(posKey(fen)), fen, color: c.color, bestWp: num(c.bestWp, 50),
    bestSan: str(c.bestSan) || new Chess(fen).move(uciObj(answers[0])).san, answers,
    played: played.san, playedUci: uciOf(played), cls: TRAIN_CLS.includes(c.cls) ? c.cls : 'mistake',
    sans: ch.history(), prev, opening: str(c.opening), vs: str(c.vs), date: str(c.date),
    count: Math.max(1, num(c.count, 1)), state: c.state === 'review' ? 'review' : 'learn',
    step: clamp(Math.round(num(c.step, 0)), 0, LEARN_STEPS.length - 1), interval: Math.max(0, num(c.interval, 0)),
    ease: Math.max(1.3, num(c.ease, 2.5)), reps: Math.max(0, num(c.reps, 0)), lapses: Math.max(0, num(c.lapses, 0)),
    due: num(c.due, Date.now()), added: num(c.added, Date.now()), lastReview: num(c.lastReview, 0),
  };
}
// Adds the cards from a backup file to the ones here. A card that's in both keeps the progress
// of whichever copy was reviewed last; moves found to be right in either copy are kept.
function importTrainer(text) {
  let data = null; try { data = JSON.parse(text); } catch {}
  if (!data || typeof data !== 'object' || !Array.isArray(data.cards)) {
    T.io = { ok: false, text: 'That file isn\'t a chessmen trainer backup.' };
  } else {
    const cards = data.cards.map(c => { try { return cardFromBackup(c); } catch { return null; } }).filter(Boolean);
    const bad = data.cards.length - cards.length;
    let added = 0, updated = 0;
    for (const c of cards) {
      const ex = TR.cards.find(x => x.id === c.id);
      if (!ex) { TR.cards.push(c); added++; continue; }
      const newer = c.lastReview > (ex.lastReview || 0);
      const answers = [...new Set(newer ? [...c.answers, ...ex.answers] : [...ex.answers, ...c.answers])];
      const count = Math.max(ex.count || 1, c.count);
      if (newer) { Object.assign(ex, c); updated++; } // in place: the card may be on the board right now
      ex.answers = answers; ex.count = count;
    }
    const have = new Set(TR.seen);
    for (const id of Array.isArray(data.seen) ? data.seen : []) {
      if (typeof id === 'string' && /^[0-9a-z]{1,13}$/.test(id) && !have.has(id)) { have.add(id); TR.seen.push(id); }
    }
    // who you are comes along too, unless it's already set here
    const names = [];
    const acc = data.accounts && typeof data.accounts === 'object' ? data.accounts : {};
    for (const t of ['chesscom', 'lichess']) {
      const u = str(acc[t]).trim();
      if (!/^[\w-]{1,40}$/.test(u) || store.get('cr.u.' + t, '')) continue;
      store.set('cr.u.' + t, u); if (!S.uname[t]) S.uname[t] = u;
      names.push(`${u} on ${t === 'chesscom' ? 'Chess.com' : 'Lichess'}`);
    }
    const s = n => (n === 1 ? '' : 's');
    let msg;
    if (!cards.length) msg = bad ? `None of the ${bad} card${s(bad)} in this file could be read.` : 'There are no cards in this backup.';
    else if (!added && !updated) msg = `All ${cards.length} card${s(cards.length)} in this file were already in your trainer.`;
    else msg = `${added ? `${added} new card${s(added)} added` : 'No new cards'}${updated ? `, ${updated} updated with newer progress` : ''}.`;
    if (bad && cards.length) msg += ` ${bad} card${s(bad)} couldn't be read and ${bad === 1 ? 'was' : 'were'} skipped.`;
    if (names.length) msg += ` You're now set as ${names.join(' and ')}.`;
    T.io = saveTR() ? { ok: cards.length > 0, text: msg } : { ok: false, text: 'Couldn\'t save the cards: this browser\'s storage is full.' };
  }
  if (training() && !T.card) renderPanel();
  renderNav();
}
function trainAction(a) {
  if (a === 'trainOpen') openTrainer();
  else if (a === 'trainAdd') { S.trainNote = addGameToTrainer(S.game, S.results, S.review, S.flipped ? 'b' : 'w'); renderPanel(); }
  else if (a === 'trainStart') startSession(false);
  else if (a === 'trainCram') startSession(true);
  else if (a === 'trainShow') { if (T.phase === 'ask') trainResult(false, null); }
  else if (a === 'trainNext') nextCard();
  else if (a === 'trainEasy') { if (T.snap) { Object.assign(T.card, T.snap); schedule(T.card, 'easy'); saveTR(); } nextCard(); }
  else if (a === 'trainStop') { T.checkTok = null; endSession(); }
  else if (a === 'trainFindGames') {
    // to the Chess.com / Lichess tab, where "Yes, that's me" sets who you are
    closeTrainer();
    S.view = 'load'; S.variation = null; liveTok++; engine.stop();
    if (S.tab === 'pgn') { S.tab = 'chesscom'; store.set('cr.tab', S.tab); }
    renderAll();
    const u = $('#uname'); if (u) u.focus();
  }
  else if (a === 'trainScan') scanGames();
  else if (a === 'trainScanStop') { stopScan('Scan stopped.'); stopPool(); }
  else if (a === 'trainExport') { exportTrainer(); renderPanel(); }
  else if (a === 'trainImport') $('#trainIn').click();
  else if (a === 'trainClear') {
    if (!confirm(`Delete all ${TR.cards.length} trainer cards? This can't be undone. (Use "Export cards" first if you want a backup.)`)) return;
    TR.cards = []; TR.seen = []; T.io = null; saveTR(); renderPanel(); renderNav();
  }
}

/* trainer screens */
function trainHTML() { return T.card ? trainCardHTML() : trainHomeHTML(); }
function trainHomeHTML() {
  const now = Date.now(), cards = TR.cards.slice().sort((a, b) => a.due - b.due);
  const active = cards.filter(activeCard), due = dueCount(), fresh = active.filter(c => !c.reps).length;
  // new cards that are ready but wait for a later day's allowance
  const waiting = Math.max(0, active.filter(c => !c.reps && c.due <= now).length - newLeftToday());
  const accts = accounts(), sc = T.scan;
  let start = '';
  if (due) {
    start = `<button class="btn-main" data-action="trainStart" data-primary>Start training</button>`
      + (waiting ? `<div class="hint">${waiting} more new card${waiting > 1 ? 's' : ''} start${waiting > 1 ? '' : 's'} on the next days: up to ${NEW_PER_DAY} new a day, worst errors first.</div>` : '');
  } else if (active.length) {
    const next = active.find(c => c.due > now);
    const msg = waiting
      ? `Today's ${NEW_PER_DAY} new cards are done: ${waiting} more start tomorrow.${next ? ` Next review ${fmtWhen(next.due)}.` : ''}`
      : `Nothing due right now.${next ? ` Next card ${fmtWhen(next.due)}.` : ''}`;
    start = `<div class="msg">${msg}</div><button class="btn-sm" data-action="trainCram">Practise anyway</button>`;
  } else if (cards.length) start = '<div class="msg">All your cards are inaccuracies, and those are switched off below.</div>';
  const nInacc = cards.filter(c => c.cls === 'inaccuracy').length;
  const names = accts.map(([t, u]) => `<b>${esc(u)}</b> on ${t === 'chesscom' ? 'Chess.com' : 'Lichess'}`).join(' and ');
  let scan = accts.length
    ? `<div class="msg">Looks at the recent games of ${names} and adds every opening move (your first ${OPENING_MOVES} moves) where you went wrong. Games scanned before are skipped.</div>`
    : `<div class="msg">First tell it who you are: find your games on the Chess.com or Lichess tab and click "Yes, that's me". Then come back here.</div>
      <button class="btn-sm" data-action="trainFindGames">Find my games</button>`;
  if (sc && sc.running) scan += `<div class="prog"><div style="width:${sc.total ? sc.done / sc.total * 100 : 3}%"></div></div>
    <div class="an-sub">${esc(sc.msg)}${sc.added ? ` · ${sc.added} added` : ''}</div><button class="btn-sm" data-action="trainScanStop">Stop</button>`;
  else {
    if (sc && (sc.msg || sc.err)) scan += `<div class="msg${sc.err ? ' err' : ' ok'}">${esc(sc.msg)} ${esc(sc.err)}</div>`;
    if (accts.length) scan += `<button class="btn-sm" data-action="trainScan"${S.analysing ? ' disabled' : ''}>Scan my recent games</button>`;
  }
  const row = c => {
    const on = activeCard(c), ready = on && c.due <= now;
    const when = !on ? 'off' : !c.reps ? 'new' : ready ? 'due' : fmtWhen(c.due).replace('in ', '');
    return `<div class="titem${on ? '' : ' off'}"><div class="tmain"><div class="tname">${esc(c.opening || 'Opening')}</div>
      <div>${esc(moveLabel(c.fen, c.played))} ${badgeSVG(c.cls, 14)} <span class="muted">→</span> <b>${esc(c.bestSan || '')}</b></div></div>
      <span class="tdue${ready && c.reps ? ' now' : ''}">${when}</span>
      <button class="tdel" data-del="${c.id}" title="Delete this card">×</button></div>`;
  };
  return `<div class="trainer">
    <div class="coach">${avatarHTML()}<div class="bubble"><div class="ctitle"><span>Opening trainer</span></div>
      <div class="csub">Learn the right moves in the openings you actually play. Each card is a position from one of your games where you went wrong: find the better move. Cards come back just before you'd forget them.</div></div></div>
    ${T.endMsg ? `<div class="msg ok">${esc(T.endMsg)}</div>` : ''}
    <div class="tstats"><div><b>${due}</b><span>Due now</span></div><div><b>${fresh}</b><span>New</span></div><div><b>${cards.length}</b><span>Cards</span></div></div>
    ${start}
    <div class="tsec"><div class="tsec-h">Add cards from your games</div>${scan}
      <div class="hint">Games you review here are added automatically when you played them under one of those usernames.</div></div>
    ${cards.length ? `<div class="tsec"><div class="tsec-h">Your cards</div>
      <label class="topt"><input type="checkbox" id="trainInacc"${trainInacc ? ' checked' : ''}> Train inaccuracies too
        <span class="muted">(the smallest errors${nInacc ? `: ${nInacc} of your cards` : ''})</span></label>
      <div class="tlist">${cards.map(row).join('')}</div>
      <button class="btn-sm" data-action="trainClear">Delete all cards</button></div>` : ''}
    <div class="tsec"><div class="tsec-h">Backup</div>
      <div class="msg">Your cards are saved in this browser only. Export them to a file to keep a backup, or to move them to another browser (or between the Chrome extension and Start chessmen.bat), then import the file there.</div>
      ${T.io ? `<div class="msg ${T.io.ok ? 'ok' : 'err'}">${esc(T.io.text)}</div>` : ''}
      <div class="row"><button class="btn-sm" data-action="trainExport"${cards.length ? '' : ' disabled'}>Export cards</button><button class="btn-sm" data-action="trainImport">Import cards</button></div></div>
  </div>`;
}
function trainCardHTML() {
  const c = T.card, s = T.session, side = c.color === 'w' ? 'White' : 'Black';
  const san = u => { try { return new Chess(c.fen).move(uciObj(u)).san; } catch { return u; } };
  const best = san(c.answers[0]);
  const alt = c.answers.length > 1 ? ` (or <b>${esc(san(c.answers[1]))}</b>)` : '';
  const game = `${esc(c.vs)}${c.date ? `, ${esc(c.date)}` : ''}`;
  let title, sub, btns;
  if (T.phase === 'ask') {
    title = `<span>Your move as ${side}</span>`;
    sub = `Find a better move than <b>${esc(c.played)}</b>, which you played against ${game}.`;
    btns = `<button class="btn-sm" data-action="trainShow">Show answer</button>`;
  } else if (T.phase === 'checking') {
    title = '<span>Checking your move…</span>';
    sub = `<b>${esc(T.result ? T.result.san : '')}</b> isn't the move saved for this card, so the engine is checking whether it's just as good.`;
    btns = '';
  } else if (T.phase === 'right') {
    title = `${badgeSVG('best', 24)}<span><b>${esc(T.result.san)}</b> is right!</span>`;
    sub = (T.result.san !== best ? `The engine's top choice was <b>${esc(best)}</b>, but yours is about as good. ` : '')
      + (s.cram ? 'Practice mode: the schedule is unchanged.' : `Next review ${fmtWhen(c.due)}.`);
    btns = `<button class="btn-sm go" data-action="trainNext" data-primary>Next</button>`
      + (T.snap ? `<button class="btn-sm" data-action="trainEasy" title="Show it again much later">Too easy</button>` : '');
  } else {
    title = T.phase === 'practised' ? `${badgeSVG('best', 24)}<span>That's the move</span>`
      : `${badgeSVG('miss', 24)}<span>${T.result.san ? `<b>${esc(T.result.san)}</b> isn't it` : 'The answer'}</span>`;
    // a missed card comes back in this session once the others are done (see learnAhead), not on a timer
    const again = !s.cram && c.state === 'learn' && c.due <= Date.now() + LEARN_AHEAD
      ? 'It comes back before the end of this session.' : `You'll see this card again ${fmtWhen(c.due)}.`;
    sub = `The move here is <b>${esc(best)}</b>${alt}.${T.phase === 'wrong' ? ' Play it on the board to practise it.' : ''} ${again}`;
    btns = `<button class="btn-sm go" data-action="trainNext" data-primary>Next</button>`;
  }
  // "1. e4 e5 2. ?" for White; "1. e4 e5 2. Nf3 ?" for Black (not "2. Nf3 2... ?")
  const line = c.sans.length ? formatLine(START_FEN, c.sans) + (c.color === 'w' ? ' ' + moveLabel(c.fen, '?') : ' ?') : moveLabel(c.fen, '?');
  // cards still to come in this session, this one included until it's answered right
  const left = s.cram ? cramCards(s).length : dueCards().length + learnAhead().length;
  return `<div class="trainer">
    <div class="coach">${avatarHTML()}<div class="bubble"><div class="ctitle">${title}</div>
      <div class="csub">${sub}</div><div class="tbtns">${btns}<button class="btn-sm" data-action="trainStop">Stop</button></div></div></div>
    <div class="tctx"><div class="tname">${esc(c.opening || 'Opening')}</div><div class="vline">${esc(line)}</div></div>
    <div class="tfoot muted small"><span>${s.right} of ${s.done} right this session</span><span>${left} left${s.cram ? ' · practising ahead' : ''}</span></div>
  </div>`;
}

/* ---------------- events ---------------- */
panel.addEventListener('click', e => {
  const t = e.target.closest('[data-tab],[data-action],[data-ply],[data-game],[data-del],#graph');
  if (!t) return;
  if (t.dataset.del) { deleteCard(t.dataset.del); return; }
  if (t.dataset.action && t.dataset.action.startsWith('train')) { trainAction(t.dataset.action); return; }
  if (t.id === 'graph') {
    if (!S.game) return;
    const rc = t.getBoundingClientRect(), n = S.game.fens.length;
    const p = Math.round((e.clientX - rc.left) / rc.width * (n - 1));
    if (S.view === 'summary') S.view = 'review';
    goPly(p); if (S.view === 'review') renderPanel(); return;
  }
  if (t.dataset.tab) { S.tab = t.dataset.tab; store.set('cr.tab', S.tab); S.error = ''; renderPanel(); return; }
  if (t.dataset.ply) { goPly(+t.dataset.ply); return; }
  if (t.dataset.game) {
    const g = S.list[+t.dataset.game];
    try {
      const game = parseGame(g.pgn);
      // your side if you played it, otherwise the side of the player whose games these are
      const mc = myColor(game), lu = (S.listUser || '').toLowerCase();
      startAnalysis(game, mc ? mc === 'b' : !!lu && game.black.toLowerCase() === lu);
    } catch (err) { S.error = err.message; renderPanel(); }
    return;
  }
  const a = t.dataset.action;
  if (a && a.startsWith('retry')) { retryAction(a); return; }
  if (a === 'setMe' || a === 'clearMe') {
    const k = 'cr.u.' + S.listFor;
    if (a === 'setMe') store.set(k, S.listUser); else store.del(k);
    renderPanel(); renderNav(); return;
  }
  if (a === 'fetch') fetchGames();
  else if (a === 'file') $('#fileIn').click();
  else if (a === 'analyzePgn') loadPgnText(S.pgnText);
  else if (a === 'cancel') cancelAnalysis();
  else if (a === 'startReview') { S.view = 'review'; goPly(S.ply || 1); renderPanel(); }
  else if (a === 'backToGame') { const b = S.variation.base; S.variation = null; goPly(b); }
});
panel.addEventListener('input', e => {
  if (e.target.id === 'uname') S.uname[S.tab] = e.target.value;
  if (e.target.id === 'pgnText') S.pgnText = e.target.value;
});
panel.addEventListener('change', e => {
  if (e.target.id === 'depthSel') { S.depth = +e.target.value; store.set('cr.depth', S.depth); }
  if (e.target.id === 'trainInacc') { trainInacc = e.target.checked; store.set('cr.trainInacc', trainInacc); renderPanel(); renderNav(); }
});
panel.addEventListener('keydown', e => { if (e.target.id === 'uname' && e.key === 'Enter') fetchGames(); });

$('#fileIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  S.pgnText = await f.text(); e.target.value = ''; loadPgnText(S.pgnText);
});
$('#trainIn').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f) return;
  const text = await f.text(); e.target.value = ''; importTrainer(text);
});
window.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('dropping'); });
window.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
window.addEventListener('drop', async e => {
  e.preventDefault(); document.body.classList.remove('dropping');
  const f = e.dataTransfer.files[0];
  // a trainer backup (from "Export cards"): import it and show the trainer
  if (f && /\.json$/i.test(f.name)) { importTrainer(await f.text()); if (!training()) openTrainer(); return; }
  const text = f ? await f.text() : e.dataTransfer.getData('text');
  if (text) { S.pgnText = text; loadPgnText(text); }
});

$('#navBar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const n = b.dataset.nav;
  if (n === 'first') goPly(0); else if (n === 'prev') step(-1); else if (n === 'next') step(1);
  else if (n === 'last') goPly(S.game ? S.game.moves.length : 0);
  else if (b.id === 'flipBtn') flip();
  else if (b.id === 'mistakeBtn') jumpMistake(1);
  else if (b.id === 'soundBtn') toggleSound();
  else if (b.id === 'arrowBtn') { S.showArrow = !S.showArrow; store.set('cr.arrow', S.showArrow); renderNav(); renderArrows(); }
});
$('#newBtn').addEventListener('click', () => {
  if (S.analysing) { cancelAnalysis(); return; }
  endRetry(); S.view = 'load'; S.variation = null; liveTok++; engine.stop(); buildBoard(); renderAll();
});
$('#trainBtn').addEventListener('click', () => { if (training()) closeTrainer(); else openTrainer(); });
document.addEventListener('keydown', e => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  // leave browser shortcuts (Ctrl+F find, Ctrl+M, Alt+←…) to the browser
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // trainer: Enter presses the highlighted button (Next / Start training)
  if ((training() || S.retry) && e.key === 'Enter') {
    const b = panel.querySelector('[data-primary]');
    if (b) { e.preventDefault(); b.click(); }
    return;
  }
  if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
  // (preventDefault: on narrow screens Home / End would also scroll the page)
  else if (e.key === 'Home' && S.game && !training()) { e.preventDefault(); goPly(0); }
  else if (e.key === 'End' && S.game && !training()) { e.preventDefault(); goPly(S.game.moves.length); }
  else if (e.key === 'f' || e.key === 'F') flip();
  else if (e.key === 'm' || e.key === 'M') toggleSound();
  else if (e.key === 'n' || e.key === 'N') jumpMistake(e.shiftKey ? -1 : 1);
  else if ((e.key === 'r' || e.key === 'R') && canRetry()) startRetry();
});
let rsz = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(rsz); rsz = requestAnimationFrame(drawGraph); });

/* ---------------- games sent by the chess.com "Review" button (extension) ---------------- */
// chess.com's own game JSON stores moves in "TCN": two characters per move.
const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
function decodeTcn(s) {
  const sq = i => 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1);
  const out = [];
  for (let i = 0; i + 1 < s.length; i += 2) {
    const a = TCN.indexOf(s[i]); let b = TCN.indexOf(s[i + 1]), promotion;
    if (a < 0 || b < 0 || a > 63) throw new Error('bad TCN');
    if (b > 63) { promotion = 'qnrbkp'[Math.floor((b - 64) / 3)]; b = a + (a < 16 ? -8 : 8) + ((b - 1) % 3) - 1; }
    out.push({ from: sq(a), to: sq(b), promotion });
  }
  return out;
}
const fmtClk = ds => { const s = ds / 10, h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h}:${String(m).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
function pgnFromCallback(g) {
  const h = { ...(g.pgnHeaders || {}) };
  const ch = new Chess(h.FEN || START_FEN);
  const sans = decodeTcn(g.moveList || '').map(m => ch.move(m).san);
  if (!sans.length) throw new Error('no moves');
  const ts = String(g.moveTimestamps || '').split(',').filter(Boolean).map(Number);
  // one clock per move; chess.com sometimes adds one more at the end (the clock of the side to
  // move when the game ended, e.g. on a resignation), which isn't a move's clock
  const clk = ts.length === sans.length || ts.length === sans.length + 1 ? ts.slice(0, sans.length) : null;
  const startBlack = (h.FEN || '').split(' ')[1] === 'b';
  let body = '';
  sans.forEach((s, i) => {
    const ply = i + (startBlack ? 1 : 0), no = Math.floor(ply / 2) + 1;
    if (ply % 2 === 0) body += `${no}. `; else if (i === 0) body += `${no}... `;
    body += s + (clk ? ` {[%clk ${fmtClk(clk[i])}]}` : '') + ' ';
  });
  const tags = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/"/g, '\\"')}"]`).join('\n');
  return `${tags}\n\n${body}${h.Result || '*'}`;
}
// Backup when chess.com's game JSON can't be read: look the game up in the public API.
async function pgnFromApi(p) {
  const h = (p.game && p.game.pgnHeaders) || {};
  const names = [h.White, h.Black].filter(Boolean);
  if (!names.length) throw new Error('no player names');
  const d = (h.Date || '').split('.');
  const now = new Date();
  const [y, m] = d.length === 3 && !d[0].includes('?') ? d : [now.getUTCFullYear(), String(now.getUTCMonth() + 1).padStart(2, '0')];
  for (const u of names) {
    const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}/games/${y}/${m}`);
    if (!r.ok) continue;
    const hit = ((await r.json()).games || []).find(x => x.url && x.url.endsWith('/' + p.id) && x.pgn);
    if (hit) return hit.pgn;
  }
  throw new Error('not in archive yet');
}
async function loadFromChessCom(p) {
  S.view = 'load'; S.error = ''; renderPanel();
  let pgn = null;
  try { if (p.game) pgn = pgnFromCallback(p.game); } catch {}
  if (!pgn) {
    try { pgn = await pgnFromApi(p); }
    catch { S.error = 'Couldn\'t get this game from Chess.com. Try again in a minute, or use the Chess.com tab.'; renderPanel(); return; }
  }
  S.pgnText = pgn;
  // You played this game (the button saw it end): remember your chess.com name, so the board
  // faces your side and your mistakes go to the trainer. A name you've set yourself is kept.
  if (p.me && !store.get('cr.u.chesscom', '')) {
    store.set('cr.u.chesscom', p.me); S.uname.chesscom = p.me;
  }
  try {
    const game = parseGame(pgn);
    const mc = myColor(game);
    startAnalysis(game, mc ? mc === 'b' : !!p.flip);
  } catch (err) { S.error = err.message; renderPanel(); }
}
function readHashGame() {
  if (!location.hash.startsWith('#cc=')) return null;
  let p = null;
  try { p = JSON.parse(decodeURIComponent(location.hash.slice(4))); } catch {}
  history.replaceState(null, '', location.pathname + location.search); // a reload shouldn't re-run it
  return p;
}

/* ---------------- boot ---------------- */
// browsers only allow audio after a user gesture: start the audio on the first one
const unlockAudio = () => { audio(); };
document.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
document.addEventListener('keydown', unlockAudio, { once: true, capture: true });
purgeOldCache();
buildBoard(); renderAll();
(window.requestIdleCallback || (f => setTimeout(f, 300)))(() => book());
engine.ready.then(() => { $('#engineState').textContent = 'Stockfish 18 ready'; $('#engineState').classList.add('ok'); })
  .catch(() => { $('#engineState').textContent = 'Engine failed to load'; });
{ const p = readHashGame(); if (p) loadFromChessCom(p); }
window.__review = S; // handy for debugging in the console
window.__sound = { playSound };
