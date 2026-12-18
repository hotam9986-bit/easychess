import { BookOpen } from 'lucide-react';
import { getOpeningName, type OpeningMatch } from '../../shared/openings';
import { useSettingsStore } from '../stores/useSettingsStore';

interface OpeningBadgeProps {
  opening: OpeningMatch | null;
  className?: string;
}

export function OpeningBadge({ opening, className = '' }: OpeningBadgeProps) {
  const language = useSettingsStore((s) => s.language);
  if (!opening) return null;
  const label = getOpeningName(opening, language);

  return (
    <div
      data-testid="opening-badge"
      data-eco={opening.eco}
      className={`flex items-center gap-2 rounded-lg border border-white/8 bg-[#111522] px-3 py-1.5 text-xs text-[#C2C9DC] ${className}`}
      title={`${opening.eco} · ${label}`}
    >
      <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#7657FF]" />
      <span className="font-mono font-semibold text-[#F4F5FA]">{opening.eco}</span>
      <span className="text-[#9299AD]">·</span>
      <span className="truncate">{label}</span>
    </div>
  );
}
