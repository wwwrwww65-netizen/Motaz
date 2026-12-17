import { create } from 'zustand';
import type { LanguageCode, ThemeMode, PrintableDocumentPayload } from '../types/erp';
import { setAppLanguage } from '../locales/i18n';

interface AppUiState {
  language: LanguageCode;
  theme: ThemeMode;
  sidebarCollapsed: boolean;
  mobileMoreOpen: boolean;
  quickCreateOpen: boolean;
  globalSearchOpen: boolean;
  notificationsOpen: boolean;
  activeFactoryId: string | null;
  printDocument: PrintableDocumentPayload | null;
  hiddenDashboardWidgets: string[];
  toast: { id: string; message: string; tone: 'success' | 'error' | 'info' } | null;

  setLanguage: (lang: LanguageCode) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleSidebar: () => void;
  setMobileMoreOpen: (open: boolean) => void;
  setQuickCreateOpen: (open: boolean) => void;
  setGlobalSearchOpen: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  setActiveFactoryId: (id: string | null) => void;
  setPrintDocument: (doc: PrintableDocumentPayload | null) => void;
  toggleDashboardWidget: (widgetId: string) => void;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  clearToast: () => void;
}

export function applyThemeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);
}

const initialTheme = (
  typeof window !== 'undefined' ? localStorage.getItem('masnaflow_theme') : null
) as ThemeMode | null;
const resolvedTheme: ThemeMode =
  initialTheme === 'dark' || initialTheme === 'light' || initialTheme === 'system'
    ? initialTheme
    : 'light';

const initialLang = (
  typeof window !== 'undefined' ? localStorage.getItem('masnaflow_lang') : null
) as LanguageCode | null;
const resolvedLang: LanguageCode = initialLang === 'en' ? 'en' : 'ar';

const initialCollapsed =
  typeof window !== 'undefined' ? localStorage.getItem('masnaflow_sidebar') === '1' : false;

const initialHiddenWidgets: string[] = (() => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('masnaflow_hidden_widgets');
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
})();

applyThemeToDocument(resolvedTheme);

export const useAppStore = create<AppUiState>((set, get) => ({
  language: resolvedLang,
  theme: resolvedTheme,
  sidebarCollapsed: initialCollapsed,
  mobileMoreOpen: false,
  quickCreateOpen: false,
  globalSearchOpen: false,
  notificationsOpen: false,
  activeFactoryId:
    typeof window !== 'undefined' ? localStorage.getItem('masnaflow_active_factory') : null,
  printDocument: null,
  hiddenDashboardWidgets: initialHiddenWidgets,
  toast: null,

  setLanguage: (lang) => {
    setAppLanguage(lang);
    set({ language: lang });
  },

  setTheme: (theme) => {
    applyThemeToDocument(theme);
    if (typeof window !== 'undefined') {
      localStorage.setItem('masnaflow_theme', theme);
    }
    set({ theme });
  },

  toggleSidebar: () => {
    const next = !get().sidebarCollapsed;
    if (typeof window !== 'undefined') {
      localStorage.setItem('masnaflow_sidebar', next ? '1' : '0');
    }
    set({ sidebarCollapsed: next });
  },

  setMobileMoreOpen: (open) => set({ mobileMoreOpen: open }),
  setQuickCreateOpen: (open) => set({ quickCreateOpen: open }),
  setGlobalSearchOpen: (open) => set({ globalSearchOpen: open }),
  setNotificationsOpen: (open) => set({ notificationsOpen: open }),

  setActiveFactoryId: (id) => {
    if (typeof window !== 'undefined') {
      if (id) localStorage.setItem('masnaflow_active_factory', id);
      else localStorage.removeItem('masnaflow_active_factory');
    }
    set({ activeFactoryId: id });
  },

  setPrintDocument: (doc) => set({ printDocument: doc }),

  toggleDashboardWidget: (widgetId) => {
    const current = get().hiddenDashboardWidgets;
    const next = current.includes(widgetId)
      ? current.filter((w) => w !== widgetId)
      : [...current, widgetId];
    if (typeof window !== 'undefined') {
      localStorage.setItem('masnaflow_hidden_widgets', JSON.stringify(next));
    }
    set({ hiddenDashboardWidgets: next });
  },

  showToast: (message, tone = 'success') => {
    const id = String(Date.now());
    set({ toast: { id, message, tone } });
    setTimeout(() => {
      if (get().toast?.id === id) {
        set({ toast: null });
      }
    }, 3600);
  },

  clearToast: () => set({ toast: null }),
}));
