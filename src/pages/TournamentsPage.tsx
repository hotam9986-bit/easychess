import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Trophy,
  Plus,
  Users,
  Clock,
  Play,
  Send,
  ArrowLeft,
  CheckCircle2,
  X,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { TIME_CONTROLS } from '../../shared/constants';
import { createTournamentSchema } from '../../shared/validation';
import {
  generateRoundPairings,
  recommendedRounds,
  sortStandings,
} from '../../shared/tournaments';
import type {
  Language,
  TournamentDoc,
  TournamentFormat,
  TournamentPairing,
  TournamentParticipant,
} from '../../shared/types';
import {
  createTournament,
  fetchTournamentDetail,
  fetchTournaments,
  finishTournament,
  joinTournament,
  leaveTournament,
  postTournamentMessage,
  saveTournamentRound,
  updateTournamentPairingResult,
} from '../services/firestoreService';
import { useAuthStore } from '../stores/useAuthStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { fmt, formatLocaleDateTime, tCategory, useUiCopy } from '../i18n/uiCopy';

const TRN_EXTRA: Record<
  Language,
  {
    verifyCreate: string;
    checkDetails: string;
    createFailed: string;
    bannerAlt: string;
    subtitle: string;
    filterFormatAria: string;
    allFormats: string;
    formats: Record<TournamentFormat, string>;
    inProgress: string;
    noFound: string;
    noFoundDesc: string;
    descOptional: string;
    formatLabel: string;
    startTime: string;
    privateCheck: string;
    verifyJoin: string;
    registered: string;
    joinFailed: string;
    leaveFailed: string;
    minTwo: string;
    roundGenerated: string;
    startRoundFailed: string;
    updateResultFailed: string;
    finishedToast: string;
    finishFailed: string;
    sendMsgFailed: string;
    notFound: string;
    backToAll: string;
    allTournaments: string;
    regOpen: string;
    roundOf: string;
    hostedBy: string;
    champion: string;
    withdraw: string;
    startRound1: string;
    nextRound: string;
    finishBtn: string;
    noParticipants: string;
    pairings: string;
    pairingsEmpty: string;
    roundShort: string;
    bye: string;
    lobbyChat: string;
    sendMsgAria: string;
    verifyChat: string;
    tbCol: string;
  }
> = {
  en: {
    verifyCreate: 'Sign in with a verified email to create a tournament.',
    checkDetails: 'Check tournament details.',
    createFailed: 'Could not create tournament. Try again.',
    bannerAlt: 'EASYCHESS tournament hall',
    subtitle: 'Compete in Arena, Swiss, and Knockout events with automated round pairings and live standings.',
    filterFormatAria: 'Filter by format',
    allFormats: 'All formats',
    formats: { swiss: 'Swiss', arena: 'Arena', knockout: 'Knockout' },
    inProgress: 'In progress',
    noFound: 'No tournaments found',
    noFoundDesc: 'There are no public tournaments matching your filters right now. Create one to host a bracket.',
    descOptional: 'Description (optional)',
    formatLabel: 'Format',
    startTime: 'Start time',
    privateCheck: 'Private tournament (only accessible via direct link)',
    verifyJoin: 'Sign in with a verified email to join',
    registered: 'Registered for tournament',
    joinFailed: 'Could not join tournament',
    leaveFailed: 'Could not leave tournament',
    minTwo: 'At least 2 players are required',
    roundGenerated: 'Round {n} pairings generated',
    startRoundFailed: 'Could not start round',
    updateResultFailed: 'Could not update result',
    finishedToast: 'Tournament finished',
    finishFailed: 'Could not finish tournament',
    sendMsgFailed: 'Could not send message',
    notFound: 'Tournament not found',
    backToAll: 'Back to tournaments',
    allTournaments: 'All tournaments',
    regOpen: 'Registration open',
    roundOf: 'Round {cur} of {total}',
    hostedBy: 'Hosted by {name}',
    champion: 'Champion: {name}',
    withdraw: 'Withdraw',
    startRound1: 'Start & Pair Round 1',
    nextRound: 'Next Round',
    finishBtn: 'Finish',
    noParticipants: 'No participants yet.',
    pairings: 'Pairings',
    pairingsEmpty: 'Pairings will appear once the organizer starts Round 1.',
    roundShort: 'R{n}',
    bye: 'BYE (+1)',
    lobbyChat: 'Tournament Lobby Chat',
    sendMsgAria: 'Send message',
    verifyChat: 'Sign in with a verified email to chat.',
    tbCol: 'TB',
  },
  uz: {
    verifyCreate: "Turnir yaratish uchun tasdiqlangan elektron pochta bilan tizimga kiring.",
    checkDetails: "Turnir ma'lumotlarini tekshiring.",
    createFailed: "Turnirni yaratib bo'lmadi. Qayta urinib ko'ring.",
    bannerAlt: 'EASYCHESS turnir zali',
    subtitle: "Arena, Shveytsarcha va Olimpiya turnirlarida avtomatik qur'a va jonli jadval bilan ishtirok eting.",
    filterFormatAria: "Format bo'yicha filtrlash",
    allFormats: 'Barcha formatlar',
    formats: { swiss: 'Shveytsarcha', arena: 'Arena', knockout: 'Olimpiya' },
    inProgress: 'Davom etmoqda',
    noFound: 'Turnirlar topilmadi',
    noFoundDesc: "Hozircha filtrlarga mos ochiq turnirlar yo'q. Yangi turnir yarating.",
    descOptional: 'Tavsif (ixtiyoriy)',
    formatLabel: 'Format',
    startTime: 'Boshlanish vaqti',
    privateCheck: "Yopiq turnir (faqat to'g'ridan-to'g'ri havola orqali)",
    verifyJoin: "Qo'shilish uchun tasdiqlangan elektron pochta bilan kiring",
    registered: "Turnirga ro'yxatdan o'tdingiz",
    joinFailed: "Turnirga qo'shilib bo'lmadi",
    leaveFailed: "Turnirdan chiqib bo'lmadi",
    minTwo: "Kamida 2 ta o'yinchi kerak",
    roundGenerated: "{n}-tur juftliklari tuzildi",
    startRoundFailed: "Turni boshlab bo'lmadi",
    updateResultFailed: "Natijani yangilab bo'lmadi",
    finishedToast: 'Turnir yakunlandi',
    finishFailed: "Turnirni yakunlab bo'lmadi",
    sendMsgFailed: "Xabarni yuborib bo'lmadi",
    notFound: 'Turnir topilmadi',
    backToAll: 'Turnirlarga qaytish',
    allTournaments: 'Barcha turnirlar',
    regOpen: "Ro'yxatdan o'tish ochiq",
    roundOf: '{cur} / {total}-tur',
    hostedBy: 'Tashkilotchi: {name}',
    champion: 'Chempion: {name}',
    withdraw: 'Chiqish',
    startRound1: '1-turni boshlash',
    nextRound: 'Keyingi tur',
    finishBtn: 'Yakunlash',
    noParticipants: "Hozircha ishtirokchilar yo'q.",
    pairings: 'Juftliklar',
    pairingsEmpty: "Tashkilotchi 1-turni boshlagach, juftliklar shu yerda ko'rinadi.",
    roundShort: 'T{n}',
    bye: 'BAY (+1)',
    lobbyChat: 'Turnir chati',
    sendMsgAria: 'Xabar yuborish',
    verifyChat: 'Chatda yozish uchun tasdiqlangan pochta bilan kiring.',
    tbCol: 'KX',
  },
  ru: {
    verifyCreate: 'Войдите с подтверждённым email, чтобы создать турнир.',
    checkDetails: 'Проверьте данные турнира.',
    createFailed: 'Не удалось создать турнир. Попробуйте снова.',
    bannerAlt: 'Турнирный зал EASYCHESS',
    subtitle: 'Участвуйте в турнирах по арене, швейцарской и олимпийской системам с автожеребьёвкой.',
    filterFormatAria: 'Фильтр по формату',
    allFormats: 'Все форматы',
    formats: { swiss: 'Швейцарская', arena: 'Арена', knockout: 'На выбывание' },
    inProgress: 'Идёт сейчас',
    noFound: 'Турниры не найдены',
    noFoundDesc: 'Нет публичных турниров по выбранным фильтрам. Создайте свой турнир.',
    descOptional: 'Описание (необязательно)',
    formatLabel: 'Формат',
    startTime: 'Время начала',
    privateCheck: 'Приватный турнир (доступ только по прямой ссылке)',
    verifyJoin: 'Войдите с подтверждённым email для участия',
    registered: 'Вы зарегистрированы в турнире',
    joinFailed: 'Не удалось присоединиться к турниру',
    leaveFailed: 'Не удалось покинуть турнир',
    minTwo: 'Требуется минимум 2 игрока',
    roundGenerated: 'Жеребьёвка {n}-го тура готова',
    startRoundFailed: 'Не удалось начать тур',
    updateResultFailed: 'Не удалось обновить результат',
    finishedToast: 'Турнир завершён',
    finishFailed: 'Не удалось завершить турнир',
    sendMsgFailed: 'Не удалось отправить сообщение',
    notFound: 'Турнир не найден',
    backToAll: 'Назад к турнирам',
    allTournaments: 'Все турниры',
    regOpen: 'Регистрация открыта',
    roundOf: 'Тур {cur} из {total}',
    hostedBy: 'Организатор: {name}',
    champion: 'Чемпион: {name}',
    withdraw: 'Сняться',
    startRound1: 'Начать и распределить 1-й тур',
    nextRound: 'Следующий тур',
    finishBtn: 'Завершить',
    noParticipants: 'Участников пока нет.',
    pairings: 'Пары',
    pairingsEmpty: 'Пары появятся, когда организатор запустит 1-й тур.',
    roundShort: 'Т{n}',
    bye: 'БАЙ (+1)',
    lobbyChat: 'Чат турнира',
    sendMsgAria: 'Отправить сообщение',
    verifyChat: 'Войдите с подтверждённым email, чтобы писать в чат.',
    tbCol: 'ТБ',
  },
};

function formatDateLabel(raw: string, lang: Language): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return formatLocaleDateTime(lang, d);
}

export function TournamentsPage() {
  const navigate = useNavigate();
  const { user, profile } = useAuthStore();
  const language = useSettingsStore((s) => s.language);
  const u = useUiCopy();
  const ex = TRN_EXTRA[language] ?? TRN_EXTRA.en;
  const pushToast = useToastStore((s) => s.push);

  const [tournaments, setTournaments] = useState<TournamentDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [formatFilter, setFormatFilter] = useState<'all' | TournamentFormat>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'active' | 'finished'>('all');
  const [createOpen, setCreateOpen] = useState(false);

  // Create form
  const defaultStart = useMemo(() => {
    const d = new Date(Date.now() + 3600_000);
    return d.toISOString().slice(0, 16);
  }, []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<TournamentFormat>('swiss');
  const [timeControl, setTimeControl] = useState('5+0');
  const [maxParticipants, setMaxParticipants] = useState(16);
  const [startsAt, setStartsAt] = useState(defaultStart);
  const [isPrivate, setIsPrivate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await fetchTournaments();
    setTournaments(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return tournaments.filter((t) => {
      if (formatFilter !== 'all' && t.format !== formatFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      return true;
    });
  }, [formatFilter, statusFilter, tournaments]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.emailVerified || !profile) {
      setFormError(ex.verifyCreate);
      return;
    }
    const parsed = createTournamentSchema.safeParse({
      name,
      description,
      format,
      timeControl,
      maxParticipants: Number(maxParticipants),
      isPrivate,
      startsAt,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? ex.checkDetails);
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const created = await createTournament(profile, parsed.data);
      pushToast({ title: u.tournaments.createdToast, tone: 'success' });
      setCreateOpen(false);
      navigate(`/tournaments/${created.id}`);
    } catch {
      setFormError(ex.createFailed);
    } finally {
      setCreating(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Banner */}
        <section className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[180px] flex items-end">
          <img
            src="/src/assets/images/tournament_hall_1797441586092.jpg"
            alt={ex.bannerAlt}
            className="absolute inset-0 w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B12] via-[#090B12]/70 to-transparent" />
          <div className="relative z-10 w-full p-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">
                {u.tournaments.title}
              </h1>
              <p className="text-sm text-[#C2C9DC] mt-1 max-w-xl">{ex.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  navigate('/login');
                  return;
                }
                setCreateOpen(true);
              }}
              className="px-4 py-2.5 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {u.tournaments.createBtn}
            </button>
          </div>
        </section>

        {/* Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-[#111522] p-1 rounded-xl border border-white/8">
            {(['all', 'open', 'active', 'finished'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  statusFilter === st ? 'bg-[#7657FF] text-white' : 'text-[#9299AD] hover:text-[#F4F5FA]'
                }`}
              >
                {st === 'all'
                  ? u.common.all
                  : st === 'open'
                  ? u.common.open
                  : st === 'active'
                  ? u.common.active
                  : u.common.finished}
              </button>
            ))}
          </div>

          <select
            aria-label={ex.filterFormatAria}
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value as 'all' | TournamentFormat)}
            className="bg-[#171C2B] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
          >
            <option value="all">{ex.allFormats}</option>
            <option value="swiss">{ex.formats.swiss}</option>
            <option value="arena">{ex.formats.arena}</option>
            <option value="knockout">{ex.formats.knockout}</option>
          </select>
        </div>

        {/* List */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-40 rounded-2xl bg-[#171C2B] border border-white/8 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-12 text-center space-y-3">
            <Trophy className="w-8 h-8 text-[#9299AD] mx-auto" />
            <p className="text-sm font-semibold text-[#F4F5FA]">{ex.noFound}</p>
            <p className="text-xs text-[#9299AD] max-w-sm mx-auto">{ex.noFoundDesc}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((t) => (
              <Link
                key={t.id}
                to={`/tournaments/${t.id}`}
                className="bg-[#171C2B] border border-white/8 hover:border-[#7657FF]/60 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono uppercase text-[#28C5FF]">
                      {ex.formats[t.format] ?? t.format}
                    </span>
                    <span
                      className={
                        t.status === 'open'
                          ? 'text-[#27D980] font-semibold'
                          : t.status === 'active'
                          ? 'text-[#FFB547] font-semibold'
                          : 'text-[#9299AD]'
                      }
                    >
                      {t.status === 'open'
                        ? u.common.open
                        : t.status === 'active'
                        ? ex.inProgress
                        : u.common.finished}
                    </span>
                  </div>
                  <h2 className="text-base font-bold text-[#F4F5FA] truncate">{t.name}</h2>
                  {t.description && (
                    <p className="text-xs text-[#9299AD] line-clamp-2">{t.description}</p>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs text-[#9299AD] pt-3 border-t border-white/8">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    {t.timeControl} · {formatDateLabel(t.startsAt, language)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#F4F5FA]">
                    <Users className="w-3.5 h-3.5 text-[#9299AD]" />
                    {t.participantCount}/{t.maxParticipants}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Create Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={u.tournaments.createModalTitle}
        >
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="bg-[#171C2B] border border-white/12 rounded-2xl p-6 max-w-lg w-full space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F4F5FA]">{u.tournaments.createModalTitle}</h2>
              <button
                type="button"
                aria-label={u.common.close}
                onClick={() => setCreateOpen(false)}
                className="text-[#9299AD] hover:text-[#F4F5FA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#9299AD]">{u.tournaments.nameLabel}</span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={u.tournaments.namePlaceholder}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#9299AD]">{ex.descOptional}</span>
              <textarea
                rows={2}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#9299AD]">{ex.formatLabel}</span>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as TournamentFormat)}
                  className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
                >
                  <option value="swiss">{ex.formats.swiss}</option>
                  <option value="arena">{ex.formats.arena}</option>
                  <option value="knockout">{ex.formats.knockout}</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#9299AD]">{u.common.timeControl}</span>
                <select
                  value={timeControl}
                  onChange={(e) => setTimeControl(e.target.value)}
                  className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
                >
                  {TIME_CONTROLS.map((tc) => (
                    <option key={tc.id} value={tc.id}>
                      {tc.label} ({tCategory(language, tc.category)})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#9299AD]">{u.tournaments.maxPlayersLabel}</span>
                <input
                  type="number"
                  min={2}
                  max={128}
                  value={maxParticipants}
                  onChange={(e) => setMaxParticipants(Number(e.target.value))}
                  className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs text-[#9299AD]">{ex.startTime}</span>
                <input
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-sm text-[#F4F5FA]"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#E2E6F3]">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="accent-[#7657FF]"
              />
              {ex.privateCheck}
            </label>

            {formError && <p className="text-xs text-[#FF8A9B]">{formError}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-[#9299AD] hover:text-[#F4F5FA]"
              >
                {u.common.cancel}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="px-5 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white disabled:opacity-50"
              >
                {creating ? u.rooms.creating : u.common.create}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppLayout>
  );
}

interface RoundRecord {
  id: string;
  roundNumber: number;
  pairings: TournamentPairing[];
}

interface TournamentMsg {
  id: string;
  uid: string;
  username: string;
  text: string;
  createdAt: number;
}

function recomputeStandings(
  participants: TournamentParticipant[],
  rounds: RoundRecord[]
): TournamentParticipant[] {
  const map = new Map<string, TournamentParticipant>();
  for (const p of participants) {
    map.set(p.uid, { ...p, score: 0, wins: 0, draws: 0, losses: 0, buchholz: 0 });
  }
  const opponents = new Map<string, string[]>();
  for (const r of rounds) {
    for (const pair of r.pairings) {
      const w = map.get(pair.whiteUid);
      const b = pair.blackUid ? map.get(pair.blackUid) : undefined;
      if (pair.result === 'bye' && w) {
        w.score += 1;
        w.wins += 1;
      } else if (pair.result === '1-0' && w && b) {
        w.score += 1;
        w.wins += 1;
        b.losses += 1;
      } else if (pair.result === '0-1' && w && b) {
        b.score += 1;
        b.wins += 1;
        w.losses += 1;
      } else if (pair.result === '1/2-1/2' && w && b) {
        w.score += 0.5;
        b.score += 0.5;
        w.draws += 1;
        b.draws += 1;
      }
      if (w && b && pair.result !== 'pending') {
        opponents.set(w.uid, [...(opponents.get(w.uid) ?? []), b.uid]);
        opponents.set(b.uid, [...(opponents.get(b.uid) ?? []), w.uid]);
      }
    }
  }
  for (const p of map.values()) {
    const opps = opponents.get(p.uid) ?? [];
    p.buchholz = opps.reduce((acc, id) => acc + (map.get(id)?.score ?? 0), 0);
  }
  return Array.from(map.values());
}

export function TournamentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, profile } = useAuthStore();
  const language = useSettingsStore((s) => s.language);
  const u = useUiCopy();
  const ex = TRN_EXTRA[language] ?? TRN_EXTRA.en;
  const pushToast = useToastStore((s) => s.push);

  const [tournament, setTournament] = useState<TournamentDoc | null>(null);
  const [participants, setParticipants] = useState<TournamentParticipant[]>([]);
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [messages, setMessages] = useState<TournamentMsg[]>([]);
  const [activeRound, setActiveRound] = useState<number>(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [chatText, setChatText] = useState('');

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    const data = await fetchTournamentDetail(id);
    if (data) {
      setTournament(data.tournament);
      setParticipants(data.participants);
      setRounds(data.rounds);
      setMessages(data.messages);
      if (data.rounds.length > 0) {
        setActiveRound(data.rounds[data.rounds.length - 1].roundNumber);
      }
    } else {
      setTournament(null);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const standings = useMemo(() => sortStandings(participants), [participants]);
  const isOwner = Boolean(tournament && user && tournament.ownerUid === user.uid);
  const isJoined = Boolean(user && participants.some((p) => p.uid === user.uid));

  const handleJoin = async () => {
    if (!tournament || !profile || !user?.emailVerified) {
      pushToast({ title: ex.verifyJoin, tone: 'warning' });
      return;
    }
    setBusy(true);
    try {
      await joinTournament(tournament, profile);
      pushToast({ title: ex.registered, tone: 'success' });
      await load();
    } catch {
      pushToast({ title: ex.joinFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!tournament || !user) return;
    setBusy(true);
    try {
      await leaveTournament(tournament, user.uid);
      pushToast({ title: u.tournaments.leftToast, tone: 'info' });
      await load();
    } catch {
      pushToast({ title: ex.leaveFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateNextRound = async () => {
    if (!tournament) return;
    if (participants.length < 2) {
      pushToast({ title: ex.minTwo, tone: 'warning' });
      return;
    }
    setBusy(true);
    try {
      const nextRound = tournament.currentRound + 1;
      const total = recommendedRounds(tournament.format, participants.length);
      const prevPairs = new Set<string>();
      for (const r of rounds) {
        for (const p of r.pairings) {
          if (p.blackUid) {
            const key =
              p.whiteUid < p.blackUid ? `${p.whiteUid}:${p.blackUid}` : `${p.blackUid}:${p.whiteUid}`;
            prevPairs.add(key);
          }
        }
      }
      const pairings = generateRoundPairings(tournament.format, participants, prevPairs, nextRound);
      await saveTournamentRound(tournament.id, nextRound, total, pairings, 'active');

      // Apply automatic bye points if present
      if (pairings.some((p) => p.result === 'bye')) {
        const nextRounds = [...rounds, { id: `r${nextRound}`, roundNumber: nextRound, pairings }];
        const recomputed = recomputeStandings(participants, nextRounds);
        await updateTournamentPairingResult(tournament.id, nextRound, pairings, recomputed);
      }

      pushToast({ title: fmt(ex.roundGenerated, { n: nextRound }), tone: 'success' });
      await load();
    } catch {
      pushToast({ title: ex.startRoundFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordResult = async (
    roundNum: number,
    board: number,
    result: '1-0' | '0-1' | '1/2-1/2'
  ) => {
    if (!tournament) return;
    const round = rounds.find((r) => r.roundNumber === roundNum);
    if (!round) return;
    const updatedPairings = round.pairings.map((p) =>
      p.board === board ? { ...p, result } : p
    );
    const updatedRounds = rounds.map((r) =>
      r.roundNumber === roundNum ? { ...r, pairings: updatedPairings } : r
    );
    const recomputed = recomputeStandings(participants, updatedRounds);
    setBusy(true);
    try {
      await updateTournamentPairingResult(tournament.id, roundNum, updatedPairings, recomputed);
      setRounds(updatedRounds);
      setParticipants(recomputed);
    } catch {
      pushToast({ title: ex.updateResultFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleFinish = async () => {
    if (!tournament) return;
    const winner = standings[0]?.username ?? '';
    setBusy(true);
    try {
      await finishTournament(tournament.id, winner);
      pushToast({ title: ex.finishedToast, tone: 'success' });
      await load();
    } catch {
      pushToast({ title: ex.finishFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handlePostChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournament || !profile || !chatText.trim()) return;
    try {
      await postTournamentMessage(tournament.id, profile, chatText);
      setChatText('');
      await load();
    } catch {
      pushToast({ title: ex.sendMsgFailed, tone: 'error' });
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="h-64 rounded-2xl bg-[#171C2B] animate-pulse" />
      </AppLayout>
    );
  }

  if (!tournament) {
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-[#F4F5FA]">{ex.notFound}</h1>
          <Link to="/tournaments" className="text-sm text-[#28C5FF] hover:underline">
            {ex.backToAll}
          </Link>
        </div>
      </AppLayout>
    );
  }

  const currentRoundObj = rounds.find((r) => r.roundNumber === activeRound);

  return (
    <AppLayout>
      <div className="space-y-6">
        <Link
          to="/tournaments"
          className="inline-flex items-center gap-1.5 text-xs text-[#9299AD] hover:text-[#F4F5FA]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {ex.allTournaments}
        </Link>

        {/* Header */}
        <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="text-xs text-[#9299AD] flex flex-wrap items-center gap-2">
              <span className="font-mono uppercase text-[#28C5FF]">
                {ex.formats[tournament.format] ?? tournament.format}
              </span>{' '}
              ·<span className="font-mono">{tournament.timeControl}</span> ·
              <span>
                {tournament.status === 'open'
                  ? ex.regOpen
                  : tournament.status === 'active'
                  ? fmt(ex.roundOf, {
                      cur: tournament.currentRound,
                      total: tournament.totalRounds,
                    })
                  : u.common.finished}
              </span>{' '}
              · {fmt(ex.hostedBy, { name: tournament.ownerUsername })}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{tournament.name}</h1>
            {tournament.description && (
              <p className="text-sm text-[#9299AD] max-w-2xl">{tournament.description}</p>
            )}
            {tournament.winnerUsername && (
              <p className="text-sm font-semibold text-[#27D980] inline-flex items-center gap-1.5 pt-1">
                <Trophy className="w-4 h-4" />
                {fmt(ex.champion, { name: tournament.winnerUsername })}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {tournament.status === 'open' && !isJoined && tournament.participantCount < tournament.maxParticipants && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoin()}
                className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white disabled:opacity-50"
              >
                {u.tournaments.joinBtn}
              </button>
            )}
            {tournament.status === 'open' && isJoined && !isOwner && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLeave()}
                className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA]"
              >
                {ex.withdraw}
              </button>
            )}
            {isOwner && tournament.status !== 'finished' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGenerateNextRound()}
                  className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5" />
                  {tournament.currentRound === 0 ? ex.startRound1 : ex.nextRound}
                </button>
                {tournament.currentRound > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFinish()}
                    className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#27D980] inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {ex.finishBtn}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
          <div className="space-y-6">
            {/* Standings */}
            <section className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-white/8 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{u.tournaments.standings}</h2>
                <span className="text-xs text-[#9299AD] font-mono tabular-nums">
                  {fmt(u.tournaments.maxPlayers, {
                    n: participants.length,
                    max: tournament.maxParticipants,
                  })}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[#9299AD] border-b border-white/6">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">#</th>
                      <th className="py-2.5 px-4 font-medium">{u.common.player}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{u.common.rating}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{u.common.wdl}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{ex.tbCol}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{u.common.score}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {standings.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[#9299AD]">
                          {ex.noParticipants}
                        </td>
                      </tr>
                    ) : (
                      standings.map((p, idx) => (
                        <tr key={p.uid} className="hover:bg-white/3">
                          <td className="py-2.5 px-4 font-mono text-[#9299AD] tabular-nums">{idx + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-[#F4F5FA]">
                            <Link to={`/profile/${p.uid}`} className="hover:text-[#7657FF]">
                              {p.username}
                            </Link>
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-[#9299AD] tabular-nums">
                            {p.rating}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-[#9299AD] tabular-nums">
                            {p.wins}/{p.draws}/{p.losses}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right text-[#9299AD] tabular-nums">
                            {p.buchholz}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-right font-bold text-[#F4F5FA] tabular-nums">
                            {p.score}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Pairings */}
            <section className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{ex.pairings}</h2>
                {rounds.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {rounds.map((r) => (
                      <button
                        key={r.roundNumber}
                        type="button"
                        onClick={() => setActiveRound(r.roundNumber)}
                        className={`px-2.5 py-1 rounded text-xs font-mono font-semibold ${
                          activeRound === r.roundNumber
                            ? 'bg-[#7657FF] text-white'
                            : 'bg-[#111522] text-[#9299AD] hover:text-[#F4F5FA]'
                        }`}
                      >
                        {fmt(ex.roundShort, { n: r.roundNumber })}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {!currentRoundObj ? (
                <p className="text-xs text-[#9299AD] py-6 text-center">{ex.pairingsEmpty}</p>
              ) : (
                <div className="divide-y divide-white/6">
                  {currentRoundObj.pairings.map((pair) => (
                    <div
                      key={pair.board}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-[#9299AD] w-6">#{pair.board}</span>
                        <span className="font-semibold text-[#F4F5FA]">{pair.whiteUsername}</span>
                        <span className="text-[#9299AD]">{u.common.vs}</span>
                        <span className="font-semibold text-[#F4F5FA]">{pair.blackUsername}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isOwner && pair.blackUid && tournament.status !== 'finished' ? (
                          (['1-0', '1/2-1/2', '0-1'] as const).map((res) => (
                            <button
                              key={res}
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void handleRecordResult(currentRoundObj.roundNumber, pair.board, res)
                              }
                              className={`px-2 py-1 rounded font-mono text-[11px] border ${
                                pair.result === res
                                  ? 'bg-[#7657FF] border-[#7657FF] text-white font-semibold'
                                  : 'bg-[#111522] border-white/10 text-[#9299AD] hover:text-[#F4F5FA]'
                              }`}
                            >
                              {res}
                            </button>
                          ))
                        ) : (
                          <span className="font-mono font-semibold text-[#28C5FF]">
                            {pair.result === 'bye'
                              ? ex.bye
                              : pair.result === 'pending'
                              ? u.common.pending
                              : pair.result}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Tournament Chat */}
          <aside className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden flex flex-col h-[460px]">
            <div className="px-4 py-3 border-b border-white/8 text-xs font-semibold text-[#F4F5FA]">
              {ex.lobbyChat}
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
              {messages.length === 0 ? (
                <p className="text-[#9299AD] text-center py-8">{u.game.noMessages}</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="leading-relaxed">
                    <span className="font-semibold text-[#F4F5FA]">{m.username}: </span>
                    <span className="text-[#E2E6F3] break-words">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            {user?.emailVerified && profile ? (
              <form onSubmit={(e) => void handlePostChat(e)} className="p-3 border-t border-white/8 flex gap-2">
                <input
                  type="text"
                  maxLength={400}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={u.game.chatPlaceholder}
                  className="flex-1 min-w-0 bg-[#111522] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F4F5FA]"
                />
                <button
                  type="submit"
                  aria-label={ex.sendMsgAria}
                  className="px-3 py-1.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-white"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="p-3 border-t border-white/8 text-[11px] text-[#9299AD] text-center">
                {ex.verifyChat}
              </div>
            )}
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
