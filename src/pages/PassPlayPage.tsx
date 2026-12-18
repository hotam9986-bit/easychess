import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Grid,
  Handshake,
  Microscope,
  RefreshCw,
  RotateCcw,
  Undo2,
  User,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard } from '../components/ChessBoard';
import { CapturedStrip } from '../components/CapturedStrip';
import { OpeningBadge } from '../components/OpeningBadge';
import { TIME_CONTROLS } from '../../shared/constants';
import { evaluateGameOutcome, formatClock, getCapturedPieces } from '../../shared/chessLogic';
import { detectOpening } from '../../shared/openings';
import type { GameResultReason, PieceColor } from '../../shared/types';
import { playChessSound } from '../chess/sound';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { fmt, tReason, useUiCopy } from '../i18n/uiCopy';

interface LocalMove {
  ply: number;
  san: string;
  from: string;
  to: string;
  fen: string;
}

interface TimeOpt {
  id: string;
  label: string;
  initialMs: number;
  incrementMs: number;
  unlimited?: boolean;
}

const LOCAL_TIME_OPTIONS: TimeOpt[] = [
  { id: 'unlimited', label: 'Unlimited', initialMs: 0, incrementMs: 0, unlimited: true },
  ...TIME_CONTROLS.filter((tc) => ['1+0', '3+2', '5+0', '10+0', '15+10'].includes(tc.id)),
];

const START_FEN = new Chess().fen();

export function PassPlayPage() {
  const c = useUiCopy();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const settings = useSettingsStore();
  const pushToast = useToastStore((s) => s.push);

  const [whiteNameInput, setWhiteNameInput] = useState('');
  const [blackNameInput, setBlackNameInput] = useState('');
  const [timeOptionId, setTimeOptionId] = useState('10+0');
  const [autoFlip, setAutoFlip] = useState(true);

  const [phase, setPhase] = useState<'setup' | 'playing' | 'finished'>('setup');
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [fen, setFen] = useState(START_FEN);
  const [moves, setMoves] = useState<LocalMove[]>([]);
  const [viewPly, setViewPly] = useState(0);
  const [whiteMs, setWhiteMs] = useState(600_000);
  const [blackMs, setBlackMs] = useState(600_000);
  const [clockRunning, setClockRunning] = useState(false);
  const [result, setResult] = useState<{
    winner: 'white' | 'black' | 'draw';
    reason: GameResultReason;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'resign' | 'draw' | null>(null);
  const [copiedPgn, setCopiedPgn] = useState(false);

  const chessRef = useRef<Chess>(new Chess());
  const lastTickRef = useRef<number>(Date.now());
  const autoStartedRef = useRef(false);

  const whiteName = whiteNameInput.trim() || c.passPlay.defaultWhite;
  const blackName = blackNameInput.trim() || c.passPlay.defaultBlack;

  const timeOption = useMemo(
    () => LOCAL_TIME_OPTIONS.find((o) => o.id === timeOptionId) ?? LOCAL_TIME_OPTIONS[0],
    [timeOptionId]
  );

  const finishGame = useCallback(
    (winner: 'white' | 'black' | 'draw', reason: GameResultReason) => {
      setPhase('finished');
      setClockRunning(false);
      setResult({ winner, reason });
      setConfirmAction(null);
      playChessSound(winner === 'draw' ? 'draw' : 'win', useSettingsStore.getState().soundEnabled);
    },
    []
  );

  const startGame = useCallback(
    (overrideTime?: string) => {
      const tc = LOCAL_TIME_OPTIONS.find((o) => o.id === (overrideTime ?? timeOptionId)) ?? timeOption;
      const fresh = new Chess();
      chessRef.current = fresh;
      setFen(fresh.fen());
      setMoves([]);
      setViewPly(0);
      setOrientation('w');
      setResult(null);
      setConfirmAction(null);
      setWhiteMs(tc.initialMs);
      setBlackMs(tc.initialMs);
      setClockRunning(false);
      lastTickRef.current = Date.now();
      setPhase('playing');
      playChessSound('start', useSettingsStore.getState().soundEnabled);
    },
    [timeOption, timeOptionId]
  );

  useEffect(() => {
    if (searchParams.get('autostart') === '1' && !autoStartedRef.current) {
      autoStartedRef.current = true;
      startGame();
    }
  }, [searchParams, startGame]);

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
          if (next === 0) finishGame('black', 'timeout');
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = Math.max(0, prev - dt);
          if (next === 0) finishGame('white', 'timeout');
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [clockRunning, finishGame, phase, timeOption.unlimited]);

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (phase !== 'playing') return false;
    if (viewPly !== moves.length) return false;
    const ch = chessRef.current;

    let moved;
    try {
      moved = ch.move({ from, to, promotion: promotion ?? 'q' });
    } catch {
      return false;
    }
    if (!moved) return false;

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
    setMoves((prev) => [...prev, { ply, san: moved.san, from: moved.from, to: moved.to, fen: nextFen }]);
    setViewPly(ply);
    setConfirmAction(null);

    const outcome = evaluateGameOutcome(ch);
    if (outcome.finished && outcome.winner && outcome.reason) {
      finishGame(outcome.winner, outcome.reason);
      return true;
    }

    if (autoFlip) {
      setOrientation(ch.turn());
    }
    return true;
  };

  const handleUndo = () => {
    if (phase !== 'playing' || moves.length === 0) return;
    const ch = chessRef.current;
    ch.undo();
    const nextFen = ch.fen();
    const nextMoves = moves.slice(0, -1);
    setFen(nextFen);
    setMoves(nextMoves);
    setViewPly(nextMoves.length);
    setConfirmAction(null);
    if (nextMoves.length === 0) setClockRunning(false);
    lastTickRef.current = Date.now();
    if (autoFlip) setOrientation(ch.turn());
    pushToast({ title: c.passPlay.moveUndone, tone: 'info' });
  };

  const handleResign = () => {
    if (phase !== 'playing') return;
    if (settings.confirmResign && confirmAction !== 'resign') {
      setConfirmAction('resign');
      return;
    }
    const turn = chessRef.current.turn();
    finishGame(turn === 'w' ? 'black' : 'white', 'resignation');
  };

  const handleAgreeDraw = () => {
    if (phase !== 'playing') return;
    if (confirmAction !== 'draw') {
      setConfirmAction('draw');
      return;
    }
    finishGame('draw', 'draw_agreement');
    pushToast({ title: c.passPlay.drawAgreed, tone: 'info' });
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

  const renderPlayerStrip = (color: PieceColor) => {
    const name = color === 'w' ? whiteName : blackName;
    const ms = color === 'w' ? whiteMs : blackMs;
    const isActiveTurn = phase === 'playing' && currentTurn === color;
    const isLow = !timeOption.unlimited && ms < 20_000 && phase === 'playing';
    const pieces = color === 'w' ? captured.whiteCaptured : captured.blackCaptured;
    const oppColor: PieceColor = color === 'w' ? 'b' : 'w';
    const adv = color === 'w' ? captured.materialDiff : -captured.materialDiff;

    return (
      <div className="flex items-center justify-between gap-3 py-2">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
              color === 'w'
                ? 'bg-[#F4F5FA] border-white/25 text-[#090B12]'
                : 'bg-[#171C2B] border-white/15 text-[#F4F5FA]'
            }`}
          >
            <User className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-[#F4F5FA] truncate">{name}</span>
              <span className="text-xs text-[#9299AD] shrink-0">
                {color === 'w' ? c.common.white : c.common.black}
              </span>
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
        <div className="max-w-3xl mx-auto space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#28C5FF] mb-1">
              {c.passPlay.badge}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{c.passPlay.title}</h1>
            <p className="text-sm text-[#9299AD] mt-1">{c.passPlay.subtitle}</p>
          </div>

          <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#C2C9DC]">{c.passPlay.whiteName}</span>
                <input
                  type="text"
                  maxLength={24}
                  value={whiteNameInput}
                  onChange={(e) => setWhiteNameInput(e.target.value)}
                  placeholder={c.passPlay.defaultWhite}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] placeholder:text-[#9299AD]/60 focus:outline-none focus:border-[#7657FF]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[#C2C9DC]">{c.passPlay.blackName}</span>
                <input
                  type="text"
                  maxLength={24}
                  value={blackNameInput}
                  onChange={(e) => setBlackNameInput(e.target.value)}
                  placeholder={c.passPlay.defaultBlack}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#111522] border border-white/10 text-sm text-[#F4F5FA] placeholder:text-[#9299AD]/60 focus:outline-none focus:border-[#7657FF]"
                />
              </label>
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#9299AD] mb-3">
                {c.common.timeControl}
              </p>
              <div className="flex flex-wrap gap-2">
                {LOCAL_TIME_OPTIONS.map((tc) => (
                  <button
                    key={tc.id}
                    type="button"
                    onClick={() => setTimeOptionId(tc.id)}
                    className={`py-2 px-3.5 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                      timeOptionId === tc.id
                        ? 'bg-[#7657FF] border-[#7657FF] text-white'
                        : 'bg-[#111522] border-white/8 text-[#9299AD] hover:text-[#F4F5FA]'
                    }`}
                  >
                    {tc.unlimited ? c.common.unlimited : tc.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#111522] border border-white/8 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#F4F5FA]">{c.passPlay.autoFlip}</p>
                <p className="text-xs text-[#9299AD] mt-0.5">{c.passPlay.autoFlipDesc}</p>
              </div>
              <input
                type="checkbox"
                checked={autoFlip}
                onChange={(e) => setAutoFlip(e.target.checked)}
                className="mt-1 h-4 w-4 accent-[#7657FF] rounded"
              />
            </label>

            <div className="flex justify-end pt-2 border-t border-white/8">
              <button
                type="button"
                data-testid="pass-play-start"
                onClick={() => startGame()}
                className="px-6 py-3 rounded-xl bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white transition-colors"
              >
                {c.passPlay.startGame}
              </button>
            </div>
          </div>
        </div>
      </AppLayout>
    );
  }

  const resultTitle = result
    ? result.winner === 'draw'
      ? c.game.drawResult
      : result.winner === 'white'
      ? c.game.whiteWins
      : c.game.blackWins
    : '';

  return (
    <AppLayout>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <div className="w-full max-w-[min(640px,calc(100vh-220px))] mx-auto">
          {renderPlayerStrip(topColor)}
          <div className="relative">
            <ChessBoard
              fen={displayedFen}
              orientation={orientation}
              interactive={phase === 'playing' && isAtLive}
              allowedColor="both"
              themeId={settings.boardTheme}
              pieceSet={settings.pieceSet}
              showCoordinates={settings.showCoordinates}
              showLegalMoves={settings.showLegalMoves}
              highContrast={settings.highContrast}
              moveInput={settings.moveInput}
              lastMove={displayedLastMove ? { from: displayedLastMove.from, to: displayedLastMove.to } : null}
              onMove={handleMove}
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
                    </p>
                  </div>
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => navigate('/analysis', { state: { pgn: chessRef.current.pgn() } })}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-sm font-semibold text-white inline-flex items-center justify-center gap-2"
                    >
                      <Microscope className="w-4 h-4" />
                      {c.common.analyzeGame}
                    </button>
                    <button
                      type="button"
                      onClick={() => startGame()}
                      className="w-full py-2.5 px-4 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-sm font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4" />
                      {c.common.rematch}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase('setup')}
                      className="w-full py-2 text-xs text-[#9299AD] hover:text-[#F4F5FA]"
                    >
                      {c.common.setup}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {renderPlayerStrip(bottomColor)}
        </div>

        <aside className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden flex flex-col lg:self-stretch lg:min-h-[600px] lg:max-h-[calc(100vh-112px)]">
          <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-2">
            <div className="text-xs text-[#9299AD] truncate">
              <span className="font-semibold text-[#F4F5FA]">{c.passPlay.title}</span> ·{' '}
              {timeOption.unlimited ? c.common.unlimited : timeOption.label}
            </div>
            <span className="text-xs font-medium text-[#28C5FF] shrink-0">
              {phase === 'finished'
                ? c.common.finished
                : fmt(c.passPlay.turnBanner, {
                    name: currentTurn === 'w' ? whiteName : blackName,
                  })}
            </span>
          </div>

          {opening && (
            <div className="px-3 pt-3">
              <OpeningBadge opening={opening} />
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-3 min-h-[180px]" aria-label={c.common.moves}>
            {movePairs.length === 0 ? (
              <p className="text-xs text-[#9299AD] text-center py-8">{c.common.noMovesYet}</p>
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

          <div className="p-3 border-t border-white/8 space-y-2">
            {confirmAction === 'resign' && phase === 'playing' && (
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
                    onClick={() => setConfirmAction(null)}
                    className="px-2 py-1 rounded text-[#9299AD] hover:text-[#F4F5FA]"
                  >
                    {c.common.cancel}
                  </button>
                </div>
              </div>
            )}

            {confirmAction === 'draw' && phase === 'playing' && (
              <div className="p-2.5 rounded-lg bg-[#28C5FF]/12 border border-[#28C5FF]/30 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#28C5FF]">{c.passPlay.confirmDrawTitle}</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleAgreeDraw}
                    className="px-2.5 py-1 rounded bg-[#28C5FF] text-[#090B12] font-semibold"
                  >
                    {c.common.confirm}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmAction(null)}
                    className="px-2 py-1 rounded text-[#9299AD] hover:text-[#F4F5FA]"
                  >
                    {c.common.cancel}
                  </button>
                </div>
              </div>
            )}

            {phase === 'playing' ? (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  data-testid="pass-play-undo"
                  disabled={moves.length === 0}
                  onClick={handleUndo}
                  className="py-2 px-2 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 disabled:opacity-35 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  {c.game.undo}
                </button>
                <button
                  type="button"
                  onClick={handleAgreeDraw}
                  className="py-2 px-2 rounded-lg bg-[#111522] border border-white/10 hover:border-[#28C5FF]/50 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  {c.game.agreeDraw}
                </button>
                <button
                  type="button"
                  onClick={handleResign}
                  className="py-2 px-2 rounded-lg bg-[#111522] border border-white/10 hover:border-[#FF526B]/50 hover:text-[#FF8A9B] text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1"
                >
                  <Flag className="w-3.5 h-3.5" />
                  {c.game.resign}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/analysis', { state: { pgn: chessRef.current.pgn() } })}
                  className="py-2 px-3 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5"
                >
                  <Microscope className="w-3.5 h-3.5" />
                  {c.common.analyze}
                </button>
                <button
                  type="button"
                  onClick={() => startGame()}
                  className="py-2 px-3 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {c.common.newGame}
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-1 gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={c.game.flipBoard}
                  title={c.game.flipBoard}
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={c.game.toggleSound}
                  title={c.game.toggleSound}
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
                  aria-label={c.game.toggleCoords}
                  title={c.game.toggleCoords}
                  onClick={() => settings.update({ showCoordinates: !settings.showCoordinates })}
                  className={`p-2 rounded-lg hover:bg-white/6 ${
                    settings.showCoordinates ? 'text-[#28C5FF]' : 'text-[#9299AD]'
                  }`}
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={c.game.copyPgn}
                  title={c.game.copyPgn}
                  disabled={moves.length === 0}
                  onClick={() => void handleCopyPgn()}
                  className="p-2 rounded-lg text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/6 disabled:opacity-35"
                >
                  {copiedPgn ? <Check className="w-4 h-4 text-[#27D980]" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setAutoFlip((v) => !v)}
                  className={`text-xs font-medium ${autoFlip ? 'text-[#28C5FF]' : 'text-[#9299AD]'}`}
                >
                  {c.passPlay.autoFlipShort}
                </button>
                <button
                  type="button"
                  onClick={() => setPhase('setup')}
                  className="text-xs text-[#9299AD] hover:text-[#F4F5FA]"
                >
                  {c.common.setup}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </AppLayout>
  );
}
