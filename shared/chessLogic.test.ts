import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  allowedRatingSpread,
  calculateElo,
  classifyMoveLoss,
  evaluateGameOutcome,
  evaluateUnlockedAchievements,
  findMatchPair,
  formatClock,
  generatePlayerId,
  generateRoomCode,
  getCapturedPieces,
  uciToSan,
} from './chessLogic';
import { ADMIN_EMAIL, ROOM_CODE_REGEX, findTimeControl, isAdminEmail } from './constants';
import { chooseCalibratedLocalMove, pickMultiPvCandidate } from './aiBot';
import { computePieceTransitions, type BoardPiece } from './boardTransitions';
import { PUZZLES, getDailyPuzzle } from './puzzles';
import { generateRoundPairings, sortStandings } from './tournaments';
import { validateUsername } from './validation';

test('generateRoomCode produces valid EASY-XXXXX format', () => {
  let seed = 7;
  const code = generateRoomCode(() => {
    seed = (seed * 31 + 17) % 256;
    return seed;
  });
  assert.match(code, ROOM_CODE_REGEX);
  const pid = generatePlayerId(() => (seed = (seed + 13) % 256));
  assert.match(pid, /^EC-[A-Z0-9]{6}$/);
});

test('validateUsername enforces format and blocks admin impersonation', () => {
  assert.equal(validateUsername('ab').valid, false);
  assert.equal(validateUsername('bad user!').valid, false);
  assert.equal(validateUsername('admin').valid, false);
  assert.equal(validateUsername('Admin_Support').valid, false);
  assert.equal(validateUsername('easychess').valid, false);
  assert.equal(validateUsername('Nodirbek_04').valid, true);
});

test('calculateElo computes balanced and upset updates with bounds', () => {
  const equalWin = calculateElo(1200, 1200, 1, 50, 50);
  assert.equal(equalWin.whiteDelta, 12);
  assert.equal(equalWin.blackDelta, -12);

  const equalDraw = calculateElo(1200, 1200, 0.5, 50, 50);
  assert.equal(equalDraw.whiteDelta, 0);
  assert.equal(equalDraw.blackDelta, 0);

  const upset = calculateElo(1200, 1600, 1, 10, 50);
  assert.ok(upset.whiteDelta > 25);
  assert.ok(upset.blackDelta < -15);

  const floor = calculateElo(100, 2000, 0, 10, 50);
  assert.equal(floor.whiteNew, 100);
});

test('evaluateGameOutcome detects checkmate, stalemate, and insufficient material', () => {
  const fools = new Chess();
  fools.move('f3');
  fools.move('e5');
  fools.move('g4');
  fools.move('Qh4');
  const mate = evaluateGameOutcome(fools);
  assert.equal(mate.finished, true);
  assert.equal(mate.winner, 'black');
  assert.equal(mate.reason, 'checkmate');

  const stale = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  const stRes = evaluateGameOutcome(stale);
  assert.equal(stRes.finished, true);
  assert.equal(stRes.winner, 'draw');
  assert.equal(stRes.reason, 'stalemate');

  const insuff = new Chess('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  const inRes = evaluateGameOutcome(insuff);
  assert.equal(inRes.finished, true);
  assert.equal(inRes.reason, 'insufficient_material');
});

test('getCapturedPieces tracks missing pieces and material advantage', () => {
  const start = getCapturedPieces(new Chess().fen());
  assert.equal(start.materialDiff, 0);
  assert.equal(start.whiteCaptured.length, 0);

  const c = new Chess();
  c.move('e4');
  c.move('d5');
  c.move('exd5');
  const after = getCapturedPieces(c.fen());
  assert.deepEqual(after.whiteCaptured, ['p']);
  assert.equal(after.materialDiff, 1);
});

test('formatClock displays mm:ss and tenths under 20 seconds', () => {
  assert.equal(formatClock(180_000), '3:00');
  assert.equal(formatClock(65_000), '1:05');
  assert.equal(formatClock(19_450), '0:19.4');
  assert.equal(formatClock(0), '0:00.0');
});

test('findTimeControl parses preset and custom strings', () => {
  assert.equal(findTimeControl('3+2').category, 'blitz');
  assert.equal(findTimeControl('10+5').category, 'rapid');
  assert.equal(findTimeControl('7+3').initialMs, 420_000);
});

test('findMatchPair expands rating window and prevents self-pairing', () => {
  const now = 100_000;
  const selfOnly = findMatchPair(
    [
      { uid: 'u1', username: 'A', rating: 1200, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now, socketId: 's1' },
      { uid: 'u1', username: 'A', rating: 1200, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now, socketId: 's2' },
    ],
    now
  );
  assert.equal(selfOnly, null);

  // Far apart immediately -> no pair
  const farEarly = findMatchPair(
    [
      { uid: 'u1', username: 'A', rating: 1200, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now, socketId: 's1' },
      { uid: 'u2', username: 'B', rating: 1450, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now, socketId: 's2' },
    ],
    now
  );
  assert.equal(farEarly, null);
  assert.ok(allowedRatingSpread(20_000) >= 350);

  // After waiting -> paired
  const farLate = findMatchPair(
    [
      { uid: 'u1', username: 'A', rating: 1200, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now - 20_000, socketId: 's1' },
      { uid: 'u2', username: 'B', rating: 1450, avatar: '', timeControlId: '3+2', rated: true, joinedAt: now - 20_000, socketId: 's2' },
    ],
    now
  );
  assert.ok(farLate !== null);
  assert.equal(farLate![0].uid, 'u1');
  assert.equal(farLate![1].uid, 'u2');
});

test('every puzzle in PUZZLES has a valid FEN and 100% legal odd-length UCI solution', () => {
  assert.ok(PUZZLES.length >= 10);
  for (const puzzle of PUZZLES) {
    assert.equal(puzzle.solution.length % 2, 1, `Puzzle ${puzzle.id} should end on player's move`);
    const chess = new Chess(puzzle.fen);
    for (const uci of puzzle.solution) {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length >= 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
      const mv = chess.move({ from, to, promotion });
      assert.ok(mv, `Illegal move ${uci} in puzzle ${puzzle.id}`);
    }
    if (puzzle.theme === 'mate') {
      assert.equal(chess.isCheckmate(), true, `Mate puzzle ${puzzle.id} must end in checkmate`);
    }
  }
  assert.ok(getDailyPuzzle(new Date('2026-12-16T00:00:00Z')).id.startsWith('pz-'));
});

test('tournament pairings handle Swiss rematch avoidance, BYEs, and Knockout elimination', () => {
  const players = [
    { uid: 'p1', username: 'P1', rating: 2000, score: 1, wins: 1, draws: 0, losses: 0, buchholz: 1 },
    { uid: 'p2', username: 'P2', rating: 1900, score: 1, wins: 1, draws: 0, losses: 0, buchholz: 0 },
    { uid: 'p3', username: 'P3', rating: 1800, score: 0, wins: 0, draws: 0, losses: 1, buchholz: 1 },
    { uid: 'p4', username: 'P4', rating: 1700, score: 0, wins: 0, draws: 0, losses: 1, buchholz: 0 },
  ];
  assert.equal(sortStandings(players)[0].uid, 'p1');
  const prev = new Set(['p1:p2']);
  const swissR2 = generateRoundPairings('swiss', players, prev, 2);
  assert.equal(swissR2.length, 2);
  assert.ok(!swissR2.some((p) => (p.whiteUid === 'p1' && p.blackUid === 'p2') || (p.whiteUid === 'p2' && p.blackUid === 'p1')));

  const odd = generateRoundPairings('swiss', players.slice(0, 3), new Set(), 1);
  assert.ok(odd.some((p) => p.result === 'bye'));

  const ko = generateRoundPairings('knockout', players, new Set(), 2);
  assert.equal(ko.length, 1);
});

test('move classification, uciToSan, and achievements work', () => {
  assert.equal(classifyMoveLoss(0, 'e2e4', 'e2e4', 1), 'book');
  assert.equal(classifyMoveLoss(0, 'g1f3', 'g1f3', 5), 'best');
  assert.equal(classifyMoveLoss(400, 'a2a3', 'd1h5', 10), 'blunder');
  assert.equal(uciToSan(new Chess().fen(), 'e2e4'), 'e4');
  const ach = evaluateUnlockedAchievements({
    wins: 10,
    totalGames: 100,
    streak: 5,
    puzzleRating: 1550,
    highestRating: 1520,
    blitzRating: 1520,
    wonByCheckmate: true,
    wonTournament: true,
  });
  assert.equal(ach.length, 9);
});

function makeSeededRng(initial = 123456789): () => number {
  let state = initial >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function boardMapFromFen(fen: string): Map<string, BoardPiece> {
  const chess = new Chess(fen);
  const map = new Map<string, BoardPiece>();
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell) map.set(cell.square, { color: cell.color, type: cell.type });
    }
  }
  return map;
}

test('isAdminEmail strictly authorizes only verified hotam9986@gmail.com', () => {
  assert.equal(ADMIN_EMAIL, 'hotam9986@gmail.com');
  assert.equal(isAdminEmail('hotam9986@gmail.com', true), true);
  assert.equal(isAdminEmail('  HOTAM9986@GMAIL.COM ', true), true);
  assert.equal(isAdminEmail('hotam9986@gmail.com', false), false);
  assert.equal(isAdminEmail('hotam9986@gmail.com', undefined), false);
  assert.equal(isAdminEmail('other@gmail.com', true), false);
  assert.equal(isAdminEmail(null, true), false);
  assert.equal(isAdminEmail(undefined, true), false);
});

test('chooseCalibratedLocalMove returns legal moves and scales difficulty on mate-in-1', () => {
  const startFen = new Chess().fen();
  for (const level of ['beginner', 'easy', 'intermediate'] as const) {
    const res = chooseCalibratedLocalMove(startFen, level, makeSeededRng(42));
    assert.ok(res.uci, `${level} should return a move`);
    const check = new Chess(startFen);
    assert.ok(
      check.move({
        from: res.uci!.slice(0, 2),
        to: res.uci!.slice(2, 4),
        promotion: res.uci!.length >= 5 ? (res.uci![4] as 'q' | 'r' | 'b' | 'n') : undefined,
      })
    );
  }

  // Terminal stalemate position returns null move
  const staleRes = chooseCalibratedLocalMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'easy', makeSeededRng(1));
  assert.equal(staleRes.uci, null);

  // Fool's Mate trap: d8h4 is mate in 1 for Black
  const trapFen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
  const trials = 200;
  const countMate = (level: 'beginner' | 'easy' | 'intermediate') => {
    const rng = makeSeededRng(999);
    let hits = 0;
    for (let i = 0; i < trials; i++) {
      if (chooseCalibratedLocalMove(trapFen, level, rng).uci === 'd8h4') hits++;
    }
    return hits;
  };
  const begHits = countMate('beginner');
  const easyHits = countMate('easy');
  const intHits = countMate('intermediate');
  assert.ok(begHits < 100, `Beginner should miss mate-in-1 most of the time, got ${begHits}/${trials}`);
  assert.ok(easyHits > begHits, `Easy (${easyHits}) should find mate more often than Beginner (${begHits})`);
  assert.ok(intHits > easyHits, `Intermediate (${intHits}) should find mate more often than Easy (${easyHits})`);
});

test('pickMultiPvCandidate honors master PV1 and advanced/expert drop bounds', () => {
  assert.equal(pickMultiPvCandidate([], 'advanced'), null);
  const lines = [
    { uci: 'e2e4', scoreCp: 40, mate: null },
    { uci: 'd2d4', scoreCp: 10, mate: null },
    { uci: 'c2c4', scoreCp: -100, mate: null },
  ];
  assert.equal(pickMultiPvCandidate(lines, 'master', () => 0.99)?.uci, 'e2e4');
  assert.equal(pickMultiPvCandidate(lines, 'advanced', () => 0.1)?.uci, 'e2e4');
  assert.equal(pickMultiPvCandidate(lines, 'advanced', () => 0.7)?.uci, 'd2d4');
  assert.equal(pickMultiPvCandidate(lines, 'advanced', () => 0.95)?.uci, 'c2c4');
  assert.equal(pickMultiPvCandidate(lines, 'expert', () => 0.5)?.uci, 'e2e4');
  assert.equal(pickMultiPvCandidate(lines, 'expert', () => 0.9)?.uci, 'd2d4');

  // Expert refuses PV2 when cp drop exceeds 90
  const steep = [
    { uci: 'e2e4', scoreCp: 200, mate: null },
    { uci: 'a2a3', scoreCp: 0, mate: null },
  ];
  assert.equal(pickMultiPvCandidate(steep, 'expert', () => 0.95)?.uci, 'e2e4');
});

test('computePieceTransitions handles moves, captures, castling, en passant, promotion, rewind, and reset', () => {
  // Normal move
  const c1 = new Chess();
  const m0 = boardMapFromFen(c1.fen());
  c1.move('e4');
  const m1 = boardMapFromFen(c1.fen());
  const normal = computePieceTransitions(m0, m1, { from: 'e2', to: 'e4' });
  assert.equal(normal.moves.length, 1);
  assert.equal(normal.moves[0].from, 'e2');
  assert.equal(normal.moves[0].to, 'e4');
  assert.equal(normal.captures.length, 0);

  // Backward step (no lastMove)
  const rewind = computePieceTransitions(m1, m0, null);
  assert.equal(rewind.moves.length, 1);
  assert.equal(rewind.moves[0].from, 'e4');
  assert.equal(rewind.moves[0].to, 'e2');

  // Capture
  c1.move('d5');
  const m2 = boardMapFromFen(c1.fen());
  c1.move('exd5');
  const m3 = boardMapFromFen(c1.fen());
  const cap = computePieceTransitions(m2, m3, { from: 'e4', to: 'd5' });
  assert.equal(cap.moves.length, 1);
  assert.equal(cap.captures.length, 1);
  assert.equal(cap.captures[0].square, 'd5');
  assert.equal(cap.captures[0].piece.color, 'b');

  // Castling kingside
  const castle = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  const cb0 = boardMapFromFen(castle.fen());
  castle.move('O-O');
  const cb1 = boardMapFromFen(castle.fen());
  const castDiff = computePieceTransitions(cb0, cb1, { from: 'e1', to: 'g1' });
  assert.equal(castDiff.moves.length, 2);
  assert.ok(castDiff.moves.some((m) => m.from === 'e1' && m.to === 'g1'));
  assert.ok(castDiff.moves.some((m) => m.from === 'h1' && m.to === 'f1'));
  assert.equal(castDiff.captures.length, 0);

  // En passant
  const ep = new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const ep0 = boardMapFromFen(ep.fen());
  ep.move('exd6');
  const ep1 = boardMapFromFen(ep.fen());
  const epDiff = computePieceTransitions(ep0, ep1, { from: 'e5', to: 'd6' });
  assert.equal(epDiff.moves.length, 1);
  assert.equal(epDiff.captures.length, 1);
  assert.equal(epDiff.captures[0].square, 'd5');

  // Promotion
  const promo = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
  const pr0 = boardMapFromFen(promo.fen());
  promo.move('a8=Q');
  const pr1 = boardMapFromFen(promo.fen());
  const prDiff = computePieceTransitions(pr0, pr1, { from: 'a7', to: 'a8' });
  assert.equal(prDiff.moves.length, 1);
  assert.equal(prDiff.moves[0].piece.type, 'q');

  // Full board reset ignored
  const reset = computePieceTransitions(pr0, m0, null);
  assert.equal(reset.moves.length, 0);
  assert.equal(reset.captures.length, 0);
});
