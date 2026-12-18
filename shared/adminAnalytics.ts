import type { PlayerProfile, PrivateUserInfo, RecordedGame } from './types';

export interface DailyActivityPoint {
  dateKey: string; // YYYY-MM-DD (UTC)
  label: string; // MM/DD
  newUsers: number;
  games: number;
}

export interface ColorStat {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number; // integer 0..100
}

export interface ColorSplitStats {
  white: ColorStat;
  black: ColorStat;
}

export interface AdminUserExportRow {
  profile: PlayerProfile;
  privateInfo: PrivateUserInfo | null;
}

export function extractTimestampMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === 'object') {
    const obj = value as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      const t = obj.toMillis();
      return Number.isFinite(t) ? t : null;
    }
    if (typeof obj.toDate === 'function') {
      const d = obj.toDate();
      const t = d.getTime();
      return Number.isFinite(t) ? t : null;
    }
    if (typeof obj.seconds === 'number' && Number.isFinite(obj.seconds)) {
      return obj.seconds * 1000;
    }
  }
  return null;
}

export function toUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildDailyActivitySeries(
  users: ReadonlyArray<{ createdAt?: unknown }>,
  games: ReadonlyArray<{ createdAt?: unknown }>,
  days: 7 | 30,
  nowMs: number = Date.now(),
): DailyActivityPoint[] {
  const DAY_MS = 86_400_000;
  const endDate = new Date(nowMs);
  const endMidnightUtc = Date.UTC(
    endDate.getUTCFullYear(),
    endDate.getUTCMonth(),
    endDate.getUTCDate(),
  );

  const buckets = new Map<string, DailyActivityPoint>();
  const series: DailyActivityPoint[] = [];

  for (let i = days - 1; i >= 0; i--) {
    const ts = endMidnightUtc - i * DAY_MS;
    const d = new Date(ts);
    const dateKey = toUtcDateKey(ts);
    const label = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const point: DailyActivityPoint = { dateKey, label, newUsers: 0, games: 0 };
    buckets.set(dateKey, point);
    series.push(point);
  }

  for (const u of users) {
    const ms = extractTimestampMs(u.createdAt);
    if (ms === null) continue;
    const bucket = buckets.get(toUtcDateKey(ms));
    if (bucket) bucket.newUsers += 1;
  }

  for (const g of games) {
    const ms = extractTimestampMs(g.createdAt);
    if (ms === null) continue;
    const bucket = buckets.get(toUtcDateKey(ms));
    if (bucket) bucket.games += 1;
  }

  return series;
}

function finalizeColorStat(wins: number, draws: number, losses: number): ColorStat {
  const games = wins + draws + losses;
  const winRate = games > 0 ? Math.round((wins / games) * 100) : 0;
  return { games, wins, draws, losses, winRate };
}

export function computeColorSplitStats(
  uid: string,
  games: ReadonlyArray<Pick<RecordedGame, 'whiteUid' | 'blackUid' | 'winner'>>,
): ColorSplitStats {
  let wWins = 0;
  let wDraws = 0;
  let wLosses = 0;
  let bWins = 0;
  let bDraws = 0;
  let bLosses = 0;

  for (const g of games) {
    if (g.whiteUid === uid) {
      if (g.winner === 'white') wWins += 1;
      else if (g.winner === 'draw') wDraws += 1;
      else wLosses += 1;
    } else if (g.blackUid === uid) {
      if (g.winner === 'black') bWins += 1;
      else if (g.winner === 'draw') bDraws += 1;
      else bLosses += 1;
    }
  }

  return {
    white: finalizeColorStat(wWins, wDraws, wLosses),
    black: finalizeColorStat(bWins, bDraws, bLosses),
  };
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const DEFAULT_USER_CSV_HEADERS = [
  'Username',
  'Email',
  'Player ID',
  'Country',
  'Status',
  'Online',
  'Bullet',
  'Blitz',
  'Rapid',
  'Classical',
  'Peak Rating',
  'Games',
  'Wins',
  'Draws',
  'Losses',
  'Win %',
  'Puzzle Rating',
  'Joined Date',
];

export function formatUsersCsv(
  rows: ReadonlyArray<AdminUserExportRow>,
  onlineUids: ReadonlySet<string>,
  headers: ReadonlyArray<string> = DEFAULT_USER_CSV_HEADERS,
  labels: { online?: string; offline?: string } = {},
): string {
  const onlineLabel = labels.online ?? 'Yes';
  const offlineLabel = labels.offline ?? 'No';
  const lines: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const { profile, privateInfo } of rows) {
    const games = profile.totalGames ?? 0;
    const wins = profile.wins ?? 0;
    const draws = profile.draws ?? 0;
    const losses = profile.losses ?? 0;
    const winPct = games > 0 ? Math.round((wins / games) * 100) : 0;
    const joinedMs = extractTimestampMs(profile.createdAt);
    const joinedDate = joinedMs !== null ? toUtcDateKey(joinedMs) : '';

    const cells = [
      profile.username,
      privateInfo?.email ?? '',
      profile.playerId,
      profile.country || '',
      privateInfo?.status ?? 'active',
      onlineUids.has(profile.uid) ? onlineLabel : offlineLabel,
      profile.ratings?.bullet ?? 1200,
      profile.ratings?.blitz ?? 1200,
      profile.ratings?.rapid ?? 1200,
      profile.ratings?.classical ?? 1200,
      profile.highestRating ?? 1200,
      games,
      wins,
      draws,
      losses,
      winPct,
      profile.puzzleRating ?? 1000,
      joinedDate,
    ];
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}
