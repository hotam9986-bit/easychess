import type { PieceColor, PieceSetId } from '../../shared/types';
import { useUiCopy } from '../i18n/uiCopy';
import { ChessPiece } from './ChessPiece';

interface CapturedStripProps {
  /** Piece types captured (e.g., ['q', 'p', 'p']) */
  pieces: string[];
  /** Color of the captured pieces themselves (opponent's color) */
  pieceColor: PieceColor;
  /** Positive lead for this player, or 0/negative if not ahead */
  advantage: number;
  pieceSet?: PieceSetId;
}

export function CapturedStrip({
  pieces,
  pieceColor,
  advantage,
  pieceSet = 'classic',
}: CapturedStripProps) {
  const c = useUiCopy();
  if (pieces.length === 0 && advantage <= 0) return null;
  return (
    <div className="flex items-center gap-0.5 h-5 overflow-hidden" aria-label={c.board.capturedBy}>
      {pieces.slice(0, 15).map((p, idx) => (
        <span key={`${p}-${idx}`} className="w-4 h-4 -ml-0.5 first:ml-0 opacity-90">
          <ChessPiece
            color={pieceColor}
            type={p as 'p' | 'n' | 'b' | 'r' | 'q' | 'k'}
            pieceSet={pieceSet}
          />
        </span>
      ))}
      {advantage > 0 && (
        <span className="ml-1.5 text-[11px] font-mono font-semibold text-[#9299AD] tabular-nums">
          +{advantage}
        </span>
      )}
    </div>
  );
}
