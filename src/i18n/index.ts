import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import da from './da.json';
import type { Lang } from '../domain/types';

const initial: Lang = navigator.language?.toLowerCase().startsWith('da') ? 'da' : 'en';

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, da: { translation: da } },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

export function setLanguage(lang: Lang) {
  if (i18n.language !== lang) void i18n.changeLanguage(lang);
  document.documentElement.lang = lang;
}

export default i18n;
