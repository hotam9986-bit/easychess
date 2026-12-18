import { z } from 'zod';
import { RESERVED_USERNAMES, ROOM_CODE_REGEX, USERNAME_REGEX } from './constants';

export function validateUsername(raw: string): { valid: boolean; error?: string; normalized: string } {
  const trimmed = raw.trim();
  if (trimmed.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters.', normalized: trimmed };
  }
  if (trimmed.length > 24) {
    return { valid: false, error: 'Username must be at most 24 characters.', normalized: trimmed };
  }
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Only letters, numbers, and underscores are allowed.',
      normalized: trimmed,
    };
  }
  const lower = trimmed.toLowerCase();
  if (RESERVED_USERNAMES.has(lower) || lower.startsWith('admin_') || lower.endsWith('_admin')) {
    return { valid: false, error: 'This username is reserved.', normalized: trimmed };
  }
  return { valid: true, normalized: trimmed };
}

export function sanitizeText(input: string, maxLen: number): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isSafeAvatarUrl(url: string): boolean {
  if (!url) return true;
  if (/^[a-z]+-(king|queen|rook|bishop|knight|pawn)$/.test(url)) return true;
  if (url.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .refine((v) => validateUsername(v).valid, {
        message: 'Username must be 3-24 letters, numbers, or underscores and not reserved.',
      }),
    email: z.string().trim().email('Enter a valid email address.').max(254),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password is too long.')
      .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), {
        message: 'Password must include at least one letter and one number.',
      }),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const createRoomSchema = z.object({
  name: z.string().trim().min(2, 'Room name is too short.').max(48, 'Room name is too long.'),
  timeControlId: z.string().trim().min(3).max(16),
  colorPreference: z.enum(['random', 'w', 'b']).default('random'),
  isPrivate: z.boolean().default(true),
  password: z.string().max(64).optional().default(''),
  allowSpectators: z.boolean().default(true),
  allowChat: z.boolean().default(true),
  friendsOnly: z.boolean().default(false),
  maxPlayers: z.number().int().min(2).max(20).default(2),
});

export const joinRoomSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => ROOM_CODE_REGEX.test(v), { message: 'Invalid room code format.' }),
  password: z.string().max(64).optional().default(''),
  asSpectator: z.boolean().optional().default(false),
});

export const moveSchema = z.object({
  gameId: z.string().trim().min(4).max(64),
  from: z.string().regex(/^[a-h][1-8]$/),
  to: z.string().regex(/^[a-h][1-8]$/),
  promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
  expectedPly: z.number().int().min(0).max(2000),
});

export const matchmakingJoinSchema = z.object({
  timeControlId: z.string().trim().min(3).max(16),
  rated: z.boolean().default(true),
});

export const chatMessageSchema = z.object({
  roomId: z.string().trim().min(2).max(80),
  text: z.string().trim().min(1).max(400),
});

export const createTournamentSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().max(500).default(''),
  format: z.enum(['arena', 'swiss', 'knockout']),
  timeControl: z.string().trim().min(3).max(16),
  maxParticipants: z.number().int().min(2).max(128),
  isPrivate: z.boolean().default(false),
  startsAt: z.string().trim().min(4).max(40),
});
