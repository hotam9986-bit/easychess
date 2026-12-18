import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Chess } from 'chess.js';
import { Play, Pause, RotateCcw, ArrowRight, ChevronRight } from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { ChessBoard } from '../components/ChessBoard';
import { NavbarControls } from '../components/NavbarControls';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useT } from '../i18n/translations';
import { fmt, tCategory, useUiCopy } from '../i18n/uiCopy';
import { useAuthStore } from '../stores/useAuthStore';
import { useRealtimeStore } from '../stores/useRealtimeStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { AI_DIFFICULTIES } from '../../shared/constants';
import { fetchLeaderboard, getPlatformCounters } from '../services/firestoreService';
import type { Language, PlayerProfile } from '../../shared/types';

const LANDING_EXTRA: Record<
  Language,
  {
    mainNav: string;
    platformStats: string;
    morphyMove: string;
    privateRoomFlow: string;
    globalBlitzTop5: string;
    noRankedYet: string;
    aiImgAlt: string;
    hallImgAlt: string;
    features: { num: string; title: string; desc: string }[];
  }
> = {
  en: {
    mainNav: 'Main navigation',
    platformStats: 'Platform statistics',
    morphyMove: 'Morphy vs. Allies · Move {n}',
    privateRoomFlow: 'Private room flow',
    globalBlitzTop5: 'Global Blitz Top 5',
    noRankedYet: 'No registered ranked players yet. Create an account to claim the first spot.',
    aiImgAlt: 'Machined dark aluminum chess knight on smoked walnut board',
    hallImgAlt: 'Modern international chess tournament hall',
    features: [
      {
        num: '01.',
        title: 'Server-authoritative multiplayer',
        desc: 'Every move is validated against chess.js on the server with duplicate-move protection, live disconnect recovery, and authoritative clocks with increment.',
      },
      {
        num: '02.',
        title: 'Private rooms with secure invite codes',
        desc: 'Generate a unique EASY-XXXXX room code, pick your color and custom time control, add optional password protection, and control spectator and chat access.',
      },
      {
        num: '03.',
        title: 'Stockfish engine play and review',
        desc: 'Six difficulty levels with undo and live hints, plus full post-game centipawn analysis graphs identifying best moves, inaccuracies, mistakes, and blunders.',
      },
      {
        num: '04.',
        title: 'Tournaments, Puzzle Rush, and Elo ladders',
        desc: 'Host Swiss, Arena, or Knockout brackets with real pairing logic, race through 3-minute Puzzle Rush or Survival, and climb separate Elo ladders.',
      },
    ],
  },
  uz: {
    mainNav: 'Asosiy navigatsiya',
    platformStats: 'Platforma statistikasi',
    morphyMove: 'Morfi — Ittifoqchilar · {n}-yurish',
    privateRoomFlow: 'Yopiq xona jarayoni',
    globalBlitzTop5: 'Global blits top 5',
    noRankedYet: "Hozircha reytingli o'yinchilar yo'q. Birinchi o'rinni egallash uchun ro'yxatdan o'ting.",
    aiImgAlt: "Qora alyuminiydan yasalgan shaxmat oti yong'oq taxtasida",
    hallImgAlt: 'Zamonaviy xalqaro shaxmat turniri zali',
    features: [
      {
        num: '01.',
        title: 'Server tomonidan tasdiqlanadigan onlayn o‘yin',
        desc: 'Har bir yurish serverda tekshiriladi: takroriy yurishdan himoya, aloqa uzilganda tiklash va qo‘shimcha soniyali aniq soatlar.',
      },
      {
        num: '02.',
        title: 'Taklif kodli yopiq xonalar',
        desc: 'Noyob EASY-XXXXX kodini yarating, rang va vaqt nazoratini tanlang, parol qo‘ying hamda tomoshabinlar va chatni boshqaring.',
      },
      {
        num: '03.',
        title: 'SI bilan mashq va to‘liq tahlil',
        desc: 'Oltita qiyinlik darajasi, yurishni qaytarish va jonli maslahatlar, shuningdek o‘yindan keyingi xato va eng yaxshi yurishlar tahlili.',
      },
      {
        num: '04.',
        title: 'Turnirlar, Puzzle Rush va Elo reytingi',
        desc: 'Shveytsarcha, Arena yoki Olimpiya turnirlarini o‘tkazing, 3 daqiqalik Puzzle Rush va Survival yeching hamda reytingda ko‘tariling.',
      },
    ],
  },
  ru: {
    mainNav: 'Основная навигация',
    platformStats: 'Статистика платформы',
    morphyMove: 'Морфи — Союзники · Ход {n}',
    privateRoomFlow: 'Приватная комната',
    globalBlitzTop5: 'Топ-5 мира в блице',
    noRankedYet: 'Пока нет игроков в рейтинге. Создайте аккаунт, чтобы занять первое место.',
    aiImgAlt: 'Шахматный конь из тёмного алюминия на доске из ореха',
    hallImgAlt: 'Современный зал международного шахматного турнира',
    features: [
      {
        num: '01.',
        title: 'Надёжный серверный мультиплеер',
        desc: 'Каждый ход проверяется на сервере с защитой от дублей, восстановлением после разрыва связи и точными часами с добавлением.',
      },
      {
        num: '02.',
        title: 'Приватные комнаты с кодами приглашения',
        desc: 'Создавайте уникальный код EASY-XXXXX, выбирайте цвет и контроль времени, задавайте пароль и управляйте доступом зрителей и чата.',
      },
      {
        num: '03.',
        title: 'Игра с ИИ и подробный разбор партий',
        desc: 'Шесть уровней сложности с отменой хода и подсказками, а также послематчевый анализ лучших ходов, неточностей, ошибок и зевков.',
      },
      {
        num: '04.',
        title: 'Турниры, Puzzle Rush и таблицы Эло',
        desc: 'Проводите турниры по швейцарской, аренной или олимпийской системе, играйте в Puzzle Rush и Выживание и поднимайтесь в рейтинге.',
      },
    ],
  },
};

const HERO_IMG = '/src/assets/images/hero_chess_editorial_1797441584206.jpg';
const AI_IMG = '/src/assets/images/ai_engine_knight_1797441586866.jpg';
const HALL_IMG = '/src/assets/images/tournament_hall_1797441586092.jpg';

// Paul Morphy vs Duke Karl / Count Isouard (Paris, 1858)
const SAMPLE_MOVES = [
  'e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3', 'Qxf3', 'dxe5',
  'Bc4', 'Nf6', 'Qb3', 'Qe7', 'Nc3', 'c6', 'Bg5', 'b5', 'Nxb5', 'cxb5',
  'Bxb5+', 'Nbd7', 'O-O-O', 'Rd8', 'Rxd7', 'Rxd7', 'Rd1', 'Qe6',
  'Bxd7+', 'Nxd7', 'Qb8+', 'Nxb8', 'Rd8#',
];

export function LandingPage() {
  const t = useT();
  const u = useUiCopy();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const onlinePlayers = useRealtimeStore((s) => s.onlinePlayers);
  const activeGamesCount = useRealtimeStore((s) => s.activeGamesCount);
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const ex = LANDING_EXTRA[language] ?? LANDING_EXTRA.en;

  const [registeredPlayers, setRegisteredPlayers] = useState<number>(0);
  const [completedMatches, setCompletedMatches] = useState<number>(0);
  const [serverOnline, setServerOnline] = useState<number>(0);
  const [serverActive, setServerActive] = useState<number>(0);
  const [topPlayers, setTopPlayers] = useState<PlayerProfile[]>([]);

  // Interactive preview board state
  const chessRef = useRef(new Chess());
  const [previewFen, setPreviewFen] = useState(() => chessRef.current.fen());
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);

  useEffect(() => {
    void getPlatformCounters().then((c) => {
      setRegisteredPlayers(c.registeredPlayers);
      setCompletedMatches(c.completedMatches);
    });
    void fetch('/api/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setServerOnline(Number(d.onlinePlayers ?? 0));
          setServerActive(Number(d.activeGames ?? 0));
        }
      })
      .catch(() => undefined);
    void fetchLeaderboard('blitz', undefined, 5)
      .then(setTopPlayers)
      .catch(() => setTopPlayers([]));
  }, []);

  useEffect(() => {
    if (!autoPlay) return;
    const timer = setInterval(() => {
      setStepIdx((prev) => {
        if (prev >= SAMPLE_MOVES.length) {
          chessRef.current.reset();
          setPreviewFen(chessRef.current.fen());
          setLastMove(null);
          return 0;
        }
        const mv = chessRef.current.move(SAMPLE_MOVES[prev]);
        if (mv) {
          setPreviewFen(chessRef.current.fen());
          setLastMove({ from: mv.from, to: mv.to });
          return prev + 1;
        }
        chessRef.current.reset();
        setPreviewFen(chessRef.current.fen());
        setLastMove(null);
        return 0;
      });
    }, 1150);
    return () => clearInterval(timer);
  }, [autoPlay]);

  const handlePreviewMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    setAutoPlay(false);
    try {
      const mv = chessRef.current.move({ from, to, promotion: promotion ?? 'q' });
      if (!mv) return false;
      setPreviewFen(chessRef.current.fen());
      setLastMove({ from: mv.from, to: mv.to });
      return true;
    } catch {
      return false;
    }
  };

  const handleResetPreview = () => {
    setAutoPlay(false);
    chessRef.current.reset();
    setPreviewFen(chessRef.current.fen());
    setLastMove(null);
    setStepIdx(0);
  };

  const displayOnline = Math.max(onlinePlayers, serverOnline);
  const displayActive = Math.max(activeGamesCount, serverActive);

  return (
    <div className="min-h-screen bg-[#090B12] text-[#F4F5FA]">
      {/* Strict 3-zone top navigation bar */}
      <header className="sticky top-0 z-40 h-16 border-b border-white/8 bg-[#090B12]/90">
        <div className="max-w-[1360px] mx-auto h-full px-4 sm:px-5 lg:px-10 flex items-center justify-between gap-3 lg:gap-8">
          <Link to="/" aria-label={u.nav.home} className="shrink-0">
            <span className="sm:hidden">
              <BrandMark size="sm" />
            </span>
            <span className="hidden sm:inline">
              <BrandMark size="md" />
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#9299AD]" aria-label={ex.mainNav}>
            <Link to="/lobby" className="hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0">
              {t.nav.play}
            </Link>
            <Link to="/rooms" className="hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0">
              {t.nav.rooms}
            </Link>
            <Link to="/puzzles" className="hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0">
              {t.nav.puzzles}
            </Link>
            <Link to="/leaderboard" className="hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0">
              {t.nav.leaderboard}
            </Link>
            <Link to="/tournaments" className="hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0">
              {t.nav.tournaments}
            </Link>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3.5 shrink-0">
            <NavbarControls compact />
            {!user && (
              <>
                <Link
                  to="/login"
                  className="hidden md:inline text-sm font-medium text-[#9299AD] hover:text-[#F4F5FA] transition-colors whitespace-nowrap shrink-0"
                >
                  {t.nav.signIn}
                </Link>
                <Link
                  to="/register"
                  className="hidden xl:inline text-sm font-medium text-[#F4F5FA] hover:text-[#28C5FF] transition-colors whitespace-nowrap shrink-0"
                >
                  {t.nav.register}
                </Link>
              </>
            )}
            <Link
              to={user ? '/lobby' : '/play/ai'}
              className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs sm:text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.playNow}
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-white/8">
        <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
          <img
            src={HERO_IMG}
            alt=""
            referrerPolicy="no-referrer"
            className="ec-hero-img w-full h-full object-cover object-right opacity-55 transition-opacity duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#090B12] via-[#090B12]/80 to-[#090B12]/45" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#090B12] via-transparent to-[#090B12]/45" />
        </div>

        <div className="relative max-w-[1360px] mx-auto px-4 sm:px-5 lg:px-10 py-10 sm:py-14 lg:py-22 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="min-w-0 lg:col-span-6 space-y-5 sm:space-y-6">
            <p className="text-sm font-medium text-[#28C5FF]">{t.slogan}</p>
            <h1 className="text-[clamp(1.85rem,7.2vw,3.85rem)] font-extrabold leading-[1.06] tracking-tight text-[#F4F5FA] break-words">
              {t.landing.heroTitle}
            </h1>
            <p className="text-base lg:text-lg text-[#9299AD] max-w-xl leading-relaxed">
              {t.landing.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to={user ? '/matchmaking' : '/register'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors whitespace-nowrap"
              >
                {t.landing.ctaOnline}
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/play/ai"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#171C2B] hover:bg-[#1D2336] border border-white/12 text-sm font-semibold text-[#F4F5FA] transition-colors whitespace-nowrap"
              >
                {t.landing.ctaAi}
              </Link>
              <button
                type="button"
                onClick={() => navigate(user ? '/rooms?create=1' : '/login')}
                className="px-0 sm:px-3 py-3 text-sm font-semibold text-[#C2C9DC] hover:text-[#F4F5FA] transition-colors whitespace-nowrap"
              >
                {t.landing.ctaRoom}
              </button>
              <Link
                to="/play/local"
                className="px-0 sm:px-3 py-3 text-sm font-semibold text-[#28C5FF] hover:text-[#5AD4FF] transition-colors whitespace-nowrap"
              >
                {t.nav.passPlay}
              </Link>
            </div>
          </div>

          <div className="min-w-0 lg:col-span-6 flex flex-col items-center lg:items-end">
            <div className="w-full min-w-0 max-w-[460px]">
              <ChessBoard
                fen={previewFen}
                themeId="midnight"
                pieceSet="classic"
                lastMove={lastMove}
                onMove={handlePreviewMove}
              />
              <div className="mt-3 flex items-center justify-between gap-4 text-xs text-[#9299AD]">
                <span className="truncate">
                  {stepIdx > 0 && autoPlay
                    ? fmt(ex.morphyMove, { n: Math.ceil(stepIdx / 2) })
                    : t.landing.previewCaption}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setAutoPlay((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#171C2B] border border-white/10 text-[#F4F5FA] hover:border-white/25 whitespace-nowrap"
                  >
                    {autoPlay ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    {autoPlay ? t.landing.pauseDemo : t.landing.replayDemo}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPreview}
                    aria-label={t.landing.resetDemo}
                    className="p-1.5 rounded bg-[#171C2B] border border-white/10 text-[#9299AD] hover:text-[#F4F5FA]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Real Platform Statistics Strip */}
      <section className="border-b border-white/8 bg-[#111522]/60" aria-label={ex.platformStats}>
        <div className="max-w-[1360px] mx-auto px-5 lg:px-10 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="text-3xl lg:text-4xl font-bold font-mono tabular-nums text-[#F4F5FA]">
              {registeredPlayers.toLocaleString()}
            </p>
            <p className="text-xs text-[#9299AD] mt-1">{t.landing.stats.registered}</p>
          </div>
          <div>
            <p className="text-3xl lg:text-4xl font-bold font-mono tabular-nums text-[#27D980]">
              {displayOnline.toLocaleString()}
            </p>
            <p className="text-xs text-[#9299AD] mt-1">{t.landing.stats.online}</p>
          </div>
          <div>
            <p className="text-3xl lg:text-4xl font-bold font-mono tabular-nums text-[#28C5FF]">
              {displayActive.toLocaleString()}
            </p>
            <p className="text-xs text-[#9299AD] mt-1">{t.landing.stats.active}</p>
          </div>
          <div>
            <p className="text-3xl lg:text-4xl font-bold font-mono tabular-nums text-[#F4F5FA]">
              {completedMatches.toLocaleString()}
            </p>
            <p className="text-xs text-[#9299AD] mt-1">{t.landing.stats.completed}</p>
          </div>
        </div>
      </section>

      {/* Feature Showcase — asymmetric editorial list */}
      <section className="max-w-[1360px] mx-auto px-5 lg:px-10 py-20 lg:py-24">
        <div className="grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5">
            <h2 className="text-2xl lg:text-4xl font-bold text-[#F4F5FA] leading-tight">
              {t.landing.featuresTitle}
            </h2>
            <p className="text-sm lg:text-base text-[#9299AD] mt-4 leading-relaxed max-w-md">
              {t.landing.featuresSubtitle}
            </p>
            <Link
              to="/analysis"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#7657FF] hover:text-[#876BFF] mt-6"
            >
              {u.game.openAnalysis}
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="lg:col-span-7 divide-y divide-white/8 border-t border-b border-white/8">
            {ex.features.map((item) => (
              <div key={item.num} className="py-6 grid sm:grid-cols-12 gap-3 sm:gap-6">
                <span className="sm:col-span-2 text-sm font-mono font-semibold text-[#7657FF]">
                  {item.num}
                </span>
                <div className="sm:col-span-10">
                  <h3 className="text-base font-bold text-[#F4F5FA]">{item.title}</h3>
                  <p className="text-sm text-[#9299AD] mt-1.5 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Multiplayer & Private Room Section */}
      <section className="border-t border-white/8 bg-[#111522]/45">
        <div className="max-w-[1360px] mx-auto px-5 lg:px-10 py-20 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h2 className="text-2xl lg:text-4xl font-bold text-[#F4F5FA]">
              {t.landing.multiplayerTitle}
            </h2>
            <p className="text-sm lg:text-base text-[#9299AD] leading-relaxed max-w-lg">
              {t.landing.multiplayerSubtitle}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/matchmaking"
                className="px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors"
              >
                {t.lobby.quickMatch}
              </Link>
              <Link
                to="/rooms"
                className="px-5 py-2.5 rounded-lg bg-[#171C2B] hover:bg-[#1D2336] border border-white/10 text-sm font-semibold text-[#F4F5FA] transition-colors"
              >
                {u.lobby.browseRoomsTitle}
              </Link>
              <Link
                to="/play/local"
                className="px-5 py-2.5 rounded-lg bg-[#171C2B] hover:bg-[#1D2336] border border-white/10 text-sm font-semibold text-[#28C5FF] transition-colors"
              >
                {t.nav.passPlay}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 bg-[#171C2B] border border-white/10 rounded-xl p-6 lg:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <p className="text-xs text-[#9299AD]">{ex.privateRoomFlow}</p>
                <p className="text-lg font-mono font-bold text-[#F4F5FA] mt-0.5 tracking-wider">
                  EASY-7K9P2
                </p>
              </div>
              <span className="text-xs font-mono text-[#28C5FF]">
                3+2 {tCategory(language, 'blitz')} · {u.common.rated} / {u.common.casual}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                { key: 'bullet', tc: '1+0 · 2+1' },
                { key: 'blitz', tc: '3+0 · 3+2 · 5+0' },
                { key: 'rapid', tc: '10+0 · 15+10' },
                { key: 'classical', tc: '30+0 · 30+20' },
              ].map((cat) => (
                <Link
                  key={cat.key}
                  to="/matchmaking"
                  className="py-3.5 px-3 rounded-lg bg-[#111522] border border-white/8 hover:border-[#7657FF]/60 transition-colors"
                >
                  <p className="text-sm font-semibold text-[#F4F5FA]">{tCategory(language, cat.key)}</p>
                  <p className="text-[11px] font-mono text-[#9299AD] mt-1">{cat.tc}</p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* AI Chess Section */}
      <section className="border-t border-white/8">
        <div className="max-w-[1360px] mx-auto px-5 lg:px-10 py-20 grid lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-5 rounded-xl overflow-hidden border border-white/10 bg-[#111522]">
            <img
              src={AI_IMG}
              alt={ex.aiImgAlt}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[280px]"
            />
          </div>
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div>
              <h2 className="text-2xl lg:text-4xl font-bold text-[#F4F5FA]">
                {t.landing.aiTitle}
              </h2>
              <p className="text-sm lg:text-base text-[#9299AD] mt-3 leading-relaxed max-w-xl">
                {t.landing.aiSubtitle}
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-x-6 gap-y-4 border-t border-b border-white/8 py-6">
              {AI_DIFFICULTIES.map((d) => {
                const localized = t.ai.levels[d.id];
                return (
                  <Link
                    key={d.id}
                    to={`/play/ai?level=${d.id}`}
                    className="group block py-1"
                  >
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-bold text-[#F4F5FA] group-hover:text-[#7657FF] transition-colors">
                        {localized?.name ?? d.name}
                      </span>
                      <span className="text-xs font-mono text-[#28C5FF] tabular-nums">{d.elo}</span>
                    </div>
                    <p className="text-xs text-[#9299AD] mt-0.5">{localized?.desc ?? d.description}</p>
                  </Link>
                );
              })}
            </div>

            <div>
              <Link
                to="/play/ai"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors"
              >
                {t.landing.ctaAi}
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Competitive Ranking + Community Section */}
      <section className="border-t border-white/8 bg-[#111522]/45">
        <div className="max-w-[1360px] mx-auto px-5 lg:px-10 py-20 grid lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl lg:text-3xl font-bold text-[#F4F5FA]">
              {t.landing.rankingTitle}
            </h2>
            <p className="text-sm text-[#9299AD] leading-relaxed">
              {t.landing.rankingSubtitle}
            </p>
            <div className="pt-2">
              <div className="bg-[#171C2B] border border-white/10 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between text-xs text-[#9299AD]">
                  <span className="font-semibold text-[#F4F5FA]">{ex.globalBlitzTop5}</span>
                  <Link to="/leaderboard" className="text-[#28C5FF] hover:underline">
                    {u.landing.viewLeaderboard}
                  </Link>
                </div>
                {topPlayers.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-[#9299AD]">
                    {ex.noRankedYet}
                  </div>
                ) : (
                  <div className="divide-y divide-white/6">
                    {topPlayers.map((p, idx) => (
                      <Link
                        key={p.uid}
                        to={`/profile/${p.uid}`}
                        className="px-4 py-3 flex items-center justify-between hover:bg-white/4 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-5 text-xs font-mono text-[#9299AD] tabular-nums">
                            {idx + 1}
                          </span>
                          <PlayerAvatar avatar={p.avatar} username={p.username} size="xs" />
                          <span className="text-sm font-semibold text-[#F4F5FA] truncate">
                            {p.username}
                          </span>
                        </div>
                        <span className="text-sm font-mono font-bold text-[#F4F5FA] tabular-nums">
                          {p.ratings.blitz}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-xl overflow-hidden border border-white/10 bg-[#171C2B] aspect-[16/9]">
              <img
                src={HALL_IMG}
                alt={ex.hallImgAlt}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <h2 className="text-2xl lg:text-3xl font-bold text-[#F4F5FA]">
                  {t.landing.communityTitle}
                </h2>
                <p className="text-sm text-[#9299AD] mt-2 max-w-xl leading-relaxed">
                  {t.landing.communitySubtitle}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Link
                  to="/tournaments"
                  className="px-4 py-2.5 rounded-lg bg-[#171C2B] border border-white/12 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] whitespace-nowrap"
                >
                  {t.nav.tournaments}
                </Link>
                <Link
                  to="/puzzles"
                  className="px-4 py-2.5 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white whitespace-nowrap"
                >
                  {t.nav.puzzles}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-white/8 bg-[#090B12]">
        <div className="max-w-[1360px] mx-auto px-5 lg:px-10 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <BrandMark size="sm" />
            <p className="text-xs text-[#9299AD] mt-2">{t.slogan}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#9299AD]">
            <Link to="/lobby" className="hover:text-[#F4F5FA]">{t.nav.lobby}</Link>
            <Link to="/play/ai" className="hover:text-[#F4F5FA]">{t.nav.ai}</Link>
            <Link to="/play/local" className="hover:text-[#F4F5FA]">{t.nav.passPlay}</Link>
            <Link to="/puzzles" className="hover:text-[#F4F5FA]">{t.nav.puzzles}</Link>
            <Link to="/analysis" className="hover:text-[#F4F5FA]">{t.nav.analysis}</Link>
            <Link to="/tournaments" className="hover:text-[#F4F5FA]">{t.nav.tournaments}</Link>
            <Link to="/leaderboard" className="hover:text-[#F4F5FA]">{t.nav.leaderboard}</Link>
            <Link to="/settings" className="hover:text-[#F4F5FA]">{t.nav.settings}</Link>
          </div>

          <div className="flex items-center gap-4">
            <select
              aria-label={u.nav.language}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="bg-[#171C2B] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-[#F4F5FA]"
            >
              <option value="en">English</option>
              <option value="uz">O‘zbekcha</option>
              <option value="ru">Русский</option>
            </select>
            <span className="text-xs text-[#9299AD]">© {new Date().getFullYear()} EASYCHESS</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
