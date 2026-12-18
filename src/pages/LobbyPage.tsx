import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Swords, Plus, Cpu, Puzzle, Eye, Lock, ArrowRight, Smartphone } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore, emitSocketAck } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';
import {
  fetchActiveAnnouncements,
  fetchFriendsAndRequests,
  fetchUserGames,
} from '../services/firestoreService';
import type { Language, PlayerProfile, RecordedGame } from '../../shared/types';

const LOBBY_EXTRA: Record<
  Language,
  {
    activeMatch: string;
    resumeMatch: string;
    welcome: string;
    allFormats: string;
    browseAll: string;
    liveCount: string;
    moveN: string;
    manage: string;
    noCompleted: string;
    connectedNow: string;
    publicRunning: string;
    openRooms: string;
    signInQueue: string;
    queueFailed: string;
    w: string;
    l: string;
    d: string;
    winRateSuffix: string;
  }
> = {
  en: {
    activeMatch: 'You have an active match in progress.',
    resumeMatch: 'Resume Match',
    welcome: 'Welcome to EASYCHESS',
    allFormats: 'All formats',
    browseAll: 'Browse all',
    liveCount: '{n} live',
    moveN: 'Move {n}',
    manage: 'Manage',
    noCompleted: 'No completed matches yet.',
    connectedNow: 'connected now',
    publicRunning: 'public games running',
    openRooms: 'open lobby rooms',
    signInQueue: 'Sign in required for ranked matchmaking',
    queueFailed: 'Could not join queue',
    w: 'W',
    l: 'L',
    d: 'D',
    winRateSuffix: 'win rate',
  },
  uz: {
    activeMatch: "Sizda davom etayotgan faol o'yin bor.",
    resumeMatch: "O'yinga qaytish",
    welcome: 'EASYCHESS ga xush kelibsiz',
    allFormats: 'Barcha formatlar',
    browseAll: "Barchasini ko'rish",
    liveCount: '{n} ta jonli',
    moveN: '{n}-yurish',
    manage: 'Boshqarish',
    noCompleted: "Hali yakunlangan o'yinlar yo'q.",
    connectedNow: 'hozir ulangan',
    publicRunning: "ochiq o'yin ketmoqda",
    openRooms: 'ochiq xona mavjud',
    signInQueue: "Reytingli o'yin uchun tizimga kiring",
    queueFailed: "Navbatga qo'shilib bo'lmadi",
    w: "G'",
    l: 'M',
    d: 'D',
    winRateSuffix: "g'alaba",
  },
  ru: {
    activeMatch: 'У вас есть активная партия.',
    resumeMatch: 'Вернуться в игру',
    welcome: 'Добро пожаловать в EASYCHESS',
    allFormats: 'Все форматы',
    browseAll: 'Смотреть все',
    liveCount: '{n} в эфире',
    moveN: 'Ход {n}',
    manage: 'Управление',
    noCompleted: 'Завершённых партий пока нет.',
    connectedNow: 'сейчас в сети',
    publicRunning: 'открытых партий идёт',
    openRooms: 'открытых комнат',
    signInQueue: 'Войдите для рейтингового подбора',
    queueFailed: 'Не удалось встать в очередь',
    w: 'В',
    l: 'П',
    d: 'Н',
    winRateSuffix: 'побед',
  },
};

export function LobbyPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = LOBBY_EXTRA[language] ?? LOBBY_EXTRA.en;
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const {
    socket,
    onlinePlayers,
    onlineUids,
    publicRooms,
    activeGames,
    activeGameId,
    setPublicRooms,
    setActiveGames,
    setSearching,
  } = useRealtimeStore();
  const pushToast = useToastStore((s) => s.push);

  const [joinCode, setJoinCode] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [friends, setFriends] = useState<PlayerProfile[]>([]);
  const [recentGames, setRecentGames] = useState<RecordedGame[]>([]);
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; body: string }[]>([]);

  useEffect(() => {
    void fetch('/api/rooms')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.rooms && setPublicRooms(d.rooms))
      .catch(() => undefined);
    void fetch('/api/games/active')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.games && setActiveGames(d.games))
      .catch(() => undefined);
    void fetchActiveAnnouncements().then(setAnnouncements);
  }, [setPublicRooms, setActiveGames]);

  useEffect(() => {
    if (!user) {
      setFriends([]);
      setRecentGames([]);
      return;
    }
    void fetchFriendsAndRequests(user.uid).then((d) => setFriends(d.friends));
    void fetchUserGames(user.uid, 6).then(setRecentGames);
  }, [user]);

  const handleQuickQueue = async (tcId: string) => {
    if (!user || !profile) {
      pushToast({ title: ex.signInQueue, tone: 'warning', link: '/login' });
      navigate('/login');
      return;
    }
    const res = await emitSocketAck(socket, 'matchmaking:join', { timeControlId: tcId, rated: true });
    if (!res.ok) {
      pushToast({ title: res.error ?? ex.queueFailed, tone: 'error' });
      return;
    }
    setSearching({ timeControlId: tcId, rated: true, startedAt: Date.now() });
    navigate('/matchmaking');
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    if (!user) {
      navigate('/login');
      return;
    }
    navigate(`/room/${cleaned}`);
  };

  const onlineFriends = friends.filter((f) => onlineUids.includes(f.uid));
  const winRate =
    profile && profile.totalGames > 0
      ? Math.round((profile.wins / profile.totalGames) * 100)
      : 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        {activeGameId && (
          <div className="bg-[#7657FF]/15 border border-[#7657FF]/40 rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-[#F4F5FA]">
              {ex.activeMatch}
            </p>
            <Link
              to={`/game/${activeGameId}`}
              className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white whitespace-nowrap"
            >
              {ex.resumeMatch}
            </Link>
          </div>
        )}

        {announcements.map((a) => (
          <div
            key={a.id}
            className="bg-[#171C2B] border border-white/10 rounded-xl px-5 py-3.5"
          >
            <p className="text-sm font-bold text-[#F4F5FA]">{a.title}</p>
            <p className="text-xs text-[#9299AD] mt-0.5">{a.body}</p>
          </div>
        ))}

        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Profile + Play Options */}
          <section className="xl:col-span-3 space-y-5">
            {user && profile ? (
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 space-y-4">
                <Link to="/profile" className="flex items-center gap-3 group">
                  <PlayerAvatar avatar={profile.avatar} username={profile.username} size="lg" online />
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-[#F4F5FA] truncate group-hover:text-[#7657FF]">
                      {profile.username}
                    </h2>
                    <p className="text-xs font-mono text-[#9299AD]">{profile.playerId}</p>
                  </div>
                </Link>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/8">
                  {(
                    [
                      { k: 'bullet', v: profile.ratings.bullet },
                      { k: 'blitz', v: profile.ratings.blitz },
                      { k: 'rapid', v: profile.ratings.rapid },
                      { k: 'classical', v: profile.ratings.classical },
                    ] as const
                  ).map((r) => (
                    <div key={r.k}>
                      <p className="text-[11px] text-[#9299AD]">{tCategory(language, r.k)}</p>
                      <p className="text-base font-mono font-bold text-[#F4F5FA] tabular-nums">{r.v}</p>
                    </div>
                  ))}
                </div>
                <p className="text-xs text-[#9299AD] pt-2 border-t border-white/8 tabular-nums">
                  {profile.wins}{ex.w} · {profile.losses}{ex.l} · {profile.draws}{ex.d} · {winRate}% {ex.winRateSuffix}
                </p>
              </div>
            ) : (
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 space-y-3">
                <h2 className="text-base font-bold text-[#F4F5FA]">{ex.welcome}</h2>
                <p className="text-xs text-[#9299AD] leading-relaxed">{t.lobby.signInPrompt}</p>
                <div className="flex gap-2 pt-1">
                  <Link
                    to="/login"
                    className="flex-1 text-center py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white"
                  >
                    {t.nav.signIn}
                  </Link>
                  <Link
                    to="/register"
                    className="flex-1 text-center py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA]"
                  >
                    {t.nav.register}
                  </Link>
                </div>
              </div>
            )}

            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 space-y-2.5">
              <h3 className="text-xs font-semibold text-[#9299AD] mb-2">{u.lobby.playModes}</h3>
              <Link
                to="/play/ai"
                className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#111522] hover:bg-[#1D2336] border border-white/8 text-sm font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Cpu className="w-4 h-4 text-[#28C5FF]" />
                  {t.landing.ctaAi}
                </span>
                <ArrowRight className="w-4 h-4 text-[#9299AD]" />
              </Link>
              <Link
                to="/play/local"
                className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#111522] hover:bg-[#1D2336] border border-white/8 text-sm font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-[#FFB547]" />
                  {t.nav.passPlay}
                </span>
                <ArrowRight className="w-4 h-4 text-[#9299AD]" />
              </Link>
              <Link
                to="/puzzles"
                className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#111522] hover:bg-[#1D2336] border border-white/8 text-sm font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Puzzle className="w-4 h-4 text-[#27D980]" />
                  {u.puzzles.dailyPuzzle}
                </span>
                <ArrowRight className="w-4 h-4 text-[#9299AD]" />
              </Link>
              <button
                type="button"
                onClick={() => (user ? setCreateOpen(true) : navigate('/login'))}
                className="w-full flex items-center justify-between py-2.5 px-3 rounded-lg bg-[#111522] hover:bg-[#1D2336] border border-white/8 text-sm font-medium transition-colors"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Plus className="w-4 h-4 text-[#7657FF]" />
                  {t.lobby.createRoom}
                </span>
                <ArrowRight className="w-4 h-4 text-[#9299AD]" />
              </button>
            </div>
          </section>

          {/* CENTER COLUMN: Quick Match, Join Code, Public Rooms, Active Games */}
          <section className="xl:col-span-6 space-y-6">
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-bold text-[#F4F5FA] inline-flex items-center gap-2">
                  <Swords className="w-5 h-5 text-[#7657FF]" />
                  {t.lobby.quickMatch}
                </h1>
                <Link to="/matchmaking" className="text-xs font-medium text-[#28C5FF] hover:underline">
                  {ex.allFormats}
                </Link>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { id: '1+0', cat: 'bullet' },
                  { id: '3+0', cat: 'blitz' },
                  { id: '3+2', cat: 'blitz' },
                  { id: '5+0', cat: 'blitz' },
                  { id: '10+0', cat: 'rapid' },
                  { id: '15+10', cat: 'rapid' },
                ].map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => void handleQuickQueue(tc.id)}
                    className="py-4 px-4 rounded-xl bg-[#111522] hover:bg-[#7657FF] border border-white/8 hover:border-[#7657FF] transition-colors text-left group"
                  >
                    <p className="text-xl font-mono font-bold text-[#F4F5FA] tabular-nums">{tc.id}</p>
                    <p className="text-xs text-[#9299AD] group-hover:text-white/85 mt-0.5">
                      {tCategory(language, tc.cat)}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 flex flex-col sm:flex-row gap-3 sm:items-center">
              <form onSubmit={handleJoinByCode} className="flex-1 flex gap-2">
                <label htmlFor="lobby-room-code" className="sr-only">
                  {t.lobby.joinRoom}
                </label>
                <input
                  id="lobby-room-code"
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder={t.lobby.joinPlaceholder}
                  maxLength={12}
                  className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm font-mono text-[#F4F5FA] uppercase focus:border-[#7657FF] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white whitespace-nowrap"
                >
                  {t.lobby.joinBtn}
                </button>
              </form>
              <button
                type="button"
                onClick={() => (user ? setCreateOpen(true) : navigate('/login'))}
                className="px-4 py-2.5 rounded-lg bg-[#111522] border border-white/12 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] whitespace-nowrap"
              >
                {t.lobby.createRoom}
              </button>
            </div>

            <div className="bg-[#171C2B] border border-white/8 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{t.lobby.publicRooms}</h2>
                <Link to="/rooms" className="text-xs text-[#28C5FF] hover:underline">
                  {ex.browseAll}
                </Link>
              </div>
              {publicRooms.length === 0 ? (
                <p className="px-5 py-8 text-sm text-[#9299AD] text-center">{t.lobby.noRooms}</p>
              ) : (
                <div className="divide-y divide-white/6">
                  {publicRooms.slice(0, 6).map((room) => (
                    <div
                      key={room.code}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F4F5FA] truncate flex items-center gap-1.5">
                          {room.hasPassword && <Lock className="w-3.5 h-3.5 text-[#FFB547]" />}
                          {room.name}
                        </p>
                        <p className="text-xs text-[#9299AD] mt-0.5 tabular-nums">
                          {room.hostUsername} ({room.hostRating}) · {room.timeControl.label} · {room.playerCount}/2 ·{' '}
                          {room.status === 'playing'
                            ? u.common.playing
                            : room.status === 'waiting'
                            ? u.common.waiting
                            : u.common.finished}
                        </p>
                      </div>
                      <Link
                        to={room.status === 'playing' && room.gameId ? `/game/${room.gameId}` : `/room/${room.code}`}
                        className="px-3.5 py-1.5 rounded-lg bg-[#111522] border border-white/12 hover:border-[#7657FF] text-xs font-semibold text-[#F4F5FA] whitespace-nowrap"
                      >
                        {room.status === 'playing' ? t.common.spectate : t.common.join}
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#171C2B] border border-white/8 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{t.lobby.activeGames}</h2>
                <span className="text-xs text-[#9299AD] tabular-nums">
                  {fmt(ex.liveCount, { n: activeGames.length })}
                </span>
              </div>
              {activeGames.length === 0 ? (
                <p className="px-5 py-8 text-sm text-[#9299AD] text-center">{t.lobby.noGames}</p>
              ) : (
                <div className="divide-y divide-white/6">
                  {activeGames.slice(0, 5).map((g) => (
                    <Link
                      key={g.id}
                      to={`/game/${g.id}`}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F4F5FA] truncate">
                          {g.white.username} ({g.white.rating}) {u.common.vs} {g.black.username} ({g.black.rating})
                        </p>
                        <p className="text-xs text-[#9299AD] mt-0.5 tabular-nums">
                          {g.timeControl.label} · {fmt(ex.moveN, { n: Math.ceil(g.ply / 2) })} ·{' '}
                          {fmt(u.game.spectators, { n: g.spectatorCount })}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#28C5FF]">
                        <Eye className="w-3.5 h-3.5" /> {t.common.spectate}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* RIGHT COLUMN: Online Friends, Recent Opponents, Activity */}
          <section className="xl:col-span-3 space-y-5">
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{t.lobby.onlineFriends}</h2>
                <Link to="/friends" className="text-xs text-[#28C5FF] hover:underline">
                  {ex.manage}
                </Link>
              </div>
              {onlineFriends.length === 0 ? (
                <p className="text-xs text-[#9299AD]">{t.lobby.noFriendsOnline}</p>
              ) : (
                <div className="space-y-3">
                  {onlineFriends.slice(0, 8).map((f) => (
                    <Link
                      key={f.uid}
                      to={`/profile/${f.uid}`}
                      className="flex items-center justify-between gap-2 group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlayerAvatar avatar={f.avatar} username={f.username} size="xs" online />
                        <span className="text-xs font-semibold text-[#F4F5FA] truncate group-hover:text-[#7657FF]">
                          {f.username}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-[#9299AD] tabular-nums">
                        {f.ratings.blitz}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <h2 className="text-sm font-bold text-[#F4F5FA] mb-3">{t.lobby.recentOpponents}</h2>
              {recentGames.length === 0 ? (
                <p className="text-xs text-[#9299AD]">{ex.noCompleted}</p>
              ) : (
                <div className="space-y-2.5">
                  {recentGames.map((g) => {
                    const isWhite = g.whiteUid === user?.uid;
                    const opp = isWhite ? g.blackUsername : g.whiteUsername;
                    const won =
                      (isWhite && g.winner === 'white') || (!isWhite && g.winner === 'black');
                    const label = g.winner === 'draw' ? u.common.draw : won ? u.common.win : u.common.loss;
                    const tone =
                      g.winner === 'draw'
                        ? 'text-[#9299AD]'
                        : won
                        ? 'text-[#27D980]'
                        : 'text-[#FF526B]';
                    return (
                      <div key={g.id} className="flex items-center justify-between text-xs">
                        <span className="text-[#F4F5FA] truncate">{opp}</span>
                        <span className={`font-semibold tabular-nums ${tone}`}>
                          {label} · {g.timeControl}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 space-y-2">
              <h2 className="text-sm font-bold text-[#F4F5FA]">{t.lobby.communityActivity}</h2>
              <p className="text-xs text-[#9299AD] tabular-nums">
                <span className="font-mono font-semibold text-[#27D980]">{onlinePlayers}</span> {ex.connectedNow}
              </p>
              <p className="text-xs text-[#9299AD] tabular-nums">
                <span className="font-mono font-semibold text-[#28C5FF]">{activeGames.length}</span> {ex.publicRunning}
              </p>
              <p className="text-xs text-[#9299AD] tabular-nums">
                <span className="font-mono font-semibold text-[#F4F5FA]">{publicRooms.length}</span> {ex.openRooms}
              </p>
            </div>
          </section>
        </div>
      </div>

      <CreateRoomModal open={createOpen} onClose={() => setCreateOpen(false)} defaultPrivate={false} />
    </AppLayout>
  );
}
