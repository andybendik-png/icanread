import { useEffect } from 'react';
import { setLanguage } from './index';
import type { Lang } from '../domain/types';

/** Switch UI language while a screen is mounted (kid screens use the kid's language). */
export function useLang(lang: Lang | undefined) {
  useEffect(() => {
    if (lang) setLanguage(lang);
  }, [lang]);
}
