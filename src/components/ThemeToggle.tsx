import React, { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemePreference = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'np_theme_preference';

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage access issues
  }
  return 'system';
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = pref === 'dark' || (pref === 'system' && prefersDark);

  root.classList.toggle('dark', isDark);
  root.dataset.theme = isDark ? 'dark' : 'light';
}

export function setThemePreference(pref: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, pref);
  } catch {
    // ignore
  }
  applyThemePreference(pref);
  window.dispatchEvent(new CustomEvent('np-theme-change', { detail: pref }));
}

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, className = '' }) => {
  const [pref, setPref] = useState<ThemePreference>(() => getStoredThemePreference());

  useEffect(() => {
    applyThemePreference(pref);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      if (getStoredThemePreference() === 'system') {
        applyThemePreference('system');
      }
    };
    const onCustomChange = (e: Event) => {
      const next = (e as CustomEvent<ThemePreference>).detail;
      if (next) setPref(next);
    };

    media.addEventListener?.('change', onSystemChange);
    window.addEventListener('np-theme-change', onCustomChange);
    return () => {
      media.removeEventListener?.('change', onSystemChange);
      window.removeEventListener('np-theme-change', onCustomChange);
    };
  }, [pref]);

  const options: Array<{ id: ThemePreference; label: string; icon: React.ReactNode }> = [
    { id: 'light', label: 'Light', icon: <Sun size={14} /> },
    { id: 'dark', label: 'Dark', icon: <Moon size={14} /> },
    { id: 'system', label: 'System', icon: <Monitor size={14} /> },
  ];

  return (
    <div
      role="group"
      aria-label="Theme preference"
      className={`inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5 ${className}`}
    >
      {options.map(opt => {
        const active = pref === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setPref(opt.id);
              setThemePreference(opt.id);
            }}
            title={`${opt.label} theme`}
            aria-label={`${opt.label} theme`}
            aria-pressed={active}
            className={`min-h-[38px] sm:min-h-[34px] min-w-[36px] flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition cursor-pointer ${
              active
                ? 'bg-white dark:bg-slate-800 text-[#0072BC] dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            {opt.icon}
            {!compact && <span className="hidden sm:inline">{opt.label}</span>}
          </button>
        );
      })}
    </div>
  );
};

export default ThemeToggle;
