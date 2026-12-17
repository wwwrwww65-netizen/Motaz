import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  RefreshCw,
  SlidersHorizontal,
  Plus,
  Sparkles,
  CheckCircle2,
  Ship,
  Truck,
  ArrowUpRight,
  ShoppingCart,
  FileText,
  Scale,
  ShieldCheck,
  Warehouse,
  Boxes,
  Wallet,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Globe,
  Store,
  ClipboardCheck,
  Clock,
  Activity,
  Building2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  formatMoney,
  seedSampleFactoryCycle,
  updateFactoryDoc,
} from '../../services/erpService';
import { buildExecutiveFullReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import {
  Button,
  StatusLabel,
  EmptyState,
  Modal,
  resolveScope,
} from '../../components/ui/DesignSystem';
import { ShippingCorridorMap } from '../../components/maps/ShippingCorridorMap';

const PIE_COLORS = ['#2563EB', '#0F9D80', '#F59E0B', '#0EA5E9', '#6366F1', '#DC2626'];

function compactCurrencyTick(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(Math.round(value));
}

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { activeFactory, data, loadingWorkspace, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const setQuickCreateOpen = useAppStore((s) => s.setQuickCreateOpen);
  const hiddenWidgets = useAppStore((s) => s.hiddenDashboardWidgets);
  const toggleWidget = useAppStore((s) => s.toggleDashboardWidget);
  const showToast = useAppStore((s) => s.showToast);

  const [seeding, setSeeding] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [actionTab, setActionTab] = useState<'tasks' | 'approvals' | 'audit'>('tasks');

  const isRtl = language === 'ar';
  const currency = activeFactory?.defaultCurrency || 'YER';
  const factoryTitle = isRtl
    ? activeFactory?.nameAr || 'رنجو للصناعات الغذائية'
    : activeFactory?.nameEn || activeFactory?.nameAr || 'Rango Food Industries';

  const stats = useMemo(() => {
    const pendingReqs = data.requisitions.filter((r) =>
      ['submitted', 'under_review', 'pending_approval'].includes(r.status),
    ).length;

    const localPos = data.purchaseOrders.filter((p) => resolveScope(p.purchaseScope) === 'local');
    const intlPos = data.purchaseOrders.filter((p) => resolveScope(p.purchaseScope) !== 'local');
    const totalPoValue = data.purchaseOrders.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
    const totalPoPaid = data.purchaseOrders.reduce((acc, p) => acc + (p.paidTotal || 0), 0);
    const localPoValue = localPos.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
    const intlPoValue = intlPos.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
    const paidRatio = totalPoValue > 0 ? Math.min(100, Math.round((totalPoPaid / totalPoValue) * 100)) : 0;

    const activeShipmentsList = data.shipments.filter(
      (s) => !['completed', 'cancelled', 'delivered'].includes(s.status),
    );
    const seaShipmentsCount = activeShipmentsList.filter((s) => s.shipmentType === 'sea').length;
    const landShipmentsCount = activeShipmentsList.filter((s) => s.shipmentType === 'land').length;
    const totalContainers = activeShipmentsList.reduce(
      (acc, s) => acc + (s.containers?.length || 1),
      0,
    );

    const activeCustomsCount = data.customs.filter(
      (c) => !['released', 'completed', 'cancelled'].includes(c.status),
    ).length;

    const lowStockItems = data.items.filter(
      (it) => (it.minStock ?? 0) > 0 && (it.currentStock ?? 0) < (it.minStock ?? 0),
    );
    const healthyStockCount = Math.max(0, data.items.length - lowStockItems.length);
    const stockReadinessPct =
      data.items.length > 0 ? Math.round((healthyStockCount / data.items.length) * 100) : 100;

    const totalSpend = data.payments.reduce((acc, p) => acc + (p.baseAmount ?? p.amount ?? 0), 0);
    const openTasks = data.tasks.filter((tk) => !['completed', 'cancelled'].includes(tk.status));
    const pendingApprovals = data.approvals.filter((a) => a.status === 'pending');

    return {
      totalReqs: data.requisitions.length,
      pendingReqs,
      totalRfqs: data.rfqs.length,
      totalPOs: data.purchaseOrders.length,
      localPoCount: localPos.length,
      intlPoCount: intlPos.length,
      totalPoValue,
      totalPoPaid,
      localPoValue,
      intlPoValue,
      paidRatio,
      activeShipments: activeShipmentsList.length,
      seaShipmentsCount,
      landShipmentsCount,
      totalContainers,
      activeCustomsCount,
      totalCustoms: data.customs.length,
      totalReceipts: data.receipts.length,
      totalItems: data.items.length,
      lowStockItems,
      healthyStockCount,
      stockReadinessPct,
      totalSpend,
      openTasks,
      pendingApprovals,
      totalSuppliers: data.suppliers.length,
    };
  }, [data]);

  const procurementChartData = useMemo(() => {
    const map = new Map<string, { label: string; fullName: string; poTotal: number; paidTotal: number }>();
    data.purchaseOrders.forEach((po) => {
      const fullName = po.supplierName || (isRtl ? 'مورد' : 'Supplier');
      const shortName = fullName
        .replace(/^شركة\s+|^مصنع\s+/g, '')
        .split(' ')
        .slice(0, 2)
        .join(' ');
      const label = shortName.length > 16 ? `${shortName.slice(0, 15)}…` : shortName;
      const cur = map.get(fullName) || { label, fullName, poTotal: 0, paidTotal: 0 };
      cur.poTotal += po.grandTotal || 0;
      cur.paidTotal += po.paidTotal || 0;
      map.set(fullName, cur);
    });
    return Array.from(map.values())
      .sort((a, b) => b.poTotal - a.poTotal)
      .slice(0, 6);
  }, [data.purchaseOrders, isRtl]);

  const expenseCategoryData = useMemo(() => {
    const labelsAr: Record<string, string> = {
      payment: 'دفعات الموردين',
      freight: 'الشحن البحري',
      inland_transport: 'النقل البري',
      customs: 'الجمارك والتخليص',
      insurance: 'التأمين',
      port_fees: 'رسوم الموانئ',
      other: 'مصاريف أخرى',
    };
    const labelsEn: Record<string, string> = {
      payment: 'Supplier Payments',
      freight: 'Sea Freight',
      inland_transport: 'Overland Freight',
      customs: 'Customs & Duty',
      insurance: 'Insurance',
      port_fees: 'Port Fees',
      other: 'Other Costs',
    };

    const map = new Map<string, number>();
    data.payments.forEach((p) => {
      const rawKey = p.recordType === 'payment' ? 'payment' : p.category || 'other';
      const label = isRtl ? labelsAr[rawKey] || rawKey : labelsEn[rawKey] || rawKey;
      map.set(label, (map.get(label) || 0) + (p.baseAmount ?? p.amount ?? 0));
    });
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [data.payments, isRtl]);

  const sortedInventory = useMemo(() => {
    return [...data.items].sort((a, b) => {
      const ratioA = (a.minStock || 1) > 0 ? (a.currentStock || 0) / (a.minStock || 1) : 2;
      const ratioB = (b.minStock || 1) > 0 ? (b.currentStock || 0) / (b.minStock || 1) : 2;
      return ratioA - ratioB;
    });
  }, [data.items]);

  const handleSeedSample = async () => {
    if (!activeFactory) return;
    setSeeding(true);
    try {
      await seedSampleFactoryCycle(activeFactory.id, activeFactory.defaultCurrency);
      await refreshWorkspace();
      showToast(t('app.demoSeedDone'));
    } catch (err) {
      console.error(err);
      showToast(isRtl ? 'تعذر إنشاء البيانات النموذجية' : 'Failed to populate sample data', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleCompleteTask = async (taskId: string, title: string) => {
    if (!activeFactory) return;
    await updateFactoryDoc(
      activeFactory.id,
      'tasks',
      taskId,
      { status: 'completed', completedAt: new Date().toISOString().slice(0, 10) },
      { ar: `إنجاز المهمة: ${title}`, en: `Completed task: ${title}`, ref: taskId },
    );
    await refreshWorkspace();
    showToast(isRtl ? 'تم إنجاز المهمة بنجاح' : 'Task marked completed');
  };

  const isEmptyFactory =
    data.items.length === 0 &&
    data.suppliers.length === 0 &&
    data.purchaseOrders.length === 0 &&
    data.shipments.length === 0;

  const pipelineStages = [
    {
      key: 'pr',
      title: isRtl ? 'طلبات الشراء' : 'Requisitions',
      count: stats.totalReqs,
      sub: isRtl ? `${stats.pendingReqs} قيد المراجعة` : `${stats.pendingReqs} pending`,
      icon: FileText,
      accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
      route: '/requisitions',
    },
    {
      key: 'rfq',
      title: isRtl ? 'عروض الأسعار' : 'RFQs & Quotes',
      count: stats.totalRfqs,
      sub: isRtl ? `${stats.totalSuppliers} مورد معتمد` : `${stats.totalSuppliers} suppliers`,
      icon: Scale,
      accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10',
      route: '/rfqs',
    },
    {
      key: 'po',
      title: isRtl ? 'أوامر الشراء' : 'Purchase Orders',
      count: stats.totalPOs,
      sub: isRtl
        ? `${stats.intlPoCount} دولي · ${stats.localPoCount} محلي`
        : `${stats.intlPoCount} intl · ${stats.localPoCount} local`,
      icon: ShoppingCart,
      accent: 'text-teal-600 dark:text-teal-400 bg-teal-500/10',
      route: '/purchase-orders',
    },
    {
      key: 'ship',
      title: isRtl ? 'الشحن البري والبحري' : 'Sea & Land Freight',
      count: stats.activeShipments,
      sub: isRtl
        ? `${stats.seaShipmentsCount} بحري · ${stats.landShipmentsCount} بري`
        : `${stats.seaShipmentsCount} sea · ${stats.landShipmentsCount} land`,
      icon: Ship,
      accent: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
      route: '/shipments',
    },
    {
      key: 'customs',
      title: isRtl ? 'التخليص الجمركي' : 'Customs Clearance',
      count: stats.totalCustoms,
      sub: isRtl ? `${stats.activeCustomsCount} ملف نشط` : `${stats.activeCustomsCount} active`,
      icon: ShieldCheck,
      accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
      route: '/customs',
    },
    {
      key: 'wh',
      title: isRtl ? 'المستودعات والاستلام' : 'Warehouse GRN',
      count: stats.totalReceipts,
      sub: isRtl ? `${data.warehouses.length} مستودعات نشطة` : `${data.warehouses.length} warehouses`,
      icon: Warehouse,
      accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
      route: '/warehouses',
    },
  ];

  const widgetCatalog = [
    { key: 'kpis', label: isRtl ? 'مؤشرات الأداء الرئيسية' : 'Executive KPI Strip' },
    { key: 'pipeline', label: isRtl ? 'مسار دورة التوريد التفاعلي' : 'Supply Chain Pipeline' },
    { key: 'map', label: isRtl ? 'خريطة الشحن البري والبحري' : 'Interactive Shipping Map' },
    { key: 'inventory', label: isRtl ? 'جاهزية مخزون المواد الخام' : 'Raw Materials Stock Health' },
    { key: 'analytics', label: isRtl ? 'تحليلات الموردين والمصاريف' : 'Procurement & Spend Charts' },
    { key: 'ops', label: isRtl ? 'المهام والاعتمادات وسجل النشاط' : 'Tasks, Approvals & Audit' },
  ];

  const intlSharePct =
    stats.totalPoValue > 0 ? Math.round((stats.intlPoValue / stats.totalPoValue) * 100) : 0;
  const localSharePct = stats.totalPoValue > 0 ? Math.max(0, 100 - intlSharePct) : 0;

  const todayFormatted = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(isRtl ? 'ar-YE' : 'en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }, [isRtl]);

  const FlowChevron = isRtl ? ChevronLeft : ChevronRight;

  return (
    <div className="space-y-5">
      {/* 1. Executive Factory Identity & Quick Launch Command Surface */}
      <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 sm:py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0 flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-[#172B4D] dark:bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-lg sm:text-[22px] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                  {factoryTitle}
                </h1>
                <span className="text-slate-300 dark:text-slate-600 hidden sm:inline">·</span>
                <span className="text-xs font-semibold text-[#0F9D80] dark:text-emerald-400">
                  {isRtl ? 'مركز قيادة التوريد وسلاسل الإمداد' : 'Supply Chain Command'}
                </span>
              </div>
              <p className="text-xs sm:text-[13px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  {activeFactory?.industryActivity ||
                    (isRtl
                      ? 'إنتاج رقائق الذرة والمقرمشات المنكهة وتعبئتها'
                      : 'Snacks & Corn Chips Manufacturing')}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span>{activeFactory?.city || (isRtl ? 'صنعاء — اليمن' : 'Sanaa, Yemen')}</span>
                <span className="text-slate-300 dark:text-slate-600 hidden md:inline">·</span>
                <span className="hidden md:inline font-mono text-[11px] tabular-nums">
                  {currency} · {todayFormatted}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <ExportPdfButton
              variant="secondary"
              label={isRtl ? 'تصدير PDF' : 'Export PDF'}
              buildReport={() =>
                buildExecutiveFullReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => refreshWorkspace()}
              disabled={loadingWorkspace}
              icon={<RefreshCw className={`w-3.5 h-3.5 ${loadingWorkspace ? 'animate-spin' : ''}`} />}
            >
              {t('common.refresh')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setCustomizeOpen(true)}
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            >
              {isRtl ? 'تخصيص' : 'Customize'}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setQuickCreateOpen(true)}
              icon={<Plus className="w-4 h-4" />}
            >
              {t('app.quickCreate')}
            </Button>
          </div>
        </div>

        {/* Sleek Single-Row Quick Launch Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 divide-x divide-y lg:divide-y-0 rtl:divide-x-reverse divide-slate-200/80 dark:divide-slate-800">
          <button
            type="button"
            onClick={() => navigate('/purchase-orders')}
            className="flex items-center justify-between gap-2 px-4 py-3 text-start hover:bg-white dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Store className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {isRtl ? 'المشتريات المحلية' : 'Local Purchases'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isRtl ? 'توريد مباشر وفاتورة ضريبية' : 'Direct delivery & tax invoice'}
                </div>
              </div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 transition-colors shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/purchase-orders')}
            className="flex items-center justify-between gap-2 px-4 py-3 text-start hover:bg-white dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Globe className="w-4 h-4 text-[#2563EB] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {isRtl ? 'الاستيراد الدولي' : 'International POs'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isRtl ? 'ذرة · نكهات · رولات BOPP' : 'Corn · Flavors · BOPP Film'}
                </div>
              </div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#2563EB] transition-colors shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/shipments')}
            className="flex items-center justify-between gap-2 px-4 py-3 text-start hover:bg-white dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Ship className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {isRtl ? 'تتبع الشحنات' : 'Track Shipments'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isRtl ? 'بحري (عدن/الحديدة) · بري (الوديعة)' : 'Sea ports & Al-Wadiah land'}
                </div>
              </div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-600 transition-colors shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => navigate('/warehouses')}
            className="flex items-center justify-between gap-2 px-4 py-3 text-start hover:bg-white dark:hover:bg-slate-800/50 transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Warehouse className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {isRtl ? 'استلام المستودع GRN' : 'Warehouse Receiving'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isRtl ? 'فحص الجودة وترحيل الأرصدة' : 'QC inspection & stock posting'}
                </div>
              </div>
            </div>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600 transition-colors shrink-0" />
          </button>
        </div>
      </section>

      {/* Empty Factory Onboarding Prompt */}
      {isEmptyFactory && (
        <div className="bg-white dark:bg-[#111827] border border-blue-200 dark:border-blue-900/60 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isRtl
                  ? 'مساحة المصنع جاهزة للتشغيل الفوري'
                  : 'Your Factory Workspace Is Ready'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                {isRtl
                  ? 'يمكنك تحميل دورة توريد نموذجية متكاملة بالريال اليمني (خام الذرة، نكهات الرقائق، رولات البلاستيك، شحنات برية وبحرية، ومشتريات محلية) أو البدء بإدخال بياناتك مباشرة.'
                  : 'Load a complete Arabic YER procurement & logistics cycle or begin entering live operational records.'}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            onClick={handleSeedSample}
            disabled={seeding}
            icon={<Sparkles className="w-4 h-4" />}
          >
            {seeding
              ? isRtl
                ? 'جاري تجهيز البيانات...'
                : 'Seeding...'
              : t('app.seedDemoCycle')}
          </Button>
        </div>
      )}

      {/* 2. Executive 4-Column KPI Strip */}
      {!hiddenWidgets.includes('kpis') && (
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Total Approved Procurement */}
          <div
            onClick={() => navigate('/purchase-orders')}
            className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-blue-300 dark:hover:border-blue-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'إجمالي أوامر الشراء' : 'Total Purchase Orders'}
              </span>
              <ShoppingCart className="w-4 h-4 text-[#2563EB]" />
            </div>
            <div className="mt-2.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums tracking-tight">
              {formatMoney(stats.totalPoValue, currency)}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {isRtl
                  ? `${stats.intlPoCount} دولي · ${stats.localPoCount} محلي`
                  : `${stats.intlPoCount} intl · ${stats.localPoCount} local`}
              </span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {stats.paidRatio}% {isRtl ? 'مسدد' : 'paid'}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-all duration-500"
                style={{ width: `${stats.paidRatio}%` }}
              />
            </div>
          </div>

          {/* KPI 2: Active Sea & Land Shipments */}
          <div
            onClick={() => navigate('/shipments')}
            className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-sky-300 dark:hover:border-sky-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'الشحنات النشطة في الطريق' : 'Active Shipments'}
              </span>
              <Ship className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {stats.activeShipments}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isRtl ? `(${stats.totalContainers} حاوية / براد)` : `(${stats.totalContainers} units)`}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Ship className="w-3 h-3 text-sky-500" />
                {isRtl ? `${stats.seaShipmentsCount} بحرية` : `${stats.seaShipmentsCount} sea`}
                <span className="mx-1 text-slate-300 dark:text-slate-600">·</span>
                <Truck className="w-3 h-3 text-amber-500" />
                {isRtl ? `${stats.landShipmentsCount} برية` : `${stats.landShipmentsCount} land`}
              </span>
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {isRtl ? `${stats.activeCustomsCount} بالجمارك` : `${stats.activeCustomsCount} customs`}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="h-full bg-sky-500"
                style={{
                  width: `${
                    stats.activeShipments > 0
                      ? (stats.seaShipmentsCount / stats.activeShipments) * 100
                      : 0
                  }%`,
                }}
              />
              <div
                className="h-full bg-amber-500"
                style={{
                  width: `${
                    stats.activeShipments > 0
                      ? (stats.landShipmentsCount / stats.activeShipments) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          {/* KPI 3: Raw Materials Stock Readiness */}
          <div
            onClick={() => navigate('/catalog')}
            className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-emerald-300 dark:hover:border-emerald-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'جاهزية مخزون الخامات' : 'Raw Materials Readiness'}
              </span>
              {stats.lowStockItems.length > 0 ? (
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              ) : (
                <Boxes className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              )}
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                {stats.totalItems}
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {isRtl ? 'صنف خام وتغليف' : 'raw & pack SKUs'}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span
                className={
                  stats.lowStockItems.length > 0
                    ? 'font-semibold text-rose-600 dark:text-rose-400'
                    : 'font-semibold text-emerald-600 dark:text-emerald-400'
                }
              >
                {stats.lowStockItems.length > 0
                  ? isRtl
                    ? `${stats.lowStockItems.length} أصناف تحت حد الطلب`
                    : `${stats.lowStockItems.length} below reorder point`
                  : isRtl
                    ? 'جميع الأرصدة آمنة'
                    : 'All stock levels healthy'}
              </span>
              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {stats.stockReadinessPct}%
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  stats.lowStockItems.length > 0 ? 'bg-amber-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${stats.stockReadinessPct}%` }}
              />
            </div>
          </div>

          {/* KPI 4: Financial Spend & Pending Approvals */}
          <div
            onClick={() => navigate('/payments')}
            className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5 hover:border-teal-300 dark:hover:border-teal-700 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'المدفوعات ومصاريف التوريد' : 'Total Paid & Expenses'}
              </span>
              <Wallet className="w-4 h-4 text-[#0F9D80]" />
            </div>
            <div className="mt-2.5 text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums tracking-tight">
              {formatMoney(stats.totalSpend, currency)}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                {isRtl
                  ? `${stats.pendingApprovals.length} اعتمادات معلقة`
                  : `${stats.pendingApprovals.length} pending approvals`}
              </span>
              <span className="font-mono tabular-nums">
                {isRtl
                  ? `${stats.openTasks.length} مهام مفتوحة`
                  : `${stats.openTasks.length} open tasks`}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div className="h-full rounded-full bg-[#0F9D80]" style={{ width: '100%' }} />
            </div>
          </div>
        </section>
      )}

      {/* 3. End-to-End Interactive Supply Chain Pipeline Visual */}
      {!hiddenWidgets.includes('pipeline') && (
        <section className="bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight">
                {isRtl
                  ? 'دورة التوريد المتكاملة — من الطلب حتى المستودع'
                  : 'End-to-End Supply Chain Lifecycle'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'اضغط على أي مرحلة للانتقال الفوري إلى مستنداتها ومتابعة الإجراءات'
                  : 'Click any stage to drill directly into live documents and approvals'}
              </p>
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {isRtl ? '6 مراحل مترابطة' : '6 connected stages'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
            {pipelineStages.map((stage, idx) => {
              const Icon = stage.icon;
              return (
                <div key={stage.key} className="relative flex items-stretch">
                  <button
                    type="button"
                    onClick={() => navigate(stage.route)}
                    className="w-full text-start rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 hover:bg-white dark:hover:bg-slate-800/70 hover:border-blue-300 dark:hover:border-blue-700 p-3 transition-all cursor-pointer group flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${stage.accent}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {stage.count}
                      </span>
                    </div>
                    <div className="mt-3">
                      <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-[#2563EB] transition-colors leading-snug">
                        {stage.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                        {stage.sub}
                      </div>
                    </div>
                  </button>
                  {idx < pipelineStages.length - 1 && (
                    <div className="hidden lg:flex items-center justify-center -mx-1.5 z-10 pointer-events-none text-slate-300 dark:text-slate-600">
                      <FlowChevron className="w-4 h-4" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Hero Visual Anchor: Fixed Interactive Sea & Overland Shipping Corridor Map */}
      {!hiddenWidgets.includes('map') && (
        <ShippingCorridorMap
          shipments={data.shipments}
          factoryName={factoryTitle}
          currency={currency}
          isRtl={isRtl}
          onOpenShipments={() => navigate('/shipments')}
        />
      )}

      {/* 5. Raw Materials Stock Monitor + Local vs. International Spend & Expense Mix */}
      {(!hiddenWidgets.includes('inventory') || !hiddenWidgets.includes('analytics')) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Raw Materials Stock Health Monitor (7 cols) */}
          {!hiddenWidgets.includes('inventory') && (
            <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight">
                    {isRtl
                      ? 'مراقبة أرصدة المواد الخام والتغليف'
                      : 'Raw Materials & Packaging Readiness'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'الذرة المجروشة · النكهات · رولات البلاستيك BOPP · الكراتين'
                      : 'Corn grits · Snack flavors · BOPP film · Cartons'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/catalog')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
                >
                  {isRtl ? 'الكتالوج الكامل' : 'Full Catalog'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {sortedInventory.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    title={isRtl ? 'لا توجد مواد خام مسجلة' : 'No catalog items yet'}
                    description={
                      isRtl
                        ? 'أضف المواد الخام ومستلزمات التغليف لمراقبة حدود إعادة الطلب تلقائياً.'
                        : 'Add raw materials and packaging SKUs to monitor reorder thresholds.'
                    }
                    action={
                      <Button size="sm" onClick={() => navigate('/catalog')}>
                        {isRtl ? 'إضافة صنف' : 'Add SKU'}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {sortedInventory.slice(0, 6).map((item) => {
                    const current = item.currentStock ?? 0;
                    const min = item.minStock ?? 0;
                    const isLow = min > 0 && current < min;
                    const ratioPct =
                      min > 0
                        ? Math.min(100, Math.round((current / (min * 1.4)) * 100))
                        : current > 0
                          ? 80
                          : 0;

                    return (
                      <div
                        key={item.id}
                        className="px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">
                                {isRtl ? item.nameAr : item.nameEn || item.nameAr}
                              </span>
                              <span className="font-mono text-[11px] text-slate-400">
                                {item.sku}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span>{item.category}</span>
                              <span>·</span>
                              <span>{item.originCountry || (isRtl ? 'محلي' : 'Local')}</span>
                              <span>·</span>
                              <span className="font-mono">{item.defaultWarehouse || 'WH-01'}</span>
                            </div>
                          </div>

                          <div className="text-end shrink-0">
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              {current.toLocaleString('en-US')}{' '}
                              <span className="font-sans font-normal text-slate-500">
                                {item.unit}
                              </span>
                            </div>
                            <div className="text-[11px] mt-0.5">
                              {isLow ? (
                                <button
                                  type="button"
                                  onClick={() => navigate('/requisitions')}
                                  className="font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                                >
                                  {isRtl
                                    ? `أقل من الحد (${min.toLocaleString('en-US')}) · اطلب توريد`
                                    : `Below min (${min}) · Reorder`}
                                </button>
                              ) : (
                                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                                  {isRtl
                                    ? `آمن · الحد الأدنى ${min.toLocaleString('en-US')}`
                                    : `Healthy · Min ${min}`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              isLow ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.max(8, ratioPct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Local vs. International Split & Financial Outflow Donut (5 cols) */}
          {!hiddenWidgets.includes('analytics') && (
            <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between">
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight">
                    {isRtl ? 'المشتريات المحلية مقابل الدولية' : 'Local vs. International Mix'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl ? 'وتوزيع التدفقات المالية بالريال اليمني' : 'Spend & expense breakdown'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/reports')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  {isRtl ? 'التقارير' : 'Reports'}
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-5 flex-1 flex flex-col justify-between">
                {/* Local vs Intl Ratio Visual */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-semibold text-[#2563EB] flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" />
                      {isRtl ? `استيراد دولي (${intlSharePct}%)` : `International (${intlSharePct}%)`}
                    </span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5" />
                      {isRtl ? `شراء محلي (${localSharePct}%)` : `Local (${localSharePct}%)`}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                    <div
                      className="h-full bg-[#2563EB] transition-all duration-500"
                      style={{ width: `${intlSharePct}%` }}
                    />
                    <div
                      className="h-full bg-emerald-500 transition-all duration-500"
                      style={{ width: `${localSharePct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between mt-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                    <span>{formatMoney(stats.intlPoValue, currency)}</span>
                    <span>{formatMoney(stats.localPoValue, currency)}</span>
                  </div>
                </div>

                {/* Expense Donut Chart */}
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    {isRtl ? 'توزيع المدفوعات ومصاريف الشحن والتخليص' : 'Outflows by Category'}
                  </div>

                  {expenseCategoryData.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {isRtl ? 'لا توجد مصاريف مسجلة بعد' : 'No expenses recorded yet'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-3">
                      <div className="sm:col-span-5 h-40">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={expenseCategoryData}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={38}
                              outerRadius={64}
                              paddingAngle={2}
                            >
                              {expenseCategoryData.map((_, i) => (
                                <Cell
                                  key={i}
                                  fill={PIE_COLORS[i % PIE_COLORS.length]}
                                  stroke="none"
                                />
                              ))}
                            </Pie>
                            <Tooltip
                              formatter={(value: unknown) =>
                                formatMoney(Number(value) || 0, currency)
                              }
                              contentStyle={{
                                backgroundColor: '#0F172A',
                                border: '1px solid #334155',
                                borderRadius: 8,
                                fontSize: 12,
                                color: '#F8FAFC',
                              }}
                              itemStyle={{ color: '#F8FAFC' }}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="sm:col-span-7 space-y-2">
                        {expenseCategoryData.slice(0, 5).map((entry, idx) => (
                          <div
                            key={entry.name}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="flex items-center gap-2 min-w-0 text-slate-700 dark:text-slate-300">
                              <span
                                className="w-2.5 h-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                              />
                              <span className="truncate">{entry.name}</span>
                            </span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                              {formatMoney(entry.value, currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 6. Supplier Procurement Comparison + Operational Action Center (Tasks / Approvals / Audit) */}
      {(!hiddenWidgets.includes('analytics') || !hiddenWidgets.includes('ops')) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Supplier BarChart (7 cols) */}
          {!hiddenWidgets.includes('analytics') && (
            <div className="lg:col-span-7 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight">
                    {isRtl
                      ? 'حجم التوريد مقابل المسدد لكل مورد'
                      : 'Ordered vs. Paid by Supplier'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'مقارنة قيمة أوامر الشراء المعتمدة بالدفعات المسددة فعلياً'
                      : 'Approved PO commitment vs. settled payments'}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#2563EB]" />
                    {isRtl ? 'قيمة الأوامر' : 'PO Total'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs bg-[#0F9D80]" />
                    {isRtl ? 'المسدد' : 'Paid'}
                  </span>
                </div>
              </div>

              {procurementChartData.length === 0 ? (
                <div className="h-60 flex items-center justify-center text-xs text-slate-400">
                  {isRtl ? 'لا توجد أوامر شراء لعرضها بعد' : 'No purchase orders yet'}
                </div>
              ) : (
                <div className="h-64 w-full" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={procurementChartData}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                      barGap={6}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="#E2E8F0"
                        strokeOpacity={0.5}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={compactCurrencyTick}
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        width={46}
                      />
                      <Tooltip
                        formatter={(value: unknown, name: unknown) => [
                          formatMoney(Number(value) || 0, currency),
                          name === 'poTotal'
                            ? isRtl
                              ? 'قيمة أوامر الشراء'
                              : 'PO Total'
                            : isRtl
                              ? 'المدفوع فعلياً'
                              : 'Paid Total',
                        ]}
                        contentStyle={{
                          backgroundColor: '#0F172A',
                          border: '1px solid #334155',
                          borderRadius: 8,
                          fontSize: 12,
                          color: '#F8FAFC',
                        }}
                        labelStyle={{ color: '#94A3B8', marginBottom: 4 }}
                      />
                      <Bar
                        dataKey="poTotal"
                        fill="#2563EB"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={32}
                      />
                      <Bar
                        dataKey="paidTotal"
                        fill="#0F9D80"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={32}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* Action Center: Tasks / Approvals / Audit Log (5 cols) */}
          {!hiddenWidgets.includes('ops') && (
            <div className="lg:col-span-5 bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
              {/* Compact Segmented Tab Header */}
              <div className="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setActionTab('tasks')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      actionTab === 'tasks'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    {isRtl ? `المهام (${stats.openTasks.length})` : `Tasks (${stats.openTasks.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionTab('approvals')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      actionTab === 'approvals'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    {isRtl
                      ? `الاعتمادات (${stats.pendingApprovals.length})`
                      : `Approvals (${stats.pendingApprovals.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActionTab('audit')}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      actionTab === 'audit'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    {isRtl ? 'النشاط' : 'Audit'}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      actionTab === 'tasks'
                        ? '/tasks'
                        : actionTab === 'approvals'
                          ? '/approvals'
                          : '/settings',
                    )
                  }
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer shrink-0"
                >
                  {isRtl ? 'عرض الكل' : 'View all'}
                </button>
              </div>

              {/* Tab Content */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 flex-1 overflow-y-auto max-h-[300px]">
                {actionTab === 'tasks' &&
                  (stats.openTasks.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      <CheckCircle2 className="w-7 h-7 mx-auto mb-2 text-emerald-500/70" />
                      {isRtl ? 'لا توجد مهام مفتوحة حالياً' : 'All tasks completed'}
                    </div>
                  ) : (
                    stats.openTasks.slice(0, 5).map((tk) => (
                      <div
                        key={tk.id}
                        className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                            {tk.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-2">
                            <span>{tk.assignedToName || tk.department || '—'}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">{tk.dueDate || '—'}</span>
                            <span>·</span>
                            <StatusLabel status={tk.priority} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCompleteTask(tk.id, tk.title)}
                          title={isRtl ? 'تحديد كمكتملة' : 'Mark complete'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer shrink-0"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  ))}

                {actionTab === 'approvals' &&
                  (stats.pendingApprovals.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      <CheckCircle2 className="w-7 h-7 mx-auto mb-2 text-emerald-500/70" />
                      {isRtl ? 'لا توجد اعتمادات معلقة' : 'No pending approvals'}
                    </div>
                  ) : (
                    stats.pendingApprovals.slice(0, 5).map((ap) => (
                      <div
                        key={ap.id}
                        onClick={() => navigate('/approvals')}
                        className="px-4 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {ap.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                            <span className="font-mono">{ap.entityRef}</span>
                            <span>·</span>
                            <span>{ap.requestedByName}</span>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          {ap.amount ? (
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              {formatMoney(ap.amount, ap.currency || currency)}
                            </div>
                          ) : null}
                          <StatusLabel status={ap.status} />
                        </div>
                      </div>
                    ))
                  ))}

                {actionTab === 'audit' &&
                  (data.auditLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-400">
                      {isRtl ? 'لا توجد نشاطات مسجلة بعد' : 'No activity recorded yet'}
                    </div>
                  ) : (
                    data.auditLogs.slice(0, 6).map((log) => (
                      <div
                        key={log.id}
                        className="px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <div className="text-xs font-medium text-slate-900 dark:text-white leading-snug">
                          {isRtl ? log.summaryAr : log.summaryEn || log.summaryAr}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between gap-2">
                          <span>{log.actorName || log.actorEmail}</span>
                          <span className="font-mono tabular-nums">
                            {typeof log.createdAt === 'string'
                              ? log.createdAt.slice(0, 10)
                              : '—'}
                          </span>
                        </div>
                      </div>
                    ))
                  ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Customize Dashboard Widgets Modal */}
      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title={isRtl ? 'تخصيص أقسام اللوحة الرئيسية' : 'Customize Dashboard Sections'}
        size="md"
      >
        <div className="space-y-2.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'اختر الأقسام التي تود إظهارها في الشاشة الرئيسية لمصنع رنجو.'
              : 'Toggle visibility of sections on the executive dashboard.'}
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {widgetCatalog.map((w) => {
              const visible = !hiddenWidgets.includes(w.key);
              return (
                <label
                  key={w.key}
                  className="flex items-center justify-between px-3.5 py-2.5 text-sm text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900/50 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <span className="font-medium text-xs sm:text-sm">{w.label}</span>
                  <input
                    type="checkbox"
                    checked={visible}
                    onChange={() => toggleWidget(w.key)}
                    className="w-4 h-4 accent-[#2563EB] cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
          <div className="flex justify-end pt-2">
            <Button size="sm" onClick={() => setCustomizeOpen(false)}>
              {isRtl ? 'حفظ وإغلاق' : 'Done'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
