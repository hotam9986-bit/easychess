# EASYCHESS

**Think. Move. Conquer.** — A full-stack online chess platform featuring real-time authoritative multiplayer, Elo matchmaking, private invite rooms, six Stockfish AI levels, post-game engine analysis, tactical puzzles, tournaments, competitive leaderboards, social tools, localization (English, Uzbek, Russian), and an RBAC-protected admin console.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Zustand, Framer Motion, Recharts, `chess.js`, `socket.io-client`.
- **Chess Engine**: Single-threaded Stockfish (`public/stockfish.js`) running inside a serialized Web Worker with an alpha-beta + piece-square-table fallback. No LLMs are used to play chess.
- **Realtime Server**: Node.js + Express + Socket.IO (`server.ts`, `server/socketHandler.ts`). Verifies Firebase ID tokens (`server/firebaseAdmin.ts`), validates every move strictly with `chess.js`, enforces turn order, clocks, disconnect grace timers, Elo deltas, rate limiting, password hashing (`scrypt`), and chat moderation.
- **Persistence & Auth**: Firebase Authentication (Google Sign-In and Email/Password) and Cloud Firestore with hardened security rules (`firestore.rules`) implementing strict field allowlists, split public/private PII documents, email-verification checks, immutable audit logs, and role-based admin controls.

## Environment Variables

Copy `.env.example` and configure as needed:

- `APP_URL`: Public URL of the deployed application (used for CORS origin validation and invite links).
- `SESSION_SECRET`: Server secret used for HMAC-signing completed match results (a random per-process fallback is generated in development if omitted).
- `REDIS_URL`: Optional Redis connection URL if scaling Socket.IO across multiple Node.js instances with `@socket.io/redis-adapter`.
- `PORT`: Server port (defaults to `3000`).

Firebase web configuration is stored in `firebase-applet-config.json`.

## Enabling Email/Password Authentication

Google Sign-In works immediately. To allow Email/Password registration, login, and password resets:

1. Open the Firebase Console for your project.
2. Navigate to **Authentication → Sign-in method**.
3. Enable **Email/Password** and save.

## Commands

- `npm run dev` — Start the Express + Socket.IO server with Vite middleware on port 3000.
- `npm run build` — Build the production frontend bundle into `dist/`.
- `npm run start` — Serve the production build and Socket.IO server on port 3000.
- `npm run lint` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run lint:rules` — Validate `firestore.rules` with `@firebase/eslint-plugin-security-rules`.
- `npm test` — Run pure chess logic unit tests and Socket.IO multiplayer integration tests.
