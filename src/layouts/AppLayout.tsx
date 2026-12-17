import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  FilePlus2,
  Scale,
  ShoppingCart,
  Building2,
  Boxes,
  Ship,
  Landmark,
  Wallet,
  Calculator,
  Warehouse,
  CheckSquare,
  FolderOpen,
  BarChart3,
  ShieldCheck,
  Settings,
  Search,
  Plus,
  Bell,
  Sun,
  Moon,
  Monitor,
  Globe,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronDown,
  LayoutGrid,
  X,
  Check,
  BellRing,
  RotateCcw,
  Store,
  Globe2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useAppStore } from '../store/useAppStore';
import { updateFactoryDoc, updateUserProfile } from '../services/erpService';
import { requestBrowserNotificationPermission } from '../hooks/usePWAInstall';
import { PWAInstallButton, OfflineIndicator, GlobalToast } from '../components/pwa/PWAInstallPrompt';
import { Modal, Button, StatusLabel, lockBodyScroll, scrollAppToTop } from '../components/ui/DesignSystem';
import { FactoryOnboardingWizard } from '../features/onboarding/FactoryOnboardingWizard';
import { PrintDocumentModal } from '../components/printing/PrintDocumentModal';

interface NavItem {
  to: string;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  groupKey: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupKey: 'nav.main',
    items: [{ to: '/', labelKey: 'nav.dashboard', icon: LayoutDashboard }],
  },
  {
    groupKey: 'nav.procurement',
    items: [
      { to: '/requisitions', labelKey: 'nav.requisitions', icon: FilePlus2 },
      { to: '/rfqs', labelKey: 'nav.rfqs', icon: Scale },
      { to: '/purchase-orders', labelKey: 'nav.purchaseOrders', icon: ShoppingCart },
    ],
  },
  {
    groupKey: 'nav.suppliersGroup',
    items: [
      { to: '/suppliers', labelKey: 'nav.suppliers', icon: Building2 },
      { to: '/items', labelKey: 'nav.items', icon: Boxes },
    ],
  },
  {
    groupKey: 'nav.shippingGroup',
    items: [
      { to: '/shipments', labelKey: 'nav.shipments', icon: Ship },
      { to: '/customs', labelKey: 'nav.customs', icon: Landmark },
    ],
  },
  {
    groupKey: 'nav.financeGroup',
    items: [
      { to: '/payments', labelKey: 'nav.payments', icon: Wallet },
      { to: '/landed-cost', labelKey: 'nav.landedCost', icon: Calculator },
    ],
  },
  {
    groupKey: 'nav.warehouseGroup',
    items: [{ to: '/warehouses', labelKey: 'nav.warehouses', icon: Warehouse }],
  },
  {
    groupKey: 'nav.operationsGroup',
    items: [
      { to: '/tasks', labelKey: 'nav.tasks', icon: CheckSquare },
      { to: '/documents', labelKey: 'nav.documents', icon: FolderOpen },
    ],
  },
  {
    groupKey: 'nav.analyticsGroup',
    items: [
      { to: '/reports', labelKey: 'nav.reports', icon: BarChart3 },
      { to: '/admin', labelKey: 'nav.admin', icon: ShieldCheck },
      { to: '/settings', labelKey: 'nav.settings', icon: Settings },
    ],
  },
];

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    user,
    factories,
    activeFactory,
    data,
    switchFactory,
    refreshWorkspace,
    enterDemoAccount,
    signOutAll,
  } = useWorkspace();

  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const sidebarCollapsed = useAppStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const quickCreateOpen = useAppStore((s) => s.quickCreateOpen);
  const setQuickCreateOpen = useAppStore((s) => s.setQuickCreateOpen);
  const globalSearchOpen = useAppStore((s) => s.globalSearchOpen);
  const setGlobalSearchOpen = useAppStore((s) => s.setGlobalSearchOpen);
  const notificationsOpen = useAppStore((s) => s.notificationsOpen);
  const setNotificationsOpen = useAppStore((s) => s.setNotificationsOpen);
  const mobileMoreOpen = useAppStore((s) => s.mobileMoreOpen);
  const setMobileMoreOpen = useAppStore((s) => s.setMobileMoreOpen);
  const showToast = useAppStore((s) => s.showToast);

  const [factoryMenuOpen, setFactoryMenuOpen] = useState(false);
  const [newFactoryModalOpen, setNewFactoryModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notifFilter, setNotifFilter] = useState<'all' | 'unread'>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifListRef = useRef<HTMLDivElement>(null);

  const isRtl = language === 'ar';
  const unreadCount = data.notifications.filter((n) => !n.read).length;

  // Disable browser automatic scroll restoration and always start every page at the top
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  useLayoutEffect(() => {
    scrollAppToTop();
    const rafId = window.requestAnimationFrame(() => scrollAppToTop());
    const timerId = window.setTimeout(() => scrollAppToTop(), 60);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [location.pathname, location.search, location.key, activeFactory?.id]);

  // Focus global search without causing mobile viewport scroll jump
  useEffect(() => {
    if (!globalSearchOpen) return;
    const timerId = window.setTimeout(() => {
      searchInputRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timerId);
  }, [globalSearchOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setGlobalSearchOpen]);

  useEffect(() => {
    if (!notificationsOpen) return;
    const unlock = lockBodyScroll();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotificationsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      unlock();
      window.removeEventListener('keydown', onKey);
    };
  }, [notificationsOpen, setNotificationsOpen]);

  useLayoutEffect(() => {
    if (!notificationsOpen) return;
    if (notifListRef.current) notifListRef.current.scrollTop = 0;
  }, [notificationsOpen, notifFilter]);

  const handleToggleLanguage = () => {
    const next = language === 'ar' ? 'en' : 'ar';
    setLanguage(next);
    if (user) {
      void updateUserProfile(user.uid, { language: next });
    }
  };

  const handleCycleTheme = () => {
    const order: ('light' | 'dark' | 'system')[] = ['light', 'dark', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    if (user) {
      void updateUserProfile(user.uid, { theme: next });
    }
  };

  const handleMarkNotificationRead = async (id: string) => {
    if (!activeFactory) return;
    await updateFactoryDoc(activeFactory.id, 'notifications', id, { read: true });
    await refreshWorkspace();
  };

  const handleMarkAllRead = async () => {
    if (!activeFactory) return;
    const unread = data.notifications.filter((n) => !n.read);
    await Promise.all(
      unread.map((n) => updateFactoryDoc(activeFactory.id, 'notifications', n.id, { read: true })),
    );
    await refreshWorkspace();
    showToast(isRtl ? 'تم تحديد جميع الإشعارات كمقروءة' : 'All notifications marked as read');
  };

  const handleEnableBrowserPush = async () => {
    const perm = await requestBrowserNotificationPermission();
    if (perm === 'granted') {
      showToast(isRtl ? 'تم تفعيل إشعارات المتصفح بنجاح' : 'Browser push notifications enabled');
    } else if (perm === 'unsupported') {
      showToast(isRtl ? 'المتصفح الحالي لا يدعم إشعارات الدفع' : 'Browser notifications not supported here', 'info');
    } else {
      showToast(isRtl ? 'لم يتم منح إذن الإشعارات' : 'Notification permission declined', 'info');
    }
  };

  const handleResetDemo = async () => {
    await enterDemoAccount(true);
    setMobileMoreOpen(false);
    showToast(isRtl ? 'تمت إعادة ضبط بيانات الحساب التجريبي' : 'Demo workspace reset to default data', 'info');
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const results: { type: string; title: string; subtitle: string; route: string }[] = [];

    data.suppliers.forEach((s) => {
      if (`${s.companyName} ${s.supplierCode} ${s.country}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.suppliers'), title: s.companyName, subtitle: `${s.supplierCode} · ${s.country}`, route: '/suppliers' });
      }
    });
    data.items.forEach((it) => {
      if (`${it.nameAr} ${it.nameEn} ${it.sku} ${it.hsCode || ''}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.items'), title: isRtl ? it.nameAr : it.nameEn, subtitle: `${it.sku} · ${it.category}`, route: '/items' });
      }
    });
    data.requisitions.forEach((r) => {
      if (`${r.referenceNumber} ${r.department} ${r.purpose || ''}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.requisitions'), title: r.referenceNumber, subtitle: `${r.department} · ${r.requesterName}`, route: '/requisitions' });
      }
    });
    data.purchaseOrders.forEach((p) => {
      if (`${p.referenceNumber} ${p.supplierName}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.purchaseOrders'), title: p.referenceNumber, subtitle: `${p.supplierName} · ${p.grandTotal} ${p.currency}`, route: '/purchase-orders' });
      }
    });
    data.shipments.forEach((sh) => {
      const cnts = (sh.containers || []).map((c) => c.containerNumber).join(' ');
      if (`${sh.referenceNumber} ${sh.billOfLading || ''} ${sh.vesselName || ''} ${cnts} ${sh.originPort} ${sh.destinationPort}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.shipments'), title: sh.referenceNumber, subtitle: `${sh.originPort} → ${sh.destinationPort} ${cnts ? `· ${cnts}` : ''}`, route: '/shipments' });
      }
    });
    data.tasks.forEach((tk) => {
      if (`${tk.title} ${tk.assignedToName || ''} ${tk.relatedLabel || ''}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.tasks'), title: tk.title, subtitle: `${tk.dueDate || ''} · ${tk.assignedToName || ''}`, route: '/tasks' });
      }
    });
    data.documents.forEach((d) => {
      if (`${d.fileName} ${d.category} ${d.relatedLabel || ''}`.toLowerCase().includes(q)) {
        results.push({ type: t('nav.documents'), title: d.fileName, subtitle: `${d.category} · ${d.relatedLabel || ''}`, route: '/documents' });
      }
    });
    return results.slice(0, 16);
  }, [searchQuery, data, t, isRtl]);

  const quickActions: {
    label: string;
    route: string;
    icon: React.ComponentType<{ className?: string }>;
    tone?: 'emerald' | 'blue';
  }[] = [
    { label: isRtl ? 'أمر شراء محلي مباشر' : 'Direct Local Purchase Order', route: '/purchase-orders?new=1&scope=local', icon: Store, tone: 'emerald' },
    { label: isRtl ? 'أمر شراء دولي (استيراد)' : 'International Import PO', route: '/purchase-orders?new=1&scope=international', icon: Globe2, tone: 'blue' },
    { label: isRtl ? 'طلب شراء محلي (PR)' : 'Local Requisition (PR)', route: '/requisitions?new=1&scope=local', icon: FilePlus2, tone: 'emerald' },
    { label: isRtl ? 'طلب شراء دولي (PR)' : 'International Requisition', route: '/requisitions?new=1&scope=international', icon: FilePlus2, tone: 'blue' },
    { label: isRtl ? 'طلب عروض أسعار (RFQ)' : 'New RFQ & Comparison', route: '/rfqs?new=1', icon: Scale },
    { label: isRtl ? 'سند استلام بضاعة (GRN)' : 'Goods Receipt Note', route: '/warehouses?new=1', icon: Warehouse },
    { label: isRtl ? 'إضافة مورد محلي / دولي' : 'Add Local / Intl Supplier', route: '/suppliers?new=1', icon: Building2 },
    { label: isRtl ? 'إضافة صنف للكتالوج' : 'Add Catalog Item', route: '/items?new=1', icon: Boxes },
    { label: isRtl ? 'تسجيل شحنة وحاوية' : 'Register Shipment / Container', route: '/shipments?new=1', icon: Ship },
    { label: isRtl ? 'تسجيل دفعة أو مصروف' : 'Record Payment / Expense', route: '/payments?new=1', icon: Wallet },
    { label: isRtl ? 'إنشاء مهمة وتذكير' : 'Create Task & Reminder', route: '/tasks?new=1', icon: CheckSquare },
    { label: isRtl ? 'رفع مستند جديد' : 'Upload Document', route: '/documents?new=1', icon: FolderOpen },
  ];

  const navigateTop = (route: string) => {
    scrollAppToTop();
    navigate(route);
  };

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  const accountModeText =
    user?.authMode === 'demo'
      ? isRtl ? 'حساب تجريبي' : 'Demo Mode'
      : user?.authMode === 'local'
      ? isRtl ? 'حساب محلي' : 'Local Account'
      : isRtl ? 'سحابي Google' : 'Cloud Sync';

  return (
    <div className="min-h-[100dvh] flex bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] transition-[width] duration-200 no-print ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        {/* Active Factory Brand Header */}
        <div className="h-16 px-4 flex items-center gap-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-[#172B4D] border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
            {activeFactory?.logoDataUrl ? (
              <img src={activeFactory.logoDataUrl} alt={activeFactory.nameEn} className="w-full h-full object-contain bg-white p-0.5" />
            ) : (
              <img src="/icon.svg" alt="MasnaFlow" className="w-7 h-7" />
            )}
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-[#172B4D] dark:text-white truncate">
                {activeFactory ? (isRtl ? activeFactory.nameAr : activeFactory.nameEn) : t('app.brand')}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {accountModeText} · {activeFactory?.defaultCurrency || 'USD'}
              </div>
            </div>
          )}
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.groupKey} className="space-y-1">
              {!sidebarCollapsed && (
                <div className="px-2.5 text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  {t(group.groupKey)}
                </div>
              )}
              {group.items.map((item) => {
                const isActive =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to);
                const Icon = item.icon;
                return (
                  <button
                    key={item.to}
                    type="button"
                    title={sidebarCollapsed ? t(item.labelKey) : undefined}
                    onClick={() => navigateTop(item.to)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#172B4D] text-white dark:bg-[#2563EB]'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{t(item.labelKey)}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Sidebar Collapse Toggle */}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={toggleSidebar}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
            {!sidebarCollapsed && <span>{isRtl ? 'طي القائمة' : 'Collapse'}</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Application Header (Spacious & Zero-Overflow on Mobile) */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-3 no-print">
          {/* Start: Factory Switcher */}
          <div className="relative flex items-center gap-2 min-w-0 flex-1 sm:flex-initial">
            <button
              type="button"
              onClick={() => setFactoryMenuOpen((v) => !v)}
              className="flex items-center gap-2 px-2.5 py-1.5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 max-w-full sm:max-w-[260px] min-w-0 cursor-pointer"
            >
              {activeFactory?.logoDataUrl ? (
                <img src={activeFactory.logoDataUrl} alt="" className="w-5 h-5 rounded object-contain shrink-0 lg:hidden" />
              ) : (
                <Building2 className="w-4 h-4 text-[#2563EB] shrink-0" />
              )}
              <span className="truncate">
                {activeFactory ? (isRtl ? activeFactory.nameAr : activeFactory.nameEn) : t('app.brand')}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {factoryMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setFactoryMenuOpen(false)} />
                <div className="absolute top-12 start-0 z-50 w-72 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-2 space-y-1">
                  <div className="px-2.5 py-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                    <span>{t('header.switchFactory')}</span>
                    <span className="text-teal-600 dark:text-teal-400">{accountModeText}</span>
                  </div>
                  {factories.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setFactoryMenuOpen(false);
                        void switchFactory(f.id);
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-start cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {isRtl ? f.nameAr : f.nameEn}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {f.city || f.country} · {f.defaultCurrency}
                        </div>
                      </div>
                      {activeFactory?.id === f.id && <Check className="w-4 h-4 text-[#0F9D80] shrink-0" />}
                    </button>
                  ))}
                  <div className="pt-1 border-t border-slate-200 dark:border-slate-800 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setFactoryMenuOpen(false);
                        setNewFactoryModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#2563EB] hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t('header.createFactory')}</span>
                    </button>
                    {user?.authMode === 'demo' && (
                      <button
                        type="button"
                        onClick={() => {
                          setFactoryMenuOpen(false);
                          void handleResetDemo();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'إعادة ضبط بيانات التجربة' : 'Reset Demo Data'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Center: Global Search Trigger (Desktop) */}
          <button
            type="button"
            onClick={() => setGlobalSearchOpen(true)}
            className="hidden md:flex items-center gap-2.5 flex-1 max-w-md px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 hover:border-blue-500/50 transition-colors cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{t('header.searchPlaceholder')}</span>
          </button>

          {/* End: Clean Uncluttered Action Controls (44px mobile touch targets) */}
          <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
            <div className="hidden xl:block">
              <PWAInstallButton />
            </div>

            <button
              type="button"
              onClick={() => setGlobalSearchOpen(true)}
              aria-label="Search"
              className="md:hidden w-11 h-11 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
            >
              <Search className="w-[19px] h-[19px]" />
            </button>

            <Button
              size="sm"
              onClick={() => setQuickCreateOpen(true)}
              icon={<Plus className="w-4 h-4" />}
              className="hidden lg:inline-flex"
            >
              {t('header.quickCreate')}
            </Button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label={t('header.notifications')}
              className="relative w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
            >
              <Bell className="w-[19px] h-[19px] sm:w-[18px] sm:h-[18px]" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#DC2626] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleCycleTheme}
              title={theme === 'dark' ? t('header.themeDark') : theme === 'light' ? t('header.themeLight') : t('header.themeSystem')}
              className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
            >
              <ThemeIcon className="w-[19px] h-[19px] sm:w-[18px] sm:h-[18px]" />
            </button>

            {/* Hidden on ultra-narrow mobile to keep header clean; accessible inside Mobile More drawer */}
            <button
              type="button"
              onClick={handleToggleLanguage}
              title="Switch AR / EN"
              className="hidden sm:inline-flex h-10 px-2.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 items-center gap-1 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'EN' : 'AR'}</span>
            </button>

            <button
              type="button"
              onClick={() => void signOutAll()}
              title={t('header.signOut')}
              className="hidden sm:flex w-10 h-10 rounded-xl items-center justify-center text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport with generous safe-area bottom clearance */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Native-Grade 5-Slot Mobile Bottom Navigation Bar (Compact 60px keeps aggregate sticky chrome <= 15%) */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)] no-print"
      >
        <div className="grid grid-cols-5 items-center h-[60px] px-1.5 max-w-lg mx-auto">
          {[
            { to: '/', label: t('nav.dashboard'), icon: LayoutDashboard },
            { to: '/shipments', label: t('nav.shipments'), icon: Ship },
          ].map((item) => {
            const active =
              !mobileMoreOpen &&
              (item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to));
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  navigateTop(item.to);
                }}
                className={`relative flex flex-col items-center justify-center gap-1 h-[50px] rounded-xl text-[11px] font-semibold touch-manipulation cursor-pointer transition-colors ${
                  active
                    ? 'text-[#2563EB] dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800'
                }`}
              >
                {active && (
                  <span className="absolute top-0 w-7 h-[3px] rounded-b-full bg-[#2563EB] dark:bg-blue-400" />
                )}
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-[66px] leading-none">{item.label}</span>
              </button>
            );
          })}

          {/* Center Integrated Quick Create Action */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setQuickCreateOpen(true)}
              aria-label={t('header.quickCreate')}
              className="w-12 h-11 rounded-2xl bg-[#2563EB] hover:bg-blue-700 active:scale-95 text-white shadow-md shadow-blue-600/25 flex items-center justify-center touch-manipulation cursor-pointer transition-transform"
            >
              <Plus className="w-6 h-6" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              navigateTop('/tasks');
            }}
            className={`relative flex flex-col items-center justify-center gap-1 h-[50px] rounded-xl text-[11px] font-semibold touch-manipulation cursor-pointer transition-colors ${
              !mobileMoreOpen && location.pathname.startsWith('/tasks')
                ? 'text-[#2563EB] dark:text-blue-400'
                : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800'
            }`}
          >
            {!mobileMoreOpen && location.pathname.startsWith('/tasks') && (
              <span className="absolute top-0 w-7 h-[3px] rounded-b-full bg-[#2563EB] dark:bg-blue-400" />
            )}
            <CheckSquare className="w-5 h-5" />
            <span className="truncate max-w-[66px] leading-none">{t('nav.tasks')}</span>
          </button>

          {(() => {
            const isSecondaryRoute =
              location.pathname !== '/' &&
              !location.pathname.startsWith('/shipments') &&
              !location.pathname.startsWith('/tasks');
            const moreActive = mobileMoreOpen || isSecondaryRoute;
            return (
              <button
                type="button"
                onClick={() => setMobileMoreOpen(true)}
                className={`relative flex flex-col items-center justify-center gap-1 h-[50px] rounded-xl text-[11px] font-semibold touch-manipulation cursor-pointer transition-colors ${
                  moreActive
                    ? 'text-[#2563EB] dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 active:bg-slate-100 dark:active:bg-slate-800'
                }`}
              >
                {moreActive && (
                  <span className="absolute top-0 w-7 h-[3px] rounded-b-full bg-[#2563EB] dark:bg-blue-400" />
                )}
                <LayoutGrid className="w-5 h-5" />
                <span className="truncate max-w-[66px] leading-none">{t('nav.more')}</span>
              </button>
            );
          })()}
        </div>
      </nav>

      {/* Mobile Full Modules & Account Controls Sheet */}
      <Modal
        open={mobileMoreOpen}
        onClose={() => setMobileMoreOpen(false)}
        title={isRtl ? 'كل أقسام النظام والحساب' : 'All Modules & Account'}
        size="md"
      >
        <div className="space-y-5">
          {/* Quick Account & Preferences Bar */}
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {user?.displayName || user?.email}
                </div>
                <div className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                  {accountModeText}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                icon={<LogOut className="w-3.5 h-3.5 text-red-500" />}
                onClick={() => {
                  setMobileMoreOpen(false);
                  void signOutAll();
                }}
              >
                {t('header.signOut')}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="sm" icon={<Globe className="w-3.5 h-3.5" />} onClick={handleToggleLanguage}>
                {language === 'ar' ? 'English (LTR)' : 'العربية (RTL)'}
              </Button>
              <Button variant="outline" size="sm" icon={<ThemeIcon className="w-3.5 h-3.5" />} onClick={handleCycleTheme}>
                {theme === 'dark' ? t('header.themeDark') : theme === 'light' ? t('header.themeLight') : t('header.themeSystem')}
              </Button>
            </div>
            <PWAInstallButton />
          </div>

          {/* All 16 Modules */}
          {NAV_GROUPS.map((group) => (
            <div key={group.groupKey} className="space-y-2">
              <div className="text-[11px] font-bold text-slate-400 dark:text-slate-500 px-0.5">{t(group.groupKey)}</div>
              <div className="grid grid-cols-2 gap-2">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to);
                  return (
                    <button
                      key={item.to}
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        navigateTop(item.to);
                      }}
                      className={`flex items-center gap-2.5 px-3 py-3 min-h-[48px] rounded-xl border text-xs font-semibold text-start touch-manipulation cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#2563EB] shrink-0" />
                      <span className="truncate">{t(item.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      {/* Global Search Modal */}
      <Modal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        title={isRtl ? 'البحث الشامل في المصنع' : 'Global Factory Search'}
        size="lg"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute top-3.5 start-3.5" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('header.searchPlaceholder')}
              className="w-full ps-10 pe-10 py-2.5 min-h-[46px] rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[16px] sm:text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute top-1.5 end-1.5 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="max-h-[55dvh] sm:max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {searchQuery.trim() === '' ? (
              <div className="py-8 text-center text-xs text-slate-500 leading-relaxed">
                {isRtl
                  ? 'ابحث برقم أمر الشراء، رقم الحاوية، اسم المورد، رمز الصنف SKU أو عنوان المهمة.'
                  : 'Search by PO number, container ID, supplier name, SKU, shipment, or task title.'}
              </div>
            ) : searchResults.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">{t('common.noResults')}</div>
            ) : (
              searchResults.map((res, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setGlobalSearchOpen(false);
                    setSearchQuery('');
                    navigateTop(res.route);
                  }}
                  className="w-full py-3.5 px-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 dark:active:bg-slate-800 text-start cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">{res.title}</div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">{res.subtitle}</div>
                  </div>
                  <span className="text-[11px] font-semibold text-[#2563EB] shrink-0">{res.type}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Quick Create Modal (Compact 2-Column Mobile Action Grid) */}
      <Modal
        open={quickCreateOpen}
        onClose={() => setQuickCreateOpen(false)}
        title={t('header.quickCreate')}
        size="md"
      >
        <div className="grid grid-cols-2 gap-2.5">
          {quickActions.map((qa, i) => {
            const Icon = qa.icon;
            return (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setQuickCreateOpen(false);
                  navigateTop(qa.route);
                }}
                className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 p-3.5 min-h-[72px] sm:min-h-[54px] rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 active:scale-[0.98] text-start transition-all touch-manipulation cursor-pointer bg-slate-50/40 dark:bg-slate-900/40"
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    qa.tone === 'emerald'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-[#0F9D80] dark:text-emerald-400'
                      : 'bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* Notifications Center (Bottom Sheet on Mobile, Right Slide-Over on Desktop) */}
      {notificationsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('header.notifications')}
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-950/55 backdrop-blur-[2px] animate-fade-in"
          onClick={() => setNotificationsOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-[#111827] max-h-[88dvh] sm:max-h-full sm:h-full rounded-t-3xl sm:rounded-none border-t sm:border-t-0 sm:border-s border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab handle */}
            <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('header.notifications')}</h2>
                <div className="text-xs text-slate-500">
                  {unreadCount} {isRtl ? 'غير مقروء' : 'unread'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotificationsOpen(false)}
                aria-label="Close notifications"
                className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>

            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setNotifFilter('all')}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer ${
                    notifFilter === 'all' ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white' : 'text-slate-500'
                  }`}
                >
                  {t('common.all')}
                </button>
                <button
                  type="button"
                  onClick={() => setNotifFilter('unread')}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer ${
                    notifFilter === 'unread' ? 'bg-white dark:bg-slate-900 shadow-xs text-slate-900 dark:text-white' : 'text-slate-500'
                  }`}
                >
                  {isRtl ? 'غير المقروء' : 'Unread'}
                </button>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserPush()}
                  className="text-xs font-semibold text-[#0F9D80] hover:underline inline-flex items-center gap-1 min-h-[36px] cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'تفعيل الدفع' : 'Push'}</span>
                </button>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="text-xs font-semibold text-[#2563EB] hover:underline min-h-[36px] cursor-pointer"
                  >
                    {isRtl ? 'قراءة الكل' : 'Read all'}
                  </button>
                )}
              </div>
            </div>

            <div
              ref={notifListRef}
              className="flex-1 overflow-y-auto overscroll-contain divide-y divide-slate-100 dark:divide-slate-800 pb-[env(safe-area-inset-bottom)]"
            >
              {data.notifications
                .filter((n) => (notifFilter === 'all' ? true : !n.read))
                .map((n) => (
                  <div
                    key={n.id}
                    className={`p-4 space-y-1.5 ${
                      n.read ? 'opacity-70' : 'bg-blue-50/40 dark:bg-blue-950/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                        {isRtl ? n.titleAr : n.titleEn}
                      </div>
                      <StatusLabel status={n.read ? 'completed' : 'new'} />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {isRtl ? n.bodyAr : n.bodyEn}
                    </p>
                    <div className="flex items-center justify-between pt-1.5">
                      <span className="text-[11px] font-mono text-slate-400">{n.scheduledFor || ''}</span>
                      <div className="flex items-center gap-3">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => void handleMarkNotificationRead(n.id)}
                            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-600 py-1 cursor-pointer"
                          >
                            {isRtl ? 'تحديد كمقروء' : 'Mark read'}
                          </button>
                        )}
                        {n.targetRoute && (
                          <button
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              navigateTop(n.targetRoute || '/');
                            }}
                            className="text-xs font-semibold text-[#2563EB] hover:underline py-1 cursor-pointer"
                          >
                            {isRtl ? 'فتح العنصر' : 'Open'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              {data.notifications.length === 0 && (
                <div className="p-10 text-center text-xs text-slate-500">
                  {isRtl ? 'لا توجد إشعارات حالياً' : 'No notifications yet'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Additional Factory Modal */}
      <Modal
        open={newFactoryModalOpen}
        onClose={() => setNewFactoryModalOpen(false)}
        title={t('header.createFactory')}
        size="xl"
      >
        <FactoryOnboardingWizard
          isModal
          onComplete={() => setNewFactoryModalOpen(false)}
          onCancel={() => setNewFactoryModalOpen(false)}
        />
      </Modal>

      <PrintDocumentModal />
      <OfflineIndicator />
      <GlobalToast />
    </div>
  );
};
