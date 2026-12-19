// Small helpers shared by the app and its modules: no page, no engine, no storage.
import { Chess } from './lib/chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const PIECE_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const uciOf = m => m.from + m.to + (m.promotion || '');
export const uciObj = u => { const o = { from: u.slice(0, 2), to: u.slice(2, 4) }; if (u[4]) o.promotion = u[4]; return o; };
// the parts of a chess.js move the app keeps
export const moveRec = mv => ({ color: mv.color, from: mv.from, to: mv.to, piece: mv.piece, captured: mv.captured, promotion: mv.promotion, san: mv.san, flags: mv.flags });
// position identity for repetition: board, side to move, castling rights, en passant
export const posKey = fen => fen.split(' ').slice(0, 4).join(' ');

// "12. Nf3" or "12... Nf6", for the move san played from fenBefore
export function moveLabel(fenBefore, san) {
  const [, turn, , , , full] = fenBefore.split(' ');
  return `${full}${turn === 'w' ? '.' : '...'} ${san}`;
}
// a line of moves from fen, numbered: "12. Nf3 Nf6 13. Bg5" or "12... Nf6 13. Bg5"
export function formatLine(fen, sans) {
  let [, turn, , , , full] = fen.split(' '); full = +full;
  const out = [];
  sans.forEach((s, i) => {
    if (turn === 'w') out.push(`${full}. ${s}`); else { out.push(i === 0 ? `${full}... ${s}` : s); full++; }
    turn = turn === 'w' ? 'b' : 'w';
  });
  return out.join(' ');
}
// an engine line (UCI moves) as SAN, up to max moves
export function pvSans(fen, pv, max = 8) {
  const c = new Chess(fen), sans = [];
  for (const u of pv.slice(0, max)) { try { sans.push(c.move(uciObj(u)).san); } catch { break; } }
  return sans;
}
