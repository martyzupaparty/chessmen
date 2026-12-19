// Reading games: PGN text, and chess.com's own game data (moves in its "TCN" code).
import { Chess } from './lib/chess.js';
import { START_FEN, moveRec, moveLabel } from './core.js';

// A new game starts at a tag line ([White "..."], any tag) that follows move text, or after
// a line that ends with a result (1-0, 0-1, 1/2-1/2, *), so files without [Event] tags or
// with no tags at all still split correctly.
export function splitPgns(text) {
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

// Variant tags that still mean ordinary chess (Lichess writes "From Position" for a game that
// starts from a set-up position).
const STANDARD_VARIANT = /^(standard|chess|normal|from ?position)$/i;

export function parseGame(raw) {
  const text = raw.replace(/\r/g, '').trim();
  const headers = {};
  // tags can share a line ([White "A"][Black "B"]). Comments are matched too and left as
  // they are, so {[Note "x"]} in the move text isn't taken for a tag, while a brace inside a
  // tag's value ([Event "Blitz {x}"]) doesn't start a comment.
  let body = text.replace(/\{[^}]*\}|\[([A-Za-z]\w*)\s+"((?:[^"\\]|\\.)*)"\]/g, (all, k, v) => {
    if (k === undefined) return all;
    headers[k] = v.replace(/\\(["\\])/g, '$1'); return ' ';
  });
  const variant = (headers.Variant || '').trim();
  if (variant && !STANDARD_VARIANT.test(variant)) throw new Error(`This is a ${variant} game. chessmen only reviews standard chess.`);
  const clocks = [...body.matchAll(/\[%clk\s+([\d:.]+)\]/g)].map(m => m[1]);
  body = body.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  let prev; do { prev = body; body = body.replace(/\([^()]*\)/g, ' '); } while (body !== prev);
  body = body.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ');
  // "1. ... e5" (Black to move first) leaves a lone "..." behind: it isn't a move
  const tokens = body.split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*|\.+|…)$/.test(t));
  const startFen = headers.FEN || START_FEN;
  let ch;
  try { ch = new Chess(startFen); }
  catch { throw new Error('The starting position in this PGN (its FEN tag) isn\'t a standard chess position. chessmen only reviews standard chess, not Chess960 or other variants.'); }
  const moves = [], fens = [ch.fen()];
  for (let tok of tokens) {
    tok = tok.replace(/[!?]+$/, '').replace(/^0-0-0/, 'O-O-O').replace(/^0-0/, 'O-O').replace(/e\.p\.$/, '');
    if (!tok) continue;
    if (/^(--|Z0|0000|null)$/i.test(tok)) throw new Error(`This PGN has a null move (${moveLabel(ch.fen(), tok)}), which is only used in analysis notes. Remove it and the moves after it, then try again.`);
    let mv;
    try { mv = ch.move(tok); } catch { throw new Error(`Couldn't read the move ${moveLabel(ch.fen(), tok)}: it isn't legal in that position.`); }
    moves.push(moveRec(mv));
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

/* chess.com's own game JSON stores moves in "TCN": two characters per move. */
export const TCN = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=';
export function decodeTcn(s) {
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
// a clock in tenths of a second as PGN writes it: 0:02:59.4
const fmtClk = ds => { const s = ds / 10, h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h}:${String(m).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
// a PGN of the game in chess.com's game JSON (as the Review button sends it)
export function pgnFromCallback(g) {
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
  const tags = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/[\\"]/g, '\\$&')}"]`).join('\n');
  return `${tags}\n\n${body}${h.Result || '*'}`;
}
