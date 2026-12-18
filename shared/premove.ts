export type PremoveColor = 'w' | 'b';
export type PremovePieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface PremovePiece {
  color: PremoveColor;
  type: PremovePieceType;
}

const FILES = 'abcdefgh';

function toCoords(square: string): [number, number] | null {
  if (square.length !== 2) return null;
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]) - 1;
  if (file < 0 || file > 7 || !Number.isInteger(rank) || rank < 0 || rank > 7) {
    return null;
  }
  return [file, rank];
}

function toSquare(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

function inBounds(file: number, rank: number): boolean {
  return file >= 0 && file <= 7 && rank >= 0 && rank <= 7;
}

/**
 * Computes pseudo-legal premove target squares for a player's piece,
 * intentionally ignoring blocking pieces because the opponent may capture
 * or move them before our turn arrives.
 */
export function getPremoveTargets(
  board: ReadonlyMap<string, PremovePiece>,
  from: string,
  color: PremoveColor,
): Set<string> {
  const targets = new Set<string>();
  const piece = board.get(from);
  if (!piece || piece.color !== color) return targets;
  const coords = toCoords(from);
  if (!coords) return targets;
  const [f, r] = coords;

  switch (piece.type) {
    case 'p': {
      const dir = color === 'w' ? 1 : -1;
      const startRank = color === 'w' ? 1 : 6;
      const nr = r + dir;
      if (inBounds(f, nr)) {
        targets.add(toSquare(f, nr));
        if (inBounds(f - 1, nr)) targets.add(toSquare(f - 1, nr));
        if (inBounds(f + 1, nr)) targets.add(toSquare(f + 1, nr));
      }
      if (r === startRank && inBounds(f, r + dir * 2)) {
        targets.add(toSquare(f, r + dir * 2));
      }
      break;
    }
    case 'n': {
      const jumps = [
        [1, 2], [2, 1], [2, -1], [1, -2],
        [-1, -2], [-2, -1], [-2, 1], [-1, 2],
      ];
      for (const [df, dr] of jumps) {
        if (inBounds(f + df, r + dr)) targets.add(toSquare(f + df, r + dr));
      }
      break;
    }
    case 'b':
    case 'r':
    case 'q': {
      const dirs: Array<[number, number]> = [];
      if (piece.type === 'b' || piece.type === 'q') {
        dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      }
      if (piece.type === 'r' || piece.type === 'q') {
        dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      }
      for (const [df, dr] of dirs) {
        let nf = f + df;
        let nr = r + dr;
        while (inBounds(nf, nr)) {
          targets.add(toSquare(nf, nr));
          nf += df;
          nr += dr;
        }
      }
      break;
    }
    case 'k': {
      for (let df = -1; df <= 1; df++) {
        for (let dr = -1; dr <= 1; dr++) {
          if (df === 0 && dr === 0) continue;
          if (inBounds(f + df, r + dr)) targets.add(toSquare(f + df, r + dr));
        }
      }
      // Allow castling premove from home square (e1/e8)
      const homeRank = color === 'w' ? 0 : 7;
      if (f === 4 && r === homeRank) {
        targets.add(toSquare(6, homeRank));
        targets.add(toSquare(2, homeRank));
      }
      break;
    }
  }

  return targets;
}

export function isPremoveCandidate(
  board: ReadonlyMap<string, PremovePiece>,
  from: string,
  to: string,
  color: PremoveColor,
): boolean {
  if (from === to) return false;
  return getPremoveTargets(board, from, color).has(to);
}

export function isPremovePromotion(
  board: ReadonlyMap<string, PremovePiece>,
  from: string,
  to: string,
): boolean {
  const piece = board.get(from);
  if (!piece || piece.type !== 'p') return false;
  const rank = to[1];
  return (piece.color === 'w' && rank === '8') || (piece.color === 'b' && rank === '1');
}
