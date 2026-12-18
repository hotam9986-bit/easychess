import type { PieceColor } from './types';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface BoardPiece {
  color: PieceColor;
  type: PieceType;
}

export interface FlyingPieceTransition {
  from: string;
  to: string;
  piece: BoardPiece;
}

export interface CapturedPieceFade {
  square: string;
  piece: BoardPiece;
}

export interface BoardTransitionDiff {
  moves: FlyingPieceTransition[];
  captures: CapturedPieceFade[];
}

const CASTLING_ROOK_MAP: Record<string, { from: string; to: string }> = {
  'e1-g1': { from: 'h1', to: 'f1' },
  'e1-c1': { from: 'a1', to: 'd1' },
  'e8-g8': { from: 'h8', to: 'f8' },
  'e8-c8': { from: 'a8', to: 'd8' },
  // Undo castling when stepping backwards in replay/analysis
  'g1-e1': { from: 'f1', to: 'h1' },
  'c1-e1': { from: 'd1', to: 'a1' },
  'g8-e8': { from: 'f8', to: 'h8' },
  'c8-e8': { from: 'd8', to: 'a8' },
};

function samePiece(a: BoardPiece | undefined, b: BoardPiece | undefined): boolean {
  return Boolean(a && b && a.color === b.color && a.type === b.type);
}

function manhattan(a: string, b: string): number {
  return Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1));
}

/**
 * Computes piece glide transitions and captured-piece fades between two board snapshots.
 * Handles regular moves, captures, en passant, promotions, castling, and backward stepping.
 * Returns empty diff for full resets or large position jumps.
 */
export function computePieceTransitions(
  prev: Map<string, BoardPiece>,
  next: Map<string, BoardPiece>,
  lastMove?: { from: string; to: string } | null
): BoardTransitionDiff {
  const removed = new Map<string, BoardPiece>();
  const added = new Map<string, BoardPiece>();

  const allSquares = new Set<string>([...prev.keys(), ...next.keys()]);
  for (const sq of allSquares) {
    const p = prev.get(sq);
    const n = next.get(sq);
    if (!samePiece(p, n)) {
      if (p) removed.set(sq, p);
      if (n) added.set(sq, n);
    }
  }

  // Ignore no-op, board reset, or arbitrary multi-piece jump
  if (added.size === 0 || removed.size === 0 || added.size > 2 || removed.size > 3) {
    return { moves: [], captures: [] };
  }

  const moves: FlyingPieceTransition[] = [];
  const usedFrom = new Set<string>();
  const usedTo = new Set<string>();

  // 1. Prefer explicit lastMove when it matches the diff (handles promotions accurately)
  if (lastMove && lastMove.from !== lastMove.to) {
    const fromPiece = removed.get(lastMove.from);
    const toPiece = added.get(lastMove.to);
    if (fromPiece && toPiece && fromPiece.color === toPiece.color) {
      moves.push({ from: lastMove.from, to: lastMove.to, piece: toPiece });
      usedFrom.add(lastMove.from);
      usedTo.add(lastMove.to);

      // Pair castling rook if king moved two files
      const castleKey = `${lastMove.from}-${lastMove.to}`;
      const rookPair = fromPiece.type === 'k' ? CASTLING_ROOK_MAP[castleKey] : undefined;
      if (rookPair) {
        const rFrom = removed.get(rookPair.from);
        const rTo = added.get(rookPair.to);
        if (rFrom && rTo && rFrom.type === 'r' && rTo.type === 'r' && rFrom.color === rTo.color) {
          moves.push({ from: rookPair.from, to: rookPair.to, piece: rTo });
          usedFrom.add(rookPair.from);
          usedTo.add(rookPair.to);
        }
      }
    }
  }

  // 2. Fallback matching by identical (color, type) minimizing Manhattan distance
  //    (handles backward stepping in analysis/replay and positions without lastMove)
  for (const [toSq, toPiece] of added.entries()) {
    if (usedTo.has(toSq)) continue;
    let bestSq: string | null = null;
    let bestDist = Infinity;
    for (const [fromSq, fromPiece] of removed.entries()) {
      if (usedFrom.has(fromSq)) continue;
      if (samePiece(fromPiece, toPiece)) {
        const d = manhattan(fromSq, toSq);
        if (d < bestDist) {
          bestDist = d;
          bestSq = fromSq;
        }
      }
    }
    if (bestSq) {
      moves.push({ from: bestSq, to: toSq, piece: toPiece });
      usedFrom.add(bestSq);
      usedTo.add(toSq);
    }
  }

  // 3. Any remaining removed opponent piece is a capture fade (including en passant)
  const captures: CapturedPieceFade[] = [];
  if (moves.length > 0 && moves.length <= 2) {
    const moverColor = moves[0].piece.color;
    for (const [sq, piece] of removed.entries()) {
      if (!usedFrom.has(sq) && piece.color !== moverColor) {
        captures.push({ square: sq, piece });
      }
    }
  }

  return { moves, captures };
}
