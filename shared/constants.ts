import type {
  AchievementDefinition,
  AiDifficultyId,
  BoardThemeId,
  PieceSetId,
  TimeCategory,
  TimeControl,
} from './types';

export const ADMIN_EMAIL = 'hotam9986@gmail.com';

export function isAdminEmail(
  email: string | null | undefined,
  emailVerified: boolean | undefined
): boolean {
  return Boolean(
    emailVerified && typeof email === 'string' && email.trim().toLowerCase() === ADMIN_EMAIL
  );
}

export const DEFAULT_RATING = 1200;
export const DEFAULT_PUZZLE_RATING = 1000;
export const MIN_RATING = 100;
export const MAX_RATING = 4000;

export const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
export const ROOM_CODE_REGEX = /^EASY-[A-HJ-NP-Z2-9]{5}$/;

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'moderator',
  'mod',
  'staff',
  'easychess',
  'official',
  'security',
  'help',
  'owner',
  'stockfish',
  'bot',
  'ai',
]);

export const TIME_CONTROLS: TimeControl[] = [
  { id: '1+0', label: '1+0', initialMs: 60_000, incrementMs: 0, category: 'bullet' },
  { id: '1+1', label: '1+1', initialMs: 60_000, incrementMs: 1_000, category: 'bullet' },
  { id: '2+1', label: '2+1', initialMs: 120_000, incrementMs: 1_000, category: 'bullet' },
  { id: '3+0', label: '3+0', initialMs: 180_000, incrementMs: 0, category: 'blitz' },
  { id: '3+2', label: '3+2', initialMs: 180_000, incrementMs: 2_000, category: 'blitz' },
  { id: '5+0', label: '5+0', initialMs: 300_000, incrementMs: 0, category: 'blitz' },
  { id: '5+3', label: '5+3', initialMs: 300_000, incrementMs: 3_000, category: 'blitz' },
  { id: '10+0', label: '10+0', initialMs: 600_000, incrementMs: 0, category: 'rapid' },
  { id: '10+5', label: '10+5', initialMs: 600_000, incrementMs: 5_000, category: 'rapid' },
  { id: '15+10', label: '15+10', initialMs: 900_000, incrementMs: 10_000, category: 'rapid' },
  { id: '30+0', label: '30+0', initialMs: 1_800_000, incrementMs: 0, category: 'classical' },
  { id: '30+20', label: '30+20', initialMs: 1_800_000, incrementMs: 20_000, category: 'classical' },
];

export function categorizeTimeControl(initialMs: number, incrementMs: number): TimeCategory {
  const estimatedSec = initialMs / 1000 + (incrementMs / 1000) * 40;
  if (estimatedSec < 180) return 'bullet';
  if (estimatedSec < 480) return 'blitz';
  if (estimatedSec < 1500) return 'rapid';
  return 'classical';
}

export function findTimeControl(id: string): TimeControl {
  const found = TIME_CONTROLS.find((tc) => tc.id === id);
  if (found) return found;
  const match = /^(\d{1,3})\+(\d{1,2})$/.exec(id.trim());
  if (match) {
    const mins = Math.max(1, Math.min(180, Number(match[1])));
    const inc = Math.max(0, Math.min(60, Number(match[2])));
    const initialMs = mins * 60_000;
    const incrementMs = inc * 1_000;
    return {
      id: `${mins}+${inc}`,
      label: `${mins}+${inc}`,
      initialMs,
      incrementMs,
      category: categorizeTimeControl(initialMs, incrementMs),
    };
  }
  return TIME_CONTROLS[4]; // 3+2 default
}

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  coordLight: string;
  coordDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  selected: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  classic: {
    id: 'classic',
    name: 'Classic',
    light: '#E8E6DF',
    dark: '#6D7A8C',
    coordLight: '#4F5A69',
    coordDark: '#E8E6DF',
    lastMoveLight: '#C9C0F9',
    lastMoveDark: '#6A58B8',
    selected: 'rgba(118, 87, 255, 0.58)',
  },
  wood: {
    id: 'wood',
    name: 'Wood',
    light: '#E3C8A4',
    dark: '#8F6240',
    coordLight: '#6B462B',
    coordDark: '#F0DEC4',
    lastMoveLight: '#D8C772',
    lastMoveDark: '#9E8534',
    selected: 'rgba(255, 181, 71, 0.52)',
  },
  marble: {
    id: 'marble',
    name: 'Marble',
    light: '#E6E9EF',
    dark: '#5C6573',
    coordLight: '#404854',
    coordDark: '#E6E9EF',
    lastMoveLight: '#B4DCF0',
    lastMoveDark: '#3E7A99',
    selected: 'rgba(40, 197, 255, 0.48)',
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean',
    light: '#D7E5EE',
    dark: '#3B6682',
    coordLight: '#284A61',
    coordDark: '#E4EFF5',
    lastMoveLight: '#9BD7EA',
    lastMoveDark: '#2680A6',
    selected: 'rgba(40, 197, 255, 0.52)',
  },
  midnight: {
    id: 'midnight',
    name: 'Midnight',
    light: '#4E5A78',
    dark: '#2B334A',
    coordLight: '#C5CEE6',
    coordDark: '#929DBD',
    lastMoveLight: '#6A5EC0',
    lastMoveDark: '#473B91',
    selected: 'rgba(118, 87, 255, 0.68)',
  },
  'purple-neon': {
    id: 'purple-neon',
    name: 'Purple Neon',
    light: '#5D548C',
    dark: '#2C274B',
    coordLight: '#D4CEF0',
    coordDark: '#A097CF',
    lastMoveLight: '#856EE8',
    lastMoveDark: '#5541B5',
    selected: 'rgba(40, 197, 255, 0.58)',
  },
};

export const PIECE_SETS: { id: PieceSetId; name: string; description: string }[] = [
  { id: 'classic', name: 'Classic', description: 'Traditional Staunton silhouettes' },
  { id: 'modern', name: 'Modern', description: 'Clean geometric contours' },
  { id: 'minimal', name: 'Minimal', description: 'High-contrast crisp strokes' },
  { id: 'tournament', name: 'Tournament', description: 'Weighted ivory and obsidian finish' },
];

export interface AiDifficulty {
  id: AiDifficultyId;
  name: string;
  elo: number;
  skillLevel: number; // Stockfish UCI 0..20
  depth: number;
  moveTimeMs: number;
  description: string;
}

export const AI_DIFFICULTIES: AiDifficulty[] = [
  {
    id: 'beginner',
    name: 'Beginner',
    elo: 500,
    skillLevel: 0,
    depth: 1,
    moveTimeMs: 120,
    description: 'Very friendly — plays casual moves and often misses tactics',
  },
  {
    id: 'easy',
    name: 'Easy',
    elo: 850,
    skillLevel: 1,
    depth: 1,
    moveTimeMs: 180,
    description: 'Relaxed play — takes simple captures, makes frequent mistakes',
  },
  {
    id: 'intermediate',
    name: 'Intermediate',
    elo: 1250,
    skillLevel: 4,
    depth: 2,
    moveTimeMs: 280,
    description: 'Club basics — plays sensibly with occasional oversights',
  },
  {
    id: 'advanced',
    name: 'Advanced',
    elo: 1700,
    skillLevel: 8,
    depth: 6,
    moveTimeMs: 500,
    description: 'Strong tactical play with occasional inaccuracies',
  },
  {
    id: 'expert',
    name: 'Expert',
    elo: 2150,
    skillLevel: 15,
    depth: 10,
    moveTimeMs: 850,
    description: 'Sharp calculation and disciplined endgames',
  },
  {
    id: 'master',
    name: 'Master',
    elo: 2600,
    skillLevel: 20,
    depth: 14,
    moveTimeMs: 1300,
    description: 'Full-strength Stockfish tactical pressure',
  },
];

export const QUICK_CHAT_MESSAGES = [
  'Good luck!',
  'Well played!',
  'Nice move!',
  'Good game!',
];

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_victory',
    title: 'First Victory',
    description: 'Win your first recorded chess match.',
    category: 'wins',
  },
  {
    id: 'first_checkmate',
    title: 'First Checkmate',
    description: 'Deliver checkmate in a completed game.',
    category: 'wins',
  },
  {
    id: 'ten_wins',
    title: '10 Wins',
    description: 'Accumulate 10 career victories.',
    category: 'wins',
  },
  {
    id: 'hundred_games',
    title: '100 Games',
    description: 'Complete 100 recorded matches.',
    category: 'games',
  },
  {
    id: 'perfect_streak',
    title: 'Perfect Streak',
    description: 'Win 5 consecutive games without a loss.',
    category: 'streak',
  },
  {
    id: 'puzzle_master',
    title: 'Puzzle Master',
    description: 'Reach a puzzle rating of 1500 or higher.',
    category: 'puzzles',
  },
  {
    id: 'rising_star',
    title: 'Rising Star',
    description: 'Reach a rating of 1400 in any time control.',
    category: 'rating',
  },
  {
    id: 'blitz_specialist',
    title: 'Blitz Specialist',
    description: 'Reach a Blitz rating of 1500 or higher.',
    category: 'rating',
  },
  {
    id: 'tournament_champion',
    title: 'Tournament Champion',
    description: 'Finish first in an EASYCHESS tournament.',
    category: 'tournaments',
  },
];

export const AVATAR_PRESETS = [
  'indigo-knight',
  'cyan-rook',
  'emerald-queen',
  'amber-king',
  'rose-bishop',
  'slate-pawn',
];

export const COUNTRIES = [
  { code: '', name: 'International' },
  { code: 'UZ', name: 'Uzbekistan' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'RU', name: 'Russia' },
  { code: 'KZ', name: 'Kazakhstan' },
  { code: 'IN', name: 'India' },
  { code: 'CN', name: 'China' },
  { code: 'NO', name: 'Norway' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'PL', name: 'Poland' },
  { code: 'TR', name: 'Turkey' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'BR', name: 'Brazil' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'AZ', name: 'Azerbaijan' },
  { code: 'AM', name: 'Armenia' },
];

export const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const ROOM_TTL_MS = 1000 * 60 * 60 * 2; // 2 hours
export const DISCONNECT_GRACE_MS = 1000 * 60 * 2; // 2 minutes
