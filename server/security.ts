import crypto from 'node:crypto';
import { generateRoomCode } from '../shared/chessLogic';

const SIGNING_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export function secureRandomByte(): number {
  return crypto.randomBytes(1)[0];
}

export function createSecureRoomCode(existing: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const code = generateRoomCode(secureRandomByte);
    if (!existing.has(code)) return code;
  }
  return `EASY-${crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
}

export function createSecureId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(9).toString('base64url')}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function signGameResult(payload: {
  id: string;
  whiteUid: string;
  blackUid: string;
  winner: string;
  reason: string;
  whiteRatingDelta: number;
  blackRatingDelta: number;
  ply: number;
}): string {
  const body = [
    payload.id,
    payload.whiteUid,
    payload.blackUid,
    payload.winner,
    payload.reason,
    payload.whiteRatingDelta,
    payload.blackRatingDelta,
    payload.ply,
  ].join('|');
  return crypto.createHmac('sha256', SIGNING_SECRET).update(body).digest('hex');
}

const BLOCKED_WORDS = ['kill yourself', 'nazi', 'slur_placeholder'];

export function moderateChatMessage(raw: string): { allowed: boolean; cleaned: string; reason?: string } {
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
  if (!cleaned) return { allowed: false, cleaned: '', reason: 'Message cannot be empty.' };
  const lower = cleaned.toLowerCase();
  for (const phrase of BLOCKED_WORDS) {
    if (lower.includes(phrase)) {
      return { allowed: false, cleaned: '', reason: 'Message blocked by moderation filter.' };
    }
  }
  return { allowed: true, cleaned };
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  allow(key: string, now = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const timestamps = this.buckets.get(key) ?? [];
    const recent = timestamps.filter((t) => t > cutoff);
    if (recent.length >= this.maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  prune(now = Date.now()): void {
    const cutoff = now - this.windowMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const recent = timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) this.buckets.delete(key);
      else this.buckets.set(key, recent);
    }
  }
}
