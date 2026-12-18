import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Chess } from 'chess.js';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  Microscope,
  Square as StopIcon,
  RotateCcw,
  Copy,
  Check,
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  ChevronLast,
  Upload,
} from 'lucide-react';
import { AppLayout } from '../layouts/AppLayout';
import { ChessBoard } from '../components/ChessBoard';
import { OpeningBadge } from '../components/OpeningBadge';
import { chessEngine } from '../chess/engine';
import {
  classifyMoveLoss,
  formatEvalScore,
  uciToSan,
} from '../../shared/chessLogic';
import { detectOpening } from '../../shared/openings';
import type { MoveAnalysis, PieceColor } from '../../shared/types';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useToastStore } from '../stores/useToastStore';
import { useUiCopy } from '../i18n/uiCopy';

const OPERA_GAME_PGN = `1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#`;

interface ParsedMove {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
}

const START_FEN = new Chess().fen();

const CLASS_COLORS: Record<MoveAnalysis['classification'], string> = {
  book: 'text-[#9299AD]',
  best: 'text-[#27D980]',
  excellent: 'text-[#28C5FF]',
  good: 'text-[#A8B2CC]',
  inaccuracy: 'text-[#FFB547]',
  mistake: 'text-[#FF8A4C]',
  blunder: 'text-[#FF526B]',
};


function parsePgnToMoves(rawPgn: string): ParsedMove[] | null {
  const trimmed = rawPgn.trim();
  if (!trimmed) return [];
  const loader = new Chess();
  try {
    loader.loadPgn(trimmed);
  } catch {
    return null;
  }
  const verbose = loader.history({ verbose: true });
  const replay = new Chess();
  const list: ParsedMove[] = [];
  for (let i = 0; i < verbose.length; i++) {
    const m = verbose[i];
    const fenBefore = replay.fen();
    const applied = replay.move(m.san);
    if (!applied) break;
    list.push({
      ply: i + 1,
      san: applied.san,
      uci: `${applied.from}${applied.to}${applied.promotion ?? ''}`,
      from: applied.from,
      to: applied.to,
      fenBefore,
      fenAfter: replay.fen(),
    });
  }
  return list;
}

function evalToWhitePercent(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 97 : 3;
  const clamped = Math.max(-800, Math.min(800, cp));
  return Math.round(50 + (clamped / 800) * 46);
}

function stripBlankPgnHeaders(raw: string): string {
  const cleaned = raw
    .split(/\r?\n/)
    .filter((line) => !/^\[[A-Za-z0-9_]+\s+"(\?+|\?{4}\.\?\?\.\?\?|\*)"\]$/.test(line.trim()))
    .join('\n')
    .trim();
  return cleaned || raw.trim();
}

export function AnalysisPage() {
  const c = useUiCopy();
  const location = useLocation();
  const routePgn = (location.state as { pgn?: string } | null)?.pgn;
  const settings = useSettingsStore();
  const pushToast = useToastStore((s) => s.push);

  const classLabels: Record<MoveAnalysis['classification'], string> = {
    book: c.analysis.classify.book,
    best: c.analysis.classify.best,
    excellent: c.analysis.brilliant,
    good: c.analysis.classify.good,
    inaccuracy: c.analysis.classify.inaccuracy,
    mistake: c.analysis.classify.mistake,
    blunder: c.analysis.classify.blunder,
  };

  const initialPgn =
    routePgn && routePgn.trim().length > 0 ? stripBlankPgnHeaders(routePgn) : OPERA_GAME_PGN;
  const [pgnInput, setPgnInput] = useState(initialPgn);
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [moves, setMoves] = useState<ParsedMove[]>(() => parsePgnToMoves(initialPgn) ?? []);
  const [ply, setPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [copied, setCopied] = useState(false);

  const [analyses, setAnalyses] = useState<Record<number, MoveAnalysis>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const runIdRef = useRef(0);

  const loadPgn = useCallback((raw: string) => {
    runIdRef.current += 1;
    setAnalyzing(false);
    setProgress(0);
    const parsed = parsePgnToMoves(raw);
    if (parsed === null) {
      setPgnError(c.analysis.invalidInput);
      return;
    }
    setPgnError(null);
    setMoves(parsed);
    setAnalyses({});
    setPly(parsed.length);
  }, [c.analysis.invalidInput]);

  useEffect(() => {
    if (routePgn && routePgn.trim()) {
      const clean = stripBlankPgnHeaders(routePgn);
      setPgnInput(clean);
      loadPgn(clean);
    }
  }, [loadPgn, routePgn]);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
    };
  }, []);

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') setPly((p) => Math.max(0, p - 1));
      else if (e.key === 'ArrowRight') setPly((p) => Math.min(moves.length, p + 1));
      else if (e.key === 'Home') setPly(0);
      else if (e.key === 'End') setPly(moves.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moves.length]);

  const runAnalysis = async () => {
    if (moves.length === 0) return;
    const runId = ++runIdRef.current;
    setAnalyzing(true);
    setProgress(0);
    setAnalyses({});

    let prevEval = await chessEngine.search({
      fen: moves[0].fenBefore,
      skillLevel: 20,
      depth: 10,
      moveTimeMs: 280,
    });

    for (let i = 0; i < moves.length; i++) {
      if (runIdRef.current !== runId) return;
      const m = moves[i];
      const nextEval = await chessEngine.search({
        fen: m.fenAfter,
        skillLevel: 20,
        depth: 10,
        moveTimeMs: 280,
      });
      if (runIdRef.current !== runId) return;

      const moverSign = m.ply % 2 === 1 ? 1 : -1;
      const cpBefore = Math.max(-1500, Math.min(1500, prevEval.scoreCp));
      const cpAfter = Math.max(-1500, Math.min(1500, nextEval.scoreCp));
      const cpLoss = Math.max(0, (cpBefore - cpAfter) * moverSign);
      const classification = classifyMoveLoss(cpLoss, m.uci, prevEval.bestMoveUci, m.ply);
      const bestMoveSan = prevEval.bestMoveUci ? uciToSan(m.fenBefore, prevEval.bestMoveUci) : null;

      const entry: MoveAnalysis = {
        ply: m.ply,
        san: m.san,
        uci: m.uci,
        fenBefore: m.fenBefore,
        fenAfter: m.fenAfter,
        evalBeforeCp: prevEval.scoreCp,
        evalAfterCp: nextEval.scoreCp,
        mateBefore: prevEval.mate,
        mateAfter: nextEval.mate,
        bestMoveUci: prevEval.bestMoveUci,
        bestMoveSan,
        cpLoss,
        classification,
      };
      setAnalyses((prev) => ({ ...prev, [m.ply]: entry }));
      setProgress(i + 1);
      prevEval = nextEval;
    }

    if (runIdRef.current === runId) {
      setAnalyzing(false);
    }
  };

  const stopAnalysis = () => {
    runIdRef.current += 1;
    setAnalyzing(false);
  };

  const handleCopyPgn = async () => {
    try {
      await navigator.clipboard.writeText(pgnInput);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      pushToast({ title: c.game.copyPgnFailed, tone: 'error' });
    }
  };

  const currentMove = ply > 0 ? moves[ply - 1] : null;
  const currentAnalysis = ply > 0 ? analyses[ply] : null;
  const displayedFen = currentMove ? currentMove.fenAfter : START_FEN;
  const opening = useMemo(
    () => detectOpening(moves.slice(0, ply).map((m) => m.san)),
    [moves, ply]
  );

  const evalCp = currentAnalysis ? currentAnalysis.evalAfterCp : 0;
  const evalMate = currentAnalysis ? currentAnalysis.mateAfter : null;
  const whitePct = evalToWhitePercent(evalCp, evalMate);

  const bestMoveArrow = useMemo(() => {
    if (
      !currentAnalysis?.bestMoveUci ||
      currentAnalysis.bestMoveUci === currentAnalysis.uci ||
      currentAnalysis.classification === 'book' ||
      currentAnalysis.classification === 'best'
    ) {
      return null;
    }
    return {
      from: currentAnalysis.bestMoveUci.slice(0, 2),
      to: currentAnalysis.bestMoveUci.slice(2, 4),
    };
  }, [currentAnalysis]);

  const chartData = useMemo(() => {
    return moves.map((m) => {
      const a = analyses[m.ply];
      const clamped = a ? Math.max(-8, Math.min(8, a.evalAfterCp / 100)) : 0;
      return { ply: m.ply, label: `${Math.ceil(m.ply / 2)}${m.ply % 2 ? '.' : '...'} ${m.san}`, score: clamped };
    });
  }, [analyses, moves]);

  const counts = useMemo(() => {
    const map: Record<MoveAnalysis['classification'], number> = {
      book: 0,
      best: 0,
      excellent: 0,
      good: 0,
      inaccuracy: 0,
      mistake: 0,
      blunder: 0,
    };
    for (const a of Object.values(analyses)) {
      map[a.classification] += 1;
    }
    return map;
  }, [analyses]);

  const analyzedCount = Object.keys(analyses).length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F4F5FA]">{c.analysis.title}</h1>
            <p className="text-sm text-[#9299AD] mt-1">{c.analysis.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {analyzing ? (
              <button
                type="button"
                onClick={stopAnalysis}
                className="px-4 py-2 rounded-lg bg-[#FF526B] hover:bg-[#ff667c] text-xs font-semibold text-white inline-flex items-center gap-2"
              >
                <StopIcon className="w-3.5 h-3.5" />
                {c.common.stop} ({progress}/{moves.length})
              </button>
            ) : (
              <button
                type="button"
                disabled={moves.length === 0}
                onClick={() => void runAnalysis()}
                className="px-4 py-2 rounded-lg bg-[#7657FF] hover:bg-[#876BFF] text-xs font-semibold text-white inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Microscope className="w-3.5 h-3.5" />
                {c.analysis.analyzeFull}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start">
          {/* Eval Bar + Board */}
          <div className="w-full max-w-[min(540px,calc(100vh-310px))] mx-auto space-y-4">
            <div className="flex items-stretch gap-3">
              {/* Vertical evaluation bar */}
              <div
                className="ec-eval-bar w-6 shrink-0 rounded-lg overflow-hidden border border-white/12 bg-[#1B2030] relative flex flex-col justify-end"
                aria-label={`${c.analysis.engineEval} ${formatEvalScore(evalCp, evalMate)}`}
              >
                <div
                  className="ec-eval-white w-full bg-[#F4F5FA] transition-all duration-300"
                  style={{ height: `${orientation === 'w' ? whitePct : 100 - whitePct}%` }}
                />
                <span
                  className={`absolute inset-x-0 text-center text-[9px] font-mono font-bold leading-none ${
                    whitePct >= 50
                      ? 'bottom-1.5 text-[#090B12] ec-eval-label-dark'
                      : 'top-1.5 text-[#F4F5FA] ec-eval-label-light'
                  }`}
                >
                  {formatEvalScore(evalCp, evalMate)}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                <ChessBoard
                  fen={displayedFen}
                  orientation={orientation}
                  interactive={false}
                  themeId={settings.boardTheme}
                  pieceSet={settings.pieceSet}
                  showCoordinates={settings.showCoordinates}
                  showLegalMoves={false}
                  highContrast={settings.highContrast}
                  lastMove={currentMove ? { from: currentMove.from, to: currentMove.to } : null}
                  bestMoveArrow={bestMoveArrow}
                />
              </div>
            </div>

            {/* Evaluation Graph */}
            {analyzedCount > 0 && (
              <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4">
                <div className="flex items-center justify-between text-xs text-[#9299AD] mb-2">
                  <span>{c.analysis.engineEval}</span>
                  <span className="font-mono tabular-nums">
                    {analyzedCount}/{moves.length} {c.common.moves.toLowerCase()}
                  </span>
                </div>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={chartData}
                      onClick={(state) => {
                        const idx = state?.activeTooltipIndex;
                        if (typeof idx === 'number') setPly(idx + 1);
                      }}
                    >
                      <XAxis dataKey="ply" hide />
                      <YAxis domain={[-8, 8]} hide />
                      <ReferenceLine y={0} stroke="rgba(244,245,250,0.2)" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#111522',
                          border: '1px solid rgba(244,245,250,0.12)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                        formatter={(value: unknown) => [
                          `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(1)}`,
                          c.analysis.engineEval,
                        ]}
                        labelFormatter={(label: unknown) => {
                          const item = chartData[Number(label) - 1];
                          return item?.label ?? `${label}`;
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="score"
                        stroke="#7657FF"
                        fill="#7657FF"
                        fillOpacity={0.22}
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Right Panel */}
          <aside className="space-y-4">
            {/* Classification Summary & Current Move Note */}
            <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4 space-y-3">
              {opening && <OpeningBadge opening={opening} />}
              {currentAnalysis ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-mono font-bold text-[#F4F5FA]">
                      {Math.ceil(currentAnalysis.ply / 2)}
                      {currentAnalysis.ply % 2 === 1 ? '.' : '...'} {currentAnalysis.san}
                    </span>
                    <span className={`text-xs font-semibold ${CLASS_COLORS[currentAnalysis.classification]}`}>
                      {classLabels[currentAnalysis.classification]}
                    </span>
                  </div>
                  <p className="text-xs text-[#9299AD]">
                    {c.analysis.engineEval}:{' '}
                    <span className="font-mono text-[#F4F5FA]">{formatEvalScore(currentAnalysis.evalAfterCp, currentAnalysis.mateAfter)}</span>
                    {currentAnalysis.bestMoveSan && currentAnalysis.bestMoveSan !== currentAnalysis.san && (
                      <>
                        {' '}· {c.analysis.bestMove}:{' '}
                        <span className="font-mono text-[#28C5FF]">{currentAnalysis.bestMoveSan}</span>
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-[#9299AD]">
                  {ply === 0 ? c.analysis.loadStart : c.analysis.subtitle}
                </p>
              )}

              {analyzedCount > 0 && (
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/8 text-xs">
                  {(['best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'] as const).map((k) => (
                    <div key={k} className="flex items-center justify-between bg-[#111522] px-2.5 py-1.5 rounded">
                      <span className={CLASS_COLORS[k]}>{classLabels[k]}</span>
                      <span className="font-mono text-[#F4F5FA] tabular-nums">{counts[k]}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Moves List + Stepper */}
            <div className="bg-[#171C2B] border border-white/8 rounded-2xl overflow-hidden flex flex-col">
              <div className="max-h-72 overflow-y-auto p-3 space-y-0.5 font-mono text-xs">
                {moves.length === 0 ? (
                  <p className="text-[#9299AD] text-center py-8 font-sans">{c.common.noMovesYet}</p>
                ) : (
                  moves.map((m) => {
                    const a = analyses[m.ply];
                    const active = ply === m.ply;
                    return (
                      <button
                        key={m.ply}
                        type="button"
                        onClick={() => setPly(m.ply)}
                        className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between gap-2 ${
                          active ? 'bg-[#7657FF] text-white' : 'hover:bg-white/6 text-[#F4F5FA]'
                        }`}
                      >
                        <span>
                          <span className={active ? 'text-white/75 mr-2' : 'text-[#9299AD] mr-2'}>
                            {Math.ceil(m.ply / 2)}
                            {m.ply % 2 === 1 ? '.' : '...'}
                          </span>
                          <span className="font-semibold">{m.san}</span>
                        </span>
                        {a && (
                          <span className="flex items-center gap-2 text-[11px] shrink-0">
                            <span className={active ? 'text-white/90' : CLASS_COLORS[a.classification]}>
                              {classLabels[a.classification]}
                            </span>
                            <span className={active ? 'text-white/80' : 'text-[#9299AD]'}>
                              {formatEvalScore(a.evalAfterCp, a.mateAfter)}
                            </span>
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-3 py-2 border-t border-white/8 flex items-center justify-between bg-[#111522]/60">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={c.game.firstMove}
                    disabled={ply === 0}
                    onClick={() => setPly(0)}
                    className="p-1.5 rounded hover:bg-white/8 disabled:opacity-35"
                  >
                    <ChevronFirst className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={c.game.prevMove}
                    disabled={ply === 0}
                    onClick={() => setPly((p) => Math.max(0, p - 1))}
                    className="p-1.5 rounded hover:bg-white/8 disabled:opacity-35"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={c.game.nextMove}
                    disabled={ply >= moves.length}
                    onClick={() => setPly((p) => Math.min(moves.length, p + 1))}
                    className="p-1.5 rounded hover:bg-white/8 disabled:opacity-35"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={c.game.lastMove}
                    disabled={ply >= moves.length}
                    onClick={() => setPly(moves.length)}
                    className="p-1.5 rounded hover:bg-white/8 disabled:opacity-35"
                  >
                    <ChevronLast className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={c.game.flipBoard}
                    onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                    className="p-1.5 rounded text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/8"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={c.game.copyPgn}
                    onClick={() => void handleCopyPgn()}
                    className="p-1.5 rounded text-[#9299AD] hover:text-[#F4F5FA] hover:bg-white/8"
                  >
                    {copied ? <Check className="w-4 h-4 text-[#27D980]" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* PGN Import */}
            <div className="bg-[#171C2B] border border-white/8 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#F4F5FA]">{c.analysis.importGame}</span>
                <button
                  type="button"
                  onClick={() => {
                    setPgnInput(OPERA_GAME_PGN);
                    loadPgn(OPERA_GAME_PGN);
                  }}
                  className="text-[#28C5FF] hover:underline"
                >
                  Opera Game
                </button>
              </div>
              <textarea
                rows={3}
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                placeholder={c.analysis.pastePlaceholder}
                aria-label={c.analysis.importGame}
                className="w-full bg-[#111522] border border-white/10 rounded-lg p-2.5 font-mono text-xs text-[#F4F5FA]"
              />
              {pgnError && <p className="text-xs text-[#FF8A9B]">{pgnError}</p>}
              <button
                type="button"
                onClick={() => loadPgn(pgnInput)}
                className="w-full py-2 rounded-lg bg-[#111522] border border-white/10 hover:border-white/25 text-xs font-semibold text-[#F4F5FA] inline-flex items-center justify-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                {c.analysis.loadPosition}
              </button>
            </div>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
