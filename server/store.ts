import { Chess } from 'chess.js';
import type {
  ChatMessageItem,
  LiveGameState,
  RoomDetail,
  RoomSummary,
} from '../shared/types';
import type { MatchmakingTicket } from '../shared/chessLogic';

export interface ServerRoom {
  detail: RoomDetail;
  passwordHash: string | null;
}

export interface ServerGame {
  chess: Chess;
  state: LiveGameState;
  spectatorSocketIds: Set<string>;
}

export interface OnlineUserRecord {
  uid: string;
  username: string;
  rating: number;
  avatar: string;
  socketIds: Set<string>;
}

export class RealtimeStore {
  rooms = new Map<string, ServerRoom>();
  games = new Map<string, ServerGame>();
  chat = new Map<string, ChatMessageItem[]>();
  queue: MatchmakingTicket[] = [];
  onlineUsers = new Map<string, OnlineUserRecord>();
  viewerSocketIds = new Set<string>();
  userActiveGame = new Map<string, string>();
  userActiveRoom = new Map<string, string>();
  totalConnections = 0;

  getOnlineCount(): number {
    return this.onlineUsers.size + this.viewerSocketIds.size;
  }

  getActiveGamesCount(): number {
    let count = 0;
    for (const g of this.games.values()) {
      if (g.state.status === 'active') count++;
    }
    return count;
  }

  getPublicRooms(): RoomSummary[] {
    const now = Date.now();
    const list: RoomSummary[] = [];
    for (const r of this.rooms.values()) {
      if (r.detail.expiresAt < now && r.detail.status !== 'playing') continue;
      if (r.detail.isPrivate) continue;
      list.push(toRoomSummary(r.detail));
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  getActiveGamesPublic(): LiveGameState[] {
    const list: LiveGameState[] = [];
    for (const g of this.games.values()) {
      if (g.state.status === 'active' && g.state.allowSpectators) {
        list.push(g.state);
      }
    }
    return list.sort((a, b) => b.startedAt - a.startedAt).slice(0, 50);
  }

  addChatMessage(roomId: string, msg: ChatMessageItem): void {
    const existing = this.chat.get(roomId) ?? [];
    existing.push(msg);
    if (existing.length > 200) {
      existing.splice(0, existing.length - 200);
    }
    this.chat.set(roomId, existing);
  }

  getChatHistory(roomId: string): ChatMessageItem[] {
    return this.chat.get(roomId) ?? [];
  }

  removeFromQueue(uid: string): boolean {
    const before = this.queue.length;
    this.queue = this.queue.filter((t) => t.uid !== uid);
    return this.queue.length !== before;
  }

  cleanupExpired(now = Date.now()): string[] {
    const removed: string[] = [];
    for (const [code, room] of this.rooms.entries()) {
      if (room.detail.status !== 'playing' && room.detail.expiresAt <= now) {
        this.rooms.delete(code);
        this.chat.delete(`room:${code}`);
        if (room.detail.white && this.userActiveRoom.get(room.detail.white.uid) === code) {
          this.userActiveRoom.delete(room.detail.white.uid);
        }
        if (room.detail.black && this.userActiveRoom.get(room.detail.black.uid) === code) {
          this.userActiveRoom.delete(room.detail.black.uid);
        }
        removed.push(code);
      }
    }
    // Keep finished games in memory for 30 minutes for post-game viewing / rematch
    const gameRetention = 1000 * 60 * 30;
    for (const [id, game] of this.games.entries()) {
      if (
        game.state.status === 'finished' &&
        game.state.finishedAt &&
        now - game.state.finishedAt > gameRetention
      ) {
        this.games.delete(id);
        this.chat.delete(`game:${id}`);
      }
    }
    return removed;
  }
}

export function toRoomSummary(detail: RoomDetail): RoomSummary {
  const playerCount = (detail.white ? 1 : 0) + (detail.black ? 1 : 0);
  return {
    code: detail.code,
    name: detail.name,
    hostUid: detail.hostUid,
    hostUsername: detail.hostUsername,
    hostRating: detail.hostRating,
    timeControl: detail.timeControl,
    isPrivate: detail.isPrivate,
    hasPassword: detail.hasPassword,
    allowSpectators: detail.allowSpectators,
    allowChat: detail.allowChat,
    friendsOnly: detail.friendsOnly,
    maxPlayers: detail.maxPlayers,
    playerCount,
    spectatorCount: detail.spectators.length,
    status: detail.status,
    gameId: detail.gameId,
    createdAt: detail.createdAt,
  };
}
