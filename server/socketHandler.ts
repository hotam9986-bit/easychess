import { Chess } from 'chess.js';
import type { Server, Socket } from 'socket.io';
import {
  DEFAULT_RATING,
  DISCONNECT_GRACE_MS,
  ROOM_TTL_MS,
  findTimeControl,
} from '../shared/constants';
import {
  calculateElo,
  evaluateGameOutcome,
  findMatchPair,
} from '../shared/chessLogic';
import {
  chatMessageSchema,
  createRoomSchema,
  joinRoomSchema,
  matchmakingJoinSchema,
  moveSchema,
  sanitizeText,
} from '../shared/validation';
import type {
  ChatMessageItem,
  GamePlayerInfo,
  GameResultReason,
  LiveGameState,
  PieceColor,
  RoomDetail,
  RoomPlayer,
  TimeControl,
} from '../shared/types';
import {
  SlidingWindowRateLimiter,
  createSecureId,
  createSecureRoomCode,
  hashPassword,
  moderateChatMessage,
  secureRandomByte,
  signGameResult,
  verifyPassword,
} from './security';
import { RealtimeStore, toRoomSummary, type ServerGame } from './store';
import type { TokenVerifier } from './firebaseAdmin';

interface SocketUser {
  uid: string;
  email: string;
  username: string;
  rating: number;
  avatar: string;
}

interface AuthedSocket extends Socket {
  data: {
    user?: SocketUser;
    authFailed?: boolean;
    spectatingGameId?: string;
  };
}

type AckFn = (response: Record<string, unknown>) => void;

function safeAck(ack: unknown, payload: Record<string, unknown>): void {
  if (typeof ack === 'function') {
    (ack as AckFn)(payload);
  }
}

export function attachSocketHandlers(
  io: Server,
  store: RealtimeStore,
  verifyToken: TokenVerifier
): { stopTimers: () => void } {
  const moveLimiter = new SlidingWindowRateLimiter(30, 5_000);
  const chatLimiter = new SlidingWindowRateLimiter(8, 10_000);
  const actionLimiter = new SlidingWindowRateLimiter(20, 10_000);

  function broadcastPresence(): void {
    io.emit('presence:update', {
      onlinePlayers: store.getOnlineCount(),
      activeGames: store.getActiveGamesCount(),
      onlineUids: Array.from(store.onlineUsers.keys()).slice(0, 500),
    });
  }

  function broadcastPublicRooms(): void {
    io.emit('room:list', { rooms: store.getPublicRooms() });
  }

  function broadcastActiveGames(): void {
    io.emit('games:active', { games: store.getActiveGamesPublic() });
  }

  function emitToUser(uid: string, event: string, payload: unknown): void {
    const rec = store.onlineUsers.get(uid);
    if (!rec) return;
    for (const sid of rec.socketIds) {
      io.to(sid).emit(event, payload);
    }
  }

  function finishGame(
    serverGame: ServerGame,
    winner: 'white' | 'black' | 'draw',
    reason: GameResultReason
  ): void {
    const { state } = serverGame;
    if (state.status === 'finished') return;

    const now = Date.now();
    state.status = 'finished';
    state.clockRunning = false;
    state.winner = winner;
    state.reason = reason;
    state.finishedAt = now;
    state.drawOfferFrom = null;

    if (state.rated && state.white.uid !== state.black.uid) {
      const scoreWhite = winner === 'white' ? 1 : winner === 'draw' ? 0.5 : 0;
      const elo = calculateElo(state.white.rating, state.black.rating, scoreWhite);
      state.whiteRatingDelta = elo.whiteDelta;
      state.blackRatingDelta = elo.blackDelta;
    } else {
      state.whiteRatingDelta = 0;
      state.blackRatingDelta = 0;
    }

    state.resultSignature = signGameResult({
      id: state.id,
      whiteUid: state.white.uid,
      blackUid: state.black.uid,
      winner,
      reason,
      whiteRatingDelta: state.whiteRatingDelta,
      blackRatingDelta: state.blackRatingDelta,
      ply: state.ply,
    });

    if (store.userActiveGame.get(state.white.uid) === state.id) {
      store.userActiveGame.delete(state.white.uid);
    }
    if (store.userActiveGame.get(state.black.uid) === state.id) {
      store.userActiveGame.delete(state.black.uid);
    }

    if (state.roomCode) {
      const room = store.rooms.get(state.roomCode);
      if (room) {
        room.detail.status = 'finished';
        room.detail.expiresAt = now + ROOM_TTL_MS;
        io.to(`room:${state.roomCode}`).emit('room:updated', { room: room.detail });
        broadcastPublicRooms();
      }
    }

    io.to(`game:${state.id}`).emit('game:finished', { game: state });
    broadcastPresence();
    broadcastActiveGames();
  }

  function createLiveGame(params: {
    roomCode: string | null;
    mode: 'multiplayer' | 'matchmaking' | 'tournament';
    rated: boolean;
    timeControl: TimeControl;
    white: GamePlayerInfo;
    black: GamePlayerInfo;
    allowChat: boolean;
    allowSpectators: boolean;
  }): ServerGame {
    const id = createSecureId('gm');
    const chess = new Chess();
    const now = Date.now();
    const state: LiveGameState = {
      id,
      roomCode: params.roomCode,
      mode: params.mode,
      rated: params.rated,
      timeControl: params.timeControl,
      fen: chess.fen(),
      pgn: '',
      turn: 'w',
      ply: 0,
      moves: [],
      white: params.white,
      black: params.black,
      whiteMs: params.timeControl.initialMs,
      blackMs: params.timeControl.initialMs,
      clockRunning: false, // starts ticking after White's first move
      lastTickAt: now,
      status: 'active',
      winner: null,
      reason: null,
      drawOfferFrom: null,
      rematchVotes: [],
      allowChat: params.allowChat,
      allowSpectators: params.allowSpectators,
      spectatorCount: 0,
      whiteRatingDelta: 0,
      blackRatingDelta: 0,
      startedAt: now,
      finishedAt: null,
    };
    const serverGame: ServerGame = {
      chess,
      state,
      spectatorSocketIds: new Set(),
    };
    store.games.set(id, serverGame);
    store.userActiveGame.set(params.white.uid, id);
    store.userActiveGame.set(params.black.uid, id);
    return serverGame;
  }

  function runMatchmakingTick(): void {
    const now = Date.now();
    let guard = 0;
    while (guard < 50) {
      guard++;
      const pair = findMatchPair(store.queue, now);
      if (!pair) break;
      const [a, b] = pair;
      store.removeFromQueue(a.uid);
      store.removeFromQueue(b.uid);

      // Skip if either player went offline or joined a game
      if (
        !store.onlineUsers.has(a.uid) ||
        !store.onlineUsers.has(b.uid) ||
        store.userActiveGame.has(a.uid) ||
        store.userActiveGame.has(b.uid)
      ) {
        continue;
      }

      const tc = findTimeControl(a.timeControlId);
      const aIsWhite = secureRandomByte() % 2 === 0;
      const whiteTicket = aIsWhite ? a : b;
      const blackTicket = aIsWhite ? b : a;

      const game = createLiveGame({
        roomCode: null,
        mode: 'matchmaking',
        rated: a.rated,
        timeControl: tc,
        white: {
          uid: whiteTicket.uid,
          username: whiteTicket.username,
          rating: whiteTicket.rating,
          avatar: whiteTicket.avatar,
          connected: true,
          disconnectedAt: null,
        },
        black: {
          uid: blackTicket.uid,
          username: blackTicket.username,
          rating: blackTicket.rating,
          avatar: blackTicket.avatar,
          connected: true,
          disconnectedAt: null,
        },
        allowChat: true,
        allowSpectators: true,
      });

      const joinUserSockets = (uid: string) => {
        const rec = store.onlineUsers.get(uid);
        if (!rec) return;
        for (const sid of rec.socketIds) {
          io.sockets.sockets.get(sid)?.join(`game:${game.state.id}`);
        }
      };
      joinUserSockets(whiteTicket.uid);
      joinUserSockets(blackTicket.uid);

      emitToUser(whiteTicket.uid, 'matchmaking:found', {
        gameId: game.state.id,
        color: 'w',
        opponent: game.state.black,
        timeControl: tc,
      });
      emitToUser(blackTicket.uid, 'matchmaking:found', {
        gameId: game.state.id,
        color: 'b',
        opponent: game.state.white,
        timeControl: tc,
      });
      io.to(`game:${game.state.id}`).emit('game:start', { game: game.state });
      broadcastPresence();
      broadcastActiveGames();
    }
  }

  function advanceClocks(): void {
    const now = Date.now();
    for (const sg of store.games.values()) {
      const { state } = sg;
      if (state.status !== 'active') continue;

      // Check disconnect abandonment
      if (
        state.white.disconnectedAt &&
        now - state.white.disconnectedAt >= DISCONNECT_GRACE_MS
      ) {
        finishGame(sg, 'black', 'abandonment');
        continue;
      }
      if (
        state.black.disconnectedAt &&
        now - state.black.disconnectedAt >= DISCONNECT_GRACE_MS
      ) {
        finishGame(sg, 'white', 'abandonment');
        continue;
      }

      if (!state.clockRunning) {
        state.lastTickAt = now;
        continue;
      }

      const elapsed = Math.max(0, now - state.lastTickAt);
      state.lastTickAt = now;
      if (state.turn === 'w') {
        state.whiteMs = Math.max(0, state.whiteMs - elapsed);
        if (state.whiteMs <= 0) {
          finishGame(sg, 'black', 'timeout');
          continue;
        }
      } else {
        state.blackMs = Math.max(0, state.blackMs - elapsed);
        if (state.blackMs <= 0) {
          finishGame(sg, 'white', 'timeout');
          continue;
        }
      }

      io.to(`game:${state.id}`).emit('game:clock', {
        gameId: state.id,
        whiteMs: state.whiteMs,
        blackMs: state.blackMs,
        turn: state.turn,
        clockRunning: state.clockRunning,
        serverTime: now,
      });
    }
  }

  const clockTimer = setInterval(advanceClocks, 250);
  const matchmakingTimer = setInterval(runMatchmakingTick, 1000);
  const cleanupTimer = setInterval(() => {
    const removed = store.cleanupExpired();
    if (removed.length > 0) broadcastPublicRooms();
    moveLimiter.prune();
    chatLimiter.prune();
    actionLimiter.prune();
  }, 30_000);

  io.use(async (rawSocket, next) => {
    const socket = rawSocket as AuthedSocket;
    const authPayload = (socket.handshake.auth ?? {}) as Record<string, unknown>;
    const token = typeof authPayload.token === 'string' ? authPayload.token : '';
    if (token) {
      const verified = await verifyToken(token);
      if (verified) {
        const rawUsername =
          typeof authPayload.username === 'string' ? authPayload.username : verified.name;
        const username = sanitizeText(rawUsername || `Player_${verified.uid.slice(0, 6)}`, 24);
        const ratingNum = Number(authPayload.rating);
        const rating =
          Number.isFinite(ratingNum) && ratingNum >= 100 && ratingNum <= 4000
            ? Math.round(ratingNum)
            : DEFAULT_RATING;
        const avatar =
          typeof authPayload.avatar === 'string'
            ? authPayload.avatar.slice(0, 500)
            : 'indigo-knight';
        socket.data.user = {
          uid: verified.uid,
          email: verified.email,
          username,
          rating,
          avatar,
        };
      } else {
        socket.data.authFailed = true;
      }
    }
    next();
  });

  function requireUser(socket: AuthedSocket, ack?: unknown): SocketUser | null {
    if (!socket.data.user) {
      safeAck(ack, { ok: false, error: 'Authentication required.' });
      return null;
    }
    return socket.data.user;
  }

  function updateRoomConnectivity(uid: string, connected: boolean): void {
    const code = store.userActiveRoom.get(uid);
    if (!code) return;
    const room = store.rooms.get(code);
    if (!room) return;
    let changed = false;
    if (room.detail.white?.uid === uid) {
      room.detail.white.connected = connected;
      changed = true;
    }
    if (room.detail.black?.uid === uid) {
      room.detail.black.connected = connected;
      changed = true;
    }
    if (changed) {
      io.to(`room:${code}`).emit('room:updated', { room: room.detail });
    }
  }

  function leaveCurrentRoom(socket: AuthedSocket, user: SocketUser, code?: string): void {
    const targetCode = code ?? store.userActiveRoom.get(user.uid);
    if (!targetCode) return;
    const room = store.rooms.get(targetCode);
    socket.leave(`room:${targetCode}`);
    if (!room) {
      if (store.userActiveRoom.get(user.uid) === targetCode) {
        store.userActiveRoom.delete(user.uid);
      }
      return;
    }

    const d = room.detail;
    let modified = false;
    if (d.status !== 'playing') {
      if (d.white?.uid === user.uid) {
        d.white = null;
        modified = true;
      }
      if (d.black?.uid === user.uid) {
        d.black = null;
        modified = true;
      }
    }
    const specBefore = d.spectators.length;
    d.spectators = d.spectators.filter((s) => s.uid !== user.uid);
    if (d.spectators.length !== specBefore) modified = true;

    if (store.userActiveRoom.get(user.uid) === targetCode) {
      store.userActiveRoom.delete(user.uid);
    }

    if (d.status !== 'playing' && !d.white && !d.black && d.spectators.length === 0) {
      store.rooms.delete(targetCode);
      store.chat.delete(`room:${targetCode}`);
      broadcastPublicRooms();
      return;
    }

    if (d.hostUid === user.uid && d.status !== 'playing') {
      const nextHost = d.white ?? d.black ?? d.spectators[0] ?? null;
      if (nextHost) {
        d.hostUid = nextHost.uid;
        d.hostUsername = nextHost.username;
        d.hostRating = nextHost.rating;
        modified = true;
      }
    }

    d.playerCount = (d.white ? 1 : 0) + (d.black ? 1 : 0);
    d.spectatorCount = d.spectators.length;

    if (modified) {
      io.to(`room:${targetCode}`).emit('room:updated', { room: d });
      broadcastPublicRooms();
    }
  }

  io.on('connection', (rawSocket) => {
    const socket = rawSocket as AuthedSocket;
    store.totalConnections++;
    const user = socket.data.user;

    if (user) {
      const existing = store.onlineUsers.get(user.uid);
      const isReconnect = Boolean(existing && existing.socketIds.size === 0);
      if (existing) {
        existing.socketIds.add(socket.id);
        existing.username = user.username;
        existing.rating = user.rating;
        existing.avatar = user.avatar;
      } else {
        store.onlineUsers.set(user.uid, {
          uid: user.uid,
          username: user.username,
          rating: user.rating,
          avatar: user.avatar,
          socketIds: new Set([socket.id]),
        });
      }

      // Recover active game connection automatically
      const activeGameId = store.userActiveGame.get(user.uid);
      if (activeGameId) {
        const sg = store.games.get(activeGameId);
        if (sg && sg.state.status === 'active') {
          socket.join(`game:${activeGameId}`);
          if (sg.state.white.uid === user.uid) {
            sg.state.white.connected = true;
            sg.state.white.disconnectedAt = null;
          }
          if (sg.state.black.uid === user.uid) {
            sg.state.black.connected = true;
            sg.state.black.disconnectedAt = null;
          }
          socket.emit('game:state', { game: sg.state });
          io.to(`game:${activeGameId}`).emit('player:reconnected', {
            gameId: activeGameId,
            uid: user.uid,
            username: user.username,
          });
        }
      }

      updateRoomConnectivity(user.uid, true);

      socket.emit('player:connected', {
        uid: user.uid,
        username: user.username,
        activeGameId: activeGameId ?? null,
        activeRoomCode: store.userActiveRoom.get(user.uid) ?? null,
        reconnected: isReconnect,
      });
    } else {
      store.viewerSocketIds.add(socket.id);
      if (socket.data.authFailed) {
        socket.emit('player:auth-error', { error: 'Authentication failed.' });
      }
    }

    broadcastPresence();

    // ---- Room Events ----

    socket.on('room:list', (_payload, ack) => {
      safeAck(ack, { ok: true, rooms: store.getPublicRooms() });
    });

    socket.on('room:create', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      if (!actionLimiter.allow(`act:${u.uid}`)) {
        safeAck(ack, { ok: false, error: 'Too many requests. Please slow down.' });
        return;
      }
      const parsed = createRoomSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid room options.' });
        return;
      }
      if (store.userActiveGame.has(u.uid)) {
        safeAck(ack, { ok: false, error: 'Finish your active match before creating a room.' });
        return;
      }

      leaveCurrentRoom(socket, u);

      const data = parsed.data;
      const tc = findTimeControl(data.timeControlId);
      const code = createSecureRoomCode(new Set(store.rooms.keys()));
      const now = Date.now();
      const hostPlayer: RoomPlayer = {
        uid: u.uid,
        username: u.username,
        rating: u.rating,
        avatar: u.avatar,
        color: data.colorPreference === 'b' ? 'b' : 'w',
        ready: true,
        connected: true,
      };
      const detail: RoomDetail = {
        code,
        name: sanitizeText(data.name, 48),
        hostUid: u.uid,
        hostUsername: u.username,
        hostRating: u.rating,
        timeControl: tc,
        isPrivate: data.isPrivate,
        hasPassword: Boolean(data.password && data.password.length > 0),
        allowSpectators: data.allowSpectators,
        allowChat: data.allowChat,
        friendsOnly: data.friendsOnly,
        maxPlayers: data.maxPlayers,
        playerCount: 1,
        spectatorCount: 0,
        status: 'waiting',
        gameId: null,
        createdAt: now,
        expiresAt: now + ROOM_TTL_MS,
        colorPreference: data.colorPreference,
        white: data.colorPreference === 'b' ? null : hostPlayer,
        black: data.colorPreference === 'b' ? hostPlayer : null,
        spectators: [],
      };
      const passwordHash = data.password ? hashPassword(data.password) : null;
      store.rooms.set(code, { detail, passwordHash });
      store.userActiveRoom.set(u.uid, code);
      socket.join(`room:${code}`);

      socket.emit('room:created', { room: detail });
      safeAck(ack, { ok: true, room: detail });
      broadcastPublicRooms();
    });

    socket.on('room:join', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      if (!actionLimiter.allow(`act:${u.uid}`)) {
        safeAck(ack, { ok: false, error: 'Too many requests.' });
        return;
      }
      const parsed = joinRoomSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid room code.' });
        return;
      }
      const { code, password, asSpectator } = parsed.data;
      const room = store.rooms.get(code);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room not found or expired.' });
        return;
      }
      const d = room.detail;
      const alreadyMember =
        d.white?.uid === u.uid ||
        d.black?.uid === u.uid ||
        d.spectators.some((s) => s.uid === u.uid);

      if (!alreadyMember && room.passwordHash) {
        if (!password || !verifyPassword(password, room.passwordHash)) {
          safeAck(ack, { ok: false, error: 'Incorrect room password.' });
          return;
        }
      }

      if (!alreadyMember) {
        const currentTotal = (d.white ? 1 : 0) + (d.black ? 1 : 0) + d.spectators.length;
        if (currentTotal >= d.maxPlayers) {
          safeAck(ack, { ok: false, error: 'This room is full.' });
          return;
        }

        const wantSeat = !asSpectator && d.status === 'waiting' && (!d.white || !d.black);
        if (wantSeat) {
          if (store.userActiveGame.has(u.uid)) {
            safeAck(ack, { ok: false, error: 'You are already in an active match.' });
            return;
          }
          const seatColor: PieceColor = !d.white ? 'w' : 'b';
          const player: RoomPlayer = {
            uid: u.uid,
            username: u.username,
            rating: u.rating,
            avatar: u.avatar,
            color: seatColor,
            ready: true,
            connected: true,
          };
          if (seatColor === 'w') d.white = player;
          else d.black = player;
        } else if (d.allowSpectators) {
          d.spectators.push({
            uid: u.uid,
            username: u.username,
            rating: u.rating,
            avatar: u.avatar,
            color: 'spectator',
            ready: true,
            connected: true,
          });
        } else {
          safeAck(ack, { ok: false, error: 'Room seats are full and spectators are disabled.' });
          return;
        }
      } else {
        if (d.white?.uid === u.uid) d.white.connected = true;
        if (d.black?.uid === u.uid) d.black.connected = true;
      }

      d.playerCount = (d.white ? 1 : 0) + (d.black ? 1 : 0);
      d.spectatorCount = d.spectators.length;
      store.userActiveRoom.set(u.uid, code);
      socket.join(`room:${code}`);

      io.to(`room:${code}`).emit('room:joined', { room: d, uid: u.uid, username: u.username });
      socket.emit('chat:history', { roomId: `room:${code}`, messages: store.getChatHistory(`room:${code}`) });
      safeAck(ack, { ok: true, room: d });
      broadcastPublicRooms();
    });

    socket.on('room:leave', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const code = typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : undefined;
      leaveCurrentRoom(socket, u, code);
      safeAck(ack, { ok: true });
    });

    socket.on('room:kick', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const code = typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';
      const targetUid = typeof payload?.targetUid === 'string' ? payload.targetUid : '';
      const room = store.rooms.get(code);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room not found.' });
        return;
      }
      if (room.detail.hostUid !== u.uid) {
        safeAck(ack, { ok: false, error: 'Only the room owner can kick players.' });
        return;
      }
      if (targetUid === u.uid) {
        safeAck(ack, { ok: false, error: 'You cannot kick yourself.' });
        return;
      }
      if (room.detail.status === 'playing') {
        safeAck(ack, { ok: false, error: 'Cannot kick a player during an active match.' });
        return;
      }
      if (room.detail.white?.uid === targetUid) room.detail.white = null;
      if (room.detail.black?.uid === targetUid) room.detail.black = null;
      room.detail.spectators = room.detail.spectators.filter((s) => s.uid !== targetUid);
      room.detail.playerCount = (room.detail.white ? 1 : 0) + (room.detail.black ? 1 : 0);
      room.detail.spectatorCount = room.detail.spectators.length;
      if (store.userActiveRoom.get(targetUid) === code) {
        store.userActiveRoom.delete(targetUid);
      }
      emitToUser(targetUid, 'room:kicked', { code });
      const targetRec = store.onlineUsers.get(targetUid);
      if (targetRec) {
        for (const sid of targetRec.socketIds) {
          io.sockets.sockets.get(sid)?.leave(`room:${code}`);
        }
      }
      io.to(`room:${code}`).emit('room:updated', { room: room.detail });
      safeAck(ack, { ok: true, room: room.detail });
      broadcastPublicRooms();
    });

    socket.on('room:start', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const code = typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';
      const room = store.rooms.get(code);
      if (!room) {
        safeAck(ack, { ok: false, error: 'Room not found.' });
        return;
      }
      const d = room.detail;
      if (d.hostUid !== u.uid) {
        safeAck(ack, { ok: false, error: 'Only the room owner can start the match.' });
        return;
      }
      if (d.status !== 'waiting' && d.status !== 'finished') {
        safeAck(ack, { ok: false, error: 'Match is already in progress.' });
        return;
      }
      if (!d.white || !d.black) {
        safeAck(ack, { ok: false, error: 'Two players are required to start.' });
        return;
      }

      let whitePlayer = d.white;
      let blackPlayer = d.black;
      if (d.colorPreference === 'random' && secureRandomByte() % 2 === 1) {
        whitePlayer = { ...d.black, color: 'w' };
        blackPlayer = { ...d.white, color: 'b' };
        d.white = whitePlayer;
        d.black = blackPlayer;
      }

      const game = createLiveGame({
        roomCode: code,
        mode: 'multiplayer',
        rated: !d.isPrivate,
        timeControl: d.timeControl,
        white: {
          uid: whitePlayer.uid,
          username: whitePlayer.username,
          rating: whitePlayer.rating,
          avatar: whitePlayer.avatar,
          connected: whitePlayer.connected,
          disconnectedAt: null,
        },
        black: {
          uid: blackPlayer.uid,
          username: blackPlayer.username,
          rating: blackPlayer.rating,
          avatar: blackPlayer.avatar,
          connected: blackPlayer.connected,
          disconnectedAt: null,
        },
        allowChat: d.allowChat,
        allowSpectators: d.allowSpectators,
      });

      d.status = 'playing';
      d.gameId = game.state.id;

      const joinSockets = (uid: string, isSpec: boolean) => {
        const rec = store.onlineUsers.get(uid);
        if (!rec) return;
        for (const sid of rec.socketIds) {
          io.sockets.sockets.get(sid)?.join(`game:${game.state.id}`);
          if (isSpec) game.spectatorSocketIds.add(sid);
        }
      };
      joinSockets(whitePlayer.uid, false);
      joinSockets(blackPlayer.uid, false);
      for (const spec of d.spectators) joinSockets(spec.uid, true);
      game.state.spectatorCount = game.spectatorSocketIds.size;

      io.to(`room:${code}`).emit('room:updated', { room: d });
      io.to(`game:${game.state.id}`).emit('game:start', { game: game.state });
      safeAck(ack, { ok: true, game: game.state });
      broadcastPublicRooms();
      broadcastActiveGames();
      broadcastPresence();
    });

    // ---- Matchmaking Events ----

    socket.on('matchmaking:join', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const parsed = matchmakingJoinSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Invalid matchmaking selection.' });
        return;
      }
      if (store.userActiveGame.has(u.uid)) {
        safeAck(ack, {
          ok: false,
          error: 'You already have an active match.',
          gameId: store.userActiveGame.get(u.uid),
        });
        return;
      }
      store.removeFromQueue(u.uid);
      const tc = findTimeControl(parsed.data.timeControlId);
      store.queue.push({
        uid: u.uid,
        username: u.username,
        rating: u.rating,
        avatar: u.avatar,
        timeControlId: tc.id,
        rated: parsed.data.rated,
        joinedAt: Date.now(),
        socketId: socket.id,
      });
      socket.emit('matchmaking:searching', {
        timeControlId: tc.id,
        queueSize: store.queue.filter((t) => t.timeControlId === tc.id).length,
      });
      safeAck(ack, { ok: true, timeControlId: tc.id });
      runMatchmakingTick();
    });

    socket.on('matchmaking:cancel', (_payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      store.removeFromQueue(u.uid);
      socket.emit('matchmaking:cancelled', {});
      safeAck(ack, { ok: true });
    });

    // ---- Game Events ----

    socket.on('game:state', (payload, ack) => {
      const gameId = typeof payload?.gameId === 'string' ? payload.gameId : '';
      const sg = store.games.get(gameId);
      if (!sg) {
        safeAck(ack, { ok: false, error: 'Game not found.' });
        return;
      }
      const u = socket.data.user;
      const isPlayer = Boolean(u && (sg.state.white.uid === u.uid || sg.state.black.uid === u.uid));
      if (!isPlayer && !sg.state.allowSpectators) {
        safeAck(ack, { ok: false, error: 'Spectating is disabled for this match.' });
        return;
      }
      socket.join(`game:${gameId}`);
      if (!isPlayer) {
        sg.spectatorSocketIds.add(socket.id);
        socket.data.spectatingGameId = gameId;
        sg.state.spectatorCount = sg.spectatorSocketIds.size;
      }
      socket.emit('chat:history', { roomId: `game:${gameId}`, messages: store.getChatHistory(`game:${gameId}`) });
      safeAck(ack, { ok: true, game: sg.state });
    });

    socket.on('game:move', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      if (!moveLimiter.allow(`mv:${u.uid}`)) {
        safeAck(ack, { ok: false, error: 'Move rate limit exceeded.' });
        return;
      }
      const parsed = moveSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Invalid move payload.' });
        return;
      }
      const { gameId, from, to, promotion, expectedPly } = parsed.data;
      const sg = store.games.get(gameId);
      if (!sg || sg.state.status !== 'active') {
        safeAck(ack, { ok: false, error: 'Game is not active.' });
        return;
      }

      const { state, chess } = sg;
      const playerColor: PieceColor | null =
        state.white.uid === u.uid ? 'w' : state.black.uid === u.uid ? 'b' : null;
      if (!playerColor) {
        safeAck(ack, { ok: false, error: 'Spectators cannot submit moves.' });
        return;
      }
      if (state.turn !== playerColor) {
        safeAck(ack, { ok: false, error: 'It is not your turn.' });
        return;
      }
      if (expectedPly !== state.ply) {
        socket.emit('game:state', { game: state });
        safeAck(ack, { ok: false, error: 'Duplicate or out-of-sync move.', ply: state.ply });
        return;
      }

      const now = Date.now();
      if (state.clockRunning) {
        const elapsed = Math.max(0, now - state.lastTickAt);
        if (playerColor === 'w') state.whiteMs = Math.max(0, state.whiteMs - elapsed);
        else state.blackMs = Math.max(0, state.blackMs - elapsed);
        if (playerColor === 'w' && state.whiteMs <= 0) {
          finishGame(sg, 'black', 'timeout');
          safeAck(ack, { ok: false, error: 'Time expired.' });
          return;
        }
        if (playerColor === 'b' && state.blackMs <= 0) {
          finishGame(sg, 'white', 'timeout');
          safeAck(ack, { ok: false, error: 'Time expired.' });
          return;
        }
      }

      let moveResult;
      try {
        moveResult = chess.move({ from, to, promotion: promotion ?? 'q' });
      } catch {
        safeAck(ack, { ok: false, error: 'Illegal chess move.' });
        return;
      }
      if (!moveResult) {
        safeAck(ack, { ok: false, error: 'Illegal chess move.' });
        return;
      }

      // Apply increment and switch clocks
      if (playerColor === 'w') state.whiteMs += state.timeControl.incrementMs;
      else state.blackMs += state.timeControl.incrementMs;
      state.clockRunning = true;
      state.lastTickAt = now;
      state.ply += 1;
      state.fen = chess.fen();
      state.pgn = chess.pgn();
      state.turn = chess.turn();
      state.drawOfferFrom = null;

      const record = {
        ply: state.ply,
        san: moveResult.san,
        from: moveResult.from,
        to: moveResult.to,
        promotion: moveResult.promotion,
        fen: state.fen,
        timestamp: now,
        whiteMs: state.whiteMs,
        blackMs: state.blackMs,
      };
      state.moves.push(record);

      io.to(`game:${gameId}`).emit('game:move-confirmed', {
        gameId,
        move: record,
        fen: state.fen,
        pgn: state.pgn,
        turn: state.turn,
        ply: state.ply,
        whiteMs: state.whiteMs,
        blackMs: state.blackMs,
        clockRunning: state.clockRunning,
      });

      safeAck(ack, { ok: true, move: record, ply: state.ply });

      const outcome = evaluateGameOutcome(chess);
      if (outcome.finished && outcome.winner && outcome.reason) {
        finishGame(sg, outcome.winner, outcome.reason);
      }
    });

    socket.on('game:resign', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const gameId = typeof payload?.gameId === 'string' ? payload.gameId : '';
      const sg = store.games.get(gameId);
      if (!sg || sg.state.status !== 'active') {
        safeAck(ack, { ok: false, error: 'Game is not active.' });
        return;
      }
      if (sg.state.white.uid === u.uid) {
        finishGame(sg, 'black', 'resignation');
        safeAck(ack, { ok: true });
      } else if (sg.state.black.uid === u.uid) {
        finishGame(sg, 'white', 'resignation');
        safeAck(ack, { ok: true });
      } else {
        safeAck(ack, { ok: false, error: 'Only players can resign.' });
      }
    });

    socket.on('game:draw-offer', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const gameId = typeof payload?.gameId === 'string' ? payload.gameId : '';
      const sg = store.games.get(gameId);
      if (!sg || sg.state.status !== 'active') {
        safeAck(ack, { ok: false, error: 'Game is not active.' });
        return;
      }
      const color: PieceColor | null =
        sg.state.white.uid === u.uid ? 'w' : sg.state.black.uid === u.uid ? 'b' : null;
      if (!color) {
        safeAck(ack, { ok: false, error: 'Only players can offer a draw.' });
        return;
      }
      sg.state.drawOfferFrom = color;
      io.to(`game:${gameId}`).emit('game:draw-offer', { gameId, from: color, username: u.username });
      safeAck(ack, { ok: true });
    });

    socket.on('game:draw-response', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const gameId = typeof payload?.gameId === 'string' ? payload.gameId : '';
      const accept = Boolean(payload?.accept);
      const sg = store.games.get(gameId);
      if (!sg || sg.state.status !== 'active' || !sg.state.drawOfferFrom) {
        safeAck(ack, { ok: false, error: 'No active draw offer.' });
        return;
      }
      const color: PieceColor | null =
        sg.state.white.uid === u.uid ? 'w' : sg.state.black.uid === u.uid ? 'b' : null;
      if (!color || color === sg.state.drawOfferFrom) {
        safeAck(ack, { ok: false, error: 'Cannot respond to your own draw offer.' });
        return;
      }
      sg.state.drawOfferFrom = null;
      if (accept) {
        finishGame(sg, 'draw', 'draw_agreement');
      } else {
        io.to(`game:${gameId}`).emit('game:draw-response', { gameId, accepted: false });
      }
      safeAck(ack, { ok: true });
    });

    socket.on('game:rematch', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const gameId = typeof payload?.gameId === 'string' ? payload.gameId : '';
      const sg = store.games.get(gameId);
      if (!sg || sg.state.status !== 'finished') {
        safeAck(ack, { ok: false, error: 'Game is not finished.' });
        return;
      }
      if (sg.state.white.uid !== u.uid && sg.state.black.uid !== u.uid) {
        safeAck(ack, { ok: false, error: 'Only players can request a rematch.' });
        return;
      }
      if (!sg.state.rematchVotes.includes(u.uid)) {
        sg.state.rematchVotes.push(u.uid);
      }
      if (sg.state.rematchVotes.length >= 2) {
        const nextGame = createLiveGame({
          roomCode: sg.state.roomCode,
          mode: sg.state.mode,
          rated: sg.state.rated,
          timeControl: sg.state.timeControl,
          white: { ...sg.state.black, connected: true, disconnectedAt: null },
          black: { ...sg.state.white, connected: true, disconnectedAt: null },
          allowChat: sg.state.allowChat,
          allowSpectators: sg.state.allowSpectators,
        });
        for (const uid of [nextGame.state.white.uid, nextGame.state.black.uid]) {
          const rec = store.onlineUsers.get(uid);
          if (rec) {
            for (const sid of rec.socketIds) {
              io.sockets.sockets.get(sid)?.join(`game:${nextGame.state.id}`);
            }
          }
        }
        io.to(`game:${gameId}`).emit('game:rematch-started', { game: nextGame.state });
        io.to(`game:${nextGame.state.id}`).emit('game:start', { game: nextGame.state });
        broadcastActiveGames();
        safeAck(ack, { ok: true, game: nextGame.state });
      } else {
        io.to(`game:${gameId}`).emit('game:rematch-offered', {
          gameId,
          byUid: u.uid,
          byUsername: u.username,
        });
        safeAck(ack, { ok: true, waiting: true });
      }
    });

    // ---- Chat Events ----

    socket.on('chat:message', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      if (!chatLimiter.allow(`chat:${u.uid}`)) {
        safeAck(ack, { ok: false, error: 'You are sending messages too fast.' });
        return;
      }
      const parsed = chatMessageSchema.safeParse(payload);
      if (!parsed.success) {
        safeAck(ack, { ok: false, error: 'Invalid chat message.' });
        return;
      }
      const { roomId, text } = parsed.data;
      const mod = moderateChatMessage(text);
      if (!mod.allowed) {
        safeAck(ack, { ok: false, error: mod.reason ?? 'Message rejected.' });
        return;
      }

      let isSpectator = false;
      if (roomId.startsWith('game:')) {
        const gameId = roomId.slice(5);
        const sg = store.games.get(gameId);
        if (!sg) {
          safeAck(ack, { ok: false, error: 'Game not found.' });
          return;
        }
        if (!sg.state.allowChat) {
          safeAck(ack, { ok: false, error: 'Chat is disabled in this game.' });
          return;
        }
        isSpectator = sg.state.white.uid !== u.uid && sg.state.black.uid !== u.uid;
      } else if (roomId.startsWith('room:')) {
        const code = roomId.slice(5);
        const room = store.rooms.get(code);
        if (!room) {
          safeAck(ack, { ok: false, error: 'Room not found.' });
          return;
        }
        if (!room.detail.allowChat) {
          safeAck(ack, { ok: false, error: 'Chat is disabled in this room.' });
          return;
        }
        isSpectator = room.detail.white?.uid !== u.uid && room.detail.black?.uid !== u.uid;
      } else {
        safeAck(ack, { ok: false, error: 'Invalid chat channel.' });
        return;
      }

      const message: ChatMessageItem = {
        id: createSecureId('msg'),
        roomId,
        uid: u.uid,
        username: u.username,
        text: mod.cleaned,
        isSpectator,
        timestamp: Date.now(),
      };
      store.addChatMessage(roomId, message);
      io.to(roomId).emit('chat:message', { message });
      safeAck(ack, { ok: true, message });
    });

    // ---- Real-time Notifications (invites / social pings) ----
    socket.on('notification:ping', (payload, ack) => {
      const u = requireUser(socket, ack);
      if (!u) return;
      const targetUid = typeof payload?.targetUid === 'string' ? payload.targetUid : '';
      const title = sanitizeText(String(payload?.title ?? ''), 120);
      const body = sanitizeText(String(payload?.body ?? ''), 240);
      const link = typeof payload?.link === 'string' && payload.link.startsWith('/') ? payload.link.slice(0, 120) : '/lobby';
      if (!targetUid || !title) {
        safeAck(ack, { ok: false });
        return;
      }
      emitToUser(targetUid, 'notification:new', {
        fromUid: u.uid,
        fromUsername: u.username,
        title,
        body,
        link,
        timestamp: Date.now(),
      });
      safeAck(ack, { ok: true });
    });

    // ---- Disconnect ----

    socket.on('disconnect', () => {
      if (socket.data.spectatingGameId) {
        const sg = store.games.get(socket.data.spectatingGameId);
        if (sg) {
          sg.spectatorSocketIds.delete(socket.id);
          sg.state.spectatorCount = sg.spectatorSocketIds.size;
        }
      }

      if (user) {
        const rec = store.onlineUsers.get(user.uid);
        if (rec) {
          rec.socketIds.delete(socket.id);
          if (rec.socketIds.size === 0) {
            store.onlineUsers.delete(user.uid);
            store.removeFromQueue(user.uid);
            updateRoomConnectivity(user.uid, false);

            const activeGameId = store.userActiveGame.get(user.uid);
            if (activeGameId) {
              const sg = store.games.get(activeGameId);
              if (sg && sg.state.status === 'active') {
                const now = Date.now();
                if (sg.state.white.uid === user.uid) {
                  sg.state.white.connected = false;
                  sg.state.white.disconnectedAt = now;
                }
                if (sg.state.black.uid === user.uid) {
                  sg.state.black.connected = false;
                  sg.state.black.disconnectedAt = now;
                }
                io.to(`game:${activeGameId}`).emit('player:disconnected', {
                  gameId: activeGameId,
                  uid: user.uid,
                  username: user.username,
                  graceMs: DISCONNECT_GRACE_MS,
                });
              }
            }
          }
        }
      } else {
        store.viewerSocketIds.delete(socket.id);
      }

      broadcastPresence();
    });
  });

  // Expose summary helper reference for type check clarity
  void toRoomSummary;

  return {
    stopTimers: () => {
      clearInterval(clockTimer);
      clearInterval(matchmakingTimer);
      clearInterval(cleanupTimer);
    },
  };
}
