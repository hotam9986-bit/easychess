import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Search, Lock, Eye } from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';
import type { Language, TimeCategory } from '../../shared/types';

const ROOMS_EXTRA: Record<
  Language,
  {
    subtitle: string;
    searchAria: string;
    searchPlaceholder: string;
    categoryAria: string;
    allSpeeds: string;
    statusAria: string;
    allStatuses: string;
    codeAria: string;
    openSeatOnly: string;
    minHostRating: string;
    any: string;
    noMatchTitle: string;
    noMatchDesc: string;
    playersCount: string;
    spectatorsCount: string;
  }
> = {
  en: {
    subtitle: 'Join an open public table, enter a private invite code, or host your own match.',
    searchAria: 'Search rooms',
    searchPlaceholder: 'Search by room name or host...',
    categoryAria: 'Time control category',
    allSpeeds: 'All speeds',
    statusAria: 'Room status',
    allStatuses: 'All statuses',
    codeAria: 'Private room code',
    openSeatOnly: 'Open seat only',
    minHostRating: 'Min host rating:',
    any: 'Any',
    noMatchTitle: 'No matching public rooms',
    noMatchDesc: 'Adjust your filters or create a new room for friends and challengers.',
    playersCount: '{n}/2 players',
    spectatorsCount: '{n} spectators',
  },
  uz: {
    subtitle: "Ochiq stolga qo'shiling, yopiq taklif kodini kiriting yoki o'z xonangizni yarating.",
    searchAria: 'Xonalarni qidirish',
    searchPlaceholder: "Xona nomi yoki mezbon bo'yicha qidiring...",
    categoryAria: 'Vaqt nazorati toifasi',
    allSpeeds: 'Barcha tezliklar',
    statusAria: 'Xona holati',
    allStatuses: 'Barcha holatlar',
    codeAria: 'Yopiq xona kodi',
    openSeatOnly: "Faqat bo'sh o'rinli",
    minHostRating: 'Min. mezbon reytingi:',
    any: 'Istalgan',
    noMatchTitle: 'Mos ochiq xonalar topilmadi',
    noMatchDesc: "Filtrlarni o'zgartiring yoki do'stlaringiz uchun yangi xona yarating.",
    playersCount: "{n}/2 o'yinchi",
    spectatorsCount: '{n} tomoshabin',
  },
  ru: {
    subtitle: 'Присоединяйтесь к открытому столу, введите код приглашения или создайте свою комнату.',
    searchAria: 'Поиск комнат',
    searchPlaceholder: 'Поиск по названию комнаты или хосту...',
    categoryAria: 'Категория контроля времени',
    allSpeeds: 'Все скорости',
    statusAria: 'Статус комнаты',
    allStatuses: 'Все статусы',
    codeAria: 'Код приватной комнаты',
    openSeatOnly: 'Только со свободным местом',
    minHostRating: 'Мин. рейтинг хоста:',
    any: 'Любой',
    noMatchTitle: 'Подходящие открытые комнаты не найдены',
    noMatchDesc: 'Измените фильтры или создайте новую комнату для друзей и соперников.',
    playersCount: '{n}/2 игрока',
    spectatorsCount: '{n} зрителей',
  },
};

export function RoomsPage() {
  const t = useT();
  const u = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const ex = ROOMS_EXTRA[language] ?? ROOMS_EXTRA.en;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { publicRooms, setPublicRooms } = useRealtimeStore();

  const [createOpen, setCreateOpen] = useState(searchParams.get('create') === '1');
  const [joinCode, setJoinCode] = useState('');
  const [queryText, setQueryText] = useState('');
  const [category, setCategory] = useState<'all' | TimeCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'waiting' | 'playing'>('all');
  const [minRating, setMinRating] = useState(0);
  const [onlyOpenSeats, setOnlyOpenSeats] = useState(false);

  useEffect(() => {
    void fetch('/api/rooms')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.rooms && setPublicRooms(d.rooms))
      .catch(() => undefined);
  }, [setPublicRooms]);

  useEffect(() => {
    if (searchParams.get('create') === '1') {
      if (user) setCreateOpen(true);
      searchParams.delete('create');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, user]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return publicRooms.filter((r) => {
      if (q && !r.name.toLowerCase().includes(q) && !r.hostUsername.toLowerCase().includes(q)) {
        return false;
      }
      if (category !== 'all' && r.timeControl.category !== category) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (minRating > 0 && r.hostRating < minRating) return false;
      if (onlyOpenSeats && r.playerCount >= 2) return false;
      return true;
    });
  }, [publicRooms, queryText, category, statusFilter, minRating, onlyOpenSeats]);

  const handleJoinCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    if (!user) {
      navigate('/login');
      return;
    }
    navigate(`/room/${cleaned}`);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold text-[#F4F5FA]">{t.nav.rooms}</h1>
            <p className="text-sm text-[#9299AD] mt-1">{ex.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => (user ? setCreateOpen(true) : navigate('/login'))}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white whitespace-nowrap self-start"
          >
            <Plus className="w-4 h-4" />
            {t.lobby.createRoom}
          </button>
        </div>

        {/* Join by code + filters */}
        <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5 space-y-4">
          <div className="grid lg:grid-cols-12 gap-3">
            <div className="lg:col-span-5 relative">
              <Search className="w-4 h-4 text-[#9299AD] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label={ex.searchAria}
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={ex.searchPlaceholder}
                className="w-full pl-10 pr-3.5 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA]"
              />
            </div>
            <div className="lg:col-span-2">
              <select
                aria-label={ex.categoryAria}
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | TimeCategory)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA]"
              >
                <option value="all">{ex.allSpeeds}</option>
                <option value="bullet">{tCategory(language, 'bullet')}</option>
                <option value="blitz">{tCategory(language, 'blitz')}</option>
                <option value="rapid">{tCategory(language, 'rapid')}</option>
                <option value="classical">{tCategory(language, 'classical')}</option>
              </select>
            </div>
            <div className="lg:col-span-2">
              <select
                aria-label={ex.statusAria}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'waiting' | 'playing')}
                className="w-full px-3 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm text-[#F4F5FA]"
              >
                <option value="all">{ex.allStatuses}</option>
                <option value="waiting">{u.common.waiting}</option>
                <option value="playing">{u.common.playing}</option>
              </select>
            </div>
            <form onSubmit={handleJoinCode} className="lg:col-span-3 flex gap-2">
              <input
                type="text"
                aria-label={ex.codeAria}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="EASY-7K9P2"
                className="min-w-0 flex-1 px-3 py-2.5 rounded-lg bg-[#111522] border border-white/10 text-sm font-mono uppercase"
              />
              <button
                type="submit"
                className="px-4 py-2.5 rounded-lg bg-[#111522] border border-white/15 hover:border-[#7657FF] text-xs font-semibold text-[#F4F5FA] whitespace-nowrap"
              >
                {t.common.join}
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#9299AD]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={onlyOpenSeats}
                onChange={(e) => setOnlyOpenSeats(e.target.checked)}
                className="accent-[#7657FF]"
              />
              {ex.openSeatOnly}
            </label>
            <label className="inline-flex items-center gap-2">
              {ex.minHostRating}
              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="bg-[#111522] border border-white/10 rounded px-2 py-1 text-xs text-[#F4F5FA] font-mono"
              >
                <option value={0}>{ex.any}</option>
                <option value={1000}>1000+</option>
                <option value={1400}>1400+</option>
                <option value={1800}>1800+</option>
                <option value={2100}>2100+</option>
              </select>
            </label>
          </div>
        </div>

        {/* Rooms list */}
        {filtered.length === 0 ? (
          <div className="bg-[#171C2B] border border-white/8 rounded-xl p-12 text-center space-y-3">
            <p className="text-sm font-semibold text-[#F4F5FA]">{ex.noMatchTitle}</p>
            <p className="text-xs text-[#9299AD]">{ex.noMatchDesc}</p>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filtered.map((room) => (
              <div
                key={room.code}
                className="bg-[#171C2B] border border-white/8 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-bold text-[#F4F5FA] truncate flex items-center gap-1.5">
                      {room.hasPassword && <Lock className="w-3.5 h-3.5 text-[#FFB547] shrink-0" />}
                      {room.name}
                    </h2>
                    <span className="text-sm font-mono font-bold text-[#28C5FF] tabular-nums shrink-0">
                      {room.timeControl.label}
                    </span>
                  </div>
                  <p className="text-xs text-[#9299AD] mt-2 tabular-nums">
                    {u.rooms.host}: {room.hostUsername} ({room.hostRating})
                  </p>
                  <p className="text-xs text-[#9299AD] mt-1 tabular-nums">
                    {fmt(ex.playersCount, { n: room.playerCount })} ·{' '}
                    {fmt(ex.spectatorsCount, { n: room.spectatorCount })} ·{' '}
                    {room.status === 'playing'
                      ? u.common.playing
                      : room.status === 'waiting'
                      ? u.common.waiting
                      : u.common.finished}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/8">
                  <span className="text-xs font-mono text-[#9299AD]">
                    {tCategory(language, room.timeControl.category)}
                  </span>
                  {room.status === 'playing' && room.gameId ? (
                    <Link
                      to={`/game/${room.gameId}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111522] border border-white/12 text-xs font-semibold text-[#28C5FF]"
                    >
                      <Eye className="w-3.5 h-3.5" /> {t.common.spectate}
                    </Link>
                  ) : (
                    <Link
                      to={`/room/${room.code}`}
                      className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white"
                    >
                      {t.common.join}
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <CreateRoomModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </AppLayout>
  );
}
