import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Lightbulb,
  Eye,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Sparkles,
  Flame,
  Zap,
  Shield,
  Trophy,
  Clock,
  X,
  Play,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard } from '../components/ChessBoard';
import { PUZZLES, getDailyPuzzle, getLocalizedPuzzle } from '../../shared/puzzles';
import type { PieceColor, PuzzleDefinition } from '../../shared/types';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useAuthStore } from '../stores/useAuthStore';
import { recordPuzzleResult } from '../services/firestoreService';
import { playChessSound } from '../chess/sound';
import { uciToSan } from '../../shared/chessLogic';
import { fmt, useUiCopy } from '../i18n/uiCopy';

const THEMES = ['all', 'mate', 'fork', 'pin', 'skewer', 'discovered', 'tactics'] as const;
const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced', 'master'] as const;

type PuzzleMode = 'standard' | 'rush' | 'survival';
type RunState = 'idle' | 'active' | 'ended';
type RunEndReason = 'time' | 'strikes' | 'manual' | null;

const BEST_STORAGE_KEY = 'easychess-puzzle-rush-best';
const RUSH_DURATION_MS = 180_000;
const MAX_STRIKES = 3;

interface RushBests {
  rush: number;
  survival: number;
}

function readRushBests(): RushBests {
  try {
    const raw = window.localStorage.getItem(BEST_STORAGE_KEY);
    if (!raw) return { rush: 0, survival: 0 };
    const parsed = JSON.parse(raw) as Partial<RushBests>;
    return {
      rush: typeof parsed.rush === 'number' && Number.isFinite(parsed.rush) ? Math.max(0, Math.floor(parsed.rush)) : 0,
      survival:
        typeof parsed.survival === 'number' && Number.isFinite(parsed.survival)
          ? Math.max(0, Math.floor(parsed.survival))
          : 0,
    };
  } catch {
    return { rush: 0, survival: 0 };
  }
}

function writeRushBests(bests: RushBests): void {
  try {
    window.localStorage.setItem(BEST_STORAGE_KEY, JSON.stringify(bests));
  } catch {
    // Ignore storage quota errors
  }
}

function formatTimerMMSS(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function PuzzlesPage() {
  const c = useUiCopy();
  const settings = useSettingsStore();
  const lang = settings.language;
  const { user, profile, setProfile } = useAuthStore();

  const daily = useMemo(() => getDailyPuzzle(), []);
  const sortedPool = useMemo(() => [...PUZZLES].sort((a, b) => a.rating - b.rating), []);

  const [mode, setMode] = useState<PuzzleMode>('standard');
  const [themeFilter, setThemeFilter] = useState<(typeof THEMES)[number]>('all');
  const [diffFilter, setDiffFilter] = useState<(typeof DIFFICULTIES)[number]>('all');
  const [activePuzzle, setActivePuzzle] = useState<PuzzleDefinition>(PUZZLES[0]);
  const [solvedIds, setSolvedIds] = useState<Set<string>>(new Set());

  const [fen, setFen] = useState(PUZZLES[0].fen);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<'active' | 'wrong' | 'solved' | 'revealed'>('active');
  const [attempts, setAttempts] = useState(0);
  const [hintSquares, setHintSquares] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [localStreak, setLocalStreak] = useState(0);
  const [recording, setRecording] = useState(false);

  // Rush / Survival state
  const [bests, setBests] = useState<RushBests>(() => readRushBests());
  const [runState, setRunState] = useState<RunState>('idle');
  const [runEndReason, setRunEndReason] = useState<RunEndReason>(null);
  const [runScore, setRunScore] = useState(0);
  const [runStrikes, setRunStrikes] = useState(0);
  const [runTimeLeftMs, setRunTimeLeftMs] = useState(RUSH_DURATION_MS);
  const [runSolved, setRunSolved] = useState<PuzzleDefinition[]>([]);
  const [runMissed, setRunMissed] = useState<PuzzleDefinition[]>([]);
  const [isNewBest, setIsNewBest] = useState(false);

  const chessRef = useRef<Chess>(new Chess(PUZZLES[0].fen));
  const replyTimerRef = useRef<number | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const recordedRef = useRef(false);
  const runIndexRef = useRef(0);
  const runScoreRef = useRef(0);
  const runEndedRef = useRef(false);
  const rushDeadlineRef = useRef(0);

  const clearTimers = useCallback(() => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  const filteredPuzzles = useMemo(() => {
    return PUZZLES.filter((p) => {
      if (themeFilter !== 'all' && p.theme !== themeFilter) return false;
      if (diffFilter !== 'all' && p.difficulty !== diffFilter) return false;
      return true;
    });
  }, [themeFilter, diffFilter]);

  const loadPuzzle = useCallback(
    (puzzle: PuzzleDefinition) => {
      clearTimers();
      recordedRef.current = false;
      chessRef.current = new Chess(puzzle.fen);
      setActivePuzzle(puzzle);
      setFen(puzzle.fen);
      setStep(0);
      setStatus('active');
      setAttempts(0);
      setHintSquares([]);
      setLastMove(null);
    },
    [clearTimers]
  );

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const finishRun = useCallback(
    (reason: RunEndReason, targetMode: 'rush' | 'survival', finalScore: number) => {
      if (runEndedRef.current) return;
      runEndedRef.current = true;
      clearTimers();
      setRunState('ended');
      setRunEndReason(reason);
      setBests((prev) => {
        if (finalScore > prev[targetMode]) {
          const next = { ...prev, [targetMode]: finalScore };
          writeRushBests(next);
          setIsNewBest(true);
          return next;
        }
        setIsNewBest(false);
        return prev;
      });
      playChessSound(reason === 'strikes' ? 'loss' : 'draw', useSettingsStore.getState().soundEnabled);
    },
    [clearTimers]
  );

  // Rush countdown timer
  useEffect(() => {
    if (mode !== 'rush' || runState !== 'active') return;
    rushDeadlineRef.current = Date.now() + RUSH_DURATION_MS;
    const id = window.setInterval(() => {
      const remaining = Math.max(0, rushDeadlineRef.current - Date.now());
      setRunTimeLeftMs(remaining);
      if (remaining === 0) {
        finishRun('time', 'rush', runScoreRef.current);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [finishRun, mode, runState]);

  const startRun = (targetMode: 'rush' | 'survival') => {
    clearTimers();
    runEndedRef.current = false;
    runIndexRef.current = 0;
    runScoreRef.current = 0;
    setRunScore(0);
    setRunStrikes(0);
    setRunTimeLeftMs(RUSH_DURATION_MS);
    setRunSolved([]);
    setRunMissed([]);
    setRunEndReason(null);
    setIsNewBest(false);
    setRunState('active');
    if (sortedPool.length > 0) {
      loadPuzzle(sortedPool[0]);
    }
    playChessSound('start', settings.soundEnabled);
  };

  const switchMode = (nextMode: PuzzleMode) => {
    if (nextMode === mode) return;
    clearTimers();
    runEndedRef.current = false;
    setMode(nextMode);
    setRunState('idle');
    setRunEndReason(null);
    setRunScore(0);
    setRunStrikes(0);
    setRunTimeLeftMs(RUSH_DURATION_MS);
    setRunSolved([]);
    setRunMissed([]);
    setIsNewBest(false);
    if (nextMode === 'standard') {
      loadPuzzle(activePuzzle);
    } else if (sortedPool.length > 0) {
      loadPuzzle(sortedPool[0]);
    }
  };

  const reviewInStandard = (puzzle: PuzzleDefinition) => {
    clearTimers();
    setMode('standard');
    setRunState('idle');
    setThemeFilter('all');
    setDiffFilter('all');
    loadPuzzle(puzzle);
  };

  const persistAttempt = useCallback(
    async (solved: boolean, attemptCount: number) => {
      if (recordedRef.current) return;
      recordedRef.current = true;
      if (!user?.emailVerified || !profile) return;
      setRecording(true);
      try {
        const updated = await recordPuzzleResult(
          profile,
          activePuzzle.id,
          solved,
          activePuzzle.rating,
          Math.max(1, attemptCount)
        );
        setProfile(updated);
      } catch {
        // Non-fatal
      } finally {
        setRecording(false);
      }
    },
    [activePuzzle.id, activePuzzle.rating, profile, setProfile, user]
  );

  const orientation: PieceColor = useMemo(
    () => (activePuzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w'),
    [activePuzzle.fen]
  );

  const isTimedMode = mode === 'rush' || mode === 'survival';
  const boardInteractive =
    mode === 'standard'
      ? status === 'active' || status === 'wrong'
      : runState === 'active' && status === 'active';

  const advanceRunPuzzle = () => {
    const nextIdx = runIndexRef.current + 1;
    runIndexRef.current = nextIdx;
    const nextPuzzle = sortedPool[nextIdx % sortedPool.length];
    if (nextPuzzle) loadPuzzle(nextPuzzle);
  };

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (!boardInteractive) return false;
    if (step >= activePuzzle.solution.length) return false;

    const expectedUci = activePuzzle.solution[step];
    const playedUci = `${from}${to}${promotion ?? ''}`;
    const matches =
      playedUci === expectedUci ||
      (expectedUci.length === 5 && playedUci === expectedUci.slice(0, 4) && expectedUci[4] === 'q');

    const nextAttempts = attempts + 1;
    setAttempts(nextAttempts);

    if (!matches) {
      setStatus('wrong');
      setLocalStreak(0);
      playChessSound('loss', settings.soundEnabled);

      if (isTimedMode && runState === 'active') {
        const nextStrikes = runStrikes + 1;
        setRunStrikes(nextStrikes);
        setRunMissed((prev) => [...prev, activePuzzle]);
        if (nextStrikes >= MAX_STRIKES) {
          finishRun('strikes', mode, runScoreRef.current);
        } else {
          advanceTimerRef.current = window.setTimeout(() => {
            if (!runEndedRef.current) advanceRunPuzzle();
          }, 550);
        }
      }
      return false;
    }

    const ch = chessRef.current;
    const moved = ch.move({
      from: expectedUci.slice(0, 2),
      to: expectedUci.slice(2, 4),
      promotion: expectedUci.length >= 5 ? (expectedUci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
    });
    if (!moved) return false;

    setFen(ch.fen());
    setLastMove({ from: moved.from, to: moved.to });
    setHintSquares([]);
    setStatus('active');
    playChessSound(ch.inCheck() ? 'check' : moved.captured ? 'capture' : 'move', settings.soundEnabled);

    const nextStep = step + 1;
    setStep(nextStep);

    if (nextStep >= activePuzzle.solution.length) {
      setStatus('solved');
      setSolvedIds((prev) => new Set(prev).add(activePuzzle.id));
      playChessSound('win', settings.soundEnabled);

      if (isTimedMode && runState === 'active') {
        const nextScore = runScoreRef.current + 1;
        runScoreRef.current = nextScore;
        setRunScore(nextScore);
        setRunSolved((prev) => [...prev, activePuzzle]);
        advanceTimerRef.current = window.setTimeout(() => {
          if (!runEndedRef.current) advanceRunPuzzle();
        }, 420);
      } else {
        setLocalStreak((s) => s + 1);
        void persistAttempt(true, nextAttempts);
      }
      return true;
    }

    // Play opponent's reply automatically
    const replyUci = activePuzzle.solution[nextStep];
    replyTimerRef.current = window.setTimeout(() => {
      const reply = ch.move({
        from: replyUci.slice(0, 2),
        to: replyUci.slice(2, 4),
        promotion: replyUci.length >= 5 ? (replyUci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (reply) {
        setFen(ch.fen());
        setLastMove({ from: reply.from, to: reply.to });
        setStep(nextStep + 1);
        playChessSound(reply.captured ? 'capture' : 'move', useSettingsStore.getState().soundEnabled);
      }
    }, 320);

    return true;
  };

  const handleHint = () => {
    if (isTimedMode || status === 'solved' || status === 'revealed') return;
    const expected = activePuzzle.solution[step];
    if (!expected) return;
    setHintSquares([expected.slice(0, 2), expected.slice(2, 4)]);
  };

  const handleShowSolution = () => {
    if (isTimedMode) return;
    const ch = new Chess(activePuzzle.fen);
    let last: { from: string; to: string } | null = null;
    for (const uci of activePuzzle.solution) {
      const m = ch.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length >= 5 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (m) last = { from: m.from, to: m.to };
    }
    chessRef.current = ch;
    setFen(ch.fen());
    setLastMove(last);
    setStep(activePuzzle.solution.length);
    setStatus('revealed');
    setHintSquares([]);
    setLocalStreak(0);
    void persistAttempt(false, Math.max(1, attempts));
  };

  const handleNext = () => {
    const list = filteredPuzzles.length > 0 ? filteredPuzzles : PUZZLES;
    const idx = list.findIndex((p) => p.id === activePuzzle.id);
    const next = list[(idx + 1) % list.length];
    loadPuzzle(next);
  };

  const solutionLine = useMemo(() => {
    const ch = new Chess(activePuzzle.fen);
    const sans: string[] = [];
    for (const uci of activePuzzle.solution) {
      const san = uciToSan(ch.fen(), uci);
      if (!san) break;
      sans.push(san);
      ch.move(san);
    }
    return sans.join(' ');
  }, [activePuzzle]);

  const themeLabel = (th: string): string => {
    if (th === 'all') return c.puzzles.allThemes;
    if (th === 'discovered') return c.puzzles.themes.discoveredAttack;
    const mapped = c.puzzles.themes[th as keyof typeof c.puzzles.themes];
    return mapped ?? th;
  };

  const diffLabel = (df: string): string => {
    if (df === 'all') return c.common.all;
    const mapped = c.ai.levels[df as keyof typeof c.ai.levels];
    return mapped?.name ?? df;
  };

  const locActive = getLocalizedPuzzle(activePuzzle, lang);
  const displayedRating = profile?.puzzleRating ?? 1000;
  const displayedStreak = profile ? profile.puzzleStreak : localStreak;

  const currentBest = mode === 'rush' ? bests.rush : bests.survival;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{c.puzzles.title}</h1>
            <p className="text-sm text-[#9299AD] mt-1">{c.puzzles.subtitle}</p>
          </div>
          <div className="flex items-center gap-6 text-sm">
            <div>
              <span className="text-xs text-[#9299AD] block">{c.puzzles.puzzleRating}</span>
              <span className="font-mono font-bold text-[#F4F5FA] tabular-nums">
                {displayedRating}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#9299AD] block">{c.common.streak}</span>
              <span className="font-mono font-bold text-[#FFB547] tabular-nums inline-flex items-center gap-1">
                <Flame className="w-4 h-4" />
                {displayedStreak}
              </span>
            </div>
            <div>
              <span className="text-xs text-[#9299AD] block">{c.puzzles.solved}</span>
              <span className="font-mono font-bold text-[#27D980] tabular-nums">
                {solvedIds.size}/{PUZZLES.length}
              </span>
            </div>
          </div>
        </div>

        {/* Mode selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="tablist" aria-label={c.common.mode}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'standard'}
            data-testid="puzzle-mode-standard"
            onClick={() => switchMode('standard')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-center gap-3 ${
              mode === 'standard'
                ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                : 'bg-[#171C2B] border-white/8 text-[#9299AD] hover:border-white/20 hover:text-[#F4F5FA]'
            }`}
          >
            <Sparkles className="w-5 h-5 text-[#28C5FF] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#F4F5FA]">{c.puzzles.modeStandard}</p>
              <p className="text-xs text-[#9299AD] truncate">{c.puzzles.dailyPuzzle}</p>
            </div>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'rush'}
            data-testid="puzzle-mode-rush"
            onClick={() => switchMode('rush')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
              mode === 'rush'
                ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                : 'bg-[#171C2B] border-white/8 text-[#9299AD] hover:border-white/20 hover:text-[#F4F5FA]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Zap className="w-5 h-5 text-[#FFB547] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F5FA]">{c.puzzles.modeRush}</p>
                <p className="text-xs text-[#9299AD] truncate">{c.puzzles.modeRushSub}</p>
              </div>
            </div>
            {bests.rush > 0 && (
              <span className="font-mono text-xs text-[#FFB547] tabular-nums shrink-0 inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                {bests.rush}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'survival'}
            data-testid="puzzle-mode-survival"
            onClick={() => switchMode('survival')}
            className={`text-left p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
              mode === 'survival'
                ? 'bg-[#7657FF]/16 border-[#7657FF] text-[#F4F5FA]'
                : 'bg-[#171C2B] border-white/8 text-[#9299AD] hover:border-white/20 hover:text-[#F4F5FA]'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Shield className="w-5 h-5 text-[#27D980] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F5FA]">{c.puzzles.modeSurvival}</p>
                <p className="text-xs text-[#9299AD] truncate">{c.puzzles.modeSurvivalSub}</p>
              </div>
            </div>
            {bests.survival > 0 && (
              <span className="font-mono text-xs text-[#27D980] tabular-nums shrink-0 inline-flex items-center gap-1">
                <Trophy className="w-3 h-3" />
                {bests.survival}
              </span>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
          {/* Board */}
          <div className="w-full max-w-[min(600px,calc(100vh-220px))] mx-auto space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[#9299AD]">
              <span className="truncate">
                <span className="font-semibold text-[#F4F5FA]">{locActive.title}</span> ·{' '}
                {themeLabel(activePuzzle.theme)} · {diffLabel(activePuzzle.difficulty)}
              </span>
              <span className="font-mono text-[#28C5FF] tabular-nums shrink-0">
                {activePuzzle.rating} Elo
              </span>
            </div>

            <div className="relative">
              <ChessBoard
                fen={fen}
                orientation={orientation}
                interactive={boardInteractive}
                allowedColor={orientation}
                themeId={settings.boardTheme}
                pieceSet={settings.pieceSet}
                showCoordinates={settings.showCoordinates}
                showLegalMoves={settings.showLegalMoves}
                highContrast={settings.highContrast}
                moveInput={settings.moveInput}
                lastMove={lastMove}
                hintSquares={isTimedMode ? [] : hintSquares}
                onMove={handleMove}
              />

              {isTimedMode && runState === 'idle' && (
                <div className="absolute inset-0 z-20 bg-black/65 flex items-center justify-center p-4">
                  <div className="bg-[#171C2B] border border-white/15 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl space-y-4">
                    <div className="w-11 h-11 rounded-xl bg-[#7657FF]/20 text-[#7657FF] flex items-center justify-center mx-auto">
                      {mode === 'rush' ? <Zap className="w-5 h-5 text-[#FFB547]" /> : <Shield className="w-5 h-5 text-[#27D980]" />}
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-[#F4F5FA]">
                        {mode === 'rush' ? c.puzzles.modeRush : c.puzzles.modeSurvival}
                      </h2>
                      <p className="text-xs text-[#9299AD] mt-1.5 leading-relaxed">
                        {mode === 'rush' ? c.puzzles.rushIntro : c.puzzles.survivalIntro}
                      </p>
                    </div>
                    <div className="text-xs text-[#9299AD]">
                      {c.puzzles.personalBest}:{' '}
                      <span className="font-mono font-bold text-[#F4F5FA] tabular-nums">{currentBest}</span>
                    </div>
                    <button
                      type="button"
                      data-testid="puzzle-run-start"
                      onClick={() => startRun(mode)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                    >
                      <Play className="w-4 h-4" />
                      {mode === 'rush' ? c.puzzles.startRush : c.puzzles.startSurvival}
                    </button>
                  </div>
                </div>
              )}

              {isTimedMode && runState === 'ended' && (
                <div className="absolute inset-0 z-20 bg-black/70 flex items-center justify-center p-4">
                  <div className="bg-[#171C2B] border border-white/15 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl space-y-4">
                    <div>
                      {isNewBest && (
                        <p className="text-xs font-semibold text-[#FFB547] inline-flex items-center gap-1 mb-1">
                          <Trophy className="w-3.5 h-3.5" />
                          {c.puzzles.newBest}
                        </p>
                      )}
                      <h2 className="text-xl font-bold text-[#F4F5FA]">{c.puzzles.runOver}</h2>
                      <p className="text-xs text-[#9299AD] mt-1">
                        {runEndReason === 'time' ? c.puzzles.timeUp : c.puzzles.threeStrikes}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 bg-[#111522] border border-white/8 rounded-xl p-3">
                      <div>
                        <span className="text-[11px] text-[#9299AD] block">{c.puzzles.finalScore}</span>
                        <span className="font-mono text-2xl font-bold text-[#27D980] tabular-nums">
                          {runScore}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-[#9299AD] block">{c.puzzles.personalBest}</span>
                        <span className="font-mono text-2xl font-bold text-[#F4F5FA] tabular-nums">
                          {currentBest}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => startRun(mode)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      {c.puzzles.playAgain}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Control & Catalog Panel */}
          <aside className="space-y-4">
            {isTimedMode ? (
              <>
                <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <span className="text-xs text-[#9299AD] block">{c.common.score}</span>
                      <span
                        data-testid="puzzle-run-score"
                        className="font-mono text-3xl font-bold text-[#27D980] tabular-nums"
                      >
                        {runScore}
                      </span>
                    </div>
                    {mode === 'rush' ? (
                      <div className="text-right">
                        <span className="text-xs text-[#9299AD] block">{c.puzzles.timeLeft}</span>
                        <span
                          data-testid="puzzle-rush-timer"
                          className={`font-mono text-2xl font-bold tabular-nums inline-flex items-center gap-1.5 ${
                            runTimeLeftMs < 20_000 && runState === 'active'
                              ? 'text-[#FF526B]'
                              : 'text-[#F4F5FA]'
                          }`}
                        >
                          <Clock className="w-4 h-4 text-[#28C5FF]" />
                          {formatTimerMMSS(runTimeLeftMs)}
                        </span>
                      </div>
                    ) : (
                      <div className="text-right">
                        <span className="text-xs text-[#9299AD] block">{c.common.time}</span>
                        <span className="text-sm font-semibold text-[#28C5FF]">
                          {c.puzzles.endless}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Strikes */}
                  <div className="flex items-center justify-between pt-3 border-t border-white/8">
                    <span className="text-xs text-[#9299AD]">{c.puzzles.strikes}</span>
                    <div className="flex items-center gap-2" data-testid="puzzle-run-strikes">
                      {[0, 1, 2].map((idx) => {
                        const hit = idx < runStrikes;
                        return (
                          <span
                            key={idx}
                            data-testid="puzzle-strike-slot"
                            data-hit={hit ? 'true' : 'false'}
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                              hit
                                ? 'bg-[#FF526B]/20 border-[#FF526B] text-[#FF526B]'
                                : 'bg-[#111522] border-white/10 text-[#9299AD]/40'
                            }`}
                          >
                            <X className="w-4 h-4" />
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {runState === 'active' && (
                    <div className="space-y-2 pt-2 border-t border-white/8">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#28C5FF]">
                        {fmt(c.puzzles.findBestMove, {
                          color: orientation === 'w' ? c.common.white : c.common.black,
                        })}
                      </p>
                      <p className="text-xs text-[#9299AD]">{c.puzzles.hintsDisabled}</p>
                      {status === 'wrong' && (
                        <div className="p-2.5 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 flex items-center gap-2 text-xs text-[#FF8A9B]">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>{fmt(c.puzzles.wrongMoveStrike, { n: runStrikes })}</span>
                        </div>
                      )}
                      {status === 'solved' && (
                        <div className="p-2.5 rounded-lg bg-[#27D980]/12 border border-[#27D980]/30 flex items-center gap-2 text-xs text-[#27D980] font-semibold">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{c.puzzles.puzzleSolved}</span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => finishRun('manual', mode, runScoreRef.current)}
                        className="w-full py-2 rounded-lg bg-[#111522] border border-white/10 hover:border-[#FF526B]/50 hover:text-[#FF8A9B] text-xs font-semibold text-[#9299AD] transition-colors"
                      >
                        {c.puzzles.endRun}
                      </button>
                    </div>
                  )}

                  {runState !== 'active' && (
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-white/8">
                      <span className="text-[#9299AD]">{c.puzzles.personalBest}</span>
                      <span className="font-mono font-bold text-[#F4F5FA] tabular-nums">{currentBest}</span>
                    </div>
                  )}
                </div>

                {(runSolved.length > 0 || runMissed.length > 0) && (
                  <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4 space-y-3">
                    <p className="text-xs text-[#9299AD]">{c.puzzles.clickToReview}</p>
                    {runMissed.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[#FF8A9B]">
                          {fmt(c.puzzles.puzzlesMissed, { n: runMissed.length })}
                        </p>
                        <div className="max-h-36 overflow-y-auto space-y-1">
                          {runMissed.map((p, i) => {
                            const loc = getLocalizedPuzzle(p, lang);
                            return (
                              <button
                                key={`m-${p.id}-${i}`}
                                type="button"
                                onClick={() => reviewInStandard(p)}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#111522] hover:bg-white/6 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="truncate text-[#F4F5FA]">{loc.title}</span>
                                <span className="font-mono text-[#FF8A9B] tabular-nums shrink-0">{p.rating}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {runSolved.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-[#27D980]">
                          {fmt(c.puzzles.puzzlesSolved, { n: runSolved.length })}
                        </p>
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {runSolved.map((p, i) => {
                            const loc = getLocalizedPuzzle(p, lang);
                            return (
                              <button
                                key={`s-${p.id}-${i}`}
                                type="button"
                                onClick={() => reviewInStandard(p)}
                                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-[#111522] hover:bg-white/6 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="truncate text-[#F4F5FA]">{loc.title}</span>
                                <span className="font-mono text-[#27D980] tabular-nums shrink-0">{p.rating}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-5 space-y-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#28C5FF]">
                      {fmt(c.puzzles.findBestMove, {
                        color: orientation === 'w' ? c.common.white : c.common.black,
                      })}
                    </p>
                    <p className="text-sm text-[#F4F5FA] leading-relaxed">{locActive.description}</p>
                  </div>

                  {status === 'wrong' && (
                    <div className="p-3 rounded-lg bg-[#FF526B]/12 border border-[#FF526B]/30 flex items-center gap-2 text-xs text-[#FF8A9B]">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>{c.puzzles.wrongMove}</span>
                    </div>
                  )}

                  {status === 'solved' && (
                    <div className="p-3 rounded-lg bg-[#27D980]/12 border border-[#27D980]/30 space-y-1 text-xs">
                      <div className="flex items-center gap-2 text-[#27D980] font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>
                          {c.puzzles.puzzleSolved}
                          {recording ? ` · ${c.common.saving}` : ''}
                        </span>
                      </div>
                      <p className="font-mono text-[#E2E6F3]">{solutionLine}</p>
                    </div>
                  )}

                  {status === 'revealed' && (
                    <div className="p-3 rounded-lg bg-[#111522] border border-white/10 space-y-1 text-xs">
                      <p className="text-[#9299AD] font-semibold">{c.puzzles.solutionShown}</p>
                      <p className="font-mono text-[#F4F5FA]">{solutionLine}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {status === 'solved' || status === 'revealed' ? (
                      <button
                        type="button"
                        onClick={handleNext}
                        className="col-span-2 py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                      >
                        {c.puzzles.nextPuzzle}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={handleHint}
                          className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-[#27D980]/50 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                        >
                          <Lightbulb className="w-3.5 h-3.5 text-[#27D980]" />
                          {c.puzzles.showHint}
                        </button>
                        <button
                          type="button"
                          onClick={handleShowSolution}
                          className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {c.puzzles.showSolution}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-white/8 text-xs">
                    <button
                      type="button"
                      onClick={() => loadPuzzle(activePuzzle)}
                      className="text-[#9299AD] hover:text-[#F4F5FA] inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {c.puzzles.retryPuzzle}
                    </button>
                    <button
                      type="button"
                      onClick={() => loadPuzzle(daily)}
                      className="text-[#28C5FF] hover:underline inline-flex items-center gap-1.5 font-medium"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {c.puzzles.dailyPuzzle}
                    </button>
                  </div>
                </div>

                {/* Filters & Puzzle Selector */}
                <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label={c.common.filter}
                      value={themeFilter}
                      onChange={(e) => setThemeFilter(e.target.value as (typeof THEMES)[number])}
                      className="bg-[#111522] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F4F5FA]"
                    >
                      {THEMES.map((th) => (
                        <option key={th} value={th}>
                          {themeLabel(th)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={c.common.level}
                      value={diffFilter}
                      onChange={(e) => setDiffFilter(e.target.value as (typeof DIFFICULTIES)[number])}
                      className="bg-[#111522] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-[#F4F5FA]"
                    >
                      {DIFFICULTIES.map((df) => (
                        <option key={df} value={df}>
                          {diffLabel(df)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-white/6">
                    {filteredPuzzles.length === 0 ? (
                      <p className="text-xs text-[#9299AD] text-center py-6">
                        {c.puzzles.noPuzzlesMatch}
                      </p>
                    ) : (
                      filteredPuzzles.map((p) => {
                        const loc = getLocalizedPuzzle(p, lang);
                        const isCurrent = p.id === activePuzzle.id;
                        const isSolved = solvedIds.has(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => loadPuzzle(p)}
                            className={`w-full text-left py-2.5 px-2 rounded flex items-center justify-between gap-2 text-xs transition-colors ${
                              isCurrent ? 'bg-[#7657FF]/18 text-[#F4F5FA]' : 'hover:bg-white/4 text-[#E2E6F3]'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="font-medium truncate">
                                {loc.title}
                                {p.id === daily.id ? ` · ${c.puzzles.dailyBadge}` : ''}
                              </p>
                              <p className="text-[11px] text-[#9299AD]">
                                {themeLabel(p.theme)} · {diffLabel(p.difficulty)}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {isSolved && <CheckCircle2 className="w-3.5 h-3.5 text-[#27D980]" />}
                              <span className="font-mono text-[#9299AD] tabular-nums">{p.rating}</span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </>
            )}
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
