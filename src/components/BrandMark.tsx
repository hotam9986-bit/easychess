interface BrandMarkProps {
  showText?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandMark({ showText = true, size = 'md' }: BrandMarkProps) {
  const iconSize = size === 'sm' ? 22 : size === 'lg' ? 32 : 26;
  const textClass =
    size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#7657FF" />
        <path
          d="M9 24.5H23V22H9V24.5ZM10.5 20.2H21.5L20 12.2L22.5 9.8L18.8 7.5L16 10.6L13.2 7.5L9.5 9.8L12 12.2L10.5 20.2Z"
          fill="#F4F5FA"
        />
        <circle cx="16" cy="6.4" r="1.4" fill="#28C5FF" />
      </svg>
      {showText && (
        <span className={`${textClass} font-extrabold tracking-tight text-[#F4F5FA]`}>
          EASYCHESS
        </span>
      )}
    </span>
  );
}
