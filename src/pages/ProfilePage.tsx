import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  Pencil,
  Award,
  Lock,
  Microscope,
  X,
  User as UserIcon,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ACHIEVEMENTS, AVATAR_PRESETS, COUNTRIES } from '../../shared/constants';
import { isSafeAvatarUrl } from '../../shared/validation';
import type { Language, PlayerProfile, RecordedGame } from '../../shared/types';
import {
  fetchFriendsAndRequests,
  fetchRatingHistory,
  fetchUserAchievements,
  fetchUserGames,
  getProfileByUid,
  updatePlayerProfile,
} from '../services/firestoreService';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useT } from '../i18n/translations';
import {
  fmt,
  formatLocaleDate,
  tAchievement,
  tCategory,
  tCountry,
  tMode,
  tReason,
  useUiCopy,
} from '../i18n/uiCopy';

type ProfileTab = 'overview' | 'history' | 'stats' | 'ratings' | 'achievements' | 'friends';

const PROFILE_EXTRA: Record<
  Language,
  {
    invalidAvatar: string;
    yourProfile: string;
    signInDesc: string;
    unavailable: string;
    verifyEmailDesc: string;
    privateDesc: string;
    international: string;
    activeMember: string;
    ratingHistory: string;
    peakRating: string;
    plies: string;
    puzzleStreak: string;
    ratingProgression: string;
    ratingCategoryAria: string;
    noRatingHistory: string;
    noFriendsYet: string;
    avatarPreset: string;
    pasteAvatarUrl: string;
    publicProfileCheck: string;
    saveChanges: string;
    w: string;
    l: string;
  }
> = {
  en: {
    invalidAvatar: 'Avatar must be a preset or a valid HTTPS image URL.',
    yourProfile: 'Your Profile',
    signInDesc: 'Sign in to view your Elo ratings, match history, rating chart, and achievements.',
    unavailable: 'Profile unavailable',
    verifyEmailDesc: 'Verify your email address to activate your player profile.',
    privateDesc: 'This player profile does not exist or is set to private.',
    international: 'International',
    activeMember: 'Active member',
    ratingHistory: 'Rating History',
    peakRating: 'Peak Rating',
    plies: '{n} moves',
    puzzleStreak: 'Puzzle streak',
    ratingProgression: 'Rating progression',
    ratingCategoryAria: 'Rating category',
    noRatingHistory: 'No rating history recorded in this category yet.',
    noFriendsYet: 'No friends yet.',
    avatarPreset: 'Avatar preset',
    pasteAvatarUrl: 'Or paste an HTTPS image URL',
    publicProfileCheck: 'Public profile (visible on leaderboards and player search)',
    saveChanges: 'Save Changes',
    w: 'W',
    l: 'L',
  },
  uz: {
    invalidAvatar: "Avatar tayyor rasmlardan biri yoki to'g'ri HTTPS havola bo'lishi kerak.",
    yourProfile: 'Sizning profilingiz',
    signInDesc: "Elo reytinglaringiz, o'yin tarixi, reyting grafigi va yutuqlaringizni ko'rish uchun tizimga kiring.",
    unavailable: 'Profil mavjud emas',
    verifyEmailDesc: "Profilingizni faollashtirish uchun elektron pochta manzilingizni tasdiqlang.",
    privateDesc: "Bu o'yinchi profili mavjud emas yoki yopiq qilib qo'yilgan.",
    international: 'Xalqaro',
    activeMember: "Faol a'zo",
    ratingHistory: 'Reyting tarixi',
    peakRating: 'Eng yuqori reyting',
    plies: '{n} yurish',
    puzzleStreak: 'Masalalar seriyasi',
    ratingProgression: "Reyting o'zgarishi",
    ratingCategoryAria: 'Reyting toifasi',
    noRatingHistory: "Bu toifada hali reyting tarixi qayd etilmagan.",
    noFriendsYet: "Hali do'stlar yo'q.",
    avatarPreset: 'Avatar tanlash',
    pasteAvatarUrl: 'Yoki HTTPS rasm havolasini joylang',
    publicProfileCheck: "Ochiq profil (reyting jadvali va qidiruvda ko'rinadi)",
    saveChanges: "O'zgarishlarni saqlash",
    w: "G'",
    l: 'M',
  },
  ru: {
    invalidAvatar: 'Аватар должен быть из набора или корректной HTTPS-ссылкой.',
    yourProfile: 'Ваш профиль',
    signInDesc: 'Войдите, чтобы видеть рейтинги Эло, историю партий, график рейтинга и достижения.',
    unavailable: 'Профиль недоступен',
    verifyEmailDesc: 'Подтвердите адрес электронной почты, чтобы активировать профиль игрока.',
    privateDesc: 'Этот профиль игрока не существует или скрыт настройками приватности.',
    international: 'Международный',
    activeMember: 'Активный участник',
    ratingHistory: 'История рейтинга',
    peakRating: 'Пиковый рейтинг',
    plies: '{n} полуходов',
    puzzleStreak: 'Серия задач',
    ratingProgression: 'Динамика рейтинга',
    ratingCategoryAria: 'Категория рейтинга',
    noRatingHistory: 'В этой категории пока нет истории рейтинга.',
    noFriendsYet: 'Пока нет друзей.',
    avatarPreset: 'Выбор аватара',
    pasteAvatarUrl: 'Или вставьте HTTPS-ссылку на изображение',
    publicProfileCheck: 'Публичный профиль (виден в рейтинге и поиске игроков)',
    saveChanges: 'Сохранить изменения',
    w: 'В',
    l: 'П',
  },
};

export function ProfilePage() {
  const { uid: paramUid } = useParams<{ uid?: string }>();
  const navigate = useNavigate();
  const { user, profile: myProfile, setProfile: setMyProfile } = useAuthStore();
  const onlineUids = useRealtimeStore((s) => s.onlineUids);
  const language = useSettingsStore((s) => s.language);
  const t = useT();
  const u = useUiCopy();
  const ex = PROFILE_EXTRA[language] ?? PROFILE_EXTRA.en;
  const pushToast = useToastStore((s) => s.push);

  const targetUid = paramUid || user?.uid || '';
  const isOwn = Boolean(user && targetUid === user.uid);

  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [games, setGames] = useState<RecordedGame[]>([]);
  const [history, setHistory] = useState<{ category: string; rating: number; delta: number; createdAt: number }[]>([]);
  const [unlockedIds, setUnlockedIds] = useState<string[]>([]);
  const [friends, setFriends] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [ratingCategory, setRatingCategory] = useState<string>('blitz');

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPublic, setEditPublic] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!targetUid) {
      setProfile(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const prof = isOwn && myProfile ? myProfile : await getProfileByUid(targetUid);
    setProfile(prof);
    if (prof) {
      const onlyPublic = !isOwn;
      const [g, h, a] = await Promise.all([
        fetchUserGames(prof.uid, 30, onlyPublic),
        fetchRatingHistory(prof.uid, onlyPublic),
        fetchUserAchievements(prof.uid, onlyPublic),
      ]);
      setGames(g);
      setHistory(h);
      setUnlockedIds(a);
      if (isOwn) {
        const fr = await fetchFriendsAndRequests(prof.uid);
        setFriends(fr.friends);
      }
    }
    setLoading(false);
  }, [isOwn, myProfile, targetUid]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = () => {
    if (!profile) return;
    setEditUsername(profile.username);
    setEditAvatar(profile.avatar);
    setEditCountry(profile.country);
    setEditBio(profile.bio);
    setEditPublic(profile.isPublic);
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) return;
    if (editAvatar && !isSafeAvatarUrl(editAvatar)) {
      setEditError(ex.invalidAvatar);
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      const updated = await updatePlayerProfile(user.uid, profile, {
        username: editUsername,
        avatar: editAvatar,
        country: editCountry,
        bio: editBio,
        isPublic: editPublic,
      });
      setProfile(updated);
      setMyProfile(updated);
      setEditOpen(false);
      pushToast({ title: u.settings.profile.saved, tone: 'success' });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : u.settings.profile.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const chartData = useMemo(() => {
    return history
      .filter((h) => h.category === ratingCategory)
      .map((h, i) => ({
        idx: i + 1,
        rating: h.rating,
        date: h.createdAt ? formatLocaleDate(language, h.createdAt) : `#${i + 1}`,
      }));
  }, [history, language, ratingCategory]);

  if (!targetUid) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <UserIcon className="w-8 h-8 text-[#9299AD] mx-auto" />
          <h1 className="text-xl font-bold text-[#F4F5FA]">{ex.yourProfile}</h1>
          <p className="text-sm text-[#9299AD]">{ex.signInDesc}</p>
          <div className="flex justify-center gap-3">
            <Link
              to="/login"
              className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white"
            >
              {t.nav.signIn}
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-sm font-semibold text-[#F4F5FA]"
            >
              {t.nav.register}
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="h-64 rounded-2xl bg-[#171C2B] animate-pulse" />
      </AppLayout>
    );
  }

  if (!profile) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-3">
          <h1 className="text-xl font-bold text-[#F4F5FA]">{ex.unavailable}</h1>
          <p className="text-sm text-[#9299AD]">
            {isOwn ? ex.verifyEmailDesc : ex.privateDesc}
          </p>
        </div>
      </AppLayout>
    );
  }

  const isOnline = onlineUids.includes(profile.uid);
  const winPct = profile.totalGames > 0 ? Math.round((profile.wins / profile.totalGames) * 100) : 0;
  const countryName = profile.country ? tCountry(language, profile.country) : ex.international;
  const joinedMs = (profile.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.();
  const joinedLabel = joinedMs
    ? fmt(u.profile.memberSince, { date: formatLocaleDate(language, joinedMs) })
    : ex.activeMember;
  const unlockedSet = new Set(unlockedIds);

  const tabs: { id: ProfileTab; label: string }[] = [
    { id: 'overview', label: u.profile.overview },
    { id: 'history', label: `${u.profile.gameHistory} (${games.length})` },
    { id: 'stats', label: u.profile.statistics },
    { id: 'ratings', label: ex.ratingHistory },
    { id: 'achievements', label: `${u.profile.achievements} (${unlockedIds.length}/${ACHIEVEMENTS.length})` },
    ...(isOwn ? [{ id: 'friends' as const, label: fmt(u.friends.friendsTab, { n: friends.length }) }] : []),
  ];

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header Card */}
        <section className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-start gap-5">
            <PlayerAvatar avatar={profile.avatar} username={profile.username} size="xl" online={isOnline} />
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold text-[#F4F5FA]">{profile.username}</h1>
                <span className="font-mono text-xs text-[#9299AD]">{profile.playerId}</span>
                {!profile.isPublic && (
                  <span className="inline-flex items-center gap-1 text-xs text-[#9299AD]">
                    <Lock className="w-3 h-3" /> {u.common.private}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#9299AD]">
                {countryName} · {joinedLabel} · {isOnline ? u.common.online : u.common.offline}
              </p>
              {profile.bio && (
                <p className="text-sm text-[#E2E6F3] pt-1 max-w-xl leading-relaxed">{profile.bio}</p>
              )}
            </div>
          </div>

          {isOwn && (
            <button
              type="button"
              onClick={openEdit}
              className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" />
              {u.profile.editProfile}
            </button>
          )}
        </section>

        {/* Rating Strip */}
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {(
            [
              { label: tCategory(language, 'bullet'), value: profile.ratings.bullet },
              { label: tCategory(language, 'blitz'), value: profile.ratings.blitz },
              { label: tCategory(language, 'rapid'), value: profile.ratings.rapid },
              { label: tCategory(language, 'classical'), value: profile.ratings.classical },
              { label: tCategory(language, 'puzzles'), value: profile.puzzleRating },
            ] as const
          ).map((r) => (
            <div key={r.label} className="bg-[#171C2B] border border-white/8 rounded-xl p-4">
              <p className="text-xs text-[#9299AD]">{r.label}</p>
              <p className="text-2xl font-mono font-bold text-[#F4F5FA] tabular-nums mt-1">
                {r.value}
              </p>
            </div>
          ))}
        </section>

        {/* Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/8">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                tab === t.id
                  ? 'border-[#7657FF] text-[#F4F5FA]'
                  : 'border-transparent text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        {tab === 'overview' && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-[#9299AD]">{u.profile.totalGames}</p>
              <p className="text-2xl font-mono font-bold tabular-nums mt-1">{profile.totalGames}</p>
            </div>
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-[#9299AD]">{u.profile.winRate}</p>
              <p className="text-2xl font-mono font-bold text-[#27D980] tabular-nums mt-1">{winPct}%</p>
            </div>
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-[#9299AD]">{ex.peakRating}</p>
              <p className="text-2xl font-mono font-bold text-[#28C5FF] tabular-nums mt-1">
                {profile.highestRating}
              </p>
            </div>
            <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
              <p className="text-xs text-[#9299AD]">{u.profile.currentStreak}</p>
              <p className="text-2xl font-mono font-bold tabular-nums mt-1">
                {profile.streak > 0
                  ? `+${profile.streak}${ex.w}`
                  : profile.streak < 0
                  ? `${Math.abs(profile.streak)}${ex.l}`
                  : '0'}
              </p>
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden">
            {games.length === 0 ? (
              <p className="text-sm text-[#9299AD] text-center py-10">{u.profile.noGames}</p>
            ) : (
              <div className="divide-y divide-white/6">
                {games.map((g) => {
                  const isWhite = g.whiteUid === profile.uid;
                  const won = (g.winner === 'white' && isWhite) || (g.winner === 'black' && !isWhite);
                  const outcomeLabel =
                    g.winner === 'draw' ? u.common.draw : won ? u.common.win : u.common.loss;
                  const outcomeColor =
                    g.winner === 'draw'
                      ? 'text-[#9299AD]'
                      : won
                      ? 'text-[#27D980]'
                      : 'text-[#FF526B]';
                  const opponentName = isWhite ? g.blackUsername : g.whiteUsername;
                  const opponentRating = isWhite ? g.blackRating : g.whiteRating;
                  return (
                    <div
                      key={g.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#F4F5FA]">
                          {u.common.vs} {opponentName}{' '}
                          <span className="font-mono text-xs text-[#9299AD]">({opponentRating})</span>
                        </p>
                        <p className="text-[#9299AD]">
                          {g.timeControl} · {tMode(language, g.mode)} ·{' '}
                          {fmt(ex.plies, { n: g.moveCount })} · {tReason(language, g.reason)}
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className={`font-semibold ${outcomeColor}`}>{outcomeLabel}</span>
                        <button
                          type="button"
                          onClick={() => navigate('/analysis', { state: { pgn: g.pgn } })}
                          className="px-3 py-1.5 rounded-lg bg-[#111522] border border-white/10 hover:border-[#7657FF] text-[#F4F5FA] inline-flex items-center gap-1.5 font-semibold"
                        >
                          <Microscope className="w-3.5 h-3.5" />
                          {u.profile.inspect}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'stats' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 space-y-4">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-[#9299AD]">{u.common.wins}</p>
                <p className="text-3xl font-mono font-bold text-[#27D980] tabular-nums mt-1">
                  {profile.wins}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9299AD]">{u.common.draws}</p>
                <p className="text-3xl font-mono font-bold text-[#9299AD] tabular-nums mt-1">
                  {profile.draws}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9299AD]">{u.common.losses}</p>
                <p className="text-3xl font-mono font-bold text-[#FF526B] tabular-nums mt-1">
                  {profile.losses}
                </p>
              </div>
            </div>
            {profile.totalGames > 0 && (
              <div className="h-3 rounded-full overflow-hidden flex bg-[#111522]">
                <div
                  className="bg-[#27D980]"
                  style={{ width: `${(profile.wins / profile.totalGames) * 100}%` }}
                />
                <div
                  className="bg-[#9299AD]"
                  style={{ width: `${(profile.draws / profile.totalGames) * 100}%` }}
                />
                <div
                  className="bg-[#FF526B]"
                  style={{ width: `${(profile.losses / profile.totalGames) * 100}%` }}
                />
              </div>
            )}
            <p className="text-xs text-[#9299AD]">
              {ex.puzzleStreak}: <span className="font-mono text-[#F4F5FA]">{profile.puzzleStreak}</span>
            </p>
          </div>
        )}

        {tab === 'ratings' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#F4F5FA]">{ex.ratingProgression}</h2>
              <select
                aria-label={ex.ratingCategoryAria}
                value={ratingCategory}
                onChange={(e) => setRatingCategory(e.target.value)}
                className="bg-[#111522] border border-white/10 rounded-lg px-3 py-1.5 text-xs text-[#F4F5FA]"
              >
                <option value="bullet">{tCategory(language, 'bullet')}</option>
                <option value="blitz">{tCategory(language, 'blitz')}</option>
                <option value="rapid">{tCategory(language, 'rapid')}</option>
                <option value="classical">{tCategory(language, 'classical')}</option>
                <option value="puzzle">{tCategory(language, 'puzzles')}</option>
              </select>
            </div>
            {chartData.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-12">{ex.noRatingHistory}</p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <XAxis dataKey="date" stroke="#9299AD" fontSize={11} />
                    <YAxis stroke="#9299AD" fontSize={11} domain={['dataMin - 40', 'dataMax + 40']} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111522',
                        border: '1px solid rgba(244,245,250,0.12)',
                        borderRadius: '8px',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="rating"
                      name={u.common.rating}
                      stroke="#7657FF"
                      strokeWidth={2.5}
                      dot={{ r: 3, fill: '#28C5FF' }}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {tab === 'achievements' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ACHIEVEMENTS.map((ach) => {
              const earned = unlockedSet.has(ach.id);
              const loc = tAchievement(language, ach.id, ach.title, ach.description);
              return (
                <div
                  key={ach.id}
                  className={`rounded-2xl p-5 border flex items-start gap-3 ${
                    earned
                      ? 'bg-[#171C2B] border-[#7657FF]/50'
                      : 'bg-[#111522] border-white/6 opacity-60'
                  }`}
                >
                  <Award className={`w-5 h-5 shrink-0 mt-0.5 ${earned ? 'text-[#27D980]' : 'text-[#9299AD]'}`} />
                  <div>
                    <p className="text-sm font-bold text-[#F4F5FA]">{loc.title}</p>
                    <p className="text-xs text-[#9299AD] mt-1">{loc.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'friends' && isOwn && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5">
            {friends.length === 0 ? (
              <p className="text-sm text-[#9299AD] text-center py-8">
                {ex.noFriendsYet}{' '}
                <Link to="/friends" className="text-[#28C5FF] hover:underline">
                  {u.friends.findTab}
                </Link>
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {friends.map((f) => (
                  <Link
                    key={f.uid}
                    to={`/profile/${f.uid}`}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[#111522] border border-white/6 hover:border-white/20"
                  >
                    <PlayerAvatar avatar={f.avatar} username={f.username} size="sm" />
                    <div>
                      <p className="text-sm font-semibold text-[#F4F5FA]">{f.username}</p>
                      <p className="text-xs font-mono text-[#9299AD]">
                        {f.ratings.blitz} {tCategory(language, 'blitz')}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={u.profile.editProfile}
        >
          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="bg-[#171C2B] border border-white/12 rounded-2xl p-6 max-w-md w-full space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F4F5FA]">{u.profile.editProfile}</h2>
              <button type="button" onClick={() => setEditOpen(false)} aria-label={u.common.close}>
                <X className="w-5 h-5 text-[#9299AD]" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-xs text-[#9299AD] block">{ex.avatarPreset}</span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setEditAvatar(preset)}
                    className={`p-1 rounded-xl border ${
                      editAvatar === preset ? 'border-[#7657FF]' : 'border-transparent'
                    }`}
                  >
                    <PlayerAvatar avatar={preset} username={editUsername} size="md" />
                  </button>
                ))}
              </div>
              <input
                type="url"
                value={editAvatar.startsWith('https://') ? editAvatar : ''}
                onChange={(e) => setEditAvatar(e.target.value)}
                placeholder={ex.pasteAvatarUrl}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
              />
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#9299AD]">{u.settings.profile.username}</span>
              <input
                type="text"
                minLength={3}
                maxLength={24}
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9299AD]">{u.settings.profile.country}</span>
              <select
                value={editCountry}
                onChange={(e) => setEditCountry(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code ? tCountry(language, c.code) : ex.international}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9299AD]">{u.settings.profile.bio}</span>
              <textarea
                rows={3}
                maxLength={280}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              />
            </label>

            <label className="flex items-center gap-2 text-xs text-[#E2E6F3]">
              <input
                type="checkbox"
                checked={editPublic}
                onChange={(e) => setEditPublic(e.target.checked)}
                className="accent-[#7657FF]"
              />
              {ex.publicProfileCheck}
            </label>

            {editError && <p className="text-xs text-[#FF8A9B]">{editError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#9299AD]"
              >
                {u.common.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white disabled:opacity-50"
              >
                {saving ? u.common.saving : ex.saveChanges}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}
