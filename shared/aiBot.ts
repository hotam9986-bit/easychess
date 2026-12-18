import { Chess, type Move } from 'chess.js';
import type { AiDifficultyId } from './types';

const MATERIAL: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const CENTER_SQUARES = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export interface RankedMove {
  uci: string;
  scoreCp: number; // From side-to-move perspective
  mate: number | null; // Positive = side-to-move mates in N
  pv?: string[];
}

export interface CalibratedMoveResult {
  uci: string | null;
  scoreCpWhite: number;
  mate: number | null;
  depth: number;
}

function toUci(m: Move): string {
  return `${m.from}${m.to}${m.promotion ?? ''}`;
}

function evaluateMaterialAndCenter(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      let val = MATERIAL[cell.type] ?? 0;
      if (cell.type !== 'k' && cell.type !== 'r') {
        if (CENTER_SQUARES.has(cell.square)) val += 24;
        else if (EXTENDED_CENTER.has(cell.square)) val += 10;
      }
      if (cell.type === 'p') {
        val += cell.color === 'w' ? (6 - r) * 6 : (r - 1) * 6;
      }
      score += cell.color === 'w' ? val : -val;
    }
  }
  return score;
}

function moveOrderScore(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * (MATERIAL[m.captured] ?? 100) - (MATERIAL[m.piece] ?? 100);
  }
  if (m.promotion) s += 800;
  if (m.san.includes('+')) s += 35;
  if (CENTER_SQUARES.has(m.to)) s += 15;
  return s;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  colorSign: number
): number {
  if (depth === 0 || chess.isGameOver()) {
    return colorSign * evaluateMaterialAndCenter(chess);
  }
  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => moveOrderScore(b) - moveOrderScore(a));
  let best = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const val = -negamax(chess, depth - 1, -beta, -alpha, -colorSign);
    chess.undo();
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

function pickRandom<T>(items: T[], rng: () => number): T {
  const idx = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[idx];
}

function toResult(chess: Chess, chosen: RankedMove, depth: number): CalibratedMoveResult {
  const sign = chess.turn() === 'w' ? 1 : -1;
  return {
    uci: chosen.uci,
    scoreCpWhite: Math.round(chosen.scoreCp * sign),
    mate: chosen.mate !== null ? chosen.mate * sign : null,
    depth,
  };
}

/**
 * Pure, human-calibrated move selector for Beginner, Easy, and Intermediate.
 * Avoids Stockfish quiescence search on lower difficulties so casual players
 * get genuinely beatable opponents that occasionally miss tactics and drop pieces.
 */
export function chooseCalibratedLocalMove(
  fen: string,
  difficultyId: 'beginner' | 'easy' | 'intermediate',
  rng: () => number = Math.random
): CalibratedMoveResult {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    const isMate = chess.isCheckmate();
    const score = isMate ? (chess.turn() === 'w' ? -10000 : 10000) : 0;
    return { uci: null, scoreCpWhite: score, mate: isMate ? 0 : null, depth: 0 };
  }
  if (moves.length === 1) {
    return { uci: toUci(moves[0]), scoreCpWhite: 0, mate: null, depth: 1 };
  }

  const sign = chess.turn() === 'w' ? 1 : -1;

  if (difficultyId === 'beginner') {
    // Score only 1-ply static (no recapture lookahead!)
    const scored: RankedMove[] = moves.map((m) => {
      chess.move(m);
      const isMate = chess.isCheckmate();
      const cp = isMate ? 10000 : sign * evaluateMaterialAndCenter(chess);
      chess.undo();
      return { uci: toUci(m), scoreCp: cp, mate: isMate ? 1 : null };
    });

    const roll = rng();
    // 65%: completely random legal move (very human 400-500 Elo, frequently drops pieces)
    if (roll < 0.65) {
      return toResult(chess, pickRandom(scored, rng), 1);
    }
    // 22%: prefer a random non-terrible move or random capture (even unsound ones!)
    if (roll < 0.87) {
      const captures = scored.filter((_, i) => Boolean(moves[i].captured));
      if (captures.length > 0 && rng() < 0.45) {
        return toResult(chess, pickRandom(captures, rng), 1);
      }
      const nonMate = scored.filter((s) => s.mate === null);
      return toResult(chess, pickRandom(nonMate.length > 0 ? nonMate : scored, rng), 1);
    }
    // 13%: noisy 1-ply pick (occasionally grabs a free piece or finds mate-in-1)
    const noisy = scored
      .map((s) => ({
        s,
        key: s.mate !== null && rng() < 0.35 ? 10000 : Math.min(800, s.scoreCp) + (rng() * 2 - 1) * 420,
      }))
      .sort((a, b) => b.key - a.key);
    return toResult(chess, noisy[0].s, 1);
  }

  if (difficultyId === 'easy') {
    // 1-ply static (sees direct captures, ignores opponent's immediate recapture!)
    const scored: RankedMove[] = moves.map((m) => {
      chess.move(m);
      const isMate = chess.isCheckmate();
      const cp = isMate ? 10000 : sign * evaluateMaterialAndCenter(chess);
      chess.undo();
      return { uci: toUci(m), scoreCp: cp, mate: isMate ? 1 : null };
    });
    scored.sort((a, b) => b.scoreCp - a.scoreCp);

    // Spot mate-in-1 roughly half the time
    const mateMove = scored.find((s) => s.mate === 1);
    if (mateMove && rng() < 0.45) {
      return toResult(chess, mateMove, 1);
    }

    const roll = rng();
    // 32%: casual random legal move (drops pawns/pieces like a real 800-900 Elo player)
    if (roll < 0.32) {
      const poolSize = Math.max(3, Math.ceil(scored.length * 0.75));
      return toResult(chess, pickRandom(scored.slice(0, poolSize), rng), 1);
    }
    // 43%: heavily noisy 1-ply greedy (grabs pieces, often trades badly into defended squares)
    if (roll < 0.75) {
      const noisy = scored
        .map((s) => ({
          s,
          key: Math.min(1200, s.scoreCp) + (rng() * 2 - 1) * 280,
        }))
        .sort((a, b) => b.key - a.key);
      return toResult(chess, noisy[0].s, 1);
    }
    // 25%: pick among top 4 moves with mild noise (notices obvious free captures)
    const topK = scored.slice(0, Math.min(4, scored.length));
    return toResult(chess, pickRandom(topK, rng), 1);
  }

  // Intermediate (~1250 Elo): 2-ply negamax (sees 1-move recaptures, misses deeper combos)
  const scored: RankedMove[] = moves.map((m) => {
    chess.move(m);
    const isMate = chess.isCheckmate();
    const cp = isMate ? 10000 : -negamax(chess, 1, -100000, 100000, -sign);
    chess.undo();
    return {
      uci: toUci(m),
      scoreCp: Math.max(-10000, Math.min(10000, cp)),
      mate: isMate ? 1 : null,
    };
  });
  scored.sort((a, b) => b.scoreCp - a.scoreCp);

  const mateMove = scored.find((s) => s.mate === 1);
  if (mateMove && rng() < 0.85) {
    return toResult(chess, mateMove, 2);
  }

  const bestCp = scored[0].scoreCp;
  const roll = rng();
  // 24%: pick a slightly inaccurate 2nd-5th move (real club-level oversight)
  if (roll < 0.24 && scored.length >= 2) {
    const plausible = scored.slice(1, 5).filter((m) => bestCp - m.scoreCp <= 260);
    if (plausible.length > 0) {
      return toResult(chess, pickRandom(plausible, rng), 2);
    }
    return toResult(chess, scored[1], 2);
  }
  // 76%: best 2-ply move with gentle ±70cp noise for natural variety
  const noisy = scored
    .map((s) => ({ s, key: s.scoreCp + (rng() * 2 - 1) * 70 }))
    .sort((a, b) => b.key - a.key);
  return toResult(chess, noisy[0].s, 2);
}

/**
 * Selects a candidate move from Stockfish MultiPV lines (sorted best-first,
 * scores from side-to-move perspective) for Advanced, Expert, and Master.
 */
export function pickMultiPvCandidate(
  lines: RankedMove[],
  difficultyId: AiDifficultyId,
  rng: () => number = Math.random
): RankedMove | null {
  if (lines.length === 0) return null;
  if (lines.length === 1 || difficultyId === 'master') return lines[0];

  const sorted = [...lines].sort((a, b) => b.scoreCp - a.scoreCp);
  const best = sorted[0];
  const roll = rng();

  if (difficultyId === 'advanced') {
    if (roll < 0.62) return best;
    const alt2 = sorted[1];
    const alt3 = sorted[2];
    if (roll < 0.88 && alt2 && best.scoreCp - alt2.scoreCp <= 280) return alt2;
    if (alt3 && best.scoreCp - alt3.scoreCp <= 420) return alt3;
    if (alt2 && best.scoreCp - alt2.scoreCp <= 450) return alt2;
    return best;
  }

  if (difficultyId === 'expert') {
    if (roll < 0.84) return best;
    const alt2 = sorted[1];
    if (alt2 && best.scoreCp - alt2.scoreCp <= 90) return alt2;
    return best;
  }

  return best;
}
