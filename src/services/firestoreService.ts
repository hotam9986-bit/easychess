import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  increment,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_PUZZLE_RATING,
  DEFAULT_RATING,
  categorizeTimeControl,
  findTimeControl,
  isAdminEmail,
} from '../../shared/constants';
import {
  evaluateUnlockedAchievements,
  generatePlayerId,
} from '../../shared/chessLogic';
import { recommendedRounds } from '../../shared/tournaments';
import { sanitizeText, validateUsername } from '../../shared/validation';
import type {
  PlayerProfile,
  PrivateUserInfo,
  RecordedGame,
  TimeCategory,
  TournamentDoc,
  TournamentFormat,
  TournamentPairing,
  TournamentParticipant,
} from '../../shared/types';

function browserRandomByte(): number {
  const arr = new Uint8Array(1);
  crypto.getRandomValues(arr);
  return arr[0];
}

function makeDocId(prefix: string): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}

export async function getPlatformCounters(): Promise<{
  registeredPlayers: number;
  completedMatches: number;
}> {
  try {
    const snap = await getDoc(doc(db, 'stats', 'platform'));
    if (!snap.exists()) return { registeredPlayers: 0, completedMatches: 0 };
    const data = snap.data();
    return {
      registeredPlayers: Number(data.registeredPlayers ?? 0),
      completedMatches: Number(data.completedMatches ?? 0),
    };
  } catch {
    return { registeredPlayers: 0, completedMatches: 0 };
  }
}

export async function bumpPlatformCounter(field: 'registeredPlayers' | 'completedMatches'): Promise<void> {
  const ref = doc(db, 'stats', 'platform');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        registeredPlayers: field === 'registeredPlayers' ? 1 : 0,
        completedMatches: field === 'completedMatches' ? 1 : 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        [field]: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    // Non-fatal counter update
    console.warn('Stats counter update skipped:', err);
  }
}

export async function isUsernameAvailable(raw: string): Promise<boolean> {
  const check = validateUsername(raw);
  if (!check.valid) return false;
  try {
    const snap = await getDoc(doc(db, 'usernames', check.normalized.toLowerCase()));
    return !snap.exists();
  } catch {
    return false;
  }
}

function deriveSafeUsername(user: User, preferred?: string): string {
  const candidate = (preferred || user.displayName || user.email?.split('@')[0] || 'Player')
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 18);
  const base = candidate.length >= 3 ? candidate : `Player_${user.uid.slice(0, 5)}`;
  const check = validateUsername(base);
  return check.valid ? check.normalized : `Player_${user.uid.slice(0, 6)}`;
}

export async function ensureUserProfile(
  user: User,
  preferredUsername?: string
): Promise<{ profile: PlayerProfile | null; privateInfo: PrivateUserInfo | null; isAdmin: boolean }> {
  const profileRef = doc(db, 'profiles', user.uid);
  const privateRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const [profSnap, privSnap] = await Promise.all([getDoc(profileRef), getDoc(privateRef)]);
    const adminFlag = isAdminEmail(user.email, user.emailVerified);

    if (profSnap.exists() && privSnap.exists()) {
      const priv = privSnap.data() as PrivateUserInfo;
      return {
        profile: profSnap.data() as PlayerProfile,
        privateInfo: priv,
        isAdmin: adminFlag,
      };
    }

    if (!user.emailVerified) {
      return { profile: null, privateInfo: null, isAdmin: false };
    }

    let username = deriveSafeUsername(user, preferredUsername);
    const taken = !(await isUsernameAvailable(username));
    if (taken) {
      const suffix = user.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase() || '123';
      username = `${username.slice(0, 18)}_${suffix}`;
    }

    const now = serverTimestamp();
    const newProfile: PlayerProfile = {
      uid: user.uid,
      username,
      usernameLower: username.toLowerCase(),
      playerId: generatePlayerId(browserRandomByte),
      avatar: 'indigo-knight',
      country: '',
      bio: '',
      ratings: {
        bullet: DEFAULT_RATING,
        blitz: DEFAULT_RATING,
        rapid: DEFAULT_RATING,
        classical: DEFAULT_RATING,
      },
      highestRating: DEFAULT_RATING,
      totalGames: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      streak: 0,
      puzzleRating: DEFAULT_PUZZLE_RATING,
      puzzleStreak: 0,
      isPublic: true,
      createdAt: now,
      updatedAt: now,
    };

    const newPrivate: PrivateUserInfo = {
      uid: user.uid,
      email: (user.email ?? '').slice(0, 254),
      role: 'user',
      status: 'active',
      allowFriendRequests: true,
      allowMessages: true,
      showOnlineStatus: true,
      createdAt: now,
      updatedAt: now,
    };

    const batch = writeBatch(db);
    if (!profSnap.exists()) {
      batch.set(profileRef, newProfile);
      batch.set(doc(db, 'usernames', username.toLowerCase()), {
        uid: user.uid,
        username,
        createdAt: now,
      });
    }
    if (!privSnap.exists()) {
      batch.set(privateRef, newPrivate);
    }
    await batch.commit();
    if (!profSnap.exists()) {
      void bumpPlatformCounter('registeredPlayers');
    }

    return {
      profile: profSnap.exists() ? (profSnap.data() as PlayerProfile) : newProfile,
      privateInfo: privSnap.exists() ? (privSnap.data() as PrivateUserInfo) : newPrivate,
      isAdmin: adminFlag,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `profiles/${user.uid}`);
  }
}

export async function getProfileByUid(uid: string): Promise<PlayerProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    return snap.exists() ? (snap.data() as PlayerProfile) : null;
  } catch {
    return null;
  }
}

export async function updatePlayerProfile(
  uid: string,
  currentProfile: PlayerProfile,
  updates: {
    username?: string;
    avatar?: string;
    country?: string;
    bio?: string;
    isPublic?: boolean;
  }
): Promise<PlayerProfile> {
  let nextUsername = currentProfile.username;
  const changingName =
    updates.username !== undefined && updates.username.trim() !== currentProfile.username;

  if (changingName && updates.username) {
    const check = validateUsername(updates.username);
    if (!check.valid) throw new Error(check.error);
    const available = await isUsernameAvailable(check.normalized);
    if (!available) throw new Error('That username is already taken.');
    nextUsername = check.normalized;
  }

  const next: PlayerProfile = {
    ...currentProfile,
    username: nextUsername,
    usernameLower: nextUsername.toLowerCase(),
    avatar: updates.avatar !== undefined ? updates.avatar.slice(0, 500) : currentProfile.avatar,
    country: updates.country !== undefined ? updates.country.slice(0, 4).toUpperCase() : currentProfile.country,
    bio: updates.bio !== undefined ? sanitizeText(updates.bio, 280) : currentProfile.bio,
    isPublic: updates.isPublic !== undefined ? updates.isPublic : currentProfile.isPublic,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'profiles', uid), {
      username: next.username,
      usernameLower: next.usernameLower,
      avatar: next.avatar,
      country: next.country,
      bio: next.bio,
      isPublic: next.isPublic,
      updatedAt: serverTimestamp(),
    });
    if (changingName) {
      batch.set(doc(db, 'usernames', next.usernameLower), {
        uid,
        username: next.username,
        createdAt: serverTimestamp(),
      });
      if (currentProfile.usernameLower !== next.usernameLower) {
        batch.delete(doc(db, 'usernames', currentProfile.usernameLower));
      }
    }
    await batch.commit();
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `profiles/${uid}`);
  }
}

export async function updatePrivacySettings(
  uid: string,
  updates: { allowFriendRequests: boolean; allowMessages: boolean; showOnlineStatus: boolean }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/private/info`);
  }
}

export async function recordCompletedGame(
  profile: PlayerProfile,
  game: Omit<RecordedGame, 'ownerUid' | 'createdAt'>,
  options: { playerDelta: number; category: TimeCategory; outcome: 'win' | 'loss' | 'draw'; wonByCheckmate?: boolean }
): Promise<{ updatedProfile: PlayerProfile; newAchievements: string[] }> {
  const newRating = Math.max(100, Math.min(4000, profile.ratings[options.category] + options.playerDelta));
  const ratings = { ...profile.ratings, [options.category]: newRating };
  const highestRating = Math.max(profile.highestRating, newRating);
  const wins = profile.wins + (options.outcome === 'win' ? 1 : 0);
  const losses = profile.losses + (options.outcome === 'loss' ? 1 : 0);
  const draws = profile.draws + (options.outcome === 'draw' ? 1 : 0);
  const totalGames = profile.totalGames + 1;
  const streak =
    options.outcome === 'win'
      ? Math.max(1, profile.streak + 1)
      : options.outcome === 'loss'
      ? Math.min(-1, profile.streak - 1)
      : 0;

  const docId = makeDocId('gm');
  const gameId = game.mode === 'multiplayer' ? `${game.id.slice(0, 40)}_${profile.uid.slice(0, 8)}` : docId;

  const unlocked = evaluateUnlockedAchievements({
    wins,
    totalGames,
    streak,
    puzzleRating: profile.puzzleRating,
    highestRating,
    blitzRating: ratings.blitz,
    wonByCheckmate: options.wonByCheckmate,
  });

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'games', gameId), {
      ...game,
      id: gameId,
      ownerUid: profile.uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'profiles', profile.uid), {
      ratings,
      highestRating,
      totalGames,
      wins,
      losses,
      draws,
      streak,
      puzzleRating: profile.puzzleRating,
      puzzleStreak: profile.puzzleStreak,
      updatedAt: serverTimestamp(),
    });
    if (options.playerDelta !== 0 || game.mode !== 'ai') {
      batch.set(doc(db, 'ratingHistory', makeDocId('rh')), {
        uid: profile.uid,
        category: options.category,
        rating: newRating,
        delta: options.playerDelta,
        gameId,
        isPublic: profile.isPublic,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    // Unlock achievements idempotently
    for (const achId of unlocked) {
      const aRef = doc(db, 'userAchievements', `${profile.uid}_${achId}`);
      const aSnap = await getDoc(aRef);
      if (!aSnap.exists()) {
        await setDoc(aRef, {
          userUid: profile.uid,
          achievementId: achId,
          isPublic: profile.isPublic,
          unlockedAt: serverTimestamp(),
        });
      }
    }

    if (game.mode === 'ai' || game.whiteUid === profile.uid) {
      void bumpPlatformCounter('completedMatches');
    }

    return {
      updatedProfile: {
        ...profile,
        ratings,
        highestRating,
        totalGames,
        wins,
        losses,
        draws,
        streak,
      },
      newAchievements: unlocked,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `games/${gameId}`);
  }
}

export async function recordPuzzleResult(
  profile: PlayerProfile,
  puzzleId: string,
  solved: boolean,
  puzzleRating: number,
  attempts: number
): Promise<PlayerProfile> {
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - profile.puzzleRating) / 400));
  const delta = Math.round(28 * ((solved ? 1 : 0) - expected));
  const nextRating = Math.max(100, Math.min(4000, profile.puzzleRating + delta));
  const nextStreak = solved ? profile.puzzleStreak + 1 : 0;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'puzzleAttempts', makeDocId('pa')), {
      userUid: profile.uid,
      puzzleId,
      solved,
      ratingBefore: profile.puzzleRating,
      ratingAfter: nextRating,
      attempts: Math.max(1, Math.min(50, attempts)),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'profiles', profile.uid), {
      ratings: profile.ratings,
      highestRating: profile.highestRating,
      totalGames: profile.totalGames,
      wins: profile.wins,
      losses: profile.losses,
      draws: profile.draws,
      streak: profile.streak,
      puzzleRating: nextRating,
      puzzleStreak: nextStreak,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'ratingHistory', makeDocId('rh')), {
      uid: profile.uid,
      category: 'puzzle',
      rating: nextRating,
      delta,
      gameId: puzzleId,
      isPublic: profile.isPublic,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { ...profile, puzzleRating: nextRating, puzzleStreak: nextStreak };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'puzzleAttempts');
  }
}

export async function fetchLeaderboard(
  category: TimeCategory,
  country?: string,
  max = 50
): Promise<PlayerProfile[]> {
  try {
    const constraints = [where('isPublic', '==', true), limit(Math.min(100, max * 2))];
    const q = query(collection(db, 'profiles'), ...constraints);
    const snap = await getDocs(q);
    let rows = snap.docs.map((d) => d.data() as PlayerProfile);
    if (country) rows = rows.filter((r) => r.country === country);
    rows.sort((a, b) => (b.ratings?.[category] ?? 1200) - (a.ratings?.[category] ?? 1200));
    return rows.slice(0, max);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'profiles');
  }
}

export async function searchPlayers(term: string, excludeUid?: string): Promise<PlayerProfile[]> {
  const clean = term.trim().toLowerCase();
  if (clean.length < 2) return [];
  try {
    const q = query(collection(db, 'profiles'), where('isPublic', '==', true), limit(80));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as PlayerProfile)
      .filter(
        (p) =>
          p.uid !== excludeUid &&
          (p.usernameLower.includes(clean) || p.playerId.toLowerCase().includes(clean))
      )
      .slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'profiles');
  }
}

export async function fetchUserGames(
  uid: string,
  max = 30,
  onlyPublic = false
): Promise<RecordedGame[]> {
  try {
    const constraints = onlyPublic
      ? [where('ownerUid', '==', uid), where('isPublic', '==', true), limit(max)]
      : [where('ownerUid', '==', uid), limit(max)];
    const q = query(collection(db, 'games'), ...constraints);
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as RecordedGame);
    rows.sort((a, b) => {
      const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return rows;
  } catch {
    return [];
  }
}

export async function fetchRatingHistory(
  uid: string,
  onlyPublic = false
): Promise<{ category: string; rating: number; delta: number; createdAt: number }[]> {
  try {
    const constraints = onlyPublic
      ? [where('uid', '==', uid), where('isPublic', '==', true), limit(100)]
      : [where('uid', '==', uid), limit(100)];
    const q = query(collection(db, 'ratingHistory'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          category: String(data.category),
          rating: Number(data.rating),
          delta: Number(data.delta),
          createdAt: (data.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0,
        };
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function fetchUserAchievements(uid: string, onlyPublic = false): Promise<string[]> {
  try {
    const constraints = onlyPublic
      ? [where('userUid', '==', uid), where('isPublic', '==', true), limit(50)]
      : [where('userUid', '==', uid), limit(50)];
    const q = query(collection(db, 'userAchievements'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => String(d.data().achievementId));
  } catch {
    return [];
  }
}

// ---- Friends & Social ----

export async function sendFriendRequest(
  from: PlayerProfile,
  to: PlayerProfile
): Promise<void> {
  const id = makeDocId('fr');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'friendRequests', id), {
      fromUid: from.uid,
      fromUsername: from.username,
      toUid: to.uid,
      toUsername: to.username,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', makeDocId('nt')), {
      userUid: to.uid,
      fromUid: from.uid,
      type: 'friend_request',
      title: 'Friend request',
      body: `${from.username} sent you a friend request.`,
      link: '/friends',
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `friendRequests/${id}`);
  }
}

export async function respondFriendRequest(
  requestId: string,
  fromUid: string,
  toUid: string,
  toUsername: string,
  accept: boolean
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'friendRequests', requestId), {
      status: accept ? 'accepted' : 'rejected',
      updatedAt: serverTimestamp(),
    });
    if (accept) {
      const [u1, u2] = fromUid < toUid ? [fromUid, toUid] : [toUid, fromUid];
      batch.set(doc(db, 'friendships', `${u1}_${u2}`), {
        uid1: u1,
        uid2: u2,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', makeDocId('nt')), {
        userUid: fromUid,
        fromUid: toUid,
        type: 'friend_accepted',
        title: 'Friend request accepted',
        body: `${toUsername} accepted your friend request.`,
        link: '/friends',
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `friendRequests/${requestId}`);
  }
}

export async function removeFriend(uidA: string, uidB: string): Promise<void> {
  const [u1, u2] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  try {
    await deleteDoc(doc(db, 'friendships', `${u1}_${u2}`));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `friendships/${u1}_${u2}`);
  }
}

export async function blockPlayer(blockerUid: string, target: { uid: string; username: string }): Promise<void> {
  try {
    await setDoc(doc(db, 'blocks', `${blockerUid}_${target.uid}`), {
      blockerUid,
      blockedUid: target.uid,
      blockedUsername: target.username.slice(0, 24),
      createdAt: serverTimestamp(),
    });
    const [u1, u2] = blockerUid < target.uid ? [blockerUid, target.uid] : [target.uid, blockerUid];
    await deleteDoc(doc(db, 'friendships', `${u1}_${u2}`)).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `blocks/${blockerUid}_${target.uid}`);
  }
}

export async function unblockPlayer(blockerUid: string, blockedUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'blocks', `${blockerUid}_${blockedUid}`));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `blocks/${blockerUid}_${blockedUid}`);
  }
}

export async function fetchFriendsAndRequests(uid: string) {
  try {
    const [f1, f2, incoming, outgoing, blocks] = await Promise.all([
      getDocs(query(collection(db, 'friendships'), where('uid1', '==', uid), limit(100))),
      getDocs(query(collection(db, 'friendships'), where('uid2', '==', uid), limit(100))),
      getDocs(query(collection(db, 'friendRequests'), where('toUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', uid), limit(50))),
      getDocs(query(collection(db, 'blocks'), where('blockerUid', '==', uid), limit(100))),
    ]);

    const friendUids = new Set<string>();
    f1.forEach((d) => friendUids.add(String(d.data().uid2)));
    f2.forEach((d) => friendUids.add(String(d.data().uid1)));

    const friends = (
      await Promise.all(Array.from(friendUids).map((id) => getProfileByUid(id)))
    ).filter((p): p is PlayerProfile => Boolean(p));

    return {
      friends,
      incoming: incoming.docs
        .map((d): Record<string, unknown> & { id: string } => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
        .filter((r) => r['status'] === 'pending'),
      outgoing: outgoing.docs
        .map((d): Record<string, unknown> & { id: string } => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
        .filter((r) => r['status'] === 'pending'),
      blocks: blocks.docs.map((d) => ({
        blockedUid: String(d.data().blockedUid),
        blockedUsername: String(d.data().blockedUsername),
      })),
    };
  } catch {
    return { friends: [], incoming: [], outgoing: [], blocks: [] };
  }
}

export async function fetchNotifications(uid: string) {
  try {
    const q = query(collection(db, 'notifications'), where('userUid', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs
      .map((d): Record<string, unknown> & { id: string } => ({ ...(d.data() as Record<string, unknown>), id: d.id }))
      .sort((a, b) => {
        const ta = (a['createdAt'] as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b['createdAt'] as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
  } catch {
    return [];
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch {
    // ignore
  }
}

export async function sendGameInviteNotification(
  from: PlayerProfile,
  toUid: string,
  roomCode: string
): Promise<void> {
  try {
    await setDoc(doc(db, 'notifications', makeDocId('nt')), {
      userUid: toUid,
      fromUid: from.uid,
      type: 'game_invite',
      title: 'Match invitation',
      body: `${from.username} invited you to room ${roomCode}.`,
      link: `/room/${roomCode}`,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // ignore
  }
}

// ---- Tournaments ----

export async function fetchTournaments(): Promise<TournamentDoc[]> {
  try {
    const q = query(collection(db, 'tournaments'), where('isPrivate', '==', false), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as TournamentDoc)
      .sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1));
  } catch {
    return [];
  }
}

export async function createTournament(
  owner: PlayerProfile,
  input: {
    name: string;
    description: string;
    format: TournamentFormat;
    timeControl: string;
    maxParticipants: number;
    isPrivate: boolean;
    startsAt: string;
  }
): Promise<TournamentDoc> {
  const id = makeDocId('trn');
  const tc = findTimeControl(input.timeControl);
  const category = categorizeTimeControl(tc.initialMs, tc.incrementMs);
  const record: TournamentDoc = {
    id,
    name: sanitizeText(input.name, 80),
    description: sanitizeText(input.description, 500),
    format: input.format,
    timeControl: tc.id,
    category,
    maxParticipants: Math.max(2, Math.min(128, input.maxParticipants)),
    participantCount: 1,
    isPrivate: input.isPrivate,
    status: 'open',
    ownerUid: owner.uid,
    ownerUsername: owner.username,
    currentRound: 0,
    totalRounds: recommendedRounds(input.format, input.maxParticipants),
    startsAt: input.startsAt.slice(0, 40),
    winnerUsername: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'tournaments', id), record);
    await setDoc(doc(db, 'tournaments', id, 'participants', owner.uid), {
      uid: owner.uid,
      username: owner.username,
      rating: owner.ratings[category],
      score: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      joinedAt: serverTimestamp(),
    });
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tournaments/${id}`);
  }
}

export async function fetchTournamentDetail(id: string) {
  try {
    const [tSnap, pSnap, rSnap, mSnap] = await Promise.all([
      getDoc(doc(db, 'tournaments', id)),
      getDocs(query(collection(db, 'tournaments', id, 'participants'), limit(128))),
      getDocs(query(collection(db, 'tournaments', id, 'rounds'), orderBy('roundNumber', 'asc'), limit(20))),
      getDocs(query(collection(db, 'tournaments', id, 'messages'), orderBy('createdAt', 'asc'), limit(80))),
    ]);
    if (!tSnap.exists()) return null;
    return {
      tournament: tSnap.data() as TournamentDoc,
      participants: pSnap.docs.map((d) => d.data() as TournamentParticipant),
      rounds: rSnap.docs.map((d) => ({
        id: d.id,
        roundNumber: Number(d.data().roundNumber),
        pairings: (d.data().pairings ?? []) as TournamentPairing[],
      })),
      messages: mSnap.docs.map((d) => ({
        id: d.id,
        uid: String(d.data().uid),
        username: String(d.data().username),
        text: String(d.data().text),
        createdAt: (d.data().createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Date.now(),
      })),
    };
  } catch {
    return null;
  }
}

export async function joinTournament(t: TournamentDoc, player: PlayerProfile): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', t.id, 'participants', player.uid), {
      uid: player.uid,
      username: player.username,
      rating: player.ratings[t.category],
      score: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      buchholz: 0,
      joinedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tournaments', t.id), {
      participantCount: t.participantCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tournaments/${t.id}`);
  }
}

export async function leaveTournament(t: TournamentDoc, uid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'tournaments', t.id, 'participants', uid));
    batch.update(doc(db, 'tournaments', t.id), {
      participantCount: Math.max(0, t.participantCount - 1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tournaments/${t.id}`);
  }
}

export async function saveTournamentRound(
  tournamentId: string,
  roundNumber: number,
  totalRounds: number,
  pairings: TournamentPairing[],
  status: 'active' | 'finished',
  winnerUsername = ''
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tournaments', tournamentId, 'rounds', `r${roundNumber}`), {
      roundNumber,
      pairings,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tournaments', tournamentId), {
      status,
      currentRound: roundNumber,
      totalRounds,
      winnerUsername,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `tournaments/${tournamentId}/rounds`);
  }
}

export async function updateTournamentPairingResult(
  tournamentId: string,
  roundNumber: number,
  pairings: TournamentPairing[],
  updatedParticipants: TournamentParticipant[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'tournaments', tournamentId, 'rounds', `r${roundNumber}`), {
      pairings,
    });
    for (const p of updatedParticipants) {
      batch.update(doc(db, 'tournaments', tournamentId, 'participants', p.uid), {
        score: p.score,
        wins: p.wins,
        draws: p.draws,
        losses: p.losses,
        buchholz: p.buchholz,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournamentId}`);
  }
}

export async function finishTournament(tournamentId: string, winnerUsername: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'tournaments', tournamentId), {
      status: 'finished',
      winnerUsername,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tournaments/${tournamentId}`);
  }
}

export async function postTournamentMessage(
  tournamentId: string,
  player: PlayerProfile,
  text: string
): Promise<void> {
  const cleaned = sanitizeText(text, 400);
  if (!cleaned) return;
  try {
    await setDoc(doc(db, 'tournaments', tournamentId, 'messages', makeDocId('tm')), {
      uid: player.uid,
      username: player.username,
      text: cleaned,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `tournaments/${tournamentId}/messages`);
  }
}

// ---- Reports, Announcements & Admin ----

export async function submitReport(input: {
  reporterUid: string;
  reportedUid: string;
  reportedUsername: string;
  reason: string;
  details: string;
  contextType: 'chat' | 'game' | 'profile';
  contextId: string;
}): Promise<void> {
  const id = makeDocId('rpt');
  try {
    await setDoc(doc(db, 'reports', id), {
      ...input,
      reason: sanitizeText(input.reason, 80),
      details: sanitizeText(input.details, 1000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `reports/${id}`);
  }
}

export async function fetchActiveAnnouncements() {
  try {
    const q = query(collection(db, 'announcements'), where('isActive', '==', true), limit(5));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      title: String(d.data().title),
      body: String(d.data().body),
      isActive: Boolean(d.data().isActive),
    }));
  } catch {
    return [];
  }
}

export interface AdminUserRow {
  profile: PlayerProfile;
  privateInfo: PrivateUserInfo | null;
}

export interface AdminUserDetails {
  privateInfo: PrivateUserInfo | null;
  games: RecordedGame[];
  puzzlesAttempted: number;
  puzzlesSolved: number;
  achievements: string[];
}

export async function adminFetchAllPrivateInfo(uids: string[]): Promise<Map<string, PrivateUserInfo>> {
  const map = new Map<string, PrivateUserInfo>();
  try {
    const snap = await getDocs(query(collectionGroup(db, 'private'), limit(500)));
    for (const d of snap.docs) {
      const data = d.data() as PrivateUserInfo;
      if (data?.uid) map.set(data.uid, data);
    }
    return map;
  } catch {
    // Graceful chunked fallback using individual document reads
    const chunkSize = 20;
    for (let i = 0; i < uids.length; i += chunkSize) {
      const slice = uids.slice(i, i + chunkSize);
      const snaps = await Promise.all(
        slice.map((uid) => getDoc(doc(db, 'users', uid, 'private', 'info')).catch(() => null))
      );
      for (const s of snaps) {
        if (s && s.exists()) {
          const data = s.data() as PrivateUserInfo;
          if (data?.uid) map.set(data.uid, data);
        }
      }
    }
    return map;
  }
}

export async function adminFetchDashboard(pageSize = 250) {
  const [
    profilesSnap,
    reportsSnap,
    announcementsSnap,
    logsSnap,
    recentGamesSnap,
    usersCountSnap,
    gamesCountSnap,
    tournamentsCountSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'profiles'), orderBy(documentId()), limit(pageSize))),
    getDocs(query(collection(db, 'reports'), limit(100))),
    getDocs(query(collection(db, 'announcements'), limit(50))),
    getDocs(query(collection(db, 'adminAuditLogs'), limit(100))),
    getDocs(query(collection(db, 'games'), limit(500))).catch(() => null),
    getCountFromServer(collection(db, 'profiles')).catch(() => null),
    getCountFromServer(collection(db, 'games')).catch(() => null),
    getCountFromServer(collection(db, 'tournaments')).catch(() => null),
  ]);

  const profiles = profilesSnap.docs.map((d) => d.data() as PlayerProfile);
  const lastProfileDoc: QueryDocumentSnapshot<DocumentData> | null =
    profilesSnap.docs.length === pageSize ? profilesSnap.docs[profilesSnap.docs.length - 1] : null;
  const privateMap = await adminFetchAllPrivateInfo(profiles.map((p) => p.uid));

  const users: AdminUserRow[] = profiles.map((p) => ({
    profile: p,
    privateInfo: privateMap.get(p.uid) ?? null,
  }));

  const chartGames = recentGamesSnap
    ? recentGamesSnap.docs
        .map((d) => d.data() as RecordedGame)
        .sort((a, b) => {
          const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          return tb - ta;
        })
    : [];
  const recentGames = chartGames.slice(0, 20);

  return {
    users,
    profiles,
    lastProfileDoc,
    hasMoreUsers: Boolean(lastProfileDoc),
    totals: {
      users: usersCountSnap ? usersCountSnap.data().count : profiles.length,
      games: gamesCountSnap ? gamesCountSnap.data().count : chartGames.length,
      tournaments: tournamentsCountSnap ? tournamentsCountSnap.data().count : 0,
    },
    recentGames,
    chartGames,
    reports: reportsSnap.docs.map((d): Record<string, unknown> => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    })),
    announcements: announcementsSnap.docs.map((d): Record<string, unknown> => ({
      id: d.id,
      ...(d.data() as Record<string, unknown>),
    })),
    logs: logsSnap.docs
      .map((d): Record<string, unknown> => ({ id: d.id, ...(d.data() as Record<string, unknown>) }))
      .sort((a, b) => {
        const ta = (a['createdAt'] as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b['createdAt'] as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      }),
  };
}

export async function adminFetchMoreUsers(
  cursor: QueryDocumentSnapshot<DocumentData>,
  pageSize = 250
) {
  const snap = await getDocs(
    query(collection(db, 'profiles'), orderBy(documentId()), startAfter(cursor), limit(pageSize))
  );
  const profiles = snap.docs.map((d) => d.data() as PlayerProfile);
  const privateMap = await adminFetchAllPrivateInfo(profiles.map((p) => p.uid));
  return {
    users: profiles.map((p) => ({ profile: p, privateInfo: privateMap.get(p.uid) ?? null })),
    lastProfileDoc: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
  };
}

export async function adminFetchUserDetails(uid: string): Promise<AdminUserDetails> {
  const [privSnap, games, puzzleSnap, achievements] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'private', 'info')).catch(() => null),
    fetchUserGames(uid, 200, false),
    getDocs(query(collection(db, 'puzzleAttempts'), where('userUid', '==', uid), limit(200))).catch(
      () => null
    ),
    fetchUserAchievements(uid, false),
  ]);
  const attempts = puzzleSnap ? puzzleSnap.docs.map((d) => d.data()) : [];
  const puzzlesSolved = attempts.filter((a) => Boolean(a.solved)).length;
  return {
    privateInfo: privSnap && privSnap.exists() ? (privSnap.data() as PrivateUserInfo) : null,
    games,
    puzzlesAttempted: attempts.length,
    puzzlesSolved,
    achievements,
  };
}

export async function adminLogAction(
  adminUid: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string
): Promise<void> {
  await setDoc(doc(db, 'adminAuditLogs', makeDocId('log')), {
    adminUid,
    action: sanitizeText(action, 80),
    targetType: sanitizeText(targetType, 40),
    targetId: targetId.slice(0, 128),
    summary: sanitizeText(summary, 500),
    createdAt: serverTimestamp(),
  });
}

export async function adminSetUserStatus(
  adminUid: string,
  targetUid: string,
  status: 'active' | 'suspended' | 'banned'
): Promise<void> {
  await updateDoc(doc(db, 'users', targetUid, 'private', 'info'), {
    status,
    updatedAt: serverTimestamp(),
  });
  await adminLogAction(adminUid, `user_${status}`, 'user', targetUid, `Set status to ${status}`);
}

export async function adminUpdateReportStatus(
  adminUid: string,
  reportId: string,
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed'
): Promise<void> {
  await updateDoc(doc(db, 'reports', reportId), {
    status,
    updatedAt: serverTimestamp(),
  });
  await adminLogAction(adminUid, `report_${status}`, 'report', reportId, `Marked report ${status}`);
}

export async function adminCreateAnnouncement(
  adminUid: string,
  title: string,
  body: string
): Promise<void> {
  const id = makeDocId('ann');
  await setDoc(doc(db, 'announcements', id), {
    title: sanitizeText(title, 120),
    body: sanitizeText(body, 1000),
    isActive: true,
    authorUid: adminUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await adminLogAction(adminUid, 'announcement_create', 'announcement', id, title.slice(0, 120));
}

export async function adminToggleAnnouncement(
  adminUid: string,
  id: string,
  isActive: boolean
): Promise<void> {
  await updateDoc(doc(db, 'announcements', id), {
    isActive,
    updatedAt: serverTimestamp(),
  });
  await adminLogAction(adminUid, isActive ? 'announcement_enable' : 'announcement_disable', 'announcement', id, `Active=${isActive}`);
}
