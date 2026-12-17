import React, { Component, useEffect, useLayoutEffect, useRef, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { X, AlertTriangle, Inbox, Store, Globe2 } from 'lucide-react';
import { Pressable } from '../primitives/CrossPlatform';
import type { ProcurementScope } from '../../types/erp';

// ==================== Global Scroll & Body Lock Utilities ====================

let activeScrollLocks = 0;
let pendingScrollTopOnUnlock = false;

function performScrollReset(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  } catch {
    window.scrollTo(0, 0);
  }
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  const rootEl = document.getElementById('root');
  if (rootEl) rootEl.scrollTop = 0;
  const mainEl = document.querySelector('main');
  if (mainEl) mainEl.scrollTop = 0;
}

export function lockBodyScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  activeScrollLocks += 1;
  if (activeScrollLocks === 1) {
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeScrollLocks = Math.max(0, activeScrollLocks - 1);
    if (activeScrollLocks === 0) {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
      if (pendingScrollTopOnUnlock) {
        pendingScrollTopOnUnlock = false;
        performScrollReset();
      }
    }
  };
}

export function scrollAppToTop(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (activeScrollLocks > 0) {
    pendingScrollTopOnUnlock = true;
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
    performScrollReset();
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    return;
  }
  performScrollReset();
}

// ==================== Buttons ====================

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2563EB] hover:bg-blue-700 active:bg-blue-800 text-white border border-transparent shadow-xs',
  secondary:
    'bg-[#172B4D] hover:bg-slate-800 active:bg-slate-900 text-white dark:bg-slate-800 dark:hover:bg-slate-700 border border-transparent',
  outline:
    'bg-white dark:bg-slate-900 hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
  ghost:
    'bg-transparent hover:bg-slate-100 active:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 border border-transparent',
  danger:
    'bg-[#DC2626] hover:bg-red-700 active:bg-red-800 text-white border border-transparent',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-3 py-2 text-xs min-h-[42px] sm:min-h-[38px]',
  md: 'px-4 py-2.5 text-sm min-h-[44px]',
  lg: 'px-5 py-3 text-sm min-h-[48px]',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  ...rest
}) => (
  <Pressable
    disabled={disabled || loading}
    className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap shrink-0 touch-manipulation select-none transition-all active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
    {...rest}
  >
    {loading ? (
      <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0" />
    ) : (
      icon && <span className="shrink-0 inline-flex items-center">{icon}</span>
    )}
    {children && <span className="truncate">{children}</span>}
  </Pressable>
);

// ==================== Clean Unboxed Status Typography (Zero-Pill Discipline) ====================

const STATUS_TONE: Record<string, string> = {
  approved: 'text-[#16A34A] dark:text-emerald-400',
  active: 'text-[#16A34A] dark:text-emerald-400',
  paid: 'text-[#16A34A] dark:text-emerald-400',
  completed: 'text-[#16A34A] dark:text-emerald-400',
  fulfilled: 'text-[#16A34A] dark:text-emerald-400',
  released: 'text-[#16A34A] dark:text-emerald-400',
  delivered: 'text-[#16A34A] dark:text-emerald-400',
  awarded: 'text-[#0F9D80] dark:text-teal-400',
  in_transit: 'text-[#2563EB] dark:text-blue-400',
  shipped: 'text-[#2563EB] dark:text-blue-400',
  in_progress: 'text-[#2563EB] dark:text-blue-400',
  submitted: 'text-[#0EA5E9] dark:text-sky-400',
  open: 'text-[#0EA5E9] dark:text-sky-400',
  new: 'text-[#2563EB] dark:text-blue-400',
  pending: 'text-[#D97706] dark:text-amber-400',
  pending_approval: 'text-[#D97706] dark:text-amber-400',
  pending_review: 'text-[#D97706] dark:text-amber-400',
  under_review: 'text-[#D97706] dark:text-amber-400',
  customs_clearance: 'text-[#D97706] dark:text-amber-400',
  evaluating: 'text-[#D97706] dark:text-amber-400',
  due: 'text-[#D97706] dark:text-amber-400',
  partial: 'text-[#D97706] dark:text-amber-400',
  partially_received: 'text-[#D97706] dark:text-amber-400',
  partially_paid: 'text-[#D97706] dark:text-amber-400',
  high: 'text-[#D97706] dark:text-amber-400',
  rejected: 'text-[#DC2626] dark:text-red-400',
  delayed: 'text-[#DC2626] dark:text-red-400',
  overdue: 'text-[#DC2626] dark:text-red-400',
  discrepancy: 'text-[#DC2626] dark:text-red-400',
  cancelled: 'text-slate-500 dark:text-slate-400',
  urgent: 'text-[#DC2626] dark:text-red-400',
  draft: 'text-slate-600 dark:text-slate-400',
  archived: 'text-slate-500 dark:text-slate-400',
  low: 'text-slate-500 dark:text-slate-400',
  medium: 'text-[#2563EB] dark:text-blue-400',
};

export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const { t } = useTranslation();
  const tone = STATUS_TONE[status] || 'text-slate-600 dark:text-slate-300';
  return (
    <span className={`text-xs font-semibold whitespace-nowrap ${tone}`}>
      {t(`status.${status}`, status)}
    </span>
  );
};

// ==================== Procurement Scope (Local vs. International) ====================

export function resolveScope(scope?: ProcurementScope): ProcurementScope {
  return scope === 'local' ? 'local' : 'international';
}

export const ScopeLabel: React.FC<{ scope?: ProcurementScope }> = ({ scope }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const resolved = resolveScope(scope);
  if (resolved === 'local') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0F9D80] dark:text-teal-400 whitespace-nowrap">
        <Store className="w-3 h-3 shrink-0" />
        <span>{isAr ? 'محلي' : 'Local'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2563EB] dark:text-blue-400 whitespace-nowrap">
      <Globe2 className="w-3 h-3 shrink-0" />
      <span>{isAr ? 'دولي' : 'Import'}</span>
    </span>
  );
};

export const ScopeFilterStrip: React.FC<{
  value: 'all' | ProcurementScope;
  onChange: (next: 'all' | ProcurementScope) => void;
  counts?: { all: number; local: number; international: number };
}> = ({ value, onChange, counts }) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const items: { id: 'all' | ProcurementScope; label: string; count?: number; icon?: ReactNode }[] = [
    { id: 'all', label: isAr ? 'الكل' : 'All', count: counts?.all },
    {
      id: 'local',
      label: isAr ? 'محلي' : 'Local',
      count: counts?.local,
      icon: <Store className="w-3.5 h-3.5 shrink-0" />,
    },
    {
      id: 'international',
      label: isAr ? 'دولي (استيراد)' : 'International',
      count: counts?.international,
      icon: <Globe2 className="w-3.5 h-3.5 shrink-0" />,
    },
  ];
  return (
    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto no-scrollbar max-w-full">
      {items.map((it) => {
        const active = value === it.id;
        return (
          <button
            key={it.id}
            type="button"
            onClick={() => onChange(it.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap transition-colors touch-manipulation cursor-pointer ${
              active
                ? it.id === 'local'
                  ? 'bg-[#0F9D80] text-white shadow-xs'
                  : it.id === 'international'
                  ? 'bg-[#2563EB] text-white shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {it.icon}
            <span>{it.label}</span>
            {typeof it.count === 'number' && (
              <span className={`font-mono text-[11px] ${active ? 'opacity-90' : 'text-slate-400'}`}>
                ({it.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export const ScopeToggle: React.FC<{
  value: ProcurementScope;
  onChange: (next: ProcurementScope) => void;
  localLabelAr?: string;
  localLabelEn?: string;
  intlLabelAr?: string;
  intlLabelEn?: string;
  localHintAr?: string;
  localHintEn?: string;
  intlHintAr?: string;
  intlHintEn?: string;
}> = ({
  value,
  onChange,
  localLabelAr = 'مشتريات محلية',
  localLabelEn = 'Local Purchase',
  intlLabelAr = 'مشتريات دولية (استيراد)',
  intlLabelEn = 'International (Import)',
  localHintAr = 'تسليم محلي، ضريبة قيمة مضافة، واستلام مباشر للمستودع',
  localHintEn = 'Local delivery, VAT invoice, direct warehouse GRN',
  intlHintAr = 'شحن بحري/جوي، شروط Incoterms، وتخليص جمركي',
  intlHintEn = 'Ocean/air freight, Incoterms, customs clearance',
}) => {
  const { i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <button
        type="button"
        onClick={() => onChange('local')}
        className={`flex items-start gap-3 p-3.5 rounded-xl border text-start transition-all touch-manipulation cursor-pointer ${
          value === 'local'
            ? 'border-[#0F9D80] bg-emerald-50/60 dark:bg-emerald-950/25 ring-1 ring-[#0F9D80]/30'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            value === 'local'
              ? 'bg-[#0F9D80] text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
          }`}
        >
          <Store className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            {isAr ? localLabelAr : localLabelEn}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {isAr ? localHintAr : localHintEn}
          </div>
        </div>
      </button>

      <button
        type="button"
        onClick={() => onChange('international')}
        className={`flex items-start gap-3 p-3.5 rounded-xl border text-start transition-all touch-manipulation cursor-pointer ${
          value === 'international'
            ? 'border-[#2563EB] bg-blue-50/60 dark:bg-blue-950/25 ring-1 ring-[#2563EB]/30'
            : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
        }`}
      >
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
            value === 'international'
              ? 'bg-[#2563EB] text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
          }`}
        >
          <Globe2 className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            {isAr ? intlLabelAr : intlLabelEn}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {isAr ? intlHintAr : intlHintEn}
          </div>
        </div>
      </button>
    </div>
  );
};

// ==================== Unified Page Header & Shell ====================

interface PageHeaderProps {
  breadcrumb: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  breadcrumb,
  title,
  description,
  actions,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-200 dark:border-slate-800">
    <div className="min-w-0">
      <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 mb-1 truncate">
        {breadcrumb}
      </div>
      <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white text-balance leading-snug">
        {title}
      </h1>
      {description && (
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
          {description}
        </p>
      )}
    </div>
    {actions && (
      <div className="flex items-center flex-wrap gap-2 w-full sm:w-auto sm:justify-end shrink-0">
        {actions}
      </div>
    )}
  </div>
);

// ==================== Flat Single-Elevation Surface Card ====================

export const Surface: React.FC<{
  children: ReactNode;
  className?: string;
  padding?: boolean;
}> = ({ children, className = '', padding = true }) => (
  <div
    className={`bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl min-w-0 ${
      padding ? 'p-4 sm:p-5' : ''
    } ${className}`}
  >
    {children}
  </div>
);

// ==================== Mobile Data Card Primitive (Replaces Wide Tables on < md) ====================

export const MobileDataCard: React.FC<{
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}> = ({ children, onClick, className = '' }) => {
  if (onClick) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        className={`w-full text-start bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 transition-colors active:bg-slate-50 dark:active:bg-slate-800/50 touch-manipulation cursor-pointer ${className}`}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      className={`w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 ${className}`}
    >
      {children}
    </div>
  );
};

// ==================== Horizontal Scrollable Filter / Tab Strip ====================

export const ScrollableStrip: React.FC<{
  children: ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-0.5 px-0.5 ${className}`}>
    {children}
  </div>
);

// ==================== KPI Metric Tile ====================

export const MetricTile: React.FC<{
  label: string;
  value: string | number;
  meta?: string;
  accent?: 'navy' | 'blue' | 'teal' | 'amber' | 'red';
  onClick?: () => void;
}> = ({ label, value, meta, accent = 'navy', onClick }) => {
  const accentText: Record<string, string> = {
    navy: 'text-slate-900 dark:text-white',
    blue: 'text-[#2563EB] dark:text-blue-400',
    teal: 'text-[#0F9D80] dark:text-teal-400',
    amber: 'text-[#D97706] dark:text-amber-400',
    red: 'text-[#DC2626] dark:text-red-400',
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-start w-full min-w-0 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40 ${
        onClick
          ? 'hover:border-blue-500/50 dark:hover:border-blue-400/50 active:scale-[0.99] cursor-pointer'
          : 'cursor-default'
      }`}
    >
      <div className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
        {label}
      </div>
      <div
        className={`text-lg sm:text-2xl font-bold font-mono tabular-nums mt-1 sm:mt-1.5 truncate ${accentText[accent]}`}
      >
        {value}
      </div>
      {meta && (
        <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
          {meta}
        </div>
      )}
    </button>
  );
};

// ==================== Mobile Bottom Sheet & Desktop Modal Dialog ====================

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  size?: 'md' | 'lg' | 'xl';
  footer?: ReactNode;
  children: ReactNode;
}> = ({ open, onClose, title, size = 'lg', footer, children }) => {
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unlock();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open) return;
    const resetScroll = () => {
      if (bodyRef.current) {
        bodyRef.current.scrollTop = 0;
      }
    };
    resetScroll();
    const rafId = window.requestAnimationFrame(resetScroll);
    const timerId = window.setTimeout(resetScroll, 80);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [open, title]);

  if (!open) return null;
  const widths = {
    md: 'sm:max-w-lg',
    lg: 'sm:max-w-2xl',
    xl: 'sm:max-w-4xl',
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-0 sm:p-4 overflow-hidden animate-fade-in"
      onClick={onClose}
    >
      <div
        className={`w-full ${widths[size]} bg-white dark:bg-[#111827] border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col animate-sheet-up`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile bottom-sheet grab handle */}
        <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Sticky Modal Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 sm:py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 touch-manipulation cursor-pointer"
          >
            <X className="w-5 h-5 sm:w-4 sm:h-4" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div
          ref={bodyRef}
          className={`p-4 sm:p-5 overflow-y-auto overscroll-contain flex-1 ${
            footer ? 'pb-5' : 'pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-5'
          }`}
        >
          {children}
        </div>

        {/* Optional Pinned Thumb-Zone Footer */}
        {footer && (
          <div className="px-4 sm:px-5 pt-3 pb-[calc(0.85rem+env(safe-area-inset-bottom))] sm:py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

// ==================== Form Field Primitives ====================

export const Field: React.FC<{
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}> = ({ label, required, hint, children }) => (
  <label className="block space-y-1.5 min-w-0">
    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
      {label}
      {required && <span className="text-red-500 ms-0.5">*</span>}
    </span>
    {children}
    {hint && <span className="block text-[11px] text-slate-500 dark:text-slate-400">{hint}</span>}
  </label>
);

// 16px on mobile prevents iOS Safari auto-zoom on focus; crisp 14px on sm+ desktop
export const inputClass =
  'w-full min-h-[44px] sm:min-h-[42px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3.5 py-2.5 text-[16px] sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20';

// ==================== Empty & Loading States ====================

export const EmptyState: React.FC<{
  title?: string;
  description?: string;
  action?: ReactNode;
}> = ({ title, description, action }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 sm:py-12 px-5 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-slate-900/30">
      <Inbox className="w-10 h-10 text-slate-400 dark:text-slate-500 mb-3" />
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
        {title || t('common.emptyTitle')}
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md leading-relaxed">
        {description || t('common.emptyDesc')}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 5 }) => (
  <div className="space-y-2.5 animate-pulse">
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800/70 w-full"
      />
    ))}
  </div>
);

// ==================== Error Boundary ====================

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AppErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-slate-50 dark:bg-[#0B1120]">
          <div className="max-w-md w-full bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-red-500 mx-auto" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              حدث خطأ غير متوقع / Application Error
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 break-words font-mono">
              {this.state.message}
            </p>
            <Button onClick={() => window.location.reload()}>
              إعادة تحميل النظام / Reload
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
