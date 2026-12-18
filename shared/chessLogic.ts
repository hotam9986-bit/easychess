import { Chess } from 'chess.js';
import { DEFAULT_RATING, MAX_RATING, MIN_RATING, PIECE_VALUES } from './constants';
import type { GameResultReason, MoveAnalysis, PieceColor } from './types';

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a unique EASY-XXXXX room code using a caller-supplied random byte provider.
 * Callers on the server pass `crypto.randomBytes`; never uses `Math.random` on the server.
 */
export function generateRoomCode(getRandomByte: () => number): string {
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += ROOM_ALPHABET[getRandomByte() % ROOM_ALPHABET.length];
  }
  return `EASY-${suffix}`;
}

export function generatePlayerId(getRandomByte: () => number): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'EC-';
  for (let i = 0; i < 6; i++) {
    out += chars[getRandomByte() % chars.length];
  }
  return out;
}

export interface EloResult {
  whiteNew: number;
  blackNew: number;
  whiteDelta: number;
  blackDelta: number;
}

/**
 * Standard FIDE-style Elo calculation.
 * K-factor is 32 for newer players (< 30 games), 24 under 2100, 16 at 2100+.
 */
export function calculateElo(
  whiteRating: number,
  blackRating: number,
  scoreWhite: 1 | 0.5 | 0,
  whiteGames = 30,
  blackGames = 30
): EloResult {
  const expectedWhite = 1 / (1 + Math.pow(10, (blackRating - whiteRating) / 400));
  const expectedBlack = 1 - expectedWhite;

  const kWhite = whiteGames < 30 ? 32 : whiteRating >= 2100 ? 16 : 24;
  const kBlack = blackGames < 30 ? 32 : blackRating >= 2100 ? 16 : 24;

  const whiteDelta = Math.round(kWhite * (scoreWhite - expectedWhite));
  const blackDelta = Math.round(kBlack * (1 - scoreWhite - expectedBlack));

  const whiteNew = Math.max(MIN_RATING, Math.min(MAX_RATING, whiteRating + whiteDelta));
  const blackNew = Math.max(MIN_RATING, Math.min(MAX_RATING, blackRating + blackDelta));

  return {
    whiteNew,
    blackNew,
    whiteDelta: whiteNew - whiteRating,
    blackDelta: blackNew - blackRating,
  };
}

export function evaluateGameOutcome(chess: Chess): {
  finished: boolean;
  winner: 'white' | 'black' | 'draw' | null;
  reason: GameResultReason | null;
} {
  if (chess.isCheckmate()) {
    return {
      finished: true,
      winner: chess.turn() === 'w' ? 'black' : 'white',
      reason: 'checkmate',
    };
  }
  if (chess.isStalemate()) {
    return { finished: true, winner: 'draw', reason: 'stalemate' };
  }
  if (chess.isThreefoldRepetition()) {
    return { finished: true, winner: 'draw', reason: 'threefold_repetition' };
  }
  if (chess.isInsufficientMaterial()) {
    return { finished: true, winner: 'draw', reason: 'insufficient_material' };
  }
  if (chess.isDraw()) {
    return { finished: true, winner: 'draw', reason: 'fifty_move_rule' };
  }
  return { finished: false, winner: null, reason: null };
}

export interface CapturedSummary {
  whiteCaptured: string[]; // black pieces captured by white
  blackCaptured: string[]; // white pieces captured by black
  materialDiff: number; // positive = white leads
}

export function getCapturedPieces(fen: string): CapturedSummary {
  const startCounts: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const currentWhite: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  const currentBlack: Record<string, number> = { p: 0, n: 0, b: 0, r: 0, q: 0 };

  const placement = fen.split(' ')[0] ?? '';
  for (const ch of placement) {
    if (ch >= 'a' && ch <= 'z') {
      if (ch in currentBlack) currentBlack[ch]++;
    } else if (ch >= 'A' && ch <= 'Z') {
      const lower = ch.toLowerCase();
      if (lower in currentWhite) currentWhite[lower]++;
    }
  }

  const order = ['q', 'r', 'b', 'n', 'p'];
  const whiteCaptured: string[] = [];
  const blackCaptured: string[] = [];

  for (const p of order) {
    const missingBlack = Math.max(0, startCounts[p] - currentBlack[p]);
    const missingWhite = Math.max(0, startCounts[p] - currentWhite[p]);
    for (let i = 0; i < missingBlack; i++) whiteCaptured.push(p);
    for (let i = 0; i < missingWhite; i++) blackCaptured.push(p);
  }

  let whiteMat = 0;
  let blackMat = 0;
  for (const p of order) {
    whiteMat += currentWhite[p] * PIECE_VALUES[p];
    blackMat += currentBlack[p] * PIECE_VALUES[p];
  }

  return { whiteCaptured, blackCaptured, materialDiff: whiteMat - blackMat };
}

export function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  if (clamped < 20_000) {
    const totalTenths = Math.floor(clamped / 100);
    const secs = Math.floor(totalTenths / 10);
    const tenths = totalTenths % 10;
    return `0:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function findKingSquare(chess: Chess, color: PieceColor): string | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

export interface MatchmakingTicket {
  uid: string;
  username: string;
  rating: number;
  avatar: string;
  timeControlId: string;
  rated: boolean;
  joinedAt: number;
  socketId: string;
}

export function allowedRatingSpread(waitMs: number): number {
  const steps = Math.floor(Math.max(0, waitMs) / 5_000);
  return Math.min(1200, 100 + steps * 75);
}

/**
 * Pure matchmaking selector: pairs the earliest ticket with the closest-rated
 * eligible opponent within their mutually expanded rating window.
 */
export function findMatchPair(
  queue: MatchmakingTicket[],
  now: number
): [MatchmakingTicket, MatchmakingTicket] | null {
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i];
    const spreadA = allowedRatingSpread(now - a.joinedAt);
    let bestIdx = -1;
    let bestDiff = Infinity;

    for (let j = i + 1; j < queue.length; j++) {
      const b = queue[j];
      if (a.uid === b.uid) continue;
      if (a.timeControlId !== b.timeControlId) continue;
      if (a.rated !== b.rated) continue;

      const diff = Math.abs((a.rating || DEFAULT_RATING) - (b.rating || DEFAULT_RATING));
      const spreadB = allowedRatingSpread(now - b.joinedAt);
      if (diff <= spreadA && diff <= spreadB && diff < bestDiff) {
        bestDiff = diff;
        bestIdx = j;
      }
    }

    if (bestIdx !== -1) {
      return [a, queue[bestIdx]];
    }
  }
  return null;
}

export function classifyMoveLoss(
  cpLoss: number,
  playedUci: string,
  bestUci: string | null,
  ply: number
): MoveAnalysis['classification'] {
  if (ply <= 2 && cpLoss <= 25) return 'book';
  if (bestUci && playedUci === bestUci) return 'best';
  if (cpLoss <= 15) return 'best';
  if (cpLoss <= 45) return 'excellent';
  if (cpLoss <= 95) return 'good';
  if (cpLoss <= 180) return 'inaccuracy';
  if (cpLoss <= 320) return 'mistake';
  return 'blunder';
}

export function evaluateUnlockedAchievements(params: {
  wins: number;
  totalGames: number;
  streak: number;
  puzzleRating: number;
  highestRating: number;
  blitzRating: number;
  wonByCheckmate?: boolean;
  wonTournament?: boolean;
}): string[] {
  const unlocked: string[] = [];
  if (params.wins >= 1) unlocked.push('first_victory');
  if (params.wonByCheckmate) unlocked.push('first_checkmate');
  if (params.wins >= 10) unlocked.push('ten_wins');
  if (params.totalGames >= 100) unlocked.push('hundred_games');
  if (params.streak >= 5) unlocked.push('perfect_streak');
  if (params.puzzleRating >= 1500) unlocked.push('puzzle_master');
  if (params.highestRating >= 1400) unlocked.push('rising_star');
  if (params.blitzRating >= 1500) unlocked.push('blitz_specialist');
  if (params.wonTournament) unlocked.push('tournament_champion');
  return unlocked;
}

export function uciToSan(fen: string, uci: string): string | null {
  try {
    const c = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
    const move = c.move({ from, to, promotion });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

export function formatEvalScore(cp: number, mate: number | null): string {
  if (mate !== null) {
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}
