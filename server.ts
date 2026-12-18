import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server as SocketIOServer } from 'socket.io';
import { attachSocketHandlers } from './server/socketHandler';
import { verifyFirebaseToken, type TokenVerifier } from './server/firebaseAdmin';
import { SlidingWindowRateLimiter } from './server/security';
import { RealtimeStore } from './server/store';
import { isAdminEmail } from './shared/constants';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface CreateServerOptions {
  verifyToken?: TokenVerifier;
  attachFrontend?: boolean;
}

export function isAllowedSocketOrigin(
  origin: string | undefined,
  requestHost: string | undefined,
  allowedOrigins: ReadonlySet<string>
): boolean {
  if (!origin) return true;
  if (
    origin === 'http://localhost' ||
    origin === 'http://127.0.0.1' ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:')
  ) {
    return true;
  }
  try {
    const parsed = new URL(origin);
    if (
      parsed.hostname.endsWith('.run.app') ||
      parsed.hostname.endsWith('.googleusercontent.com') ||
      allowedOrigins.has(parsed.origin)
    ) {
      return true;
    }
    if (requestHost) {
      const normalizedHost = requestHost.split(',')[0].trim().toLowerCase();
      if (normalizedHost && parsed.host.toLowerCase() === normalizedHost) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export async function createEasyChessServer(options: CreateServerOptions = {}) {
  const { verifyToken = verifyFirebaseToken, attachFrontend = true } = options;
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const server = http.createServer(app);
  const store = new RealtimeStore();

  const allowedOrigins = new Set<string>();
  const addAllowedOrigin = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    try {
      allowedOrigins.add(new URL(trimmed).origin);
    } catch {
      // ignore malformed origin
    }
  };
  if (process.env.APP_URL) addAllowedOrigin(process.env.APP_URL);
  if (process.env.ALLOWED_ORIGINS) {
    for (const part of process.env.ALLOWED_ORIGINS.split(',')) {
      addAllowedOrigin(part);
    }
  }

  const getReqHost = (req: { headers: http.IncomingHttpHeaders }): string | undefined => {
    const fwd = req.headers['x-forwarded-host'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd;
    return typeof req.headers.host === 'string' ? req.headers.host : undefined;
  };

  const io = new SocketIOServer(server, {
    path: '/socket.io',
    cors: (req, callback) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (isAllowedSocketOrigin(origin, getReqHost(req), allowedOrigins)) {
        callback(null, { origin: true, credentials: true });
      } else {
        callback(null, { origin: false });
      }
    },
    allowRequest: (req, callback) => {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (isAllowedSocketOrigin(origin, getReqHost(req), allowedOrigins)) {
        callback(null, true);
      } else {
        callback('Origin not allowed', false);
      }
    },
    pingInterval: 20_000,
    pingTimeout: 20_000,
  });

  // Security headers (preserve iframe embedding for AI Studio)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '256kb' }));

  const apiLimiter = new SlidingWindowRateLimiter(120, 60_000);
  app.use('/api', (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!apiLimiter.allow(`ip:${ip}`)) {
      res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
      return;
    }
    next();
  });

  // Health & live platform endpoints (real authoritative server state only)
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      uptimeSec: Math.round(process.uptime()),
      onlinePlayers: store.getOnlineCount(),
      activeGames: store.getActiveGamesCount(),
      activeRooms: store.rooms.size,
      redisConfigured: Boolean(process.env.REDIS_URL),
    });
  });

  app.get('/api/stats', (_req, res) => {
    res.json({
      onlinePlayers: store.getOnlineCount(),
      activeGames: store.getActiveGamesCount(),
      openRooms: store.getPublicRooms().filter((r) => r.status === 'waiting').length,
      queueSize: store.queue.length,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: store.getPublicRooms() });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const room = store.rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room: room.detail });
  });

  app.get('/api/games/active', (_req, res) => {
    res.json({ games: store.getActiveGamesPublic() });
  });

  app.get('/api/games/:id', (req, res) => {
    const id = String(req.params.id || '').trim();
    const sg = store.games.get(id);
    if (!sg) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    if (!sg.state.allowSpectators) {
      res.status(403).json({ error: 'This match is private.' });
      return;
    }
    res.json({ game: sg.state });
  });

  // Strictly admin-only live presence snapshot (hotam9986@gmail.com only)
  app.get('/api/admin/online', async (req, res) => {
    const authHeader = String(req.headers.authorization || '');
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const identity = await verifyToken(token);
    if (!identity || !isAdminEmail(identity.email, identity.emailVerified)) {
      res.status(403).json({ error: 'Administrator access denied.' });
      return;
    }
    const onlineUsers = Array.from(store.onlineUsers.values()).map((u) => ({
      uid: u.uid,
      username: u.username,
      rating: u.rating,
      inGame: store.userActiveGame.has(u.uid),
      inRoom: store.userActiveRoom.has(u.uid),
    }));
    res.json({
      onlineCount: store.getOnlineCount(),
      authenticatedOnlineCount: store.onlineUsers.size,
      guestViewerCount: store.viewerSocketIds.size,
      onlineUsers,
      activeGames: store.getActiveGamesCount(),
      totalRooms: store.rooms.size,
      queueSize: store.queue.length,
    });
  });

  const { stopTimers } = attachSocketHandlers(io, store, verifyToken);

  if (attachFrontend) {
    const isProd = process.env.NODE_ENV === 'production';
    if (!isProd) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, 'dist');
      app.use(express.static(distPath, { maxAge: '1h' }));
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('[EASYCHESS server error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Internal server error.' });
    }
  });

  const close = async () => {
    stopTimers();
    await new Promise<void>((resolve) => io.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  };

  return { app, server, io, store, close };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isEntrypoint) {
  const port = Number(process.env.PORT || 3000);
  createEasyChessServer()
    .then(({ server, close }) => {
      server.listen(port, '0.0.0.0', () => {
        console.log(JSON.stringify({ level: 'info', msg: 'EASYCHESS server started', port }));
      });
      const shutdown = async () => {
        console.log(JSON.stringify({ level: 'info', msg: 'EASYCHESS server shutting down' }));
        await close();
        process.exit(0);
      };
      process.on('SIGTERM', () => void shutdown());
      process.on('SIGINT', () => void shutdown());
    })
    .catch((err) => {
      console.error('Failed to start EASYCHESS server:', err);
      process.exit(1);
    });
}
