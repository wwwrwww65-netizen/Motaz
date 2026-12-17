import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import arTranslation from './ar/translation.json';
import enTranslation from './en/translation.json';
import type { LanguageCode } from '../types/erp';

const savedLang = (typeof window !== 'undefined' ? localStorage.getItem('masnaflow_lang') : null) as LanguageCode | null;
const initialLang: LanguageCode = savedLang === 'en' ? 'en' : 'ar';

export function applyDocumentDirection(lang: LanguageCode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

applyDocumentDirection(initialLang);

void i18n.use(initReactI18next).init({
  resources: {
    ar: { translation: arTranslation },
    en: { translation: enTranslation },
  },
  lng: initialLang,
  fallbackLng: 'ar',
  interpolation: {
    escapeValue: false,
  },
});

export function setAppLanguage(lang: LanguageCode): void {
  void i18n.changeLanguage(lang);
  applyDocumentDirection(lang);
  if (typeof window !== 'undefined') {
    localStorage.setItem('masnaflow_lang', lang);
  }
}

export default i18n;
