// The opening trainer's cards and their spaced-repetition schedule. No page, no storage: the
// app keeps the cards and shows them.
import { Chess } from './lib/chess.js';
import { START_FEN, clamp, hash, uciOf, uciObj, moveRec, posKey } from './core.js';
import { lineWp } from './grading.js';

export const MIN = 60e3, DAY = 864e5;
export const LEARN_STEPS = [MIN, 10 * MIN];
export const OPENING_MOVES = 12;      // cards come from each side's first 12 moves
export const ALT_TOL = 3;             // the engine's 2nd choice is saved as an answer too if within 3% win chance
export const TRAIN_CLS = ['inaccuracy', 'mistake', 'miss', 'blunder'];

// Anki-style: new and missed cards come back after 1 and then 10 minutes, then after a day,
// and every correct answer after that stretches the gap (about ×2.5; less for cards you often miss).
export function schedule(c, grade, now = Date.now()) { // grade: 'again' | 'good' | 'easy'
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

export const gameDate = g => { const d = g.headers.UTCDate || g.headers.Date || ''; return d.includes('?') ? '' : d; };

// The cards in game g for `color`: each opening position (that side's first OPENING_MOVES moves)
// where it played an inaccuracy or worse. res: the engine's results; review: from classifyGame.
export function cardsFromGame(g, res, review, color) {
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

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
export const str = v => (typeof v === 'string' ? v : '');
// A card from a backup file, rebuilt from its moves so a damaged or hand-edited file can't
// break the trainer: the moves must lead to the card's position, and the answers must be legal
// there. null if the card can't be used.
export function cardFromBackup(c) {
  if (!c || typeof c !== 'object' || !Array.isArray(c.sans) || (c.color !== 'w' && c.color !== 'b')) return null;
  const ch = new Chess(); let prev = null;
  try {
    for (const san of c.sans) prev = moveRec(ch.move(String(san)));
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
