// Tests for chessmen's logic modules. Open tests/index.html through the local server.
import { Chess } from '../lib/chess.js';
import { START_FEN, uciOf, uciObj, posKey, moveLabel, formatLine, pvSans, hash } from '../core.js';
import { splitPgns, parseGame, decodeTcn, pgnFromCallback, TCN } from '../pgn.js';
import { cpWp, lineWp, isRuleDraw, isSacrifice, adjustResults, classifyGame, gameStats } from '../grading.js';
import { MIN, DAY, ALT_TOL, schedule, cardsFromGame, cardFromBackup } from '../srs.js';

/* ---------------- a tiny test runner ---------------- */
const groups = [];
let cur = null;
const group = name => { cur = { name, tests: [] }; groups.push(cur); };
const test = (name, fn) => cur.tests.push({ name, fn });
class Fail extends Error {}
const show = v => JSON.stringify(v);
function eq(actual, expected, what = '') {
  if (show(actual) !== show(expected)) throw new Fail(`${what ? what + ': ' : ''}expected ${show(expected)}, got ${show(actual)}`);
}
function ok(cond, what) { if (!cond) throw new Fail(what || 'expected true'); }
function throws(fn, re) {
  try { fn(); } catch (e) { if (!re.test(e.message)) throw new Fail(`threw "${e.message}", expected ${re}`); return; }
  throw new Fail(`expected an error matching ${re}`);
}

// a game given as SAN moves, from the start or from fen
const fenAfter = (...sans) => { const c = new Chess(); for (const s of sans) c.move(s); return c.fen(); };
// one engine line: score in centipawns (or mate), and its first moves
const L = (cp, pv, mate = null) => ({ cp: mate == null ? cp : null, mate, pv });

/* ---------------- core.js ---------------- */
group('core.js: move helpers');
test('uciOf / uciObj', () => {
  eq(uciOf({ from: 'e7', to: 'e8', promotion: 'q' }), 'e7e8q');
  eq(uciObj('e7e8q'), { from: 'e7', to: 'e8', promotion: 'q' });
  eq(uciObj('e2e4'), { from: 'e2', to: 'e4' });
});
test('moveLabel numbers White and Black moves', () => {
  eq(moveLabel(START_FEN, 'e4'), '1. e4');
  eq(moveLabel(fenAfter('e4'), 'e5'), '1... e5');
});
test('formatLine from either side', () => {
  eq(formatLine(START_FEN, ['e4', 'e5', 'Nf3']), '1. e4 e5 2. Nf3');
  eq(formatLine(fenAfter('e4'), ['e5', 'Nf3', 'Nc6']), '1... e5 2. Nf3 Nc6');
});
test('posKey leaves out the move counters', () => {
  eq(posKey('8/8/8/8/8/8/8/K6k w - - 12 40'), '8/8/8/8/8/8/8/K6k w - -');
});
test('pvSans stops at an illegal move', () => {
  eq(pvSans(START_FEN, ['e2e4', 'e7e5', 'e1e5', 'g1f3']), ['e4', 'e5']);
});
test('hash is stable', () => { eq(hash('abc'), hash('abc')); ok(hash('abc') !== hash('abd'), 'different strings, different hashes'); });

/* ---------------- pgn.js ---------------- */
group('pgn.js: splitting and reading PGNs');
test('splits tagged games', () => {
  eq(splitPgns('[White "A"]\n\n1. e4 e5 1-0\n\n[White "B"]\n\n1. d4 d5 0-1').length, 2);
});
test('splits games without tags at their results', () => {
  eq(splitPgns('1. e4 e5 1-0\n1. d4 d5 0-1').length, 2);
});
test('tags on one line are one game', () => {
  eq(splitPgns('[White "A"][Black "B"]\n1. e4 *').length, 1);
});
test('text that isn\'t a PGN gives no games', () => { eq(splitPgns('hello world').length, 0); });

const annotated = String.raw`[White "Ann \"The Rook\""]
[Black "C:\\chess"]
[TimeControl "180+2"]
[Result "1/2-1/2"]

1. e4 {[%clk 0:03:00]} e5 2. Nf3!? $1 (2. f4 exf4 (2... d5)) Nc6 {a note [Note "x"]} 3. Bb5 a6 ; a comment to the end of the line
4. 0-0 1/2-1/2`;
test('reads headers, including escaped quotes and backslashes', () => {
  const g = parseGame(annotated);
  eq(g.white, 'Ann "The Rook"'); eq(g.black, 'C:\\chess');
  eq(g.result, '1/2-1/2'); eq(g.initClock, 180);
  eq(g.headers.Note, undefined, 'a tag inside a comment is not a header');
});
test('skips comments, side lines, NAGs and annotations; reads 0-0', () => {
  eq(parseGame(annotated).sans, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'O-O']);
});
test('clocks: kept when every move has one', () => {
  eq(parseGame('1. e4 {[%clk 0:03:00]} e5 {[%clk 0:02:59.5]} *').clocks, ['0:03:00', '0:02:59.5']);
  eq(parseGame(annotated).clocks, null, 'only one move has a clock');
});
test('a game where Black moves first', () => {
  const fen = fenAfter('e4');
  for (const moves of ['1... e5 2. Nf3 *', '1. ... e5 2. Nf3 *']) {
    const g = parseGame(`[FEN "${fen}"]\n[SetUp "1"]\n\n${moves}`);
    eq(g.sans, ['e5', 'Nf3']); eq(g.moves[0].color, 'b'); eq(g.startFen, fen);
  }
});
test('en passant written with "e.p."', () => {
  const g = parseGame('[FEN "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1"]\n\n1. exd6 e.p. *');
  eq(g.sans, ['exd6']); eq(g.moves[0].captured, 'p');
});
test('result from the move text when there is no Result tag', () => { eq(parseGame('1. e4 e5 0-1').result, '0-1'); });
test('opening name from chess.com\'s ECOUrl', () => {
  eq(parseGame('[ECOUrl "https://www.chess.com/openings/Italian-Game-Two-Knights-Defense-4.d3"]\n\n1. e4 *').opening, 'Italian Game Two Knights Defense');
});
test('an illegal move names the move', () => {
  throws(() => parseGame('1. e4 e5 2. Ke3 *'), /Couldn't read the move 2\. Ke3: it isn't legal/);
});
test('a null move is explained', () => { throws(() => parseGame('1. e4 -- 2. d4 *'), /null move \(1\.\.\. --\)/); });
test('a variant game is refused in plain words', () => {
  throws(() => parseGame('[Variant "Chess960"]\n[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n\n1. g3 *'), /^This is a Chess960 game\. chessmen only reviews standard chess\.$/);
  throws(() => parseGame('[Variant "Crazyhouse"]\n\n1. e4 *'), /This is a Crazyhouse game/);
});
test('"Standard" and "From Position" variants are ordinary chess', () => {
  eq(parseGame('[Variant "Standard"]\n\n1. e4 *').sans, ['e4']);
  eq(parseGame(`[Variant "From Position"]\n[FEN "${fenAfter('e4')}"]\n\n1... e5 *`).sans, ['e5']);
});
test('a FEN tag that isn\'t a standard position is refused in plain words', () => {
  throws(() => parseGame('[FEN "bbqnnrkr/pppppppp/8/8/8/8/PPPPPPPP/BBQNNRKR w HFhf - 0 1"]\n\n1. g3 *'), /isn't a standard chess position/);
});
test('no moves', () => { throws(() => parseGame('[White "A"]\n\n*'), /No moves found/); });

group('pgn.js: chess.com games (TCN)');
// TCN encoder, for the tests: the reverse of decodeTcn
const idx = sq => (sq.charCodeAt(0) - 97) + (+sq[1] - 1) * 8;
const encodeTcn = moves => moves.map(m => {
  const a = idx(m.from);
  const b = m.promotion ? 64 + 3 * 'qnrbkp'.indexOf(m.promotion) + (m.to.charCodeAt(0) - m.from.charCodeAt(0)) + 1 : idx(m.to);
  return TCN[a] + TCN[b];
}).join('');
test('decodes plain moves and promotions', () => {
  eq(decodeTcn('mC').map(uciOf), ['e2e4']);
  eq(decodeTcn('W~').map(uciOf), ['a7a8q'], 'straight on');
  eq(decodeTcn('W}').map(uciOf), ['a7b8q'], 'capturing to the right');
  eq(decodeTcn('W^').map(uciOf), ['a7a8n'], 'to a knight');
  eq(decodeTcn('p~').map(uciOf), ['h2h1q'], 'Black');
});
test('refuses characters that aren\'t TCN', () => { throws(() => decodeTcn('m '), /bad TCN/); });
const OPERA = '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0';
test('a chess.com game becomes the same game as a PGN, with its clocks and headers', () => {
  const g0 = parseGame(OPERA), n = g0.moves.length;
  const ts = Array.from({ length: n + 1 }, (_, i) => 1800 - i * 7); // one more than moves, as chess.com sometimes sends
  const pgn = pgnFromCallback({ moveList: encodeTcn(g0.moves), moveTimestamps: ts.join(','), pgnHeaders: { White: 'Paul "P" Morphy', Black: 'C:\\x', Result: '1-0' } });
  const g = parseGame(pgn);
  eq(g.sans, g0.sans); eq(g.white, 'Paul "P" Morphy'); eq(g.black, 'C:\\x'); eq(g.result, '1-0');
  eq(g.clocks.length, n); eq(g.clocks[0], '0:03:00.0'); eq(g.clocks[1], '0:02:59.3');
});

/* ---------------- grading.js ---------------- */
group('grading.js: evaluation');
test('win chances', () => {
  eq(cpWp(0), 50);
  ok(Math.abs(cpWp(150) + cpWp(-150) - 100) < 1e-9, 'symmetric');
  eq(lineWp({ mate: 3 }), 100); eq(lineWp({ mate: -2 }), 0);
});
test('threefold repetition', () => {
  const g = parseGame('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 *');
  eq(isRuleDraw(g, 4), false, 'twice'); eq(isRuleDraw(g, 8), true, 'three times');
});
test('50-move rule', () => {
  eq(isRuleDraw({ fens: ['4k3/8/8/8/8/8/8/R3K3 w - - 100 80'] }, 0), true);
  eq(isRuleDraw({ fens: ['4k3/8/8/8/8/8/8/R3K3 w - - 99 80'] }, 0), false);
});
test('sacrifices, with the whole exchange played out', () => {
  eq(isSacrifice('4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1', { piece: 'n', to: 'e5' }), true, 'knight left to a pawn');
  eq(isSacrifice('4k3/8/3p4/4N3/3P4/8/8/4K3 b - - 0 1', { piece: 'n', to: 'e5' }), true, 'knight for a pawn, even defended');
  eq(isSacrifice('4k2q/8/8/4N3/3P4/8/8/4K3 b - - 0 1', { piece: 'n', to: 'e5' }), false, 'only a queen can take it, and the pawn takes back');
  eq(isSacrifice('4k3/8/3p4/4P3/8/8/8/4K3 b - - 0 1', { piece: 'p', to: 'e5' }), false, 'pawns are never sacrifices');
});
test('adjustResults uses the next position\'s eval after the engine\'s own move', () => {
  const g = parseGame('1. e4 e5 *');
  const out = adjustResults(g, [{ lines: [L(30, ['e2e4', 'e7e5']), L(20, ['d2d4'])] }, { lines: [L(25, ['e7e5', 'g1f3'])] }, { lines: [L(28, ['g1f3'])] }]);
  eq(out[0].lines[0].cp, 28); eq(out[0].lines[0].pv, ['e2e4', 'e7e5', 'g1f3']); eq(out[0].lines[1].cp, 20);
});
test('adjustResults counts mates from the right side', () => {
  const g = parseGame('1. e4 *');
  eq(adjustResults(g, [{ lines: [L(0, ['e2e4'])] }, { lines: [L(0, ['x'], 2)] }])[0].lines[0].mate, 3, 'White mates: one more move from here');
  eq(adjustResults(g, [{ lines: [L(0, ['e2e4'])] }, { lines: [L(0, ['x'], -2)] }])[0].lines[0].mate, -2, 'Black mates: same count');
  eq(adjustResults(g, [{ lines: [L(0, ['e2e4'])] }, { term: 'mate', wp: 100, lines: [] }])[0].lines[0].mate, 1, 'mate on the board');
});

group('grading.js: grades');
test('book moves', () => {
  const g = parseGame('1. e4 e5 2. Nf3 Nc6 *');
  const res = g.fens.map(() => ({ lines: [L(20, ['a2a3']), L(15, ['h2h3'])] }));
  const rv = classifyGame(g, res);
  eq(rv.map(r => r.cls), ['book', 'book', 'book', 'book']);
  ok(rv[3].opening, 'the opening has a name');
});
// one move from an out-of-book position: White (+9 pawns) plays Kd2; the engine wanted Ra7
const ENDGAME = '[FEN "4k3/8/8/8/8/8/8/R3K3 w - - 0 1"]\n\n1. Kd2 *';
const gradeAfter = (cpAfter, lines = [L(900, ['a1a7']), L(880, ['a1a6'])]) => classifyGame(parseGame(ENDGAME), [{ lines }, { lines: [L(cpAfter, ['e8d8'])] }])[0];
test('grades by how much win chance the move gave away', () => {
  eq([850, 700, 600, 450, 0].map(cp => gradeAfter(cp).cls), ['excellent', 'good', 'inaccuracy', 'mistake', 'blunder']);
});
test('the engine\'s move is best, and great when every other move is much worse', () => {
  eq(gradeAfter(850, [L(900, ['e1d2']), L(880, ['a1a6'])]).cls, 'best');
  eq(gradeAfter(850, [L(900, ['e1d2']), L(0, ['a1a2'])]).cls, 'great');
});
test('the only legal move is forced, and left out of accuracy', () => {
  const g = parseGame('[FEN "8/8/8/8/8/8/1r6/K6k w - - 0 1"]\n\n1. Kxb2 *');
  const rv = classifyGame(g, [{ lines: [L(0, ['a1b2'])] }, { term: 'draw', wp: 50, lines: [] }]);
  eq(rv[0].cls, 'forced');
  const st = gameStats(g, rv);
  eq(st.w.counts.forced, 1); eq(st.w.acc, null);
});
test('accuracy is 100 for best moves only', () => {
  const g = parseGame(ENDGAME);
  const rv = classifyGame(g, [{ lines: [L(900, ['e1d2'])] }, { lines: [L(850, ['e8d8'])] }]);
  eq(gameStats(g, rv).w.acc, 100);
});

/* ---------------- srs.js ---------------- */
group('srs.js: schedule');
const NOW = 1.8e12;
const newCard = () => ({ reps: 0, lapses: 0, state: 'learn', step: 0, interval: 0, ease: 2.5, due: 0 });
test('learning steps, then days, then a lapse', () => {
  const c = newCard();
  schedule(c, 'good', NOW); eq([c.state, c.step, c.due - NOW], ['learn', 1, 10 * MIN], 'second step');
  schedule(c, 'good', NOW); eq([c.state, c.interval, c.due - NOW], ['review', 1, DAY], 'graduates');
  schedule(c, 'good', NOW); eq(c.interval, 3, '1 day × 2.5, rounded');
  schedule(c, 'again', NOW);
  eq([c.state, c.step, c.lapses, c.interval, c.due - NOW], ['learn', 0, 1, 2, MIN], 'lapse');
  ok(Math.abs(c.ease - 2.3) < 1e-9, 'ease drops by 0.2');
  eq([c.reps, c.lastReview], [4, NOW]);
});
test('"easy" skips the learning steps', () => {
  const c = newCard(); schedule(c, 'easy', NOW);
  eq([c.state, c.interval, c.due - NOW], ['review', 4, 4 * DAY]);
});

group('srs.js: cards');
// Fool's mate: White's 1. g4 and 2. f3 are both errors
const fool = parseGame('1. g4 e5 2. f3 Qh4# 0-1');
const foolRes = [
  { lines: [L(30, ['e2e4']), L(25, ['d2d4'])] }, { lines: [L(-80, ['e7e5'])] },
  { lines: [L(-40, ['f2f3']), L(-45, ['e2e4'])] }, { lines: [L(-900, ['d8h4'])] }, { term: 'mate', wp: 0, lines: [] },
];
const foolReview = [{ cls: 'mistake', bestSan: 'e4', opening: 'Grob Opening' }, { cls: 'best' }, { cls: 'inaccuracy', bestSan: 'f3' }, { cls: 'best' }];
test('a card for each opening error of your side', () => {
  const cards = cardsFromGame(fool, foolRes, foolReview, 'w');
  eq(cards.length, 2);
  eq([cards[0].played, cards[0].answers, cards[0].sans, cards[0].prev, cards[0].opening], ['g4', ['e2e4', 'd2d4'], [], null, 'Grob Opening']);
  eq([cards[1].played, cards[1].answers, cards[1].sans, cards[1].prev.san], ['f3', ['e2e4'], ['g4', 'e5'], 'e5'], 'the move played is never an answer');
  ok(cpWp(30) - cpWp(25) <= ALT_TOL, 'the 2nd line is within ALT_TOL');
  eq(cardsFromGame(fool, foolRes, foolReview, 'b').length, 0, 'none for Black');
});
test('no cards from a game that doesn\'t start from the start', () => {
  const g = parseGame(ENDGAME);
  eq(cardsFromGame(g, [{ lines: [L(900, ['a1a7'])] }, { lines: [L(0, ['e8d8'])] }], [{ cls: 'blunder' }], 'w'), []);
});
test('a card survives a backup and restore', () => {
  const card = { ...cardsFromGame(fool, foolRes, foolReview, 'w')[1], id: 'x', count: 2, state: 'review', step: 0, interval: 3, ease: 2.3, reps: 4, lapses: 1, due: 123, added: 100, lastReview: 120 };
  const back = cardFromBackup(JSON.parse(JSON.stringify(card)));
  eq(back.id, hash(posKey(card.fen)), 'id from the position');
  eq([back.fen, back.answers, back.played, back.playedUci, back.prev.san, back.sans], [card.fen, ['e2e4'], 'f3', 'f2f3', 'e5', ['g4', 'e5']]);
  eq([back.count, back.state, back.interval, back.ease, back.reps, back.lapses, back.due, back.added, back.lastReview], [2, 'review', 3, 2.3, 4, 1, 123, 100, 120]);
});
test('a damaged backup card is fixed or refused', () => {
  const card = cardsFromGame(fool, foolRes, foolReview, 'w')[1];
  eq(cardFromBackup({ ...card, fen: START_FEN }), null, 'moves don\'t lead to its position');
  eq(cardFromBackup({ ...card, answers: ['e2e5', 'f2f3', 'e2e4'] }).answers, ['e2e4'], 'illegal answers and the move played are dropped');
  eq(cardFromBackup({ ...card, answers: ['f2f3'] }), null, 'no answer left');
  const odd = cardFromBackup({ ...card, cls: 'nonsense', ease: 'x', count: -5 });
  eq([odd.cls, odd.ease, odd.count], ['mistake', 2.5, 1]);
  eq(cardFromBackup('not a card'), null);
});

/* ---------------- run ---------------- */
const out = document.getElementById('out');
let passed = 0;
const failures = [];
for (const g of groups) {
  const h = document.createElement('h2'); h.textContent = g.name; out.appendChild(h);
  const ul = document.createElement('ul'); out.appendChild(ul);
  for (const t of g.tests) {
    const li = document.createElement('li');
    try { t.fn(); passed++; li.className = 'ok'; li.textContent = '✓ ' + t.name; }
    catch (e) {
      failures.push(`${g.name} › ${t.name}: ${e.message}`);
      li.className = 'bad'; li.textContent = '✗ ' + t.name;
      const pre = document.createElement('pre'); pre.textContent = e instanceof Fail ? e.message : e.stack || e.message; li.appendChild(pre);
    }
    ul.appendChild(li);
  }
}
const sum = document.getElementById('sum');
sum.textContent = failures.length ? `${failures.length} failed, ${passed} passed` : `All ${passed} tests passed`;
sum.className = failures.length ? 'bad' : 'ok';
document.title = (failures.length ? '✗ ' : '✓ ') + document.title;
window.__tests = { passed, failed: failures.length, failures };
