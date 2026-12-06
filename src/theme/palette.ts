import { useEffect } from 'react';
import type { KidTheme } from '../domain/types';

/** 3D/JS mirror of the CSS theme tokens (tokens.css) so the scene matches the HUD. */
export interface Palette {
  name: string;
  bg: string;
  primary: string;
  secondary: string;
  gold: string;
  cover: string;
  coverEdge: string;
  crystal: string;
  particles: string;
}

export const PALETTES: Record<KidTheme, Palette> = {
  boy: {
    name: 'Cyber Forge',
    bg: '#0B1020',
    primary: '#3B82F6',
    secondary: '#06B6D4',
    gold: '#F59E0B',
    cover: '#1A2A5E',
    coverEdge: '#22D3EE',
    crystal: '#22D3EE',
    particles: '#67E8F9',
  },
  girl: {
    name: 'Starlight Realm',
    bg: '#130D24',
    primary: '#EC4899',
    secondary: '#A855F7',
    gold: '#FBBF24',
    cover: '#4A1D6E',
    coverEdge: '#F0ABFC',
    crystal: '#E879F9',
    particles: '#F9A8D4',
  },
  explorer: {
    name: 'Emerald Quest',
    bg: '#081815',
    primary: '#10B981',
    secondary: '#14B8A6',
    gold: '#F59E0B',
    cover: '#0B4A3A',
    coverEdge: '#5EEAD4',
    crystal: '#34D399',
    particles: '#6EE7B7',
  },
};

/** Visual tier of the 3D artifact, driven by level. */
export function tierForLevel(level: number): 1 | 2 | 3 {
  return level >= 8 ? 3 : level >= 4 ? 2 : 1;
}

/**
 * Applies a kid theme to the whole document (body background, modals, toasts…) while a kid
 * screen is mounted. Without a theme the app uses the neutral default palette.
 */
export function useDocumentTheme(theme: KidTheme | undefined) {
  useEffect(() => {
    const el = document.documentElement;
    if (theme) el.dataset.kidTheme = theme;
    else delete el.dataset.kidTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute('content', PALETTES[theme ?? 'explorer'].bg);
    return () => {
      delete el.dataset.kidTheme;
    };
  }, [theme]);
}

/** Read a CSS custom property (for canvas drawing that must follow the theme). */
export function cssVar(name: string, el: Element = document.documentElement): string {
  return getComputedStyle(el).getPropertyValue(name).trim();
}
