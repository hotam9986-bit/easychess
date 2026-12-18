import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { detectOpening, getOpeningName, normalizeSan } from './openings';
import { getPremoveTargets, isPremoveCandidate, isPremovePromotion, type PremovePiece } from './premove';
import {
  buildDailyActivitySeries,
  computeColorSplitStats,
  escapeCsvCell,
  formatUsersCsv,
} from './adminAnalytics';
import { PUZZLES, getLocalizedPuzzle } from './puzzles';
import type { PlayerProfile } from './types';

describe('Opening book', () => {
  it('normalizes check, mate, and annotation glyphs', () => {
    assert.equal(normalizeSan('Bb5+'), 'Bb5');
    assert.equal(normalizeSan('Qxf7#!!'), 'Qxf7');
  });

  it('returns null for empty moves', () => {
    assert.equal(detectOpening([]), null);
  });

  it('matches longest prefix and localizes EN/UZ/RU', () => {
    const italian = detectOpening(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'a6', 'h3']);
    assert.ok(italian);
    assert.equal(italian.eco, 'C50');
    assert.equal(italian.plyCount, 5);
    assert.equal(getOpeningName(italian, 'en'), 'Italian Game');
    assert.equal(getOpeningName(italian, 'uz'), 'Italyancha partiya');
    assert.equal(getOpeningName(italian, 'ru'), 'Итальянская партия');

    const sicilian = detectOpening(['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6']);
    assert.ok(sicilian);
    assert.equal(sicilian.eco, 'B90');
    assert.match(sicilian.name.en, /Najdorf/);
  });

  it('matches lines even with check marks in input SAN', () => {
    const moscow = detectOpening(['e4', 'c5', 'Nf3', 'd6', 'Bb5+']);
    assert.ok(moscow);
    assert.equal(moscow.eco, 'B51');
  });
});

describe('Premove geometry', () => {
  it('allows pawn 1-step, 2-step from start, and diagonal captures even when empty', () => {
    const board = new Map<string, PremovePiece>([['e2', { color: 'w', type: 'p' }]]);
    const targets = getPremoveTargets(board, 'e2', 'w');
    assert.deepEqual([...targets].sort(), ['d3', 'e3', 'e4', 'f3']);

    const movedBoard = new Map<string, PremovePiece>([['e4', { color: 'w', type: 'p' }]]);
    assert.deepEqual([...getPremoveTargets(movedBoard, 'e4', 'w')].sort(), ['d5', 'e5', 'f5']);
  });

  it('ignores blocking pieces along rook/queen/bishop rays', () => {
    const board = new Map<string, PremovePiece>([
      ['a1', { color: 'w', type: 'r' }],
      ['a2', { color: 'w', type: 'p' }],
      ['b1', { color: 'b', type: 'n' }],
    ]);
    const targets = getPremoveTargets(board, 'a1', 'w');
    assert.ok(targets.has('a8'));
    assert.ok(targets.has('h1'));
    assert.ok(!targets.has('b2'));
  });

  it('includes castling premove squares from home square', () => {
    const board = new Map<string, PremovePiece>([
      ['e1', { color: 'w', type: 'k' }],
      ['e8', { color: 'b', type: 'k' }],
    ]);
    assert.ok(isPremoveCandidate(board, 'e1', 'g1', 'w'));
    assert.ok(isPremoveCandidate(board, 'e1', 'c1', 'w'));
    assert.ok(isPremoveCandidate(board, 'e8', 'g8', 'b'));
    assert.ok(!isPremoveCandidate(board, 'e1', 'e3', 'w'));
    assert.ok(!isPremoveCandidate(board, 'e8', 'g8', 'w'));
  });

  it('detects premove promotion', () => {
    const board = new Map<string, PremovePiece>([
      ['a7', { color: 'w', type: 'p' }],
      ['h2', { color: 'b', type: 'p' }],
    ]);
    assert.equal(isPremovePromotion(board, 'a7', 'a8'), true);
    assert.equal(isPremovePromotion(board, 'h2', 'g1'), true);
    assert.equal(isPremovePromotion(board, 'a7', 'a6'), false);
  });
});

describe('Admin analytics & CSV export', () => {
  it('builds 7-day and 30-day UTC activity series', () => {
    const now = Date.UTC(2026, 4, 10, 15, 0, 0);
    const users = [
      { createdAt: Date.UTC(2026, 4, 10, 1, 0, 0) },
      { createdAt: { seconds: Math.floor(Date.UTC(2026, 4, 8, 12, 0, 0) / 1000) } },
      { createdAt: Date.UTC(2026, 3, 1, 0, 0, 0) }, // outside 7d and 30d
    ];
    const games = [
      { createdAt: new Date(Date.UTC(2026, 4, 10, 9, 0, 0)) },
      { createdAt: { toMillis: () => Date.UTC(2026, 4, 10, 10, 0, 0) } },
    ];
    const s7 = buildDailyActivitySeries(users, games, 7, now);
    assert.equal(s7.length, 7);
    assert.equal(s7[6].dateKey, '2026-05-10');
    assert.equal(s7[6].newUsers, 1);
    assert.equal(s7[6].games, 2);
    assert.equal(s7[4].newUsers, 1);
    assert.equal(buildDailyActivitySeries([], [], 30, now).length, 30);
  });

  it('computes White and Black color split statistics', () => {
    const games = [
      { whiteUid: 'u1', blackUid: 'u2', winner: 'white' as const },
      { whiteUid: 'u1', blackUid: 'u3', winner: 'draw' as const },
      { whiteUid: 'u1', blackUid: 'u4', winner: 'black' as const },
      { whiteUid: 'u2', blackUid: 'u1', winner: 'black' as const },
      { whiteUid: 'u3', blackUid: 'u1', winner: 'black' as const },
      { whiteUid: 'u4', blackUid: 'u5', winner: 'white' as const },
    ];
    const split = computeColorSplitStats('u1', games);
    assert.deepEqual(split.white, { games: 3, wins: 1, draws: 1, losses: 1, winRate: 33 });
    assert.deepEqual(split.black, { games: 2, wins: 2, draws: 0, losses: 0, winRate: 100 });
  });

  it('neutralizes CSV formula injection and adds UTF-8 BOM', () => {
    assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
    assert.equal(escapeCsvCell('+1+1'), "'+1+1");
    assert.equal(escapeCsvCell('-2+3'), "'-2+3");
    assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
    assert.equal(escapeCsvCell('a, "b"\nc'), '"a, ""b""\nc"');

    const profile: PlayerProfile = {
      uid: 'u1',
      username: '=evil,user',
      usernameLower: '=evil,user',
      playerId: 'EC-001',
      avatar: 'indigo-knight',
      country: 'UZ',
      bio: '',
      ratings: { bullet: 1100, blitz: 1250, rapid: 1300, classical: 1200 },
      highestRating: 1300,
      totalGames: 10,
      wins: 6,
      losses: 3,
      draws: 1,
      streak: 2,
      puzzleRating: 1150,
      puzzleStreak: 1,
      isPublic: true,
      createdAt: Date.UTC(2026, 4, 1),
    };
    const csv = formatUsersCsv([{ profile, privateInfo: null }], new Set(['u1']));
    assert.ok(csv.startsWith('\uFEFF'));
    assert.ok(csv.includes('"\'=evil,user"'));
    assert.ok(csv.includes(',Yes,'));
  });
});

describe('Expanded puzzles integrity', () => {
  it('every puzzle has unique id, valid FEN, odd-length legal solution, localization, and mate ends in checkmate', () => {
    assert.ok(PUZZLES.length >= 36);
    const ids = new Set<string>();
    for (const p of PUZZLES) {
      assert.ok(!ids.has(p.id), `Duplicate puzzle id ${p.id}`);
      ids.add(p.id);
      assert.ok(p.solution.length >= 1 && p.solution.length % 2 === 1, `${p.id} solution length must be odd`);

      const chess = new Chess(p.fen);
      for (const uci of p.solution) {
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length === 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined;
        let move;
        try {
          move = chess.move({ from, to, promotion });
        } catch (err) {
          assert.fail(`Illegal move ${uci} in ${p.id} (${p.fen}): ${(err as Error).message}`);
        }
        assert.ok(move, `Illegal move ${uci} in ${p.id}`);
      }
      if (p.theme === 'mate') {
        assert.equal(chess.isCheckmate(), true, `${p.id} (${p.title}) does not end in checkmate`);
      }

      const uz = getLocalizedPuzzle(p, 'uz');
      const ru = getLocalizedPuzzle(p, 'ru');
      assert.ok(uz.title.length > 0 && uz.description.length > 0, `Missing uz copy for ${p.id}`);
      assert.ok(ru.title.length > 0 && ru.description.length > 0, `Missing ru copy for ${p.id}`);
    }
  });
});
