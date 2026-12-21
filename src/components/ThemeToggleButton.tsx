import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePreference } from '../types';

interface ThemeToggleButtonProps {
  theme: ThemePreference;
  onToggle: () => void;
  compact?: boolean;
}

const THEME_META: Record<
  ThemePreference,
  { label: string; nextAria: string; title: string; Icon: typeof Sun }
> = {
  light: {
    label: 'Claro',
    nextAria: 'Alternar para modo escuro (preto)',
    title: 'Tema atual: Claro · clique para alternar',
    Icon: Sun,
  },
  dark: {
    label: 'Escuro',
    nextAria: 'Alternar para acompanhar o sistema',
    title: 'Tema atual: Escuro (preto) · clique para alternar',
    Icon: Moon,
  },
  system: {
    label: 'Sistema',
    nextAria: 'Alternar para modo claro',
    title: 'Tema atual: Sistema · clique para alternar',
    Icon: Monitor,
  },
};

export function ThemeToggleButton({
  theme,
  onToggle,
  compact = false,
}: ThemeToggleButtonProps) {
  const { label, nextAria, title, Icon } = THEME_META[theme] ?? THEME_META.system;

  if (compact) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label={nextAria}
        title={title}
        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container transition-colors"
      >
        <Icon className="w-5 h-5" aria-hidden="true" />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={nextAria}
      title={title}
      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container whitespace-nowrap transition-colors"
    >
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
