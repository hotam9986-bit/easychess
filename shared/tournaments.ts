import type { TournamentFormat, TournamentPairing, TournamentParticipant } from './types';

export function sortStandings(participants: TournamentParticipant[]): TournamentParticipant[] {
  return [...participants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.buchholz !== a.buchholz) return b.buchholz - a.buchholz;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.rating - a.rating;
  });
}

export function recommendedRounds(format: TournamentFormat, count: number): number {
  const n = Math.max(2, count);
  if (format === 'knockout') return Math.max(1, Math.ceil(Math.log2(n)));
  if (format === 'swiss') return Math.max(1, Math.min(9, Math.ceil(Math.log2(n))));
  return Math.max(3, Math.min(10, n - 1));
}

/**
 * Generates real pairings for Swiss, Arena, or Knockout rounds.
 * Avoids rematches where possible using the supplied `previousPairs` set of `minUid:maxUid`.
 */
export function generateRoundPairings(
  format: TournamentFormat,
  participants: TournamentParticipant[],
  previousPairs: Set<string>,
  roundNumber: number
): TournamentPairing[] {
  if (participants.length === 0) return [];

  if (format === 'knockout') {
    const active =
      roundNumber === 1
        ? [...participants].sort((a, b) => b.rating - a.rating)
        : participants.filter((p) => p.losses === 0).sort((a, b) => b.rating - a.rating);

    const pairings: TournamentPairing[] = [];
    const pool = [...active];
    let board = 1;
    while (pool.length >= 2) {
      const high = pool.shift()!;
      const low = pool.pop()!;
      pairings.push({
        board: board++,
        whiteUid: high.uid,
        whiteUsername: high.username,
        whiteRating: high.rating,
        blackUid: low.uid,
        blackUsername: low.username,
        blackRating: low.rating,
        result: 'pending',
        gameId: null,
      });
    }
    if (pool.length === 1) {
      const bye = pool[0];
      pairings.push({
        board: board++,
        whiteUid: bye.uid,
        whiteUsername: bye.username,
        whiteRating: bye.rating,
        blackUid: null,
        blackUsername: 'BYE',
        blackRating: 0,
        result: 'bye',
        gameId: null,
      });
    }
    return pairings;
  }

  // Swiss & Arena: pair sorted by current score & rating, avoiding prior matchups.
  const ordered = sortStandings(participants);
  const used = new Set<string>();
  const pairings: TournamentPairing[] = [];
  let board = 1;

  for (let i = 0; i < ordered.length; i++) {
    const p1 = ordered[i];
    if (used.has(p1.uid)) continue;

    let opponent: TournamentParticipant | null = null;
    for (let j = i + 1; j < ordered.length; j++) {
      const p2 = ordered[j];
      if (used.has(p2.uid)) continue;
      const key = p1.uid < p2.uid ? `${p1.uid}:${p2.uid}` : `${p2.uid}:${p1.uid}`;
      if (!previousPairs.has(key)) {
        opponent = p2;
        break;
      }
    }
    if (!opponent) {
      for (let j = i + 1; j < ordered.length; j++) {
        const p2 = ordered[j];
        if (!used.has(p2.uid)) {
          opponent = p2;
          break;
        }
      }
    }

    if (opponent) {
      used.add(p1.uid);
      used.add(opponent.uid);
      const swapColors = roundNumber % 2 === 0;
      const white = swapColors ? opponent : p1;
      const black = swapColors ? p1 : opponent;
      pairings.push({
        board: board++,
        whiteUid: white.uid,
        whiteUsername: white.username,
        whiteRating: white.rating,
        blackUid: black.uid,
        blackUsername: black.username,
        blackRating: black.rating,
        result: 'pending',
        gameId: null,
      });
    } else {
      used.add(p1.uid);
      pairings.push({
        board: board++,
        whiteUid: p1.uid,
        whiteUsername: p1.username,
        whiteRating: p1.rating,
        blackUid: null,
        blackUsername: 'BYE',
        blackRating: 0,
        result: 'bye',
        gameId: null,
      });
    }
  }

  return pairings;
}
