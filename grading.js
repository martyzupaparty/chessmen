// Grading a game from the engine's results: win chances, the opening book, each move's grade
// (brilliant … blunder) and each player's accuracy. No page, no engine: give it the results.
import { Chess } from './lib/chess.js';
import { OPENINGS } from './openings.js';
import { PIECE_VAL, clamp, uciOf, uciObj, posKey } from './core.js';

/* ---------------- evaluation math ---------------- */
// win chance (%) for White from a score in centipawns
export const cpWp = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
export const lineWp = l => (l.mate != null ? (l.mate > 0 ? 100 : 0) : cpWp(l.cp));
export const posWp = r => (!r ? 50 : r.term ? r.wp : r.lines[0] ? lineWp(r.lines[0]) : 50);
export const fmtCp = (cp, dp = 2) => (cp > 0 ? '+' : cp < 0 ? '−' : '') + (Math.abs(cp) / 100).toFixed(dp);
export function lineEval(l) {
  if (!l) return null;
  if (l.mate != null) return { wp: l.mate > 0 ? 100 : 0, text: 'M' + Math.abs(l.mate), bar: 'M' + Math.abs(l.mate), white: l.mate > 0 };
  return { wp: cpWp(l.cp), text: fmtCp(l.cp), bar: (Math.abs(l.cp) / 100).toFixed(1), white: l.cp >= 0 };
}
export function resEval(r) {
  if (!r) return null;
  if (r.term === 'mate') return { wp: r.wp, text: r.wp > 50 ? '1-0' : '0-1', bar: r.wp > 50 ? '1-0' : '0-1', white: r.wp > 50 };
  if (r.term === 'draw') return { wp: 50, text: '½-½', bar: '½', white: true };
  return lineEval(r.lines[0]);
}
// ply i of game g is a draw by threefold repetition or the 50-move rule
export function isRuleDraw(g, i) {
  const fen = g.fens[i];
  if (+fen.split(' ')[4] >= 100) return true;
  const k = posKey(fen); let n = 0;
  for (let j = 0; j <= i; j++) if (posKey(g.fens[j]) === k && ++n >= 3) return true;
  return false;
}

export function isSacrifice(fenAfter, m) {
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
export function see(ch, sq, depth = 0) {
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
export function adjustResults(g, res) {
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

/* ---------------- opening book ---------------- */
// Keyed by position (not move order), so transpositions still count as book.
// Maps every position reached along a book line to the name of the opening that ends there
// ('' for positions in the middle of a line). The lines are merged into a tree first, so each
// shared move is only played once; built while idle after startup, or on first use.
let BOOK = null;
export function book() {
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

/* ---------------- grades ---------------- */
// every grade, best first (the summary lists them in this order)
export const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder', 'forced'];
// most win chance (in %) a book move may give away and still be "book": 7% is about 0.75
// pawns in an equal position. At depth 18 mainlines (Najdorf, Italian, Ruy Lopez…) stay
// book; dubious gambits are flagged: Englund 1...e5 (~7.3), King's Gambit 2.f4 (~7.8),
// Latvian 2...f5 (~8.2) as inaccuracies, Halloween 4.Nxe5 and 1.g4 (~13) as mistakes.
// Raise to about 9 to let the King's Gambit / Englund / Latvian count as book again.
export const BOOK_MAX_LOSS = 7;
// g: a game from parseGame; res: the engine's result for each of its positions (g.fens)
export function classifyGame(g, res) {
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
export function gameStats(g, review) {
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
