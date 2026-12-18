import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Activity,
  Award,
  BarChart3,
  Download,
  ExternalLink,
  Gamepad2,
  Mail,
  Microscope,
  RefreshCw,
  Search,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ActivityChart } from '../components/ActivityChart';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  buildDailyActivitySeries,
  computeColorSplitStats,
  formatUsersCsv,
} from '../../shared/adminAnalytics';
import { ACHIEVEMENTS, ADMIN_EMAIL } from '../../shared/constants';
import type {
  Language,
  LiveGameState,
  RecordedGame,
  RoomSummary,
} from '../../shared/types';
import {
  adminCreateAnnouncement,
  adminFetchDashboard,
  adminFetchMoreUsers,
  adminFetchUserDetails,
  adminSetUserStatus,
  adminToggleAnnouncement,
  adminUpdateReportStatus,
  type AdminUserDetails,
  type AdminUserRow,
} from '../services/firestoreService';
import { useAuthStore } from '../stores/useAuthStore';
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
  tReportStatus,
  useUiCopy,
} from '../i18n/uiCopy';

const WDL_LETTERS: Record<Language, { w: string; d: string; l: string }> = {
  en: { w: 'W', d: 'D', l: 'L' },
  uz: { w: "G'", d: 'D', l: 'M' },
  ru: { w: 'В', d: 'Н', l: 'П' },
};

type AdminTab = 'overview' | 'users' | 'reports' | 'announcements' | 'logs';
type StatusFilter = 'all' | 'online' | 'active' | 'suspended' | 'banned';
type SortOption =
  | 'newest'
  | 'games'
  | 'blitz'
  | 'rapid'
  | 'bullet'
  | 'peak'
  | 'winrate'
  | 'puzzle';

interface OnlineUserInfo {
  uid: string;
  username: string;
  rating: number;
  inGame: boolean;
  inRoom: boolean;
}

interface OnlineSnapshot {
  onlineCount: number;
  authenticatedOnlineCount: number;
  guestViewerCount: number;
  onlineUsers: OnlineUserInfo[];
  activeGames: number;
  totalRooms: number;
  queueSize: number;
}

const EMPTY_ONLINE: OnlineSnapshot = {
  onlineCount: 0,
  authenticatedOnlineCount: 0,
  guestViewerCount: 0,
  onlineUsers: [],
  activeGames: 0,
  totalRooms: 0,
  queueSize: 0,
};

const EXTRA_COPY: Record<
  Language,
  {
    refresh: string;
    returnLobby: string;
    signInBtn: string;
    restrictedAccount: string;
    verifySent: string;
    verifyFailed: string;
    loadError: string;
    statusUpdated: string;
    statusFailed: string;
    reportUpdated: string;
    reportFailed: string;
    annPublished: string;
    annFailed: string;
    topBlitz: string;
    mostActive: string;
    activeMatches: string;
    openRooms: string;
    noActiveMatches: string;
    noOpenRooms: string;
    noPlayers: string;
    noMatchingUsers: string;
    inspect: string;
    analyze: string;
    player: string;
    ratings: string;
    record: string;
    puzzle: string;
    actions: string;
    active: string;
    suspended: string;
    banned: string;
    activate: string;
    suspend: string;
    ban: string;
    loadMore: string;
    loadingMore: string;
    showingOf: string;
    privateTag: string;
    online: string;
    offline: string;
    inGame: string;
    inRoom: string;
    signedInGuests: string;
    sortNewest: string;
    sortGames: string;
    sortBlitz: string;
    sortRapid: string;
    sortBullet: string;
    sortPeak: string;
    sortWinrate: string;
    sortPuzzle: string;
    totalGamesLabel: string;
    accuracy: string;
    openProfile: string;
    close: string;
    mode: string;
    players: string;
    result: string;
    reason: string;
    moves: string;
    date: string;
    win: string;
    loss: string;
    draw: string;
    noReports: string;
    publishAnn: string;
    existingAnn: string;
    noAnn: string;
    headline: string;
    annPlaceholder: string;
    publish: string;
    enable: string;
    disable: string;
    noLogs: string;
    noAchievements: string;
    gamesShort: string;
    peakShort: string;
    noEmail: string;
  }
> = {
  en: {
    refresh: 'Refresh',
    returnLobby: 'Return to Lobby',
    signInBtn: 'Sign In',
    restrictedAccount: 'Authorized administrator',
    verifySent: 'Verification email sent. Check your inbox.',
    verifyFailed: 'Could not send verification email right now.',
    loadError: 'Could not load admin dashboard',
    statusUpdated: 'User status updated',
    statusFailed: 'Could not update user status',
    reportUpdated: 'Report status updated',
    reportFailed: 'Could not update report',
    annPublished: 'Announcement published',
    annFailed: 'Could not update announcement',
    topBlitz: 'Top Rated (Blitz)',
    mostActive: 'Most Active Players',
    activeMatches: 'Active Matches',
    openRooms: 'Open Public Rooms',
    noActiveMatches: 'No active matches right now.',
    noOpenRooms: 'No open public rooms.',
    noPlayers: 'No registered players yet.',
    noMatchingUsers: 'No users match the current filters.',
    inspect: 'Inspect',
    analyze: 'Analyze',
    player: 'Player',
    ratings: 'Ratings',
    record: 'Record',
    puzzle: 'Puzzle',
    actions: 'Actions',
    active: 'Active',
    suspended: 'Suspended',
    banned: 'Banned',
    activate: 'Activate',
    suspend: 'Suspend',
    ban: 'Ban',
    loadMore: 'Load more users',
    loadingMore: 'Loading...',
    showingOf: 'Showing {shown} of {total}',
    privateTag: 'Private',
    online: 'Online',
    offline: 'Offline',
    inGame: 'In game',
    inRoom: 'In room',
    signedInGuests: '{auth} signed in · {guests} guests',
    sortNewest: 'Sort: Newest',
    sortGames: 'Sort: Most Games',
    sortBlitz: 'Sort: Blitz Rating',
    sortRapid: 'Sort: Rapid Rating',
    sortBullet: 'Sort: Bullet Rating',
    sortPeak: 'Sort: Peak Rating',
    sortWinrate: 'Sort: Win Rate',
    sortPuzzle: 'Sort: Puzzle Rating',
    totalGamesLabel: 'Total Games',
    accuracy: 'accuracy',
    openProfile: 'Open Profile',
    close: 'Close',
    mode: 'Mode',
    players: 'Players',
    result: 'Result',
    reason: 'Reason',
    moves: 'Moves',
    date: 'Date',
    win: 'Win',
    loss: 'Loss',
    draw: 'Draw',
    noReports: 'No player reports submitted.',
    publishAnn: 'Publish Announcement',
    existingAnn: 'Existing Announcements',
    noAnn: 'No announcements yet.',
    headline: 'Headline',
    annPlaceholder: 'Announcement message shown in the lobby...',
    publish: 'Publish',
    enable: 'Enable',
    disable: 'Disable',
    noLogs: 'No audit log entries yet.',
    noAchievements: 'No achievements unlocked yet.',
    gamesShort: 'games',
    peakShort: 'Peak',
    noEmail: 'No email recorded',
  },
  uz: {
    refresh: 'Yangilash',
    returnLobby: 'Lobbiga qaytish',
    signInBtn: 'Kirish',
    restrictedAccount: 'Ruxsat etilgan administrator',
    verifySent: 'Tasdiqlash xati yuborildi. Pochtangizni tekshiring.',
    verifyFailed: 'Tasdiqlash xatini yuborib bo‘lmadi.',
    loadError: 'Admin panelini yuklab bo‘lmadi',
    statusUpdated: 'Foydalanuvchi holati yangilandi',
    statusFailed: 'Foydalanuvchi holatini yangilab bo‘lmadi',
    reportUpdated: 'Shikoyat holati yangilandi',
    reportFailed: 'Shikoyatni yangilab bo‘lmadi',
    annPublished: 'E’lon chop etildi',
    annFailed: 'E’lonni yangilab bo‘lmadi',
    topBlitz: 'Eng yuqori reyting (Blitz)',
    mostActive: 'Eng faol o‘yinchilar',
    activeMatches: 'Jonli partiyalar',
    openRooms: 'Ochiq xonalar',
    noActiveMatches: 'Hozircha jonli partiyalar yo‘q.',
    noOpenRooms: 'Hozircha ochiq xonalar yo‘q.',
    noPlayers: 'Hali ro‘yxatdan o‘tgan o‘yinchilar yo‘q.',
    noMatchingUsers: 'Filtrga mos foydalanuvchilar topilmadi.',
    inspect: 'Ko‘rish',
    analyze: 'Tahlil',
    player: 'O‘yinchi',
    ratings: 'Reytinglar',
    record: 'Natija',
    puzzle: 'Masala',
    actions: 'Amallar',
    active: 'Faol',
    suspended: 'Vaqtincha to‘xtatilgan',
    banned: 'Bloklangan',
    activate: 'Faollashtirish',
    suspend: 'To‘xtatish',
    ban: 'Bloklash',
    loadMore: 'Ko‘proq yuklash',
    loadingMore: 'Yuklanmoqda...',
    showingOf: '{total} tadan {shown} tasi ko‘rsatilmoqda',
    privateTag: 'Yopiq',
    online: 'Onlayn',
    offline: 'Oflayn',
    inGame: 'O‘yinda',
    inRoom: 'Xonada',
    signedInGuests: '{auth} foydalanuvchi · {guests} mehmon',
    sortNewest: 'Saralash: Eng yangi',
    sortGames: 'Saralash: Ko‘p o‘yin',
    sortBlitz: 'Saralash: Blitz',
    sortRapid: 'Saralash: Rapid',
    sortBullet: 'Saralash: Bullet',
    sortPeak: 'Saralash: Eng yuqori',
    sortWinrate: 'Saralash: G‘alaba %',
    sortPuzzle: 'Saralash: Masala',
    totalGamesLabel: 'Jami o‘yinlar',
    accuracy: 'aniqlik',
    openProfile: 'Profilni ochish',
    close: 'Yopish',
    mode: 'Rejim',
    players: 'O‘yinchilar',
    result: 'Natija',
    reason: 'Sabab',
    moves: 'Yurish',
    date: 'Sana',
    win: 'G‘alaba',
    loss: 'Mag‘lubiyat',
    draw: 'Durang',
    noReports: 'Hozircha shikoyatlar yo‘q.',
    publishAnn: 'Yangi e’lon chiqarish',
    existingAnn: 'Mavjud e’lonlar',
    noAnn: 'Hozircha e’lonlar yo‘q.',
    headline: 'Sarlavha',
    annPlaceholder: 'Lobbida ko‘rinadigan e’lon matni...',
    publish: 'Chiqarish',
    enable: 'Yoqish',
    disable: 'O‘chirish',
    noLogs: 'Amallar jurnali bo‘sh.',
    noAchievements: 'Hali yutuqlar ochilmagan.',
    gamesShort: 'o‘yin',
    peakShort: 'Maks',
    noEmail: 'Email kiritilmagan',
  },
  ru: {
    refresh: 'Обновить',
    returnLobby: 'В лобби',
    signInBtn: 'Войти',
    restrictedAccount: 'Разрешённый администратор',
    verifySent: 'Письмо с подтверждением отправлено. Проверьте почту.',
    verifyFailed: 'Не удалось отправить письмо подтверждения.',
    loadError: 'Не удалось загрузить панель администратора',
    statusUpdated: 'Статус пользователя обновлён',
    statusFailed: 'Не удалось обновить статус пользователя',
    reportUpdated: 'Статус жалобы обновлён',
    reportFailed: 'Не удалось обновить жалобу',
    annPublished: 'Объявление опубликовано',
    annFailed: 'Не удалось обновить объявление',
    topBlitz: 'Топ по рейтингу (Блиц)',
    mostActive: 'Самые активные игроки',
    activeMatches: 'Активные партии',
    openRooms: 'Открытые комнаты',
    noActiveMatches: 'Сейчас нет активных партий.',
    noOpenRooms: 'Сейчас нет открытых комнат.',
    noPlayers: 'Зарегистрированных игроков пока нет.',
    noMatchingUsers: 'Пользователи по фильтру не найдены.',
    inspect: 'Открыть',
    analyze: 'Анализ',
    player: 'Игрок',
    ratings: 'Рейтинги',
    record: 'Статистика',
    puzzle: 'Задачи',
    actions: 'Действия',
    active: 'Активен',
    suspended: 'Приостановлен',
    banned: 'Заблокирован',
    activate: 'Активировать',
    suspend: 'Приостановить',
    ban: 'Заблокировать',
    loadMore: 'Загрузить ещё',
    loadingMore: 'Загрузка...',
    showingOf: 'Показано {shown} из {total}',
    privateTag: 'Скрыт',
    online: 'Онлайн',
    offline: 'Офлайн',
    inGame: 'В игре',
    inRoom: 'В комнате',
    signedInGuests: '{auth} игроков · {guests} гостей',
    sortNewest: 'Сорт.: Новые',
    sortGames: 'Сорт.: По партиям',
    sortBlitz: 'Сорт.: Блиц',
    sortRapid: 'Сорт.: Рапид',
    sortBullet: 'Сорт.: Пуля',
    sortPeak: 'Сорт.: Пик рейтинга',
    sortWinrate: 'Сорт.: Процент побед',
    sortPuzzle: 'Сорт.: Задачи',
    totalGamesLabel: 'Всего партий',
    accuracy: 'точность',
    openProfile: 'Открыть профиль',
    close: 'Закрыть',
    mode: 'Режим',
    players: 'Игроки',
    result: 'Итог',
    reason: 'Причина',
    moves: 'Ходы',
    date: 'Дата',
    win: 'Победа',
    loss: 'Поражение',
    draw: 'Ничья',
    noReports: 'Жалоб пока нет.',
    publishAnn: 'Опубликовать объявление',
    existingAnn: 'Текущие объявления',
    noAnn: 'Объявлений пока нет.',
    headline: 'Заголовок',
    annPlaceholder: 'Текст объявления в лобби...',
    publish: 'Опубликовать',
    enable: 'Включить',
    disable: 'Отключить',
    noLogs: 'Журнал действий пуст.',
    noAchievements: 'Достижений пока нет.',
    gamesShort: 'партий',
    peakShort: 'Пик',
    noEmail: 'Email не указан',
  },
};

const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  const maybe = ts as { toMillis?: () => number; seconds?: number };
  if (typeof maybe.toMillis === 'function') return maybe.toMillis();
  if (typeof maybe.seconds === 'number') return maybe.seconds * 1000;
  return 0;
}

function formatDate(ts: unknown, lang: Language): string {
  const ms = toMillis(ts);
  if (!ms) return '—';
  return formatLocaleDate(lang, ms);
}

function calcWinRate(wins: number, totalGames: number): number {
  if (totalGames <= 0) return 0;
  return Math.round((wins / totalGames) * 100);
}

function StatusBadge({
  status,
  labels,
}: {
  status: 'active' | 'suspended' | 'banned';
  labels: { active: string; suspended: string; banned: string };
}) {
  const styles =
    status === 'banned'
      ? 'bg-[#FF526B]/15 text-[#FF526B] border-[#FF526B]/30'
      : status === 'suspended'
      ? 'bg-[#FFB547]/15 text-[#FFB547] border-[#FFB547]/30'
      : 'bg-[#27D980]/15 text-[#27D980] border-[#27D980]/30';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${styles}`}
    >
      {labels[status]}
    </span>
  );
}

export function AdminPage() {
  const { user, isAdmin, ready } = useAuthStore();
  const language = useSettingsStore((s) => s.language);
  const t = useT();
  const u = useUiCopy();
  const c = EXTRA_COPY[language] ?? EXTRA_COPY.en;
  const wdl = WDL_LETTERS[language] ?? WDL_LETTERS.en;
  const pushToast = useToastStore((s) => s.push);
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [lastProfileDoc, setLastProfileDoc] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMoreUsers, setHasMoreUsers] = useState(false);
  const [totals, setTotals] = useState({ users: 0, games: 0, tournaments: 0 });
  const [recentGames, setRecentGames] = useState<RecordedGame[]>([]);
  const [chartGames, setChartGames] = useState<RecordedGame[]>([]);
  const [activityRange, setActivityRange] = useState<7 | 30>(7);
  const [reports, setReports] = useState<Record<string, unknown>[]>([]);
  const [announcements, setAnnouncements] = useState<Record<string, unknown>[]>([]);
  const [logs, setLogs] = useState<Record<string, unknown>[]>([]);
  const [liveRooms, setLiveRooms] = useState<RoomSummary[]>([]);
  const [liveGames, setLiveGames] = useState<LiveGameState[]>([]);
  const [onlineData, setOnlineData] = useState<OnlineSnapshot>(EMPTY_ONLINE);

  const [userSearch, setUserSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [userDetails, setUserDetails] = useState<AdminUserDetails | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);

  const load = useCallback(async () => {
    if (!isAdmin || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await user.getIdToken().catch(() => '');
      const [dash, roomsRes, gamesRes, onlineRes] = await Promise.all([
        adminFetchDashboard(250),
        fetch('/api/rooms')
          .then((r) => (r.ok ? r.json() : { rooms: [] }))
          .catch(() => ({ rooms: [] })),
        fetch('/api/games/active')
          .then((r) => (r.ok ? r.json() : { games: [] }))
          .catch(() => ({ games: [] })),
        token
          ? fetch('/api/admin/online', {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => (r.ok ? r.json() : EMPTY_ONLINE))
              .catch(() => EMPTY_ONLINE)
          : Promise.resolve(EMPTY_ONLINE),
      ]);
      setUsers(dash.users);
      setLastProfileDoc(dash.lastProfileDoc);
      setHasMoreUsers(dash.hasMoreUsers);
      setTotals(dash.totals);
      setRecentGames(dash.recentGames);
      setChartGames(dash.chartGames ?? dash.recentGames);
      setReports(dash.reports);
      setAnnouncements(dash.announcements);
      setLogs(dash.logs);
      setLiveRooms(roomsRes.rooms ?? []);
      setLiveGames(gamesRes.games ?? []);
      setOnlineData({
        onlineCount: Number(onlineRes.onlineCount ?? 0),
        authenticatedOnlineCount: Number(onlineRes.authenticatedOnlineCount ?? 0),
        guestViewerCount: Number(onlineRes.guestViewerCount ?? 0),
        onlineUsers: Array.isArray(onlineRes.onlineUsers) ? onlineRes.onlineUsers : [],
        activeGames: Number(onlineRes.activeGames ?? 0),
        totalRooms: Number(onlineRes.totalRooms ?? 0),
        queueSize: Number(onlineRes.queueSize ?? 0),
      });
    } catch {
      pushToast({ title: c.loadError, tone: 'error' });
    } finally {
      setLoading(false);
    }
  }, [c.loadError, isAdmin, pushToast, user]);

  useEffect(() => {
    if (ready) void load();
  }, [load, ready]);

  useEffect(() => {
    if (!selectedUser) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedUser(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedUser]);

  const onlineMap = useMemo(() => {
    const map = new Map<string, OnlineUserInfo>();
    for (const u of onlineData.onlineUsers) {
      map.set(u.uid, u);
    }
    return map;
  }, [onlineData.onlineUsers]);

  const avgBlitz = useMemo(() => {
    if (users.length === 0) return null;
    const sum = users.reduce((acc, row) => acc + (row.profile.ratings?.blitz ?? 1200), 0);
    return Math.round(sum / users.length);
  }, [users]);

  const moderatedCount = useMemo(
    () =>
      users.filter((row) => {
        const st = row.privateInfo?.status ?? 'active';
        return st === 'suspended' || st === 'banned';
      }).length,
    [users]
  );

  const topBlitzUsers = useMemo(
    () =>
      [...users]
        .sort((a, b) => (b.profile.ratings?.blitz ?? 0) - (a.profile.ratings?.blitz ?? 0))
        .slice(0, 5),
    [users]
  );

  const mostActiveUsers = useMemo(
    () =>
      [...users]
        .sort((a, b) => (b.profile.totalGames ?? 0) - (a.profile.totalGames ?? 0))
        .slice(0, 5),
    [users]
  );

  const activitySeries = useMemo(
    () =>
      buildDailyActivitySeries(
        users.map((row) => ({ createdAt: row.profile.createdAt })),
        chartGames,
        activityRange
      ),
    [activityRange, chartGames, users]
  );

  const colorSplit = useMemo(
    () =>
      selectedUser
        ? computeColorSplitStats(selectedUser.profile.uid, userDetails?.games ?? [])
        : null,
    [selectedUser, userDetails?.games]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const list = users.filter((row) => {
      const p = row.profile;
      const email = (row.privateInfo?.email ?? '').toLowerCase();
      const st = row.privateInfo?.status ?? 'active';
      if (statusFilter === 'online' && !onlineMap.has(p.uid)) return false;
      if (statusFilter !== 'all' && statusFilter !== 'online' && st !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        p.usernameLower.includes(q) ||
        email.includes(q) ||
        p.playerId.toLowerCase().includes(q) ||
        (p.country ?? '').toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const pa = a.profile;
      const pb = b.profile;
      switch (sortBy) {
        case 'games':
          return (pb.totalGames ?? 0) - (pa.totalGames ?? 0);
        case 'blitz':
          return (pb.ratings?.blitz ?? 0) - (pa.ratings?.blitz ?? 0);
        case 'rapid':
          return (pb.ratings?.rapid ?? 0) - (pa.ratings?.rapid ?? 0);
        case 'bullet':
          return (pb.ratings?.bullet ?? 0) - (pa.ratings?.bullet ?? 0);
        case 'peak':
          return (pb.highestRating ?? 0) - (pa.highestRating ?? 0);
        case 'winrate':
          return (
            calcWinRate(pb.wins ?? 0, pb.totalGames ?? 0) -
              calcWinRate(pa.wins ?? 0, pa.totalGames ?? 0) ||
            (pb.totalGames ?? 0) - (pa.totalGames ?? 0)
          );
        case 'puzzle':
          return (pb.puzzleRating ?? 0) - (pa.puzzleRating ?? 0);
        case 'newest':
        default:
          return toMillis(pb.createdAt) - toMillis(pa.createdAt);
      }
    });
    return list;
  }, [onlineMap, sortBy, statusFilter, userSearch, users]);

  const openUserModal = useCallback(async (row: AdminUserRow) => {
    setSelectedUser(row);
    setUserDetails(null);
    setDetailsLoading(true);
    try {
      const details = await adminFetchUserDetails(row.profile.uid);
      setUserDetails(details);
    } catch {
      setUserDetails({
        privateInfo: row.privateInfo,
        games: [],
        puzzlesAttempted: 0,
        puzzlesSolved: 0,
        achievements: [],
      });
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  const handleLoadMore = async () => {
    if (!lastProfileDoc || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await adminFetchMoreUsers(lastProfileDoc, 250);
      setUsers((prev) => {
        const seen = new Set(prev.map((r) => r.profile.uid));
        const next = [...prev];
        for (const r of res.users) {
          if (!seen.has(r.profile.uid)) next.push(r);
        }
        return next;
      });
      setLastProfileDoc(res.lastProfileDoc);
      setHasMoreUsers(Boolean(res.lastProfileDoc));
    } catch {
      pushToast({ title: c.loadError, tone: 'error' });
    } finally {
      setLoadingMore(false);
    }
  };

  const handleResendVerification = async () => {
    if (!user) return;
    setVerifyBusy(true);
    try {
      await sendEmailVerification(user);
      pushToast({ title: c.verifySent, tone: 'success' });
    } catch {
      pushToast({ title: c.verifyFailed, tone: 'error' });
    } finally {
      setVerifyBusy(false);
    }
  };

  if (!ready || (isAdmin && loading && users.length === 0)) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <div className="h-12 w-64 rounded-xl bg-[#171C2B] animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-24 rounded-xl bg-[#171C2B] animate-pulse" />
            ))}
          </div>
        </div>
      </AppLayout>
    );
  }

  if (!user || !isAdmin) {
    const isUnverifiedAdmin = Boolean(
      user && user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL && !user.emailVerified
    );
    return (
      <AppLayout>
        <div className="max-w-md mx-auto mt-16 bg-[#171C2B] border border-white/10 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-8 h-8 text-[#FF526B] mx-auto" />
          <h1 className="text-xl font-bold text-[#F4F5FA]">{t.admin.restrictedTitle}</h1>
          <p className="text-sm text-[#9299AD]">
            {isUnverifiedAdmin ? t.admin.verifyNeeded : t.admin.restrictedDesc}
          </p>
          <p className="text-xs text-[#9299AD] bg-[#111522] border border-white/8 rounded-lg px-3 py-2 font-mono">
            {c.restrictedAccount}: {ADMIN_EMAIL}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {isUnverifiedAdmin ? (
              <button
                type="button"
                disabled={verifyBusy}
                onClick={() => void handleResendVerification()}
                className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5" />
                {t.auth.resendVerify}
              </button>
            ) : !user ? (
              <Link
                to="/login"
                className="inline-block px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white"
              >
                {c.signInBtn}
              </Link>
            ) : null}
            <Link
              to="/lobby"
              className="inline-block px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA]"
            >
              {c.returnLobby}
            </Link>
          </div>
        </div>
      </AppLayout>
    );
  }

  const handleUserStatus = async (uid: string, status: 'active' | 'suspended' | 'banned') => {
    setBusy(true);
    try {
      await adminSetUserStatus(user.uid, uid, status);
      pushToast({ title: `${c.statusUpdated}: ${c[status]}`, tone: 'success' });
      setUsers((prev) =>
        prev.map((row) =>
          row.profile.uid === uid && row.privateInfo
            ? { ...row, privateInfo: { ...row.privateInfo, status } }
            : row
        )
      );
      setSelectedUser((prev) =>
        prev && prev.profile.uid === uid && prev.privateInfo
          ? { ...prev, privateInfo: { ...prev.privateInfo, status } }
          : prev
      );
      setUserDetails((prev) =>
        prev && prev.privateInfo && selectedUser?.profile.uid === uid
          ? { ...prev, privateInfo: { ...prev.privateInfo, status } }
          : prev
      );
    } catch {
      pushToast({ title: c.statusFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleReportStatus = async (
    id: string,
    status: 'open' | 'reviewed' | 'resolved' | 'dismissed'
  ) => {
    setBusy(true);
    try {
      await adminUpdateReportStatus(user.uid, id, status);
      pushToast({ title: `${c.reportUpdated}: ${tReportStatus(language, status)}`, tone: 'success' });
      await load();
    } catch {
      pushToast({ title: c.reportFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setBusy(true);
    try {
      await adminCreateAnnouncement(user.uid, annTitle, annBody);
      setAnnTitle('');
      setAnnBody('');
      pushToast({ title: c.annPublished, tone: 'success' });
      await load();
    } catch {
      pushToast({ title: c.annFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAnnouncement = async (id: string, next: boolean) => {
    setBusy(true);
    try {
      await adminToggleAnnouncement(user.uid, id, next);
      await load();
    } catch {
      pushToast({ title: c.annFailed, tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const onlineSet = new Set(onlineMap.keys());
    const headers = [
      u.admin.csvHeaders.username,
      u.admin.csvHeaders.email,
      language === 'uz' ? "O'yinchi ID" : language === 'ru' ? 'ID игрока' : 'Player ID',
      u.admin.csvHeaders.country,
      u.admin.csvHeaders.status,
      c.online,
      tCategory(language, 'bullet'),
      tCategory(language, 'blitz'),
      tCategory(language, 'rapid'),
      tCategory(language, 'classical'),
      t.admin.peakRating,
      u.admin.csvHeaders.games,
      u.admin.csvHeaders.wins,
      u.admin.csvHeaders.draws,
      u.admin.csvHeaders.losses,
      u.admin.csvHeaders.winRate,
      u.puzzles.puzzleRating,
      u.admin.csvHeaders.createdAt,
    ];
    const csv = formatUsersCsv(filteredUsers, onlineSet, headers, {
      online: u.admin.yes,
      offline: u.admin.no,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `easychess-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    pushToast({ title: fmt(u.admin.csvExported, { n: filteredUsers.length }), tone: 'success' });
  };

  const selectedOnline = selectedUser ? onlineMap.get(selectedUser.profile.uid) : undefined;
  const selectedStatus =
    userDetails?.privateInfo?.status ?? selectedUser?.privateInfo?.status ?? 'active';
  const selectedEmail =
    userDetails?.privateInfo?.email ?? selectedUser?.privateInfo?.email ?? '';
  const selectedIsAdmin = selectedEmail.trim().toLowerCase() === ADMIN_EMAIL;
  const puzzleAccuracy =
    userDetails && userDetails.puzzlesAttempted > 0
      ? Math.round((userDetails.puzzlesSolved / userDetails.puzzlesAttempted) * 100)
      : 0;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{t.admin.title}</h1>
              <span className="px-2 py-0.5 rounded-md bg-[#7657FF]/15 text-[#7657FF] border border-[#7657FF]/30 text-[10px] font-bold uppercase tracking-wider">
                ADMIN
              </span>
            </div>
            <p className="text-sm text-[#9299AD] mt-1">{t.admin.subtitle}</p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            className="px-3.5 py-2 rounded-lg bg-[#171C2B] border border-white/10 text-xs font-semibold text-[#F4F5FA] inline-flex items-center gap-1.5 hover:border-white/20 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            {c.refresh}
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 bg-[#111522] p-1 rounded-xl border border-white/8 overflow-x-auto w-fit max-w-full">
          {(
            [
              { id: 'overview', label: t.admin.tabs.overview },
              { id: 'users', label: `${t.admin.tabs.users} (${totals.users || users.length})` },
              { id: 'reports', label: `${t.admin.tabs.reports} (${reports.length})` },
              {
                id: 'announcements',
                label: `${t.admin.tabs.announcements} (${announcements.length})`,
              },
              { id: 'logs', label: `${t.admin.tabs.logs} (${logs.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                tab === item.id
                  ? 'bg-[#7657FF] text-white'
                  : 'text-[#9299AD] hover:text-[#F4F5FA]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Overview Tab */}
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.totalUsers}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#F4F5FA] mt-1">
                  {totals.users}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.onlineNow}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#27D980] mt-1">
                  {onlineData.onlineCount}
                </p>
                <p className="text-[11px] text-[#9299AD] mt-0.5">
                  {c.signedInGuests
                    .replace('{auth}', String(onlineData.authenticatedOnlineCount))
                    .replace('{guests}', String(onlineData.guestViewerCount))}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.totalGames}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#F4F5FA] mt-1">
                  {totals.games}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.activeGames}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#27D980] mt-1">
                  {liveGames.length}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.openRooms}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#28C5FF] mt-1">
                  {liveRooms.length}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.tournaments}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#F4F5FA] mt-1">
                  {totals.tournaments}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.avgBlitz}</p>
                <p className="text-2xl font-mono font-bold tabular-nums text-[#7657FF] mt-1">
                  {avgBlitz ?? '—'}
                </p>
              </div>
              <div className="bg-[#171C2B] border border-white/8 rounded-xl p-5">
                <p className="text-xs text-[#9299AD]">{t.admin.stats.moderated}</p>
                <p
                  className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
                    moderatedCount > 0 ? 'text-[#FFB547]' : 'text-[#F4F5FA]'
                  }`}
                >
                  {moderatedCount}
                </p>
              </div>
            </div>

            {/* Activity Chart (7 / 30 days) */}
            <ActivityChart
              series={activitySeries}
              range={activityRange}
              onRangeChange={setActivityRange}
              labels={{
                title: u.admin.activityTitle,
                subtitle: u.admin.activitySubtitle,
                newUsers: u.admin.newUsersSeries,
                games: u.admin.gamesSeries,
                days7: u.admin.last7Days,
                days30: u.admin.last30Days,
                empty:
                  language === 'uz'
                    ? "Bu davrda faollik yo'q"
                    : language === 'ru'
                    ? 'Нет активности за этот период'
                    : 'No activity in this period',
              }}
            />

            {/* Top Blitz & Most Active */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#FFB547]" />
                  <h2 className="text-sm font-bold text-[#F4F5FA]">{c.topBlitz}</h2>
                </div>
                {topBlitzUsers.length === 0 ? (
                  <p className="text-xs text-[#9299AD]">{c.noPlayers}</p>
                ) : (
                  <div className="divide-y divide-white/6 text-xs">
                    {topBlitzUsers.map((row, idx) => (
                      <button
                        key={row.profile.uid}
                        type="button"
                        onClick={() => void openUserModal(row)}
                        className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/5 px-2 -mx-2 rounded-lg transition-colors"
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <span className="w-4 font-mono text-[#9299AD]">{idx + 1}.</span>
                          <PlayerAvatar
                            avatar={row.profile.avatar}
                            username={row.profile.username}
                            size="xs"
                            online={onlineMap.has(row.profile.uid)}
                          />
                          <span className="font-semibold text-[#F4F5FA] truncate">
                            {row.profile.username}
                          </span>
                        </span>
                        <span className="font-mono font-bold text-[#F4F5FA] shrink-0">
                          {row.profile.ratings?.blitz ?? 1200}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#28C5FF]" />
                  <h2 className="text-sm font-bold text-[#F4F5FA]">{c.mostActive}</h2>
                </div>
                {mostActiveUsers.length === 0 ? (
                  <p className="text-xs text-[#9299AD]">{c.noPlayers}</p>
                ) : (
                  <div className="divide-y divide-white/6 text-xs">
                    {mostActiveUsers.map((row, idx) => {
                      const wr = calcWinRate(row.profile.wins ?? 0, row.profile.totalGames ?? 0);
                      return (
                        <button
                          key={row.profile.uid}
                          type="button"
                          onClick={() => void openUserModal(row)}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-white/5 px-2 -mx-2 rounded-lg transition-colors"
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <span className="w-4 font-mono text-[#9299AD]">{idx + 1}.</span>
                            <PlayerAvatar
                              avatar={row.profile.avatar}
                              username={row.profile.username}
                              size="xs"
                              online={onlineMap.has(row.profile.uid)}
                            />
                            <span className="font-semibold text-[#F4F5FA] truncate">
                              {row.profile.username}
                            </span>
                          </span>
                          <span className="font-mono text-[#9299AD] shrink-0">
                            <span className="font-bold text-[#F4F5FA]">
                              {row.profile.totalGames ?? 0}
                            </span>{' '}
                            {c.gamesShort} · {wr}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Recent Games */}
            <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-[#7657FF]" />
                <h2 className="text-sm font-bold text-[#F4F5FA]">{t.admin.recentGames}</h2>
              </div>
              {recentGames.length === 0 ? (
                <p className="text-xs text-[#9299AD]">{t.admin.noGames}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[#9299AD] border-b border-white/8">
                      <tr>
                        <th className="py-2 pr-3">{c.mode}</th>
                        <th className="py-2 pr-3">{c.players}</th>
                        <th className="py-2 pr-3">{c.result}</th>
                        <th className="py-2 pr-3">{c.moves}</th>
                        <th className="py-2 pr-3">{c.date}</th>
                        <th className="py-2 text-right">{c.actions}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {recentGames.slice(0, 12).map((g) => (
                        <tr key={g.id}>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <span className="uppercase text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#111522] border border-white/8 text-[#9299AD]">
                              {tMode(language, g.mode)}
                            </span>{' '}
                            <span className="font-mono text-[#9299AD]">{g.timeControl}</span>
                          </td>
                          <td className="py-2 pr-3 text-[#F4F5FA]">
                            {g.whiteUsername}{' '}
                            <span className="text-[#9299AD] font-mono">({g.whiteRating})</span>{' '}
                            {u.common.vs} {g.blackUsername}{' '}
                            <span className="text-[#9299AD] font-mono">({g.blackRating})</span>
                          </td>
                          <td className="py-2 pr-3 font-mono whitespace-nowrap">
                            {g.winner === 'white'
                              ? '1–0'
                              : g.winner === 'black'
                              ? '0–1'
                              : '½–½'}{' '}
                            <span className="text-[#9299AD] font-sans">
                              ({tReason(language, g.reason)})
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono text-[#9299AD]">{g.moveCount}</td>
                          <td className="py-2 pr-3 text-[#9299AD] whitespace-nowrap">
                            {formatDate(g.createdAt, language)}
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => navigate('/analysis', { state: { pgn: g.pgn } })}
                              className="inline-flex items-center gap-1 text-[#28C5FF] hover:underline"
                            >
                              <Microscope className="w-3 h-3" />
                              {c.analyze}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Active Matches & Open Rooms */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{c.activeMatches}</h2>
                {liveGames.length === 0 ? (
                  <p className="text-xs text-[#9299AD]">{c.noActiveMatches}</p>
                ) : (
                  <div className="divide-y divide-white/6 text-xs">
                    {liveGames.map((g) => (
                      <div key={g.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-[#F4F5FA]">
                          {g.white.username} {u.common.vs} {g.black.username} ({g.timeControl.label})
                        </span>
                        <Link to={`/game/${g.id}`} className="text-[#28C5FF] hover:underline">
                          {c.inspect}
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#F4F5FA]">{c.openRooms}</h2>
                {liveRooms.length === 0 ? (
                  <p className="text-xs text-[#9299AD]">{c.noOpenRooms}</p>
                ) : (
                  <div className="divide-y divide-white/6 text-xs">
                    {liveRooms.map((r) => (
                      <div key={r.code} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-[#F4F5FA]">
                          <span className="font-mono text-[#28C5FF]">{r.code}</span> · {r.name}
                        </span>
                        <span className="text-[#9299AD]">{r.playerCount}/2</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Users Tab */}
        {tab === 'users' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-[#9299AD] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t.admin.searchPlaceholder}
                  className="w-full bg-[#111522] border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-[#F4F5FA]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
                aria-label={t.admin.status}
              >
                <option value="all">{t.admin.allStatuses}</option>
                <option value="online">{t.admin.onlineOnly}</option>
                <option value="active">{c.active}</option>
                <option value="suspended">{c.suspended}</option>
                <option value="banned">{c.banned}</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
                aria-label={u.admin.sortUsersAria}
              >
                <option value="newest">{c.sortNewest}</option>
                <option value="games">{c.sortGames}</option>
                <option value="blitz">{c.sortBlitz}</option>
                <option value="rapid">{c.sortRapid}</option>
                <option value="bullet">{c.sortBullet}</option>
                <option value="peak">{c.sortPeak}</option>
                <option value="winrate">{c.sortWinrate}</option>
                <option value="puzzle">{c.sortPuzzle}</option>
              </select>

              <div className="ml-auto flex items-center gap-3">
                <span className="text-xs text-[#9299AD] inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  {c.showingOf
                    .replace('{shown}', String(filteredUsers.length))
                    .replace('{total}', String(totals.users || users.length))}
                </span>
                <button
                  type="button"
                  data-testid="admin-export-csv"
                  disabled={filteredUsers.length === 0}
                  onClick={handleExportCsv}
                  className="px-3 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  {u.admin.exportCsv}
                </button>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-10">{c.noMatchingUsers}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[#9299AD] border-b border-white/8">
                    <tr>
                      <th className="py-2 pr-4">{c.player}</th>
                      <th className="py-2 pr-4">{t.admin.status}</th>
                      <th className="py-2 pr-4">{c.ratings}</th>
                      <th className="py-2 pr-4">{c.record}</th>
                      <th className="py-2 pr-4">{c.puzzle}</th>
                      <th className="py-2 pr-4">{t.admin.joined}</th>
                      <th className="py-2 text-right">{c.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {filteredUsers.map((row) => {
                      const p = row.profile;
                      const email = row.privateInfo?.email ?? '';
                      const status = row.privateInfo?.status ?? 'active';
                      const isOnline = onlineMap.has(p.uid);
                      const isRowAdmin = email.trim().toLowerCase() === ADMIN_EMAIL;
                      const wr = calcWinRate(p.wins ?? 0, p.totalGames ?? 0);
                      const isSelf = p.uid === user.uid;

                      return (
                        <tr
                          key={p.uid}
                          onClick={() => void openUserModal(row)}
                          className="hover:bg-white/5 cursor-pointer transition-colors"
                        >
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2.5 min-w-[200px]">
                              <PlayerAvatar
                                avatar={p.avatar}
                                username={p.username}
                                size="sm"
                                online={isOnline}
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-semibold text-[#F4F5FA] truncate">
                                    {p.username}
                                  </span>
                                  {isRowAdmin && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#7657FF]/15 text-[#7657FF] border border-[#7657FF]/30 text-[9px] font-bold uppercase">
                                      ADMIN
                                    </span>
                                  )}
                                  {!p.isPublic && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#111522] text-[#9299AD] border border-white/10 text-[9px] font-semibold">
                                      {c.privateTag}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#9299AD] truncate">
                                  {email || c.noEmail} · <span className="font-mono">{p.playerId}</span>
                                  {p.country ? ` · ${tCountry(language, p.country)}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 pr-4">
                            <StatusBadge
                              status={status}
                              labels={{ active: c.active, suspended: c.suspended, banned: c.banned }}
                            />
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap">
                            <p className="font-mono font-bold text-[#F4F5FA]">
                              {p.ratings?.blitz ?? 1200}{' '}
                              <span className="text-[10px] font-normal text-[#9299AD]">
                                {tCategory(language, 'blitz')}
                              </span>
                            </p>
                            <p className="text-[10px] font-mono text-[#9299AD]">
                              {tCategory(language, 'bullet').slice(0, 1)} {p.ratings?.bullet ?? 1200} ·{' '}
                              {tCategory(language, 'rapid').slice(0, 1)} {p.ratings?.rapid ?? 1200} ·{' '}
                              {tCategory(language, 'classical').slice(0, 1)}{' '}
                              {p.ratings?.classical ?? 1200} · {c.peakShort} {p.highestRating ?? 1200}
                            </p>
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap font-mono">
                            <p className="font-semibold text-[#F4F5FA]">
                              {p.totalGames ?? 0}{' '}
                              <span className="text-[#9299AD] font-normal">({wr}%)</span>
                            </p>
                            <p className="text-[10px] text-[#9299AD]">
                              <span className="text-[#27D980]">
                                {p.wins ?? 0}
                                {wdl.w}
                              </span>{' '}
                              · {p.draws ?? 0}
                              {wdl.d} ·{' '}
                              <span className="text-[#FF526B]">
                                {p.losses ?? 0}
                                {wdl.l}
                              </span>
                            </p>
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap font-mono text-[#F4F5FA]">
                            {p.puzzleRating ?? 1000}
                            {(p.puzzleStreak ?? 0) > 0 && (
                              <span className="block text-[10px] text-[#28C5FF]">
                                +{p.puzzleStreak}
                              </span>
                            )}
                          </td>
                          <td className="py-3 pr-4 whitespace-nowrap text-[#9299AD]">
                            {formatDate(p.createdAt, language)}
                          </td>
                          <td
                            className="py-3 text-right space-x-1.5 whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => void openUserModal(row)}
                              className="px-2.5 py-1 rounded bg-[#7657FF]/15 text-[#7657FF] border border-[#7657FF]/30 font-semibold inline-flex items-center gap-1 hover:bg-[#7657FF]/25"
                            >
                              <BarChart3 className="w-3 h-3" />
                              {t.admin.viewStats}
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf || status === 'active'}
                              onClick={() => void handleUserStatus(p.uid, 'active')}
                              className="px-2 py-1 rounded bg-[#111522] border border-white/8 text-[#27D980] disabled:opacity-40"
                            >
                              {c.activate}
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf || status === 'suspended'}
                              onClick={() => void handleUserStatus(p.uid, 'suspended')}
                              className="px-2 py-1 rounded bg-[#111522] border border-white/8 text-[#FFB547] disabled:opacity-40"
                            >
                              {c.suspend}
                            </button>
                            <button
                              type="button"
                              disabled={busy || isSelf || status === 'banned'}
                              onClick={() => void handleUserStatus(p.uid, 'banned')}
                              className="px-2 py-1 rounded bg-[#111522] border border-white/8 text-[#FF526B] disabled:opacity-40"
                            >
                              {c.ban}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {hasMoreUsers && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => void handleLoadMore()}
                  className="px-4 py-2 rounded-lg bg-[#111522] border border-white/10 text-xs font-semibold text-[#F4F5FA] hover:border-white/20 disabled:opacity-50"
                >
                  {loadingMore ? c.loadingMore : c.loadMore}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Reports Tab */}
        {tab === 'reports' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5">
            {reports.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-8">{c.noReports}</p>
            ) : (
              <div className="divide-y divide-white/6">
                {reports.map((r) => (
                  <div
                    key={String(r.id)}
                    className="py-3 flex flex-wrap items-start justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <p className="font-semibold text-[#F4F5FA]">
                        {String(r.reportedUsername)} · {String(r.reason)}
                      </p>
                      {Boolean(r.details) && <p className="text-[#9299AD]">{String(r.details)}</p>}
                      <p className="text-[11px] text-[#9299AD]">
                        {t.admin.status}:{' '}
                        <span className="text-[#F4F5FA]">
                          {tReportStatus(language, String(r.status))}
                        </span>{' '}
                        · {String(r.contextType)} ({String(r.contextId)})
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {(['reviewed', 'resolved', 'dismissed'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReportStatus(String(r.id), st)}
                          className="px-2.5 py-1 rounded bg-[#111522] border border-white/10 text-[#F4F5FA] disabled:opacity-40"
                        >
                          {tReportStatus(language, st)}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Announcements Tab */}
        {tab === 'announcements' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={(e) => void handleCreateAnnouncement(e)}
              className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-[#F4F5FA]">{c.publishAnn}</h2>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder={c.headline}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
              />
              <textarea
                rows={3}
                required
                minLength={2}
                maxLength={1000}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder={c.annPlaceholder}
                className="w-full bg-[#111522] border border-white/10 rounded-lg px-3 py-2 text-xs text-[#F4F5FA]"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white disabled:opacity-50"
              >
                {c.publish}
              </button>
            </form>

            <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#F4F5FA]">{c.existingAnn}</h2>
              {announcements.length === 0 ? (
                <p className="text-xs text-[#9299AD]">{c.noAnn}</p>
              ) : (
                <div className="divide-y divide-white/6 text-xs">
                  {announcements.map((a) => (
                    <div key={String(a.id)} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#F4F5FA]">{String(a.title)}</p>
                        <p className="text-[#9299AD] mt-0.5">{String(a.body)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleAnnouncement(String(a.id), !a.isActive)}
                        className="px-2.5 py-1 rounded bg-[#111522] border border-white/10 text-[#F4F5FA] shrink-0 disabled:opacity-40"
                      >
                        {a.isActive ? c.disable : c.enable}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Audit Logs Tab */}
        {tab === 'logs' && (
          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5">
            {logs.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-8">{c.noLogs}</p>
            ) : (
              <div className="divide-y divide-white/6 font-mono text-xs">
                {logs.map((l) => (
                  <div
                    key={String(l.id)}
                    className="py-2 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span>
                      <span className="text-[#28C5FF]">{String(l.action)}</span> ·{' '}
                      <span className="text-[#F4F5FA]">{String(l.summary)}</span>
                    </span>
                    <span className="text-[#9299AD]">
                      {String(l.targetType)}:{String(l.targetId).slice(0, 12)} ·{' '}
                      {formatDate(l.createdAt, language)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Player Statistics Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedUser(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t.admin.userDetails}
        >
          <div
            className="w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#171C2B] border border-white/10 rounded-2xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <PlayerAvatar
                  avatar={selectedUser.profile.avatar}
                  username={selectedUser.profile.username}
                  size="lg"
                  online={Boolean(selectedOnline)}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold text-[#F4F5FA] truncate">
                      {selectedUser.profile.username}
                    </h2>
                    {selectedIsAdmin && (
                      <span className="px-1.5 py-0.5 rounded bg-[#7657FF]/15 text-[#7657FF] border border-[#7657FF]/30 text-[10px] font-bold uppercase">
                        ADMIN
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                        selectedOnline
                          ? 'bg-[#27D980]/15 text-[#27D980] border-[#27D980]/30'
                          : 'bg-[#111522] text-[#9299AD] border-white/8'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          selectedOnline ? 'bg-[#27D980]' : 'bg-[#9299AD]'
                        }`}
                      />
                      {selectedOnline
                        ? selectedOnline.inGame
                          ? c.inGame
                          : selectedOnline.inRoom
                          ? c.inRoom
                          : c.online
                        : c.offline}
                    </span>
                  </div>
                  <p className="text-xs text-[#9299AD] truncate mt-0.5">
                    {selectedEmail || c.noEmail} ·{' '}
                    <span className="font-mono">{selectedUser.profile.playerId}</span>
                    {selectedUser.profile.country
                      ? ` · ${tCountry(language, selectedUser.profile.country)}`
                      : ''}
                  </p>
                  <p className="text-[11px] text-[#9299AD] mt-0.5">
                    {t.admin.joined}: {formatDate(selectedUser.profile.createdAt, language)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label={c.close}
                className="p-1.5 rounded-lg bg-[#111522] border border-white/10 text-[#9299AD] hover:text-[#F4F5FA]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Moderation & Profile Link */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111522] border border-white/8 rounded-xl px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#9299AD]">{t.admin.status}:</span>
                <StatusBadge
                  status={selectedStatus}
                  labels={{ active: c.active, suspended: c.suspended, banned: c.banned }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Link
                  to={`/profile/${selectedUser.profile.uid}`}
                  onClick={() => setSelectedUser(null)}
                  className="px-2.5 py-1 rounded bg-[#171C2B] border border-white/10 text-[#F4F5FA] inline-flex items-center gap-1 hover:border-white/20"
                >
                  <ExternalLink className="w-3 h-3" />
                  {c.openProfile}
                </Link>
                <button
                  type="button"
                  disabled={busy || selectedUser.profile.uid === user.uid || selectedStatus === 'active'}
                  onClick={() => void handleUserStatus(selectedUser.profile.uid, 'active')}
                  className="px-2.5 py-1 rounded bg-[#171C2B] border border-white/8 text-[#27D980] disabled:opacity-40"
                >
                  {c.activate}
                </button>
                <button
                  type="button"
                  disabled={
                    busy || selectedUser.profile.uid === user.uid || selectedStatus === 'suspended'
                  }
                  onClick={() => void handleUserStatus(selectedUser.profile.uid, 'suspended')}
                  className="px-2.5 py-1 rounded bg-[#171C2B] border border-white/8 text-[#FFB547] disabled:opacity-40"
                >
                  {c.suspend}
                </button>
                <button
                  type="button"
                  disabled={busy || selectedUser.profile.uid === user.uid || selectedStatus === 'banned'}
                  onClick={() => void handleUserStatus(selectedUser.profile.uid, 'banned')}
                  className="px-2.5 py-1 rounded bg-[#171C2B] border border-white/8 text-[#FF526B] disabled:opacity-40"
                >
                  {c.ban}
                </button>
              </div>
            </div>

            {detailsLoading ? (
              <div className="space-y-3 py-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="h-20 rounded-xl bg-[#111522] animate-pulse" />
                  ))}
                </div>
                <div className="h-32 rounded-xl bg-[#111522] animate-pulse" />
              </div>
            ) : (
              <>
                {/* 4 KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-[#111522] border border-white/8 rounded-xl p-3.5">
                    <p className="text-[11px] text-[#9299AD]">{c.totalGamesLabel}</p>
                    <p className="text-xl font-mono font-bold text-[#F4F5FA] mt-0.5">
                      {selectedUser.profile.totalGames ?? 0}
                    </p>
                    <p className="text-[10px] font-mono text-[#9299AD] mt-0.5">
                      {selectedUser.profile.wins ?? 0}
                      {wdl.w} · {selectedUser.profile.draws ?? 0}
                      {wdl.d} · {selectedUser.profile.losses ?? 0}
                      {wdl.l}
                    </p>
                  </div>
                  <div className="bg-[#111522] border border-white/8 rounded-xl p-3.5">
                    <p className="text-[11px] text-[#9299AD]">{t.admin.winRate}</p>
                    <p className="text-xl font-mono font-bold text-[#27D980] mt-0.5">
                      {calcWinRate(
                        selectedUser.profile.wins ?? 0,
                        selectedUser.profile.totalGames ?? 0
                      )}
                      %
                    </p>
                    <p className="text-[10px] text-[#9299AD] mt-0.5">
                      {t.admin.achievements}: {userDetails?.achievements.length ?? 0}
                    </p>
                  </div>
                  <div className="bg-[#111522] border border-white/8 rounded-xl p-3.5">
                    <p className="text-[11px] text-[#9299AD]">{t.admin.peakRating}</p>
                    <p className="text-xl font-mono font-bold text-[#7657FF] mt-0.5">
                      {selectedUser.profile.highestRating ?? 1200}
                    </p>
                    <p className="text-[10px] font-mono text-[#9299AD] mt-0.5">
                      {t.admin.streak}:{' '}
                      {(selectedUser.profile.streak ?? 0) > 0
                        ? `+${selectedUser.profile.streak}`
                        : selectedUser.profile.streak ?? 0}
                    </p>
                  </div>
                  <div className="bg-[#111522] border border-white/8 rounded-xl p-3.5">
                    <p className="text-[11px] text-[#9299AD]">{t.admin.puzzlesSolved}</p>
                    <p className="text-xl font-mono font-bold text-[#28C5FF] mt-0.5">
                      {selectedUser.profile.puzzleRating ?? 1000}
                    </p>
                    <p className="text-[10px] font-mono text-[#9299AD] mt-0.5">
                      {userDetails?.puzzlesSolved ?? 0}/{userDetails?.puzzlesAttempted ?? 0} (
                      {puzzleAccuracy}% {c.accuracy})
                    </p>
                  </div>
                </div>

                {/* 4 Time-Control Ratings */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(['bullet', 'blitz', 'rapid', 'classical'] as const).map((key) => (
                    <div
                      key={key}
                      className="bg-[#111522] border border-white/8 rounded-xl px-3.5 py-2.5 flex items-center justify-between"
                    >
                      <span className="text-xs text-[#9299AD]">{tCategory(language, key)}</span>
                      <span className="font-mono font-bold text-sm text-[#F4F5FA]">
                        {selectedUser.profile.ratings?.[key] ?? 1200}
                      </span>
                    </div>
                  ))}
                </div>

                {/* White vs Black Performance */}
                {colorSplit && (
                  <div
                    data-testid="admin-color-split"
                    className="bg-[#111522] border border-white/8 rounded-xl p-4 space-y-3"
                  >
                    <h3 className="text-xs font-bold text-[#F4F5FA]">
                      {u.admin.colorSplitTitle}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {(
                        [
                          {
                            id: 'white',
                            label: u.admin.asWhite,
                            stat: colorSplit.white,
                            swatch: 'bg-[#F4F5FA] border-white/40',
                          },
                          {
                            id: 'black',
                            label: u.admin.asBlack,
                            stat: colorSplit.black,
                            swatch: 'bg-[#090B12] border-white/30',
                          },
                        ] as const
                      ).map((side) => {
                        const total = side.stat.games;
                        const wPct = total > 0 ? (side.stat.wins / total) * 100 : 0;
                        const dPct = total > 0 ? (side.stat.draws / total) * 100 : 0;
                        const lPct = total > 0 ? (side.stat.losses / total) * 100 : 0;
                        return (
                          <div key={side.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-2 font-semibold text-[#F4F5FA]">
                                <span className={`w-3 h-3 rounded-sm border ${side.swatch}`} />
                                {side.label}
                              </span>
                              <span className="font-mono text-[#9299AD] tabular-nums">
                                {total > 0 ? `${side.stat.winRate}%` : '—'}
                              </span>
                            </div>
                            {total === 0 ? (
                              <p className="text-[11px] text-[#9299AD]">{u.admin.noColorGames}</p>
                            ) : (
                              <>
                                <div className="h-2 rounded-full bg-white/8 overflow-hidden flex">
                                  <div
                                    className="bg-[#27D980] h-full"
                                    style={{ width: `${wPct}%` }}
                                  />
                                  <div
                                    className="bg-[#9299AD] h-full"
                                    style={{ width: `${dPct}%` }}
                                  />
                                  <div
                                    className="bg-[#FF526B] h-full"
                                    style={{ width: `${lPct}%` }}
                                  />
                                </div>
                                <p className="text-[11px] font-mono text-[#9299AD] tabular-nums">
                                  {total} {c.gamesShort} ·{' '}
                                  <span className="text-[#27D980]">
                                    {side.stat.wins}
                                    {wdl.w}
                                  </span>{' '}
                                  · {side.stat.draws}
                                  {wdl.d} ·{' '}
                                  <span className="text-[#FF526B]">
                                    {side.stat.losses}
                                    {wdl.l}
                                  </span>
                                </p>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Achievements */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#F4F5FA]">
                    <Award className="w-3.5 h-3.5 text-[#FFB547]" />
                    {t.admin.achievements} ({userDetails?.achievements.length ?? 0})
                  </div>
                  {!userDetails || userDetails.achievements.length === 0 ? (
                    <p className="text-xs text-[#9299AD]">{c.noAchievements}</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {userDetails.achievements.map((id) => {
                        const def = ACHIEVEMENT_MAP.get(id);
                        const loc = tAchievement(language, id, def?.title, def?.description);
                        return (
                          <span
                            key={id}
                            className="px-2 py-0.5 rounded-md bg-[#111522] border border-white/10 text-[11px] text-[#F4F5FA]"
                            title={loc.desc}
                          >
                            {loc.title}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Recent Games */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-[#F4F5FA]">
                      {t.admin.recentGames} ({userDetails?.games.length ?? 0})
                    </h3>
                    {(userDetails?.games.length ?? 0) > 25 && (
                      <span className="text-[11px] text-[#9299AD]">
                        {fmt(u.admin.showingRecent, {
                          shown: 25,
                          total: userDetails!.games.length,
                        })}
                      </span>
                    )}
                  </div>
                  {!userDetails || userDetails.games.length === 0 ? (
                    <p className="text-xs text-[#9299AD] py-4 text-center bg-[#111522] rounded-xl border border-white/8">
                      {t.admin.noGames}
                    </p>
                  ) : (
                    <div className="overflow-x-auto bg-[#111522] border border-white/8 rounded-xl">
                      <table className="w-full text-left text-xs">
                        <thead className="text-[#9299AD] border-b border-white/8">
                          <tr>
                            <th className="py-2 px-3">{c.mode}</th>
                            <th className="py-2 px-3">{c.players}</th>
                            <th className="py-2 px-3">{c.result}</th>
                            <th className="py-2 px-3">{c.moves}</th>
                            <th className="py-2 px-3">{c.date}</th>
                            <th className="py-2 px-3 text-right">{c.analyze}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/6">
                          {userDetails.games.slice(0, 25).map((g) => {
                            const isWhite = g.whiteUid === selectedUser.profile.uid;
                            const isBlack = g.blackUid === selectedUser.profile.uid;
                            const outcome =
                              g.winner === 'draw'
                                ? 'draw'
                                : (g.winner === 'white' && isWhite) ||
                                  (g.winner === 'black' && isBlack)
                                ? 'win'
                                : 'loss';
                            const outcomeColor =
                              outcome === 'win'
                                ? 'text-[#27D980]'
                                : outcome === 'loss'
                                ? 'text-[#FF526B]'
                                : 'text-[#9299AD]';
                            return (
                              <tr key={g.id}>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <span className="uppercase text-[10px] font-semibold text-[#9299AD]">
                                    {tMode(language, g.mode)}
                                  </span>{' '}
                                  <span className="font-mono text-[#9299AD]">{g.timeControl}</span>
                                </td>
                                <td className="py-2 px-3 text-[#F4F5FA]">
                                  {g.whiteUsername} {u.common.vs} {g.blackUsername}
                                </td>
                                <td className="py-2 px-3 whitespace-nowrap">
                                  <span className={`font-semibold ${outcomeColor}`}>
                                    {c[outcome]}
                                  </span>{' '}
                                  <span className="text-[11px] text-[#9299AD]">
                                    · {tReason(language, g.reason)}
                                  </span>
                                </td>
                                <td className="py-2 px-3 font-mono text-[#9299AD]">{g.moveCount}</td>
                                <td className="py-2 px-3 whitespace-nowrap text-[#9299AD]">
                                  {formatDate(g.createdAt, language)}
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedUser(null);
                                      navigate('/analysis', { state: { pgn: g.pgn } });
                                    }}
                                    className="text-[#28C5FF] hover:underline"
                                  >
                                    {c.analyze}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
