import { Globe, Moon, Sun } from 'lucide-react';
import type { Language } from '../../shared/types';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useT } from '../i18n/translations';
import { useUiCopy } from '../i18n/uiCopy';

interface NavbarControlsProps {
  compact?: boolean;
}

export function NavbarControls({ compact = false }: NavbarControlsProps) {
  const t = useT();
  const c = useUiCopy();
  const language = useSettingsStore((s) => s.language);
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const themeMode = useSettingsStore((s) => s.themeMode);
  const toggleThemeMode = useSettingsStore((s) => s.toggleThemeMode);

  const isDark = themeMode === 'dark';
  const themeLabel = isDark ? t.theme.switchToLight : t.theme.switchToDark;

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0">
      <label className="relative inline-flex items-center">
        <span className="sr-only">{c.nav.language}</span>
        <Globe
          className="w-3.5 h-3.5 text-[#9299AD] absolute left-2 pointer-events-none"
          aria-hidden="true"
        />
        <select
          aria-label={c.nav.language}
          data-testid="navbar-language-select"
          value={language}
          onChange={(e) => setLanguage(e.target.value as Language)}
          className={`appearance-none bg-[#171C2B] border border-white/10 hover:border-white/25 rounded-lg text-xs font-semibold text-[#F4F5FA] transition-colors cursor-pointer ${
            compact ? 'pl-6 pr-2 py-1.5' : 'pl-7 pr-2.5 py-1.5'
          }`}
        >
          <option value="en">EN</option>
          <option value="uz">UZ</option>
          <option value="ru">RU</option>
        </select>
      </label>

      <button
        type="button"
        onClick={toggleThemeMode}
        aria-label={themeLabel}
        title={themeLabel}
        aria-pressed={!isDark}
        data-testid="navbar-theme-toggle"
        className="w-8 h-8 rounded-lg bg-[#171C2B] border border-white/10 hover:border-white/25 text-[#9299AD] hover:text-[#F4F5FA] inline-flex items-center justify-center transition-colors shrink-0"
      >
        {isDark ? <Sun className="w-4 h-4 text-[#FFB547]" /> : <Moon className="w-4 h-4 text-[#7657FF]" />}
      </button>
    </div>
  );
}
