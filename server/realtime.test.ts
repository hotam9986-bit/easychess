import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import { createEasyChessServer, isAllowedSocketOrigin } from '../server';
import type { TokenVerifier } from './firebaseAdmin';
import { hashPassword, verifyPassword } from './security';

const mockVerifyToken: TokenVerifier = async (token) => {
  const users: Record<string, { uid: string; email: string; name: string }> = {
    'tok-alice': { uid: 'uid-alice', email: 'alice@example.com', name: 'Alice' },
    'tok-bob': { uid: 'uid-bob', email: 'bob@example.com', name: 'Bob' },
    'tok-spec': { uid: 'uid-spec', email: 'spec@example.com', name: 'Spectator' },
  };
  const found = users[token];
  if (!found) return null;
  return { ...found, emailVerified: true };
};

function emitAck<T = Record<string, unknown>>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

function waitForEvent<T = unknown>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

test('room password hashing uses salted scrypt and timingSafeEqual', () => {
  const hash = hashPassword('KnightMove99');
  assert.equal(verifyPassword('KnightMove99', hash), true);
  assert.equal(verifyPassword('wrongpass', hash), false);
});

test('end-to-end Socket.IO room, move validation, spectator guard, reconnect, chat, and matchmaking', async () => {
  const instance = await createEasyChessServer({
    verifyToken: mockVerifyToken,
    attachFrontend: false,
  });
  await new Promise<void>((resolve) => instance.server.listen(0, '127.0.0.1', () => resolve()));
  const { port } = instance.server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;

  const anon = createClient(url, { transports: ['websocket'], reconnection: false });
  const alice = createClient(url, {
    transports: ['websocket'],
    reconnection: false,
    auth: { token: 'tok-alice', username: 'Alice', rating: 1400 },
  });
  const bob = createClient(url, {
    transports: ['websocket'],
    reconnection: false,
    auth: { token: 'tok-bob', username: 'Bob', rating: 1400 },
  });
  const spec = createClient(url, {
    transports: ['websocket'],
    reconnection: false,
    auth: { token: 'tok-spec', username: 'Spec', rating: 1200 },
  });

  try {
    await Promise.all([
      waitForEvent(anon, 'connect'),
      waitForEvent(alice, 'player:connected'),
      waitForEvent(bob, 'player:connected'),
      waitForEvent(spec, 'player:connected'),
    ]);

    // 1. Unauthenticated socket cannot create a room
    const anonRes = await emitAck<{ ok: boolean }>(anon, 'room:create', {
      name: 'Anon Room',
      timeControlId: '3+2',
      colorPreference: 'w',
      isPrivate: true,
    });
    assert.equal(anonRes.ok, false);

    // 2. Alice creates password-protected private room as White
    const createRes = await emitAck<{ ok: boolean; room: { code: string } }>(alice, 'room:create', {
      name: 'Tashkent Club',
      timeControlId: '3+2',
      colorPreference: 'w',
      isPrivate: true,
      password: 'secret',
      allowSpectators: true,
      allowChat: true,
      maxPlayers: 4,
    });
    assert.equal(createRes.ok, true);
    const code = createRes.room.code;
    assert.match(code, /^EASY-[A-HJ-NP-Z2-9]{5}$/);

    // 3. Wrong password rejected
    const badJoin = await emitAck<{ ok: boolean }>(bob, 'room:join', { code, password: 'nope' });
    assert.equal(badJoin.ok, false);

    // 4. Correct password succeeds
    const goodJoin = await emitAck<{ ok: boolean }>(bob, 'room:join', { code, password: 'secret' });
    assert.equal(goodJoin.ok, true);

    // 5. Non-owner cannot start
    const badStart = await emitAck<{ ok: boolean }>(bob, 'room:start', { code });
    assert.equal(badStart.ok, false);

    // 6. Owner starts game
    const startRes = await emitAck<{ ok: boolean; game: { id: string } }>(alice, 'room:start', { code });
    assert.equal(startRes.ok, true);
    const gameId = startRes.game.id;

    // 7. Spectator joins
    const specJoin = await emitAck<{ ok: boolean }>(spec, 'game:state', { gameId });
    assert.equal(specJoin.ok, true);

    // 8. Legal move e2->e4 by White succeeds and broadcasts to Bob
    const bobMovePromise = waitForEvent<{ ply: number; move: { san: string } }>(bob, 'game:move-confirmed');
    const mv1 = await emitAck<{ ok: boolean; ply: number }>(alice, 'game:move', {
      gameId,
      from: 'e2',
      to: 'e4',
      expectedPly: 0,
    });
    assert.equal(mv1.ok, true);
    assert.equal(mv1.ply, 1);
    const bobSaw = await bobMovePromise;
    assert.equal(bobSaw.move.san, 'e4');

    // 9. Duplicate ply / out-of-turn / illegal / spectator moves all rejected
    const dup = await emitAck<{ ok: boolean }>(bob, 'game:move', {
      gameId,
      from: 'e7',
      to: 'e5',
      expectedPly: 0,
    });
    assert.equal(dup.ok, false);

    const outOfTurn = await emitAck<{ ok: boolean }>(alice, 'game:move', {
      gameId,
      from: 'd2',
      to: 'd4',
      expectedPly: 1,
    });
    assert.equal(outOfTurn.ok, false);

    const illegal = await emitAck<{ ok: boolean }>(bob, 'game:move', {
      gameId,
      from: 'e7',
      to: 'e2',
      expectedPly: 1,
    });
    assert.equal(illegal.ok, false);

    const specMove = await emitAck<{ ok: boolean }>(spec, 'game:move', {
      gameId,
      from: 'e7',
      to: 'e5',
      expectedPly: 1,
    });
    assert.equal(specMove.ok, false);

    // 10. Chat message broadcasts
    const chatPromise = waitForEvent<{ message: { text: string } }>(bob, 'chat:message');
    const chatAck = await emitAck<{ ok: boolean }>(alice, 'chat:message', {
      roomId: `game:${gameId}`,
      text: 'Good luck!',
    });
    assert.equal(chatAck.ok, true);
    assert.equal((await chatPromise).message.text, 'Good luck!');

    // 11. Reconnect recovery
    alice.disconnect();
    const aliceRe = createClient(url, {
      transports: ['websocket'],
      reconnection: false,
      auth: { token: 'tok-alice', username: 'Alice', rating: 1400 },
    });
    const reConn = await waitForEvent<{ activeGameId: string }>(aliceRe, 'player:connected');
    assert.equal(reConn.activeGameId, gameId);

    // 12. Bob resigns -> Alice wins
    const finishPromise = waitForEvent<{ game: { winner: string; reason: string } }>(aliceRe, 'game:finished');
    const resignAck = await emitAck<{ ok: boolean }>(bob, 'game:resign', { gameId });
    assert.equal(resignAck.ok, true);
    const finished = await finishPromise;
    assert.equal(finished.game.winner, 'white');
    assert.equal(finished.game.reason, 'resignation');

    // 13. Matchmaking pairs Alice and Bob for rated 3+2
    const foundA = waitForEvent<{ gameId: string }>(aliceRe, 'matchmaking:found');
    const foundB = waitForEvent<{ gameId: string }>(bob, 'matchmaking:found');
    await emitAck(aliceRe, 'matchmaking:join', { timeControlId: '3+2', rated: true });
    await emitAck(bob, 'matchmaking:join', { timeControlId: '3+2', rated: true });
    const [fa, fb] = await Promise.all([foundA, foundB]);
    assert.equal(fa.gameId, fb.gameId);

    aliceRe.disconnect();
  } finally {
    anon.disconnect();
    alice.disconnect();
    bob.disconnect();
    spec.disconnect();
    await instance.close();
  }
});

test('isAllowedSocketOrigin allows same-host, configured origins, and rejects unknown cross-origin', () => {
  const allow = new Set(['https://chess.example.org']);
  assert.equal(isAllowedSocketOrigin(undefined, 'easychess.uz', allow), true);
  assert.equal(isAllowedSocketOrigin('http://localhost:3000', 'localhost:3000', allow), true);
  assert.equal(isAllowedSocketOrigin('https://easychess.uz', 'easychess.uz', allow), true);
  assert.equal(isAllowedSocketOrigin('https://easychess.uz', 'easychess.uz, proxy.internal', allow), true);
  assert.equal(isAllowedSocketOrigin('https://my-app-123.asia-east1.run.app', 'other.host', allow), true);
  assert.equal(isAllowedSocketOrigin('https://chess.example.org', 'api.example.org', allow), true);
  assert.equal(isAllowedSocketOrigin('https://evil.example.com', 'easychess.uz', allow), false);
  assert.equal(isAllowedSocketOrigin('not-a-url', 'easychess.uz', allow), false);
});
