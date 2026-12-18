import { create } from 'zustand';
import { io, type Socket } from 'socket.io-client';
import { useAuthStore } from './useAuthStore';
import { useSettingsStore } from './useSettingsStore';
import type { LiveGameState, RoomSummary } from '../../shared/types';

export interface MatchFoundPayload {
  gameId: string;
  color: 'w' | 'b';
  opponent: { uid: string; username: string; rating: number; avatar: string };
}

export interface SocketConnectOptions {
  uid?: string;
  token?: string;
  getToken?: () => Promise<string | null>;
  username?: string;
  rating?: number;
  avatar?: string;
}

interface RealtimeState {
  socket: Socket | null;
  connected: boolean;
  authenticated: boolean;
  authFailed: boolean;
  connectionError: string | null;
  onlinePlayers: number;
  activeGamesCount: number;
  onlineUids: string[];
  publicRooms: RoomSummary[];
  activeGames: LiveGameState[];
  activeGameId: string | null;
  activeRoomCode: string | null;
  searching: { timeControlId: string; rated: boolean; startedAt: number } | null;
  matchFound: MatchFoundPayload | null;
  connect: (opts?: SocketConnectOptions, forceReconnect?: boolean) => void;
  disconnect: () => void;
  setSearching: (s: RealtimeState['searching']) => void;
  setMatchFound: (m: MatchFoundPayload | null) => void;
  setPublicRooms: (rooms: RoomSummary[]) => void;
  setActiveGames: (games: LiveGameState[]) => void;
}

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL as string | undefined)?.trim() || undefined;

const PUBLIC_EVENTS = new Set([
  'room:list',
  'game:state',
  'game:spectate',
  'game:unspectate',
]);

let currentSessionKey = '';
let latestAuthOpts: SocketConnectOptions | null = null;

export function getLocalizedSocketError(
  kind: 'disconnected' | 'timeout' | 'empty' | 'auth'
): string {
  const lang = useSettingsStore.getState().language;
  if (lang === 'uz') {
    if (kind === 'timeout') return "Serverdan javob kelishi cho'zilib ketdi. Qayta urining.";
    if (kind === 'empty') return "Serverdan bo'sh javob qaytdi.";
    if (kind === 'auth') return "Sessiyani tasdiqlab bo'lmadi. Qayta tizimga kiring yoki sahifani yangilang.";
    return "O'yin serveriga ulanib bo'lmadi. Qayta urining yoki sahifani yangilang.";
  }
  if (lang === 'ru') {
    if (kind === 'timeout') return 'Превышено время ожидания ответа сервера. Попробуйте снова.';
    if (kind === 'empty') return 'Пустой ответ сервера.';
    if (kind === 'auth') return 'Не удалось подтвердить сессию. Войдите снова или обновите страницу.';
    return 'Нет подключения к игровому серверу. Попробуйте снова или обновите страницу.';
  }
  if (kind === 'timeout') return 'Server request timed out. Please try again.';
  if (kind === 'empty') return 'Empty response from server.';
  if (kind === 'auth') return 'Could not verify your session. Please sign in again or reload.';
  return 'Not connected to the game server. Please try again.';
}

export const useRealtimeStore = create<RealtimeState>((set, get) => ({
  socket: null,
  connected: false,
  authenticated: false,
  authFailed: false,
  connectionError: null,
  onlinePlayers: 0,
  activeGamesCount: 0,
  onlineUids: [],
  publicRooms: [],
  activeGames: [],
  activeGameId: null,
  activeRoomCode: null,
  searching: null,
  matchFound: null,

  connect: (opts, forceReconnect = false) => {
    const isAuthed = Boolean(opts?.uid || opts?.token);
    const sessionKey = isAuthed ? `authed:${opts?.uid ?? opts?.username ?? 'user'}` : 'anon';
    const existing = get().socket;

    latestAuthOpts = opts
      ? {
          ...(latestAuthOpts && latestAuthOpts.uid === opts.uid ? latestAuthOpts : {}),
          ...opts,
        }
      : null;

    if (
      !forceReconnect &&
      existing &&
      currentSessionKey === sessionKey &&
      !get().authFailed
    ) {
      if (existing.connected || existing.active) {
        return;
      }
      existing.connect();
      return;
    }

    if (existing) {
      existing.removeAllListeners();
      existing.disconnect();
    }
    currentSessionKey = sessionKey;
    set({ connected: false, authenticated: false, authFailed: false, connectionError: null });

    const socketOptions = {
      path: '/socket.io',
      // Start with HTTP long-polling and upgrade to WebSocket so reverse proxies and Cloud Run
      // connect immediately instead of stalling for a 20s WebSocket handshake timeout.
      transports: ['polling', 'websocket'],
      upgrade: true,
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      timeout: 10000,
      auth: (cb: (data: Record<string, unknown>) => void) => {
        const authSnapshot = latestAuthOpts;
        if (!authSnapshot || (!authSnapshot.token && !authSnapshot.getToken)) {
          cb({});
          return;
        }
        const emitAuth = (token: string | null | undefined) => {
          if (!token) {
            cb({});
            return;
          }
          cb({
            token,
            username: authSnapshot.username,
            rating: authSnapshot.rating,
            avatar: authSnapshot.avatar,
          });
        };
        if (authSnapshot.getToken) {
          authSnapshot
            .getToken()
            .then((fresh) => emitAuth(fresh || authSnapshot.token))
            .catch(() => emitAuth(authSnapshot.token));
        } else {
          emitAuth(authSnapshot.token);
        }
      },
    };

    const socket = SOCKET_URL ? io(SOCKET_URL, socketOptions) : io(socketOptions);

    socket.on('connect', () => {
      set({ connected: true, connectionError: null });
    });

    socket.on('disconnect', () => {
      set({ connected: false, authenticated: false });
    });

    socket.on('connect_error', (err: Error) => {
      set({
        connected: false,
        authenticated: false,
        connectionError: err?.message || 'Connection error',
      });
    });

    socket.on('player:connected', (data: { activeGameId?: string | null; activeRoomCode?: string | null }) => {
      set({
        authenticated: true,
        authFailed: false,
        activeGameId: data.activeGameId ?? null,
        activeRoomCode: data.activeRoomCode ?? null,
      });
    });

    socket.on('player:auth-error', () => {
      set({ authenticated: false, authFailed: true });
    });

    socket.on(
      'presence:update',
      (data: { onlinePlayers: number; activeGames: number; onlineUids: string[] }) => {
        set({
          onlinePlayers: data.onlinePlayers,
          activeGamesCount: data.activeGames,
          onlineUids: data.onlineUids,
        });
      }
    );

    socket.on('room:list', (data: { rooms: RoomSummary[] }) => {
      set({ publicRooms: data.rooms ?? [] });
    });

    socket.on('games:active', (data: { games: LiveGameState[] }) => {
      set({ activeGames: data.games ?? [] });
    });

    socket.on('matchmaking:found', (payload: MatchFoundPayload) => {
      set({ searching: null, matchFound: payload, activeGameId: payload.gameId });
    });

    socket.on('matchmaking:cancelled', () => {
      set({ searching: null });
    });

    set({ socket });
  },

  disconnect: () => {
    const existing = get().socket;
    if (existing) {
      existing.removeAllListeners();
      existing.disconnect();
    }
    currentSessionKey = '';
    latestAuthOpts = null;
    set({
      socket: null,
      connected: false,
      authenticated: false,
      authFailed: false,
      connectionError: null,
      searching: null,
    });
  },

  setSearching: (searching) => set({ searching }),
  setMatchFound: (matchFound) => set({ matchFound }),
  setPublicRooms: (publicRooms) => set({ publicRooms }),
  setActiveGames: (activeGames) => set({ activeGames }),
}));

function waitForReadySocket(
  fallbackSocket: Socket | null,
  requireAuth: boolean,
  waitMs: number
): Promise<Socket | null> {
  const snapshot = () => {
    const st = useRealtimeStore.getState();
    return {
      sock: st.socket ?? fallbackSocket,
      authenticated: st.authenticated,
      authFailed: st.authFailed,
    };
  };

  const isReady = () => {
    const { sock, authenticated, authFailed } = snapshot();
    if (!sock || !sock.connected) return false;
    if (!requireAuth) return true;
    return authenticated || authFailed;
  };

  if (isReady()) {
    return Promise.resolve(snapshot().sock);
  }

  const initial = useRealtimeStore.getState();
  const authState = useAuthStore.getState();
  if (!initial.socket && !fallbackSocket) {
    if (latestAuthOpts) {
      initial.connect(latestAuthOpts);
    } else if (authState.user) {
      const fbUser = authState.user;
      const prof = authState.profile;
      initial.connect({
        uid: fbUser.uid,
        getToken: () => fbUser.getIdToken(),
        username: prof?.username ?? fbUser.displayName ?? undefined,
        rating: prof?.ratings?.blitz ?? 1200,
        avatar: prof?.avatar ?? 'indigo-knight',
      });
    } else {
      initial.connect();
    }
  } else if (requireAuth && !currentSessionKey.startsWith('authed:') && authState.user) {
    const fbUser = authState.user;
    const prof = authState.profile;
    initial.connect({
      uid: fbUser.uid,
      getToken: () => fbUser.getIdToken(),
      username: prof?.username ?? fbUser.displayName ?? undefined,
      rating: prof?.ratings?.blitz ?? 1200,
      avatar: prof?.avatar ?? 'indigo-knight',
    });
  } else {
    const current = initial.socket ?? fallbackSocket;
    if (current && !current.connected && !current.active) {
      current.connect();
    }
  }

  return new Promise((resolve) => {
    let settled = false;
    let attached: Socket | null = null;
    let unsub: (() => void) | null = null;

    const finish = (sock: Socket | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (unsub) unsub();
      if (attached) attached.off('connect', check);
      resolve(sock);
    };

    const watch = (sock: Socket | null) => {
      if (attached === sock) return;
      if (attached) attached.off('connect', check);
      attached = sock;
      if (attached) attached.on('connect', check);
    };

    const check = () => {
      const cur = snapshot();
      watch(cur.sock);
      if (cur.sock && cur.sock.connected && (!requireAuth || cur.authenticated || cur.authFailed)) {
        finish(cur.sock);
      }
    };

    const timer = setTimeout(() => {
      const { sock } = snapshot();
      finish(sock && sock.connected ? sock : null);
    }, waitMs);

    unsub = useRealtimeStore.subscribe(check);
    check();
  });
}

export async function emitSocketAck<T extends Record<string, unknown>>(
  socket: Socket | null,
  event: string,
  payload: unknown = {},
  opts?: { timeoutMs?: number; connectWaitMs?: number }
): Promise<T & { ok: boolean; error?: string }> {
  const timeoutMs = opts?.timeoutMs ?? 10_000;
  const connectWaitMs = opts?.connectWaitMs ?? 5_000;
  const requireAuth =
    !PUBLIC_EVENTS.has(event) &&
    Boolean(latestAuthOpts?.uid || latestAuthOpts?.token || useAuthStore.getState().user);

  const activeSocket = await waitForReadySocket(socket, requireAuth, connectWaitMs);
  if (!activeSocket || !activeSocket.connected) {
    return { ok: false, error: getLocalizedSocketError('disconnected') } as T & {
      ok: boolean;
      error?: string;
    };
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, error: getLocalizedSocketError('timeout') } as T & {
        ok: boolean;
        error?: string;
      });
    }, timeoutMs);

    activeSocket.emit(event, payload, (res: T & { ok: boolean; error?: string }) => {
      clearTimeout(timer);
      if (!res) {
        resolve({ ok: false, error: getLocalizedSocketError('empty') } as T & {
          ok: boolean;
          error?: string;
        });
        return;
      }
      if (!res.ok && res.error === 'Authentication required.') {
        resolve({ ...res, error: getLocalizedSocketError('auth') });
        return;
      }
      resolve(res);
    });
  });
}
