import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { BOARD_THEMES } from '../../shared/constants';
import { findKingSquare } from '../../shared/chessLogic';
import { computePieceTransitions, type BoardPiece } from '../../shared/boardTransitions';
import { getPremoveTargets, isPremovePromotion } from '../../shared/premove';
import type { BoardThemeId, PieceColor, PieceSetId } from '../../shared/types';
import { useSettingsStore } from '../stores/useSettingsStore';
import { fmt, useUiCopy } from '../i18n/uiCopy';
import { ChessPiece } from './ChessPiece';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

type AnnotColorKey = 'amber' | 'green' | 'blue';

const ANNOT_SQUARE_COLORS: Record<AnnotColorKey, string> = {
  amber: 'rgba(255, 138, 76, 0.52)',
  green: 'rgba(39, 217, 128, 0.48)',
  blue: 'rgba(40, 197, 255, 0.48)',
};

const ANNOT_ARROW_COLORS: Record<AnnotColorKey, string> = {
  amber: 'rgba(255, 138, 76, 0.80)',
  green: 'rgba(39, 217, 128, 0.80)',
  blue: 'rgba(40, 197, 255, 0.80)',
};

export interface PremoveSpec {
  from: string;
  to: string;
  promotion?: 'q' | 'r' | 'b' | 'n';
}

export interface ChessBoardProps {
  fen: string;
  orientation?: PieceColor;
  interactive?: boolean;
  allowedColor?: PieceColor | 'both';
  themeId?: BoardThemeId;
  pieceSet?: PieceSetId;
  showCoordinates?: boolean;
  showLegalMoves?: boolean;
  highContrast?: boolean;
  moveInput?: 'both' | 'click' | 'drag';
  lastMove?: { from: string; to: string } | null;
  hintSquares?: string[];
  bestMoveArrow?: { from: string; to: string } | null;
  allowAnnotations?: boolean;
  allowPremove?: boolean;
  premove?: PremoveSpec | null;
  onPremove?: (move: PremoveSpec | null) => void;
  onMove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => boolean | void;
  animatePieces?: boolean;
  className?: string;
}

function squareToGrid(sq: string, orientation: PieceColor): { col: number; row: number } {
  const fileIdx = FILES.indexOf(sq[0]);
  const rankIdx = RANKS.indexOf(sq[1]);
  return {
    col: orientation === 'w' ? fileIdx : 7 - fileIdx,
    row: orientation === 'w' ? rankIdx : 7 - rankIdx,
  };
}

function squareToPercent(sq: string, orientation: PieceColor): { x: number; y: number } {
  const { col, row } = squareToGrid(sq, orientation);
  return { x: col * 12.5 + 6.25, y: row * 12.5 + 6.25 };
}

function computeArrowLine(fromSq: string, toSq: string, orientation: PieceColor) {
  const from = squareToPercent(fromSq, orientation);
  const to = squareToPercent(toSq, orientation);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const startTrim = 2.6;
  const endTrim = 4.2;
  return {
    from: { x: from.x + (dx / len) * startTrim, y: from.y + (dy / len) * startTrim },
    to: { x: to.x - (dx / len) * endTrim, y: to.y - (dy / len) * endTrim },
  };
}

function pickAnnotColor(e: React.PointerEvent): AnnotColorKey {
  if (e.shiftKey) return 'green';
  if (e.altKey || e.ctrlKey || e.metaKey) return 'blue';
  return 'amber';
}

interface ActiveFlyingPiece {
  id: number;
  from: string;
  to: string;
  piece: BoardPiece;
}

interface ActiveCaptureFade {
  id: number;
  square: string;
  piece: BoardPiece;
}

interface UserArrow {
  from: string;
  to: string;
  color: AnnotColorKey;
}

export function ChessBoard({
  fen,
  orientation = 'w',
  interactive = true,
  allowedColor = 'both',
  themeId = 'midnight',
  pieceSet = 'classic',
  showCoordinates = true,
  showLegalMoves = true,
  highContrast = false,
  moveInput = 'both',
  lastMove = null,
  hintSquares = [],
  bestMoveArrow = null,
  allowAnnotations = true,
  allowPremove = false,
  premove = null,
  onPremove,
  onMove,
  animatePieces: animatePiecesProp,
  className = '',
}: ChessBoardProps) {
  const c = useUiCopy();
  const rawId = useId();
  const markerPrefix = `ec-arrow-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const storeAnimate = useSettingsStore((s) => s.animatePieces);
  const storeReducedMotion = useSettingsStore((s) => s.reducedMotion);
  const shouldAnimate = (animatePiecesProp ?? storeAnimate) && !storeReducedMotion;

  const boardRef = useRef<HTMLDivElement>(null);
  const justSelectedRef = useRef<string | null>(null);
  const lastDroppedRef = useRef<{ from: string; to: string; at: number } | null>(null);
  const suppressNextAnnotRef = useRef(false);
  const prevSnapshotRef = useRef<{
    fen: string;
    orientation: PieceColor;
    map: Map<string, BoardPiece>;
  } | null>(null);
  const animSeqRef = useRef(0);
  const animTimerRef = useRef<number | null>(null);

  const [flyingPieces, setFlyingPieces] = useState<ActiveFlyingPiece[]>([]);
  const [captureFades, setCaptureFades] = useState<ActiveCaptureFade[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: PieceColor } | null>(null);
  const [dragState, setDragState] = useState<{
    from: string;
    piece: BoardPiece;
    x: number;
    y: number;
  } | null>(null);

  const [annotSquares, setAnnotSquares] = useState<Record<string, AnnotColorKey>>({});
  const [annotArrows, setAnnotArrows] = useState<UserArrow[]>([]);
  const [annotDrag, setAnnotDrag] = useState<{
    from: string;
    to: string;
    color: AnnotColorKey;
  } | null>(null);

  const theme = BOARD_THEMES[themeId] ?? BOARD_THEMES.midnight;

  const clearAnnotations = () => {
    setAnnotSquares((prev) => (Object.keys(prev).length === 0 ? prev : {}));
    setAnnotArrows((prev) => (prev.length === 0 ? prev : []));
  };

  useEffect(() => {
    setSelected(null);
    setPendingPromo(null);
    justSelectedRef.current = null;
    clearAnnotations();
    setAnnotDrag(null);
  }, [fen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingPromo) setPendingPromo(null);
      if (selected) setSelected(null);
      if (premove && onPremove) onPremove(null);
      clearAnnotations();
      setAnnotDrag(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPremove, pendingPromo, premove, selected]);

  const { chess, boardMap, checkedKing, isPremoveMode, legalTargets, captureTargets, premoveTargets } =
    useMemo(() => {
      const ch = new Chess();
      try {
        ch.load(fen);
      } catch {
        // keep default position if invalid fen string passed transiently
      }
      const map = new Map<string, { color: PieceColor; type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k' }>();
      const grid = ch.board();
      for (let r = 0; r < 8; r++) {
        for (let col = 0; col < 8; col++) {
          const cell = grid[r][col];
          if (cell) map.set(cell.square, { color: cell.color, type: cell.type });
        }
      }
      const kingSq = ch.inCheck() ? findKingSquare(ch, ch.turn()) : null;
      const pmMode = Boolean(
        allowPremove && onPremove && interactive && allowedColor !== 'both' && ch.turn() !== allowedColor
      );

      const targets = new Set<string>();
      const captures = new Set<string>();
      const pmTargets = new Set<string>();

      if (selected) {
        if (pmMode && allowedColor !== 'both') {
          for (const sq of getPremoveTargets(map, selected, allowedColor)) {
            if (sq !== selected) pmTargets.add(sq);
          }
        } else {
          const moves = ch.moves({ square: selected as Square, verbose: true });
          for (const m of moves) {
            targets.add(m.to);
            if (m.captured || m.isEnPassant()) captures.add(m.to);
          }
        }
      }
      return {
        chess: ch,
        boardMap: map,
        checkedKing: kingSq,
        isPremoveMode: pmMode,
        legalTargets: targets,
        captureTargets: captures,
        premoveTargets: pmTargets,
      };
    }, [allowPremove, allowedColor, fen, interactive, onPremove, selected]);

  useLayoutEffect(() => {
    const prev = prevSnapshotRef.current;
    prevSnapshotRef.current = { fen, orientation, map: boardMap };

    if (!prev || prev.fen === fen || prev.orientation !== orientation) {
      if (prev && prev.orientation !== orientation) {
        setFlyingPieces([]);
        setCaptureFades([]);
      }
      return;
    }

    if (!shouldAnimate) {
      setFlyingPieces([]);
      setCaptureFades([]);
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      return;
    }

    const diff = computePieceTransitions(prev.map, boardMap, lastMove);
    const dropped = lastDroppedRef.current;
    const now = Date.now();
    const isFreshDrop = (from: string, to: string) =>
      Boolean(dropped && dropped.from === from && dropped.to === to && now - dropped.at < 300);

    const nextFlying: ActiveFlyingPiece[] = diff.moves
      .filter((m) => !isFreshDrop(m.from, m.to))
      .map((m) => ({ id: ++animSeqRef.current, ...m }));

    const nextCaptures: ActiveCaptureFade[] = diff.captures.map((cap) => ({
      id: ++animSeqRef.current,
      ...cap,
    }));

    if (nextFlying.length === 0 && nextCaptures.length === 0) {
      setFlyingPieces([]);
      setCaptureFades([]);
      return;
    }

    setFlyingPieces(nextFlying);
    setCaptureFades(nextCaptures);

    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    const batchMaxId = animSeqRef.current;
    animTimerRef.current = window.setTimeout(() => {
      setFlyingPieces((cur) => cur.filter((p) => p.id > batchMaxId));
      setCaptureFades((cur) => cur.filter((cap) => cap.id > batchMaxId));
      animTimerRef.current = null;
    }, 300);
  }, [boardMap, fen, lastMove, orientation, shouldAnimate]);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const canControlColor = (color: PieceColor): boolean => {
    if (!interactive) return false;
    if (isPremoveMode) {
      return allowedColor === color;
    }
    if (!onMove) return false;
    if (chess.turn() !== color) return false;
    return allowedColor === 'both' || allowedColor === color;
  };

  const attemptMoveOrPremove = (from: string, to: string) => {
    const piece = boardMap.get(from);
    if (!piece) return;

    if (isPremoveMode && onPremove && allowedColor !== 'both') {
      const targets = getPremoveTargets(boardMap, from, allowedColor);
      if (targets.has(to) && to !== from) {
        const promo = isPremovePromotion(boardMap, from, to) ? 'q' : undefined;
        onPremove({ from, to, promotion: promo });
      }
      setSelected(null);
      return;
    }

    if (!onMove) return;
    const moves = chess.moves({ square: from as Square, verbose: true });
    const matching = moves.filter((m) => m.to === to);
    if (matching.length === 0) return;

    const isPromotion = matching.some((m) => m.isPromotion());
    if (isPromotion) {
      setPendingPromo({ from, to, color: piece.color });
      setSelected(null);
      return;
    }

    onMove(from, to);
    setSelected(null);
  };

  const handleSquareClick = (sq: string) => {
    clearAnnotations();
    if (!interactive || moveInput === 'drag') return;
    if (!onMove && !isPremoveMode) return;
    if (pendingPromo) return;

    if (justSelectedRef.current === sq) {
      justSelectedRef.current = null;
      return;
    }
    justSelectedRef.current = null;

    if (selected === sq) {
      setSelected(null);
      return;
    }

    if (selected && (isPremoveMode ? premoveTargets.has(sq) : legalTargets.has(sq))) {
      attemptMoveOrPremove(selected, sq);
      return;
    }

    const piece = boardMap.get(sq);
    if (piece && canControlColor(piece.color)) {
      setSelected(sq);
    } else {
      setSelected(null);
      if (isPremoveMode && premove && onPremove) {
        onPremove(null);
      }
    }
  };

  const squareFromPointer = (clientX: number, clientY: number): string | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
    const col = Math.floor(relX * 8);
    const row = Math.floor(relY * 8);
    const file = orientation === 'w' ? FILES[col] : FILES[7 - col];
    const rank = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
    return `${file}${rank}`;
  };

  const handlePointerDown = (e: React.PointerEvent, sq: string) => {
    if (e.button === 2) {
      if (premove && onPremove) {
        onPremove(null);
        setSelected(null);
        suppressNextAnnotRef.current = true;
        return;
      }
      if (allowAnnotations) {
        suppressNextAnnotRef.current = false;
        setAnnotDrag({ from: sq, to: sq, color: pickAnnotColor(e) });
      }
      return;
    }

    if (e.button !== 0) return;
    clearAnnotations();

    if (!interactive || moveInput === 'click') return;
    if (!onMove && !isPremoveMode) return;
    const piece = boardMap.get(sq);
    if (!piece || !canControlColor(piece.color)) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (selected !== sq) {
      justSelectedRef.current = sq;
    }
    setSelected(sq);
    setDragState({
      from: sq,
      piece,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (annotDrag) {
      const sq = squareFromPointer(e.clientX, e.clientY);
      if (sq && sq !== annotDrag.to) {
        setAnnotDrag((prev) => (prev ? { ...prev, to: sq } : null));
      }
    }
    if (!dragState) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDragState((prev) =>
      prev ? { ...prev, x: e.clientX - rect.left, y: e.clientY - rect.top } : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (e.button === 2) {
      if (suppressNextAnnotRef.current) {
        suppressNextAnnotRef.current = false;
        setAnnotDrag(null);
        return;
      }
      if (annotDrag) {
        const target = squareFromPointer(e.clientX, e.clientY) ?? annotDrag.to;
        const { from, color } = annotDrag;
        setAnnotDrag(null);
        if (target === from) {
          setAnnotSquares((prev) => {
            const next = { ...prev };
            if (next[from] === color) delete next[from];
            else next[from] = color;
            return next;
          });
        } else {
          setAnnotArrows((prev) => {
            const existsSame = prev.some((a) => a.from === from && a.to === target && a.color === color);
            const filtered = prev.filter((a) => !(a.from === from && a.to === target));
            return existsSame ? filtered : [...filtered, { from, to: target, color }];
          });
        }
      }
      return;
    }

    if (!dragState) return;
    const target = squareFromPointer(e.clientX, e.clientY);
    const from = dragState.from;
    setDragState(null);
    if (target && target !== from) {
      lastDroppedRef.current = { from, to: target, at: Date.now() };
      attemptMoveOrPremove(from, target);
    }
  };

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const pieceNames: Record<string, string> = {
    p: c.board.pawn,
    n: c.board.knight,
    b: c.board.bishop,
    r: c.board.rook,
    q: c.board.queen,
    k: c.board.king,
  };

  const bestArrowCoords = useMemo(() => {
    if (!bestMoveArrow) return null;
    return computeArrowLine(bestMoveArrow.from, bestMoveArrow.to, orientation);
  }, [bestMoveArrow, orientation]);

  const hasPreviewArrow = Boolean(annotDrag && annotDrag.from !== annotDrag.to);
  const showArrowSvg = Boolean(bestArrowCoords || annotArrows.length > 0 || hasPreviewArrow);

  return (
    <div
      ref={boardRef}
      data-testid="chessboard"
      data-orientation={orientation}
      onContextMenu={(e) => {
        if (allowAnnotations || allowPremove) e.preventDefault();
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        setDragState(null);
        setAnnotDrag(null);
      }}
      className={`relative aspect-square w-full select-none touch-none rounded-lg overflow-hidden border border-white/12 shadow-2xl ${className}`}
      role="grid"
      aria-label={c.settings.tabs.chessboard}
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, cIdx) => {
            const sq = `${file}${rank}`;
            const isLight = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 0;
            const piece = boardMap.get(sq);
            const isSelected = selected === sq;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const isCheck = checkedKing === sq;
            const isHint = hintSquares.includes(sq);
            const isLegal = showLegalMoves && !isPremoveMode && legalTargets.has(sq);
            const isCapture = showLegalMoves && !isPremoveMode && captureTargets.has(sq);
            const isPremoveTarget = isPremoveMode && premoveTargets.has(sq);
            const isPremoveSq = Boolean(premove && (premove.from === sq || premove.to === sq));
            const annotColorKey = annotSquares[sq];
            const isBeingDragged = dragState?.from === sq;
            const isLandingAnim = flyingPieces.some((fp) => fp.to === sq);

            let bg = highContrast
              ? isLight
                ? '#F4F5FA'
                : '#1F2437'
              : isLight
              ? theme.light
              : theme.dark;

            if (isLast) {
              bg = isLight ? theme.lastMoveLight : theme.lastMoveDark;
            }
            if (isSelected) {
              bg = theme.selected;
            }

            const label = piece
              ? fmt(c.board.pieceOnSquare, {
                  square: sq,
                  color: piece.color === 'w' ? c.common.white : c.common.black,
                  piece: pieceNames[piece.type],
                })
              : fmt(c.board.squareLabel, { square: sq });

            return (
              <button
                key={sq}
                type="button"
                data-square={sq}
                aria-label={label}
                aria-pressed={isSelected}
                onClick={() => handleSquareClick(sq)}
                onPointerDown={(e) => handlePointerDown(e, sq)}
                className="relative w-full h-full flex items-center justify-center p-0 border-0 transition-[background-color] duration-150 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[#28C5FF] focus-visible:-outline-offset-2"
                style={{ backgroundColor: bg }}
              >
                {isPremoveSq && (
                  <span
                    data-premove-square={sq}
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: 'rgba(255, 82, 107, 0.42)' }}
                  />
                )}

                {annotColorKey && (
                  <span
                    data-annotation-square={sq}
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: ANNOT_SQUARE_COLORS[annotColorKey] }}
                  />
                )}

                {isCheck && (
                  <span
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle, rgba(255,82,107,0.88) 0%, rgba(255,82,107,0.35) 55%, rgba(255,82,107,0) 80%)',
                    }}
                  />
                )}

                {isHint && (
                  <span className="absolute inset-1 rounded-sm ring-2 ring-[#27D980] pointer-events-none" />
                )}

                {piece && (
                  <span
                    className={`w-[86%] h-[86%] pointer-events-none ${
                      isLandingAnim
                        ? 'opacity-0'
                        : isBeingDragged
                        ? 'opacity-25 scale-90 transition-transform duration-100'
                        : isSelected
                        ? 'opacity-100 scale-[1.06] -translate-y-[2%] transition-transform duration-150'
                        : 'opacity-100 scale-100 transition-transform duration-150'
                    }`}
                  >
                    <ChessPiece color={piece.color} type={piece.type} pieceSet={pieceSet} />
                  </span>
                )}

                {isLegal && !isCapture && (
                  <span className="ec-dot-pop absolute w-[28%] h-[28%] rounded-full bg-black/28 pointer-events-none" />
                )}
                {isCapture && (
                  <span className="ec-dot-pop absolute inset-[7%] rounded-full border-[4px] border-black/32 pointer-events-none" />
                )}
                {isPremoveTarget && (
                  <span className="ec-dot-pop absolute w-[24%] h-[24%] rounded-full bg-[#FF526B]/55 pointer-events-none" />
                )}

                {showCoordinates && cIdx === 0 && (
                  <span
                    className="absolute top-0.5 left-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {rank}
                  </span>
                )}
                {showCoordinates && rIdx === 7 && (
                  <span
                    className="absolute bottom-0.5 right-1 text-[10px] font-mono font-semibold leading-none pointer-events-none"
                    style={{ color: isLight ? theme.coordLight : theme.coordDark }}
                  >
                    {file}
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>

      {/* SVG overlay for best-move & user-drawn annotation arrows */}
      {showArrowSvg && (
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          aria-hidden="true"
        >
          <defs>
            <marker
              id={`${markerPrefix}-best`}
              markerWidth="3.1"
              markerHeight="3.1"
              refX="2.1"
              refY="1.55"
              orient="auto"
            >
              <path d="M0,0.2 L3.1,1.55 L0,2.9 Z" fill="rgba(40, 197, 255, 0.84)" />
            </marker>
            {(['amber', 'green', 'blue'] as const).map((key) => (
              <marker
                key={key}
                id={`${markerPrefix}-${key}`}
                markerWidth="3.1"
                markerHeight="3.1"
                refX="2.1"
                refY="1.55"
                orient="auto"
              >
                <path d="M0,0.2 L3.1,1.55 L0,2.9 Z" fill={ANNOT_ARROW_COLORS[key]} />
              </marker>
            ))}
          </defs>

          {annotArrows.map((arrow) => {
            const coords = computeArrowLine(arrow.from, arrow.to, orientation);
            return (
              <line
                key={`${arrow.from}-${arrow.to}`}
                data-annotation-arrow={`${arrow.from}-${arrow.to}`}
                x1={coords.from.x}
                y1={coords.from.y}
                x2={coords.to.x}
                y2={coords.to.y}
                stroke={ANNOT_ARROW_COLORS[arrow.color]}
                strokeWidth="1.5"
                strokeLinecap="round"
                markerEnd={`url(#${markerPrefix}-${arrow.color})`}
              />
            );
          })}

          {hasPreviewArrow && annotDrag && (() => {
            const coords = computeArrowLine(annotDrag.from, annotDrag.to, orientation);
            return (
              <line
                x1={coords.from.x}
                y1={coords.from.y}
                x2={coords.to.x}
                y2={coords.to.y}
                stroke={ANNOT_ARROW_COLORS[annotDrag.color]}
                strokeWidth="1.4"
                strokeOpacity="0.65"
                strokeLinecap="round"
                markerEnd={`url(#${markerPrefix}-${annotDrag.color})`}
              />
            );
          })()}

          {bestArrowCoords && bestMoveArrow && (
            <line
              data-best-move-arrow={`${bestMoveArrow.from}-${bestMoveArrow.to}`}
              x1={bestArrowCoords.from.x}
              y1={bestArrowCoords.from.y}
              x2={bestArrowCoords.to.x}
              y2={bestArrowCoords.to.y}
              stroke="rgba(40, 197, 255, 0.80)"
              strokeWidth="1.5"
              strokeLinecap="round"
              markerEnd={`url(#${markerPrefix}-best)`}
            />
          )}
        </svg>
      )}

      {/* Smoothly fading captured pieces */}
      {captureFades.map((cap) => {
        const pos = squareToGrid(cap.square, orientation);
        return (
          <div
            key={cap.id}
            data-captured-piece={cap.square}
            className="absolute top-0 left-0 w-[12.5%] h-[12.5%] flex items-center justify-center pointer-events-none z-10 will-change-transform"
            style={
              {
                '--ec-cap-x': `${pos.col * 100}%`,
                '--ec-cap-y': `${pos.row * 100}%`,
                animation: 'ec-piece-capture 190ms ease-out forwards',
              } as React.CSSProperties
            }
          >
            <span className="w-[86%] h-[86%]">
              <ChessPiece color={cap.piece.color} type={cap.piece.type} pieceSet={pieceSet} />
            </span>
          </div>
        );
      })}

      {/* Smoothly gliding moved pieces */}
      {flyingPieces.map((fp) => {
        const fromPos = squareToGrid(fp.from, orientation);
        const toPos = squareToGrid(fp.to, orientation);
        return (
          <div
            key={fp.id}
            data-moving-piece={`${fp.from}-${fp.to}`}
            onAnimationEnd={() =>
              setFlyingPieces((cur) => cur.filter((item) => item.id !== fp.id))
            }
            className="absolute top-0 left-0 w-[12.5%] h-[12.5%] flex items-center justify-center pointer-events-none z-20 will-change-transform"
            style={
              {
                '--ec-from-x': `${fromPos.col * 100}%`,
                '--ec-from-y': `${fromPos.row * 100}%`,
                '--ec-to-x': `${toPos.col * 100}%`,
                '--ec-to-y': `${toPos.row * 100}%`,
                animation: 'ec-piece-glide 240ms cubic-bezier(0.22, 1, 0.36, 1) forwards',
              } as React.CSSProperties
            }
          >
            <span className="w-[86%] h-[86%]">
              <ChessPiece color={fp.piece.color} type={fp.piece.type} pieceSet={pieceSet} />
            </span>
          </div>
        );
      })}

      {/* Dragged floating piece */}
      {dragState && (
        <div
          className="absolute pointer-events-none z-20 w-[13%] h-[13%]"
          style={{
            transform: `translate(${dragState.x}px, ${dragState.y}px) translate(-50%, -50%) scale(1.12)`,
            left: 0,
            top: 0,
          }}
        >
          <ChessPiece
            color={dragState.piece.color}
            type={dragState.piece.type}
            pieceSet={pieceSet}
          />
        </div>
      )}

      {/* Pawn promotion picker */}
      {pendingPromo && (
        <div
          className="absolute inset-0 z-30 bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={c.board.promoteTo}
        >
          <div className="bg-[#171C2B] border border-white/15 rounded-xl p-4 shadow-2xl">
            <p className="text-xs font-semibold text-[#9299AD] text-center mb-3">
              {c.board.promoteTo}
            </p>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                <button
                  key={promo}
                  type="button"
                  aria-label={pieceNames[promo]}
                  onClick={() => {
                    onMove?.(pendingPromo.from, pendingPromo.to, promo);
                    setPendingPromo(null);
                  }}
                  className="w-14 h-14 rounded-lg bg-[#111522] hover:bg-[#7657FF]/30 border border-white/10 p-2 transition-colors"
                >
                  <ChessPiece color={pendingPromo.color} type={promo} pieceSet={pieceSet} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="mt-3 w-full text-xs text-[#9299AD] hover:text-[#F4F5FA] py-1"
            >
              {c.common.cancel}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
