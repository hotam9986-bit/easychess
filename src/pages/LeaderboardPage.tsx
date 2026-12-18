import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { COUNTRIES } from '../../shared/constants';
import type { Language, PlayerProfile, TimeCategory } from '../../shared/types';
import { fetchFriendsAndRequests, fetchLeaderboard } from '../services/firestoreService';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { tCategory, tCountry, useUiCopy } from '../i18n/uiCopy';

const CATEGORIES: TimeCategory[] = ['bullet', 'blitz', 'rapid', 'classical'];

type Scope = 'global' | 'friends' | 'country' | 'weekly' | 'monthly';

const LB_EXTRA: Record<
  Language,
  {
    subtitle: string;
    scopeAria: string;
    global: string;
    friends: string;
    byCountry: string;
    weekly: string;
    monthly: string;
    international: string;
    signInFriends: string;
    noMatch: string;
  }
> = {
  en: {
    subtitle: 'Live competitive Elo rankings from registered public player profiles.',
    scopeAria: 'Ranking scope',
    global: 'Global',
    friends: 'Friends',
    byCountry: 'By Country',
    weekly: 'Active This Week',
    monthly: 'Active This Month',
    international: 'International',
    signInFriends: 'Sign in to compare ratings with your friends.',
    noMatch: 'No public players match this category and filter yet. Play a rated match to appear here.',
  },
  uz: {
    subtitle: "Ro'yxatdan o'tgan ochiq o'yinchilar profillari bo'yicha jonli Elo reytingi.",
    scopeAria: 'Reyting qamrovi',
    global: 'Global',
    friends: "Do'stlar",
    byCountry: "Davlat bo'yicha",
    weekly: 'Shu hafta faol',
    monthly: 'Shu oy faol',
    international: 'Xalqaro',
    signInFriends: "Reytingingizni do'stlaringiz bilan solishtirish uchun tizimga kiring.",
    noMatch: "Bu toifa va filtr bo'yicha hozircha ochiq o'yinchilar yo'q. Bu yerda ko'rinish uchun reytingli o'yin o'ynang.",
  },
  ru: {
    subtitle: 'Живой рейтинг Эло среди зарегистрированных публичных профилей игроков.',
    scopeAria: 'Область рейтинга',
    global: 'Весь мир',
    friends: 'Друзья',
    byCountry: 'По стране',
    weekly: 'Активные за неделю',
    monthly: 'Активные за месяц',
    international: 'Международный',
    signInFriends: 'Войдите, чтобы сравнивать рейтинги с друзьями.',
    noMatch: 'По этой категории и фильтру пока нет игроков. Сыграйте рейтинговую партию, чтобы попасть в таблицу.',
  },
};

export function LeaderboardPage() {
  const { user, profile } = useAuthStore();
  const onlineUids = useRealtimeStore((s) => s.onlineUids);
  const language = useSettingsStore((s) => s.language);
  const u = useUiCopy();
  const ex = LB_EXTRA[language] ?? LB_EXTRA.en;

  const [category, setCategory] = useState<TimeCategory>('blitz');
  const [scope, setScope] = useState<Scope>('global');
  const [country, setCountry] = useState<string>('UZ');
  const [rows, setRows] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        if (scope === 'friends') {
          if (!user) {
            if (!cancelled) setRows([]);
            return;
          }
          const { friends } = await fetchFriendsAndRequests(user.uid);
          const combined = profile ? [...friends, profile] : friends;
          const unique = Array.from(new Map(combined.map((p) => [p.uid, p])).values());
          unique.sort((a, b) => (b.ratings?.[category] ?? 1200) - (a.ratings?.[category] ?? 1200));
          if (!cancelled) setRows(unique);
          return;
        }

        const list = await fetchLeaderboard(category, scope === 'country' ? country : undefined, 50);
        let filtered = list;
        if (scope === 'weekly' || scope === 'monthly') {
          const cutoff = Date.now() - (scope === 'weekly' ? 7 : 30) * 86_400_000;
          filtered = list.filter((p) => {
            const ms = (p.updatedAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            return ms >= cutoff && p.totalGames > 0;
          });
        }
        if (!cancelled) setRows(filtered);
      } catch {
        if (!cancelled) setRows([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [category, country, profile, scope, user]);

  const onlineSet = new Set(onlineUids);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{u.leaderboard.title}</h1>
          <p className="text-sm text-[#9299AD] mt-1">{ex.subtitle}</p>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-[#111522] p-1 rounded-xl border border-white/8 overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  category === cat ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
                }`}
              >
                {tCategory(language, cat)}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={ex.scopeAria}
              value={scope}
              onChange={(e) => setScope(e.target.value as Scope)}
              className="bg-[#171C2B] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
            >
              <option value="global">{ex.global}</option>
              <option value="friends">{ex.friends}</option>
              <option value="country">{ex.byCountry}</option>
              <option value="weekly">{ex.weekly}</option>
              <option value="monthly">{ex.monthly}</option>
            </select>

            {scope === 'country' && (
              <select
                aria-label={u.settings.profile.selectCountry}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="bg-[#171C2B] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
              >
                {COUNTRIES.filter((c) => c.code).map((c) => (
                  <option key={c.code} value={c.code}>
                    {tCountry(language, c.code)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden">
          {loading ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-10 rounded-lg bg-[#111522] animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <BarChart3 className="w-8 h-8 text-[#9299AD] mx-auto" />
              <p className="text-sm font-semibold text-[#F4F5FA]">{u.leaderboard.noPlayers}</p>
              <p className="text-xs text-[#9299AD] max-w-sm mx-auto">
                {scope === 'friends' && !user ? ex.signInFriends : ex.noMatch}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[#9299AD] border-b border-white/8">
                  <tr>
                    <th className="py-3 px-4 font-medium w-14">{u.common.rank}</th>
                    <th className="py-3 px-4 font-medium">{u.leaderboard.playerCol}</th>
                    <th className="py-3 px-4 font-medium hidden sm:table-cell">
                      {u.settings.profile.country}
                    </th>
                    <th className="py-3 px-4 font-medium text-right">{u.leaderboard.ratingCol}</th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">
                      {u.leaderboard.gamesCol}
                    </th>
                    <th className="py-3 px-4 font-medium text-right hidden md:table-cell">
                      {u.common.winRate}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {rows.map((p, idx) => {
                    const winPct = p.totalGames > 0 ? Math.round((p.wins / p.totalGames) * 100) : 0;
                    const countryName = p.country
                      ? tCountry(language, p.country)
                      : ex.international;
                    return (
                      <tr key={p.uid} className="hover:bg-white/3 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-[#9299AD] tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4">
                          <Link to={`/profile/${p.uid}`} className="flex items-center gap-3 group">
                            <PlayerAvatar
                              avatar={p.avatar}
                              username={p.username}
                              size="sm"
                              online={onlineSet.has(p.uid)}
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#F4F5FA] group-hover:text-[#7657FF] truncate">
                                {p.username}
                              </p>
                              <p className="text-[11px] font-mono text-[#9299AD]">{p.playerId}</p>
                            </div>
                          </Link>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#9299AD] hidden sm:table-cell">
                          {countryName}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-right text-[#F4F5FA] tabular-nums">
                          {p.ratings?.[category] ?? 1200}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-right text-[#9299AD] tabular-nums hidden md:table-cell">
                          {p.totalGames}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-right text-[#9299AD] tabular-nums hidden md:table-cell">
                          {winPct}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
