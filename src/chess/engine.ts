import { Chess, type Move } from 'chess.js';
import { AI_DIFFICULTIES, type AiDifficulty } from '../../shared/constants';
import { chooseCalibratedLocalMove, pickMultiPvCandidate, type RankedMove } from '../../shared/aiBot';

export interface EngineEvaluation {
  bestMoveUci: string | null;
  scoreCp: number; // Always from White's perspective
  mate: number | null; // Positive = White mates in N, Negative = Black mates in N
  depth: number;
  pv: string[];
  engine: 'stockfish' | 'alphabeta';
}

// Piece-square tables (midgame, White perspective from rank 8 to rank 1)
const MATERIAL: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

const PST: Record<string, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

function evaluateStatic(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99999 : 99999;
  }
  if (chess.isDraw()) return 0;

  let score = 0;
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = MATERIAL[sq.type] ?? 0;
      const table = PST[sq.type];
      const idx = sq.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      const bonus = table ? table[idx] : 0;
      score += sq.color === 'w' ? base + bonus : -(base + bonus);
    }
  }
  return score;
}

function scoreMoveOrder(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10 * (MATERIAL[m.captured] ?? 100) - (MATERIAL[m.piece] ?? 100);
  }
  if (m.promotion) s += 800;
  if (m.san.includes('+')) s += 40;
  return s;
}

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  deadline: number
): number {
  if (depth === 0 || chess.isGameOver() || performance.now() > deadline) {
    return evaluateStatic(chess);
  }
  const moves = chess.moves({ verbose: true });
  moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));

  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, false, deadline);
      chess.undo();
      if (val > best) best = val;
      if (best > alpha) alpha = best;
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, true, deadline);
      chess.undo();
      if (val < best) best = val;
      if (best < beta) beta = best;
      if (beta <= alpha) break;
    }
    return best;
  }
}

export function evaluateWithAlphaBeta(
  fen: string,
  maxDepth = 2,
  budgetMs = 300,
  noiseCp = 0
): EngineEvaluation {
  const chess = new Chess(fen);
  const moves = chess.moves({ verbose: true });
  if (moves.length === 0) {
    const isMate = chess.isCheckmate();
    const score = isMate ? (chess.turn() === 'w' ? -10000 : 10000) : 0;
    return {
      bestMoveUci: null,
      scoreCp: score,
      mate: isMate ? 0 : null,
      depth: 0,
      pv: [],
      engine: 'alphabeta',
    };
  }

  moves.sort((a, b) => scoreMoveOrder(b) - scoreMoveOrder(a));
  const maximizing = chess.turn() === 'w';
  const deadline = performance.now() + Math.max(80, budgetMs);
  const depth = Math.max(1, Math.min(3, maxDepth));

  let bestMove = moves[0];
  let bestScore = maximizing ? -Infinity : Infinity;
  let alpha = -Infinity;
  let beta = Infinity;

  for (const m of moves) {
    chess.move(m);
    const val = alphaBeta(chess, depth - 1, alpha, beta, !maximizing, deadline);
    chess.undo();
    const noisy = noiseCp > 0 ? val + (Math.random() * 2 - 1) * noiseCp : val;
    if (maximizing) {
      if (noisy > bestScore) {
        bestScore = noisy;
        bestMove = m;
      }
      if (val > alpha) alpha = val;
    } else {
      if (noisy < bestScore) {
        bestScore = noisy;
        bestMove = m;
      }
      if (val < beta) beta = val;
    }
    if (performance.now() > deadline) break;
  }

  const uci = `${bestMove.from}${bestMove.to}${bestMove.promotion ?? ''}`;
  const isMate = Math.abs(bestScore) > 50000;
  return {
    bestMoveUci: uci,
    scoreCp: isMate ? (bestScore > 0 ? 10000 : -10000) : Math.round(bestScore),
    mate: isMate ? (bestScore > 0 ? 1 : -1) : null,
    depth,
    pv: [uci],
    engine: 'alphabeta',
  };
}


class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private failed = false;
  private initPromise: Promise<boolean> | null = null;
  private listeners = new Set<(line: string) => void>();
  private busy: Promise<unknown> = Promise.resolve();

  private init(): Promise<boolean> {
    if (this.failed || typeof Worker === 'undefined') return Promise.resolve(false);
    if (this.ready && this.worker) return Promise.resolve(true);
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        const worker = new Worker('/stockfish.js');
        this.worker = worker;

        const timeout = setTimeout(() => {
          if (!this.ready) {
            this.failed = true;
            try {
              worker.terminate();
            } catch {
              // ignore
            }
            this.worker = null;
            resolve(false);
          }
        }, 4500);

        worker.onmessage = (event) => {
          const raw = typeof event.data === 'string' ? event.data : String(event.data ?? '');
          const lines = raw.split(/\r?\n/);
          for (const line of lines) {
            if (!line) continue;
            if (line === 'readyok' && !this.ready) {
              this.ready = true;
              clearTimeout(timeout);
              resolve(true);
            }
            for (const fn of this.listeners) fn(line);
          }
        };

        worker.onerror = () => {
          clearTimeout(timeout);
          this.failed = true;
          this.ready = false;
          try {
            worker.terminate();
          } catch {
            // ignore
          }
          this.worker = null;
          resolve(false);
        };

        worker.postMessage('uci');
        worker.postMessage('isready');
      } catch {
        this.failed = true;
        resolve(false);
      }
    });

    return this.initPromise;
  }

  private runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const next = this.busy.then(task, task);
    this.busy = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async search(options: {
    fen: string;
    skillLevel?: number;
    depth?: number;
    moveTimeMs?: number;
    noiseCp?: number;
    multiPv?: number;
    limitStrengthElo?: number;
    pickForDifficulty?: AiDifficulty['id'];
  }): Promise<EngineEvaluation> {
    return this.runSerialized(async () => {
      const ok = await this.init();
      if (!ok || !this.worker) {
        return evaluateWithAlphaBeta(
          options.fen,
          Math.min(2, options.depth ?? 2),
          options.moveTimeMs ?? 250,
          options.noiseCp ?? 0
        );
      }

      const worker = this.worker;
      const sideToMove = options.fen.split(' ')[1] === 'b' ? -1 : 1;
      const skill = Math.max(0, Math.min(20, options.skillLevel ?? 20));
      const depth = Math.max(1, Math.min(18, options.depth ?? 10));
      const moveTime = Math.max(80, Math.min(5000, options.moveTimeMs ?? 400));
      const multiPv = Math.max(1, Math.min(4, options.multiPv ?? 1));

      return new Promise<EngineEvaluation>((resolve) => {
        let bestMoveUci: string | null = null;
        let scoreCp = 0;
        let mate: number | null = null;
        let reachedDepth = 0;
        let pv: string[] = [];
        const pvMap = new Map<number, RankedMove>();
        let settled = false;

        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          this.listeners.delete(onLine);

          if (options.pickForDifficulty && pvMap.size > 0) {
            const candidates = Array.from(pvMap.values());
            const picked = pickMultiPvCandidate(candidates, options.pickForDifficulty);
            if (picked) {
              resolve({
                bestMoveUci: picked.uci,
                scoreCp: picked.scoreCp * sideToMove,
                mate: picked.mate !== null ? picked.mate * sideToMove : null,
                depth: reachedDepth,
                pv: picked.pv ?? [picked.uci],
                engine: 'stockfish',
              });
              return;
            }
          }

          if (!bestMoveUci) {
            resolve(
              evaluateWithAlphaBeta(
                options.fen,
                Math.min(2, depth),
                moveTime,
                options.noiseCp ?? 0
              )
            );
            return;
          }
          resolve({
            bestMoveUci,
            scoreCp,
            mate,
            depth: reachedDepth,
            pv,
            engine: 'stockfish',
          });
        };

        const onLine = (line: string) => {
          if (line.startsWith('info ')) {
            const dMatch = /\bdepth (\d+)/.exec(line);
            const lineDepth = dMatch ? Number(dMatch[1]) : 0;
            if (lineDepth > reachedDepth) reachedDepth = lineDepth;
            const mpvMatch = /\bmultipv (\d+)/.exec(line);
            const pvIdx = mpvMatch ? Number(mpvMatch[1]) : 1;

            let lineCpSide: number | null = null;
            let lineMateSide: number | null = null;
            const cpMatch = /\bscore cp (-?\d+)/.exec(line);
            if (cpMatch) {
              lineCpSide = Number(cpMatch[1]);
              if (pvIdx === 1) {
                scoreCp = lineCpSide * sideToMove;
                mate = null;
              }
            }
            const mateMatch = /\bscore mate (-?\d+)/.exec(line);
            if (mateMatch) {
              lineMateSide = Number(mateMatch[1]);
              lineCpSide = lineMateSide > 0 ? 10000 - lineMateSide * 10 : -10000 - lineMateSide * 10;
              if (pvIdx === 1) {
                mate = lineMateSide * sideToMove;
                scoreCp = mate > 0 ? 10000 : -10000;
              }
            }
            const pvMatch = /\bpv ([a-h1-8qrbn ]+)/.exec(line);
            if (pvMatch) {
              const linePv = pvMatch[1].trim().split(/\s+/).slice(0, 6);
              if (pvIdx === 1) pv = linePv;
              if (multiPv > 1 && linePv[0] && lineCpSide !== null) {
                pvMap.set(pvIdx, {
                  uci: linePv[0],
                  scoreCp: lineCpSide,
                  mate: lineMateSide,
                  pv: linePv,
                });
              }
            }
          } else if (line.startsWith('bestmove ')) {
            const token = line.split(/\s+/)[1];
            if (token && token !== '(none)') bestMoveUci = token;
            finish();
          }
        };

        const timer = setTimeout(() => {
          try {
            worker.postMessage('stop');
          } catch {
            // ignore
          }
          setTimeout(finish, 200);
        }, moveTime + 2500);

        this.listeners.add(onLine);
        worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        if (options.limitStrengthElo) {
          worker.postMessage('setoption name UCI_LimitStrength value true');
          worker.postMessage(`setoption name UCI_Elo value ${Math.max(1350, Math.min(2850, options.limitStrengthElo))}`);
        } else {
          worker.postMessage('setoption name UCI_LimitStrength value false');
        }
        worker.postMessage(`setoption name Skill Level value ${skill}`);
        worker.postMessage(`position fen ${options.fen}`);
        worker.postMessage(`go depth ${depth} movetime ${moveTime}`);
      });
    });
  }

  async getAiMove(fen: string, difficultyId: AiDifficulty['id']): Promise<EngineEvaluation> {
    // Beginner, Easy, and Intermediate use human-calibrated local search
    // so Stockfish's full quiescence search doesn't make easy modes feel like a master.
    if (difficultyId === 'beginner' || difficultyId === 'easy' || difficultyId === 'intermediate') {
      const local = chooseCalibratedLocalMove(fen, difficultyId);
      return {
        bestMoveUci: local.uci,
        scoreCp: local.scoreCpWhite,
        mate: local.mate,
        depth: local.depth,
        pv: local.uci ? [local.uci] : [],
        engine: 'alphabeta',
      };
    }

    const diff = AI_DIFFICULTIES.find((d) => d.id === difficultyId) ?? AI_DIFFICULTIES[3];
    if (difficultyId === 'advanced') {
      return this.search({
        fen,
        skillLevel: diff.skillLevel,
        depth: diff.depth,
        moveTimeMs: diff.moveTimeMs,
        multiPv: 3,
        limitStrengthElo: 1650,
        pickForDifficulty: 'advanced',
        noiseCp: 40,
      });
    }
    if (difficultyId === 'expert') {
      return this.search({
        fen,
        skillLevel: diff.skillLevel,
        depth: diff.depth,
        moveTimeMs: diff.moveTimeMs,
        multiPv: 2,
        limitStrengthElo: 2150,
        pickForDifficulty: 'expert',
        noiseCp: 10,
      });
    }
    return this.search({
      fen,
      skillLevel: diff.skillLevel,
      depth: diff.depth,
      moveTimeMs: diff.moveTimeMs,
      multiPv: 1,
      noiseCp: 0,
    });
  }

  stop(): void {
    try {
      this.worker?.postMessage('stop');
    } catch {
      // ignore if worker is not initialized or already terminated
    }
  }

  isUsingStockfish(): boolean {
    return this.ready && !this.failed;
  }
}

export const chessEngine = new StockfishEngine();
