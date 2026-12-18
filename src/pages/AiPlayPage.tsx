import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  Cpu,
  RotateCcw,
  Flag,
  Volume2,
  VolumeX,
  Grid,
  Microscope,
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  ChevronLast,
  RefreshCw,
  Copy,
  Check,
  Loader2,
  Undo2,
  Lightbulb,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard, type PremoveSpec } from '../components/ChessBoard';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { CapturedStrip } from '../components/CapturedStrip';
import { OpeningBadge } from '../components/OpeningBadge';
import { AI_DIFFICULTIES, TIME_CONTROLS, ACHIEVEMENTS } from '../../shared/constants';
import {
  evaluateGameOutcome,
  formatClock,
  getCapturedPieces,
  uciToSan,
} from '../../shared/chessLogic';
import { detectOpening } from '../../shared/openings';
import type { AiDifficultyId, GameResultReason, PieceColor, TimeCategory } from '../../shared/types';
import { chessEngine } from '../chess/engine';
import { playChessSound } from '../chess/sound';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useToastStore } from '../stores/useToastStore';
import { recordCompletedGame } from '../services/firestoreService';
import { useT } from '../i18n/translations';
import { fmt, tAchievement, tReason, useUiCopy } from '../i18n/uiCopy';

interface LocalMove {
  ply: number;
  san: string;
  from: string;
  to: string;
  fen: string;
}

interface AiTimeOption {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
  category: TimeCategory;
  unlimited?: boolean;
}

const AI_TIME_OPTIONS: AiTimeOption[] = [
  { id: 'unlimited', label: 'Unlimited', initialMs: 0, incrementMs: 0, category: 'rapid', unlimited: true },
  ...TIME_CONTROLS.filter((tc) => ['1+0', '3+2', '5+0', '10+0', '15+10', '30+0'].includes(tc.id)),
];

const START_FEN = new Chess().fen();

export function AiPlayPage() {
  const t = useT();
  const c = useUiCopy();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const settings = useSettingsStore();
  const { user, profile, setProfile } = useAuthStore();
  const pushToast = useToastStore((s) => s.push);

  const initialLevelParam = searchParams.get('level') as AiDifficultyId | null;
  const validInitialLevel = AI_DIFFICULTIES.some((d) => d.id === initialLevelParam)
    ? (initialLevelParam as AiDifficultyId)
    : 'easy';

  const [difficultyId, setDifficultyId] = useState<AiDifficultyId>(validInitialLevel);
  const [sidePref, setSidePref] = useState<'w' | 'b' | 'random'>('w');
  const [timeOptionId, setTimeOptionId] = useState<string>('10+0');

  // Active match state
  const [phase, setPhase] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [fen, setFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<LocalMove[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [thinking, setThinking] = useState(false);
  const [engineLabel, setEngineLabel] = useState<'Stockfish' | 'AI Bot'>('AI Bot');
  const [whiteMs, setWhiteMs] = useState<number>(600_000);
  const [blackMs, setBlackMs] = useState<number>(600_000);
  const [clockRunning, setClockRunning] = useState(false);
  const [result, setResult] = useState<{
    winner: 'white' | 'black' | 'draw';
    reason: GameResultReason;
  } | null>(null);
  const [confirmResignOpen, setConfirmResignOpen] = useState(false);
  const [copiedPgn, setCopiedPgn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hint, setHint] = useState<{ from: string; to: string; san: string | null } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [queuedPremove, setQueuedPremove] = useState<PremoveSpec | null>(null);

  const chessRef = useRef<Chess>(new Chess());
  const matchSeqRef = useRef(0);
  const hintRunIdRef = useRef(0);
  const queuedPremoveRef = useRef<PremoveSpec | null>(null);
  const handlePlayerMoveRef = useRef<
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean
  >(() => false);
  const savedRef = useRef(false);
  const lastTickRef = useRef<number>(Date.now());
  const autoStartedRef = useRef(false);

  const setPremoveSync = useCallback((next: PremoveSpec | null) => {
    queuedPremoveRef.current = next;
    setQueuedPremove(next);
  }, []);

  const difficulty = useMemo(
    () => AI_DIFFICULTIES.find((d) => d.id === difficultyId) ?? AI_DIFFICULTIES[2],
    [difficultyId]
  );

  const timeOption = useMemo(
    () => AI_TIME_OPTIONS.find((o) => o.id === timeOptionId) ?? AI_TIME_OPTIONS[0],
    [timeOptionId]
  );

  const finalizeMatch = useCallback(
    async (
      winner: 'white' | 'black' | 'draw',
      reason: GameResultReason,
      pColor: PieceColor,
      pgn: string,
      finalFen: string,
      moveCount: number
    ) => {
      setPhase('finished');
      setThinking(false);
      setClockRunning(false);
      setResult({ winner, reason });
      setConfirmResignOpen(false);
      hintRunIdRef.current += 1;
      setHint(null);
      setHintLoading(false);
      setPremoveSync(null);

      const playerWon = (winner === 'white' && pColor === 'w') || (winner === 'black' && pColor === 'b');
      const outcome: 'win' | 'loss' | 'draw' = winner === 'draw' ? 'draw' : playerWon ? 'win' : 'loss';
      playChessSound(outcome, useSettingsStore.getState().soundEnabled);

      if (savedRef.current) return;
      savedRef.current = true;

      if (user?.emailVerified && profile && moveCount >= 1) {
        setSaving(true);
        try {
          const botName = `Stockfish (${difficulty.name})`;
          const { updatedProfile, newAchievements } = await recordCompletedGame(
            profile,
            {
              id: `ai_${Date.now()}`,
              mode: 'ai',
              category: timeOption.category,
              timeControl: timeOption.unlimited ? 'Unlimited' : timeOption.label,
              whiteUid: pColor === 'w' ? profile.uid : `ai:${difficulty.id}`,
              whiteUsername: pColor === 'w' ? profile.username : botName,
              whiteRating: pColor === 'w' ? profile.ratings[timeOption.category] : difficulty.elo,
              blackUid: pColor === 'b' ? profile.uid : `ai:${difficulty.id}`,
              blackUsername: pColor === 'b' ? profile.username : botName,
              blackRating: pColor === 'b' ? profile.ratings[timeOption.category] : difficulty.elo,
              winner,
              reason,
              status: 'finished',
              pgn: pgn || '*',
              finalFen,
              moveCount,
              whiteRatingDelta: 0,
              blackRatingDelta: 0,
              isPublic: profile.isPublic,
            },
            {
              playerDelta: 0,
              category: timeOption.category,
              outcome,
              wonByCheckmate: playerWon && reason === 'checkmate',
            }
          );
          setProfile(updatedProfile);
          if (newAchievements.length > 0 && useSettingsStore.getState().notifyAchievements) {
            const first = ACHIEVEMENTS.find((a) => a.id === newAchievements[0]);
            if (first && profile.totalGames === 0) {
              const loc = tAchievement(useSettingsStore.getState().language, first.id, first.title, first.description);
              pushToast({
                title: fmt(c.game.achievementUnlocked, { title: loc.title }),
                tone: 'success',
              });
            }
          }
        } catch {
          // Non-fatal: game remains playable & analyzable
        } finally {
          setSaving(false);
        }
      }
    },
    [c.game.achievementUnlocked, difficulty, profile, pushToast, setPremoveSync, setProfile, timeOption, user]
  );

  const requestEngineMove = useCallback(
    async (seq: number, pColor: PieceColor, diffId: AiDifficultyId, tc: AiTimeOption) => {
      const ch = chessRef.current;
      if (ch.isGameOver() || ch.turn() === pColor) return;
      setThinking(true);
      const started = Date.now();
      try {
        const evalRes = await chessEngine.getAiMove(ch.fen(), diffId);
        if (matchSeqRef.current !== seq) return;
        setEngineLabel(evalRes.engine === 'stockfish' ? 'Stockfish' : 'AI Bot');

        const elapsed = Date.now() - started;
        const minPause = 380;
        if (elapsed < minPause) {
          await new Promise((r) => setTimeout(r, minPause - elapsed));
        }
        if (matchSeqRef.current !== seq || ch.isGameOver()) return;

        let moved = null;
        if (evalRes.bestMoveUci) {
          const from = evalRes.bestMoveUci.slice(0, 2);
          const to = evalRes.bestMoveUci.slice(2, 4);
          const promotion =
            evalRes.bestMoveUci.length >= 5
              ? (evalRes.bestMoveUci[4] as 'q' | 'r' | 'b' | 'n')
              : 'q';
          try {
            moved = ch.move({ from, to, promotion });
          } catch {
            moved = null;
          }
        }
        if (!moved) {
          const legal = ch.moves({ verbose: true });
          if (legal.length === 0) return;
          moved = ch.move(legal[0]);
        }

        const nextFen = ch.fen();
        const ply = ch.history().length;
        const soundOn = useSettingsStore.getState().soundEnabled;
        if (ch.inCheck()) playChessSound('check', soundOn);
        else if (moved.san.includes('O-O')) playChessSound('castle', soundOn);
        else if (moved.captured) playChessSound('capture', soundOn);
        else playChessSound('move', soundOn);

        if (!tc.unlimited && tc.incrementMs > 0) {
          if (moved.color === 'w') setWhiteMs((v) => v + tc.incrementMs);
          else setBlackMs((v) => v + tc.incrementMs);
        }
        lastTickRef.current = Date.now();

        setFen(nextFen);
        setMoves((prev) => [
          ...prev,
          { ply, san: moved.san, from: moved.from, to: moved.to, fen: nextFen },
        ]);
        setViewPly(ply);
        setThinking(false);
        if (!tc.unlimited) setClockRunning(true);

        const outcome = evaluateGameOutcome(ch);
        if (outcome.finished && outcome.winner && outcome.reason) {
          setPremoveSync(null);
          void finalizeMatch(outcome.winner, outcome.reason, pColor, ch.pgn(), nextFen, ply);
          return;
        }

        const pending = queuedPremoveRef.current;
        if (pending && ch.turn() === pColor) {
          setPremoveSync(null);
          const candidateSeq = seq;
          window.setTimeout(() => {
            if (matchSeqRef.current !== candidateSeq) return;
            handlePlayerMoveRef.current(pending.from, pending.to, pending.promotion ?? 'q');
          }, 30);
        }
      } catch {
        if (matchSeqRef.current === seq) setThinking(false);
      }
    },
    [finalizeMatch, setPremoveSync]
  );

  const startMatch = useCallback(
    (overrideLevel?: AiDifficultyId, overrideSide?: 'w' | 'b' | 'random', overrideTime?: string) => {
      const seq = ++matchSeqRef.current;
      hintRunIdRef.current += 1;
      chessEngine.stop();
      setHint(null);
      setHintLoading(false);
      setPremoveSync(null);
      savedRef.current = false;
      const diffId = overrideLevel ?? difficultyId;
      const pref = overrideSide ?? sidePref;
      const chosenColor: PieceColor =
        pref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : pref;
      const tc = AI_TIME_OPTIONS.find((o) => o.id === (overrideTime ?? timeOptionId)) ?? timeOption;

      const fresh = new Chess();
      chessRef.current = fresh;
      setPlayerColor(chosenColor);
      setOrientation(chosenColor);
      setFen(fresh.fen());
      setMoves([]);
      setViewPly(0);
      setResult(null);
      setThinking(false);
      setEngineLabel(
        diffId === 'beginner' || diffId === 'easy' || diffId === 'intermediate'
          ? 'AI Bot'
          : 'Stockfish'
      );
      setConfirmResignOpen(false);
      setWhiteMs(tc.initialMs);
      setBlackMs(tc.initialMs);
      setClockRunning(false);
      lastTickRef.current = Date.now();
      setPhase('playing');
      playChessSound('start', useSettingsStore.getState().soundEnabled);

      if (chosenColor === 'b') {
        void requestEngineMove(seq, chosenColor, diffId, tc);
      }
    },
    [difficultyId, requestEngineMove, setPremoveSync, sidePref, timeOption, timeOptionId]
  );

  // Support ?autostart=1 from landing/lobby links
  useEffect(() => {
    if (searchParams.get('autostart') === '1' && !autoStartedRef.current) {
      autoStartedRef.current = true;
      startMatch(validInitialLevel, 'w');
    }
  }, [searchParams, startMatch, validInitialLevel]);

  // Cancel pending engine search on unmount
  useEffect(() => {
    return () => {
      matchSeqRef.current += 1;
      hintRunIdRef.current += 1;
      chessEngine.stop();
    };
  }, []);

  // Local clock tick
  useEffect(() => {
    if (phase !== 'playing' || timeOption.unlimited || !clockRunning) return;
    lastTickRef.current = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.max(0, now - lastTickRef.current);
      lastTickRef.current = now;
      const turn = chessRef.current.turn();
      if (turn === 'w') {
        setWhiteMs((prev) => {
          const next = Math.max(0, prev - dt);
          if (next === 0) {
            void finalizeMatch(
              'black',
              'timeout',
              playerColor,
              chessRef.current.pgn(),
              chessRef.current.fen(),
              chessRef.current.history().length
            );
          }
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = Math.max(0, prev - dt);
          if (next === 0) {
            void finalizeMatch(
              'white',
              'timeout',
              playerColor,
              chessRef.current.pgn(),
              chessRef.current.fen(),
              chessRef.current.history().length
            );
          }
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [clockRunning, finalizeMatch, phase, playerColor, timeOption.unlimited]);

  const handlePlayerMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (phase !== 'playing' || thinking) return false;
    const ch = chessRef.current;
    if (viewPly !== ch.history().length) return false;
    if (ch.turn() !== playerColor) return false;

    let moved;
    try {
      moved = ch.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;

    hintRunIdRef.current += 1;
    setHint(null);
    setHintLoading(false);
    setPremoveSync(null);
    setConfirmResignOpen(false);

    const soundOn = settings.soundEnabled;
    if (ch.inCheck()) playChessSound('check', soundOn);
    else if (moved.san.includes('O-O')) playChessSound('castle', soundOn);
    else if (moved.captured) playChessSound('capture', soundOn);
    else playChessSound('move', soundOn);

    if (!timeOption.unlimited && timeOption.incrementMs > 0) {
      if (moved.color === 'w') setWhiteMs((v) => v + timeOption.incrementMs);
      else setBlackMs((v) => v + timeOption.incrementMs);
    }
    lastTickRef.current = Date.now();
    if (!timeOption.unlimited) setClockRunning(true);

    const nextFen = ch.fen();
    const ply = ch.history().length;
    setFen(nextFen);
    setMoves((prev) => [
      ...prev,
      { ply, san: moved.san, from: moved.from, to: moved.to, fen: nextFen },
    ]);
    setViewPly(ply);

    const outcome = evaluateGameOutcome(ch);
    if (outcome.finished && outcome.winner && outcome.reason) {
      void finalizeMatch(outcome.winner, outcome.reason, playerColor, ch.pgn(), nextFen, ply);
      return true;
    }

    void requestEngineMove(matchSeqRef.current, playerColor, difficultyId, timeOption);
    return true;
  };
  handlePlayerMoveRef.current = handlePlayerMove;

  const pliesToPop = chessRef.current.turn() === playerColor ? 2 : 1;
  const canUndo = phase === 'playing' && moves.length >= pliesToPop;

  const handleUndo = () => {
    if (!canUndo) return;
    matchSeqRef.current += 1;
    hintRunIdRef.current += 1;
    chessEngine.stop();
    setThinking(false);
    setHint(null);
    setHintLoading(false);
    setPremoveSync(null);
    setConfirmResignOpen(false);

    const ch = chessRef.current;
    for (let i = 0; i < pliesToPop; i++) {
      ch.undo();
    }
    const nextFen = ch.fen();
    const nextMoves = moves.slice(0, moves.length - pliesToPop);
    setFen(nextFen);
    setMoves(nextMoves);
    setViewPly(nextMoves.length);
    if (nextMoves.length === 0) setClockRunning(false);
    lastTickRef.current = Date.now();
    pushToast({ title: c.ai.undoDone, tone: 'info' });
  };

  const canHint =
    phase === 'playing' &&
    !thinking &&
    !hintLoading &&
    viewPly === moves.length &&
    chessRef.current.turn() === playerColor &&
    !chessRef.current.isGameOver();

  const handleHint = async () => {
    if (!canHint) return;
    const runId = ++hintRunIdRef.current;
    const targetFen = chessRef.current.fen();
    setHintLoading(true);
    try {
      const res = await chessEngine.search({
        fen: targetFen,
        skillLevel: 20,
        depth: 10,
        moveTimeMs: 450,
        multiPv: 1,
      });
      if (hintRunIdRef.current !== runId) return;
      if (!res.bestMoveUci || res.bestMoveUci.length < 4) {
        pushToast({ title: c.game.hintUnavailable, tone: 'info' });
        setHint(null);
      } else {
        const from = res.bestMoveUci.slice(0, 2);
        const to = res.bestMoveUci.slice(2, 4);
        const san = uciToSan(targetFen, res.bestMoveUci);
        setHint({ from, to, san });
      }
    } catch {
      if (hintRunIdRef.current === runId) {
        pushToast({ title: c.game.hintFailed, tone: 'error' });
      }
    } finally {
      if (hintRunIdRef.current === runId) setHintLoading(false);
    }
  };

  const handleResign = () => {
    if (phase !== 'playing') return;
    if (settings.confirmResign && !confirmResignOpen) {
      setConfirmResignOpen(true);
      return;
    }
    matchSeqRef.current += 1;
    hintRunIdRef.current += 1;
    chessEngine.stop();
    const winner = playerColor === 'w' ? 'black' : 'white';
    void finalizeMatch(
      winner,
      'resignation',
      playerColor,
      chessRef.current.pgn(),
      chessRef.current.fen(),
      chessRef.current.history().length
    );
  };

  const handleCopyPgn = async () => {
    const pgn = chessRef.current.pgn();
    if (!pgn) return;
    try {
      await navigator.clipboard.writeText(pgn);
      setCopiedPgn(true);
      setTimeout(() => setCopiedPgn(false), 1800);
    } catch {
      pushToast({ title: c.game.copyPgnFailed, tone: 'error' });
    }
  };

  const displayedFen = viewPly === 0 ? START_FEN : moves[viewPly - 1]?.fen ?? fen;
  const displayedLastMove = viewPly > 0 ? moves[viewPly - 1] : null;
  const captured = useMemo(() => getCapturedPieces(displayedFen), [displayedFen]);
  const opening = useMemo(
    () => detectOpening(moves.slice(0, viewPly).map((m) => m.san)),
    [moves, viewPly]
  );
  const isAtLive = viewPly === moves.length;
  const currentTurn = chessRef.current.turn();

  const movePairs = useMemo(() => {
    const pairs: { num: number; white?: LocalMove; black?: LocalMove }[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      pairs.push({ num: Math.floor(i / 2) + 1, white: moves[i], black: moves[i + 1] });
    }
    return pairs;
  }, [moves]);

  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;
  const displayEngine = engineLabel === 'Stockfish' ? 'Stockfish' : c.common.ai;

  const renderPlayerStrip = (color: PieceColor) => {
    const isHuman = color === playerColor;
    const localizedDiff = t.ai.levels[difficulty.id];
    const name = isHuman
      ? profile?.username ?? c.common.you
      : `${displayEngine} · ${localizedDiff?.name ?? difficulty.name}`;
    const rating = isHuman
      ? profile?.ratings[timeOption.category] ?? 1200
      : difficulty.elo;
    const ms = color === 'w' ? whiteMs : blackMs;
    const isActiveTurn = phase === 'playing' && currentTurn === color;
    const isLow = !timeOption.unlimited && ms < 20_000 && phase === 'playing';
    const pieces = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const oppColor: PieceColor = color === 'w' ? 'b' : 'w';
    const adv = color === 'w' ? captured.materialDiff : -captured.materialDiff;

    return (
      <div className="flex items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-3 min-w-0">
          {isHuman ? (
            <PlayerAvatar avatar={profile?.avatar} username={name} size="sm" />
          ) : (
            <span className="w-8 h-8 rounded-lg bg-[#171C2B] border border-white/10 flex items-center justify-center text-[#28C5FF] shrink-0">
              <Cpu className="w-4 h-4" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-[#F4F5FA] truncate">{name}</span>
              <span className="font-mono text-xs text-[#9299AD] tabular-nums shrink-0">{rating}</span>
              {!isHuman && thinking && (
                <span className="inline-flex items-center gap-1 text-xs text-[#28C5FF] shrink-0">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {t.game.thinking}
                </span>
              )}
            </div>
            <CapturedStrip
              pieces={pieces}
              pieceColor={oppColor}
              advantage={adv}
              pieceSet={settings.pieceSet}
            />
          </div>
        </div>
        <div
          className={`px-3 py-1.5 rounded-lg font-mono text-base font-bold tabular-nums border shrink-0 transition-colors ${
            timeOption.unlimited
              ? 'bg-[#111522] border-white/8 text-[#9299AD]'
              : isLow
              ? 'bg-[#FF526B]/20 border-[#FF526B]/50 text-[#FF8A9B]'
              : isActiveTurn
              ? 'bg-[#F4F5FA] border-white text-[#090B12]'
              : 'bg-[#171C2B] border-white/10 text-[#9299AD]'
          }`}
        >
          {timeOption.unlimited ? '∞' : formatClock(ms)}
        </div>
      </div>
    );
  };

  if (phase === 'setup') {
    return (
      <AppLayout>
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{t.ai.title}</h1>
              <p className="text-sm text-[#9299AD] mt-1">{t.ai.subtitle}</p>
            </div>
            <Link
              to="/matchmaking"
              className="text-xs font-semibold text-[#28C5FF] hover:underline whitespace-nowrap"
            >
              {t.ai.findHuman}
            </Link>
          </div>

          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 space-y-8">
            {/* Difficulty */}
            <section>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-3">
                {t.ai.strength}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {AI_DIFFICULTIES.map((diff) => {
                  const active = diff.id === difficultyId;
                  const localized = t.ai.levels[diff.id];
                  return (
                    <button
                      key={diff.id}
                      type="button"
                      data-testid={`ai-level-${diff.id}`}
                      onClick={() => setDifficultyId(diff.id)}
                      className={`text-left p-4 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                          : 'bg-[#111522] border-white/8 hover:border-white/20 text-[#F4F5FA]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold text-sm">{localized?.name ?? diff.name}</span>
                        <span className="font-mono text-xs text-[#28C5FF] tabular-nums">
                          {diff.elo} Elo
                        </span>
                      </div>
                      <p className="text-xs text-[#9299AD] mt-1.5 leading-relaxed">
                        {localized?.desc ?? diff.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Side & Time Control */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-3">
                  {t.ai.playAs}
                </h2>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'w', label: t.common.white },
                      { id: 'random', label: t.common.random },
                      { id: 'b', label: t.common.black },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSidePref(opt.id)}
                      className={`py-2.5 px-3 rounded-lg text-sm font-semibold border transition-colors ${
                        sidePref === opt.id
                          ? 'bg-[#7657FF] border-[#7657FF] text-white'
                          : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-3">
                  {t.ai.timeControl}
                </h2>
                <div className="flex flex-wrap gap-2">
                  {AI_TIME_OPTIONS.map((tc) => (
                    <button
                      key={tc.id}
                      type="button"
                      onClick={() => setTimeOptionId(tc.id)}
                      className={`py-2 px-3 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                        timeOptionId === tc.id
                          ? 'bg-[#7657FF] border-[#7657FF] text-white'
                          : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                      }`}
                    >
                      {tc.unlimited ? t.ai.unlimited : tc.label}
                    </button>
                  ))}
                </div>
              </section>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/8">
              <p className="text-xs text-[#9299AD]">
                {user ? t.ai.userHint : t.ai.guestHint}
              </p>
              <button
                type="button"
                onClick={() => startMatch()}
                className="px-6 py-3 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors whitespace-nowrap"
              >
                {t.common.start}
              </button>
            </div>
          </div>
        </div>
      </AppLayout>
    );
  }

  const resultTitle = result
    ? result.winner === 'draw'
      ? t.game.draw
      : result.winner === 'white'
      ? t.game.whiteWins
      : t.game.blackWins
    : '';

  return (
    <AppLayout>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        {/* Board Column */}
        <div className="w-full max-w-[min(640px,calc(100vh-220px))] mx-auto">
          {renderPlayerStrip(topColor)}
          <div className="relative">
            <ChessBoard
              fen={displayedFen}
              orientation={orientation}
              interactive={phase === 'playing' && isAtLive}
              allowedColor={playerColor}
              themeId={settings.boardTheme}
              pieceSet={settings.pieceSet}
              showCoordinates={settings.showCoordinates}
              showLegalMoves={settings.showLegalMoves}
              highContrast={settings.highContrast}
              moveInput={settings.moveInput}
              lastMove={
                displayedLastMove
                  ? { from: displayedLastMove.from, to: displayedLastMove.to }
                  : null
              }
              hintSquares={isAtLive && hint ? [hint.from, hint.to] : []}
              bestMoveArrow={isAtLive && hint ? { from: hint.from, to: hint.to } : null}
              allowPremove={settings.enablePremoves && phase === 'playing' && isAtLive}
              premove={isAtLive ? queuedPremove : null}
              onPremove={setPremoveSync}
              onMove={handlePlayerMove}
            />

            {phase === 'finished' && result && (
              <div
                className="absolute inset-0 z-20 bg-black/65 flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label={c.game.gameOver}
              >
                <div className="bg-[#171C2B] border border-white/15 rounded-2xl p-6 max-w-xs w-full text-center shadow-2xl space-y-4">
                  <div>
                    <h2 className="text-xl font-bold text-[#F4F5FA]">{resultTitle}</h2>
                    <p className="text-xs text-[#9299AD] mt-1">
                      {tReason(settings.language, result.reason)} · {moves.length} {c.common.moves.toLowerCase()}
                      {saving ? ` · ${c.common.saving}` : ''}
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        navigate('/analysis', { state: { pgn: chessRef.current.pgn() } })
                      }
                      className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                    >
                      <Microscope className="w-4 h-4" />
                      {t.game.analyze}
                    </button>
                    <button
                      type="button"
                      onClick={() => startMatch()}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      {t.game.rematch}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase('setup')}
                      className="w-full py-2 text-xs text-[#9299AD] hover:text-[#F4F5FA]"
                    >
                      {t.ai.changeDifficulty}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {renderPlayerStrip(bottomColor)}
        </div>

        {/* Side Panel */}
        <aside className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden flex flex-col lg:self-stretch lg:min-h-[600px] lg:max-h-[calc(100vh-112px)]">
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-2">
            <div className="text-xs text-[#9299AD]">
              <span className="font-semibold text-[#F4F5FA]">
                {t.ai.levels[difficulty.id]?.name ?? difficulty.name}
              </span>{' '}
              · {timeOption.unlimited ? t.ai.unlimited : timeOption.label} · {displayEngine}
            </div>
            <span className="text-xs text-[#9299AD]">
              {phase === 'finished'
                ? t.common.finished
                : currentTurn === playerColor
                ? t.game.yourTurn
                : t.game.opponentTurn}
            </span>
          </div>

          {(opening || (isAtLive && hint)) && (
            <div className="px-3 pt-3 space-y-2">
              {opening && <OpeningBadge opening={opening} />}
              {isAtLive && hint && (
                <div
                  data-testid="ai-hint-banner"
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#28C5FF]/35 bg-[#28C5FF]/10 px-3 py-1.5 text-xs text-[#28C5FF]"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    {fmt(c.game.hintLabel, { san: hint.san ?? `${hint.from}-${hint.to}` })}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Move list */}
          <div className="flex-1 overflow-y-auto p-3 min-h-[180px]" aria-label={c.common.moves}>
            {movePairs.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-8">{t.ai.makeMove}</p>
            ) : (
              <div className="space-y-0.5 font-mono text-xs">
                {movePairs.map((pair) => (
                  <div key={pair.num} className="grid grid-cols-[32px_1fr_1fr] items-center">
                    <span className="text-[#9299AD] tabular-nums">{pair.num}.</span>
                    {pair.white && (
                      <button
                        type="button"
                        onClick={() => setViewPly(pair.white!.ply)}
                        className={`text-left px-2 py-1 rounded ${
                          viewPly === pair.white.ply
                            ? 'bg-[#7657FF] text-white font-semibold'
                            : 'text-[#F4F5FA] hover:bg-white/6'
                        }`}
                      >
                        {pair.white.san}
                      </button>
                    )}
                    {pair.black && (
                      <button
                        type="button"
                        onClick={() => setViewPly(pair.black!.ply)}
                        className={`text-left px-2 py-1 rounded ${
                          viewPly === pair.black.ply
                            ? 'bg-[#7657FF] text-white font-semibold'
                            : 'text-[#F4F5FA] hover:bg-white/6'
                        }`}
                      >
                        {pair.black.san}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Replay controls */}
          <div className="px-3 py-2 border-t border-white/8 grid grid-cols-4 gap-1 bg-[#111522]/60">
            <button
              type="button"
              aria-label={c.game.firstMove}
              disabled={viewPly === 0}
              onClick={() => setViewPly(0)}
              className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
            >
              <ChevronFirst className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={c.game.prevMove}
              disabled={viewPly === 0}
              onClick={() => setViewPly((v) => Math.max(0, v - 1))}
              className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={c.game.nextMove}
              disabled={viewPly >= moves.length}
              onClick={() => setViewPly((v) => Math.min(moves.length, v + 1))}
              className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={c.game.lastMove}
              disabled={viewPly >= moves.length}
              onClick={() => setViewPly(moves.length)}
              className="py-1.5 rounded hover:bg-white/8 disabled:opacity-35 flex justify-center text-[#F4F5FA]"
            >
              <ChevronLast className="w-4 h-4" />
            </button>
          </div>

          {/* Action bar */}
          <div className="p-3 border-t border-white/8 space-y-2">
            {confirmResignOpen && phase === 'playing' && (
              <div className="p-2.5 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#FF8A9B]">{c.game.confirmResignTitle}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleResign}
                    className="px-2.5 py-1 rounded bg-[#FF526B] text-white font-semibold"
                  >
                    {c.common.confirm}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResignOpen(false)}
                    className="px-2 py-1 rounded text-[#9299AD] hover:text-[#F4F5FA]"
                  >
                    {t.common.cancel}
                  </button>
                </div>
              </div>
            )}

            {phase === 'playing' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-testid="ai-undo-btn"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 disabled:opacity-35 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  {t.game.undo ?? c.game.undo}
                </button>
                <button
                  type="button"
                  data-testid="ai-hint-btn"
                  disabled={!canHint}
                  onClick={() => void handleHint()}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-[#28C5FF]/50 hover:text-[#28C5FF] disabled:opacity-35 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                >
                  {hintLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lightbulb className="w-3.5 h-3.5" />
                  )}
                  {hintLoading ? c.game.hinting : t.game.hint ?? c.game.hint}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              {phase === 'playing' ? (
                <button
                  type="button"
                  onClick={handleResign}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-[#FF526B]/50 hover:text-[#FF8A9B] text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {t.game.resign}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/analysis', { state: { pgn: chessRef.current.pgn() } })}
                  className="py-2 px-3 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Microscope className="w-3.5 h-3.5" />
                  {t.game.analyze}
                </button>
              )}
              <button
                type="button"
                onClick={() => startMatch()}
                className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {c.common.newGame}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={t.game.flipBoard}
                  title={t.game.flipBoard}
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={settings.soundEnabled ? t.game.soundOn : t.game.soundOff}
                  title={settings.soundEnabled ? t.game.soundOn : t.game.soundOff}
                  onClick={() => settings.update({ soundEnabled: !settings.soundEnabled })}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                >
                  {settings.soundEnabled ? (
                    <Volume2 className="w-4 h-4" />
                  ) : (
                    <VolumeX className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={t.game.coords}
                  title={t.game.coords}
                  onClick={() => settings.update({ showCoordinates: !settings.showCoordinates })}
                  className={`p-2 rounded-lg hover:bg-white/6 ${
                    settings.showCoordinates ? 'text-[#28C5FF]' : 'text-[#9299AD]'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.game.copyPgn}
                  title={t.game.copyPgn}
                  disabled={moves.length === 0}
                  onClick={() => void handleCopyPgn()}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6 disabled:opacity-35"
                >
                  {copiedPgn ? <Check className="w-4 h-4 text-[#27D980]" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  matchSeqRef.current += 1;
                  hintRunIdRef.current += 1;
                  chessEngine.stop();
                  setHint(null);
                  setHintLoading(false);
                  setPremoveSync(null);
                  setPhase('setup');
                }}
                className="text-xs text-[#9299AD] hover:text-[#F4F5FA]"
              >
                {c.common.setup}
              </button>
            </div>
          </div>
        </aside>
      </div>
    </AppLayout>
  );
}
