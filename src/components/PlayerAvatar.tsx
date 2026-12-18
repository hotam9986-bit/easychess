import { isSafeAvatarUrl } from '../../shared/validation';

const PRESET_COLORS: Record<string, { bg: string; fg: string; glyph: string }> = {
  'indigo-knight': { bg: '#2C2459', fg: '#C7BCFF', glyph: '♞' },
  'cyan-rook': { bg: '#143647', fg: '#8CE0FF', glyph: '♜' },
  'emerald-queen': { bg: '#143D2C', fg: '#7FF0B8', glyph: '♛' },
  'amber-king': { bg: '#453214', fg: '#FFD58A', glyph: '♚' },
  'rose-bishop': { bg: '#471A26', fg: '#FF9EAE', glyph: '♝' },
  'slate-pawn': { bg: '#23293D', fg: '#C2C9DC', glyph: '♟' },
};

interface PlayerAvatarProps {
  avatar?: string;
  username: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  xs: 'w-6 h-6 text-xs',
  sm: 'w-8 h-8 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-12 h-12 text-lg',
  xl: 'w-20 h-20 text-3xl',
};

export function PlayerAvatar({ avatar, username, size = 'md', online }: PlayerAvatarProps) {
  const safe = avatar && isSafeAvatarUrl(avatar) ? avatar : '';
  const preset = safe ? PRESET_COLORS[safe] : undefined;
  const isImage = Boolean(safe && !preset && (safe.startsWith('https://') || safe.startsWith('/src/assets/')));
  const initials = (username || 'P').slice(0, 2).toUpperCase();

  return (
    <span className={`relative inline-flex shrink-0 ${SIZE_CLASSES[size]} rounded-lg overflow-visible`}>
      {isImage ? (
        <img
          src={safe}
          alt={username}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover rounded-lg border border-white/10"
        />
      ) : (
        <span
          className="w-full h-full rounded-lg flex items-center justify-center font-bold border border-white/10 select-none"
          style={{
            backgroundColor: preset ? preset.bg : '#23293D',
            color: preset ? preset.fg : '#F4F5FA',
          }}
          aria-hidden="true"
        >
          {preset ? preset.glyph : initials}
        </span>
      )}
      {online && (
        <span
          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#27D980] ring-2 ring-[#111522]"
          title="Online"
        />
      )}
    </span>
  );
}
