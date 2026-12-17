import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Printer, BarChart3, Store, Globe2 } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { exportToCsv, formatMoney } from '../../services/erpService';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  resolveScope,
} from '../../components/ui/DesignSystem';

const COLORS = ['#172B4D', '#2563EB', '#0F9D80', '#D97706', '#DC2626', '#6366F1'];

export const ReportsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data } = useWorkspace();
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const defaultCurrency = activeFactory?.defaultCurrency || 'USD';
  const [activeTab, setActiveTab] = useState<'procurement' | 'suppliers' | 'shipments' | 'finance' | 'tasks'>('procurement');

  const analytics = useMemo(() => {
    const activePos = data.purchaseOrders.filter((p) => p.status !== 'cancelled');
    const totalPoSpend = activePos.reduce((s, p) => s + (p.grandTotal || 0), 0);
    const localPos = activePos.filter((p) => resolveScope(p.purchaseScope) === 'local');
    const intlPos = activePos.filter((p) => resolveScope(p.purchaseScope) === 'international');
    const localPoSpend = localPos.reduce((s, p) => s + (p.grandTotal || 0), 0);
    const intlPoSpend = intlPos.reduce((s, p) => s + (p.grandTotal || 0), 0);
    const localSharePct = totalPoSpend > 0 ? Math.round((localPoSpend / totalPoSpend) * 100) : 0;
    const intlSharePct = totalPoSpend > 0 ? 100 - localSharePct : 0;

    const localSuppliersCount = data.suppliers.filter(
      (s) => resolveScope(s.supplierScope) === 'local',
    ).length;
    const intlSuppliersCount = data.suppliers.length - localSuppliersCount;

    const supplierSpendMap = new Map<string, number>();
    activePos.forEach((po) => {
      supplierSpendMap.set(po.supplierName, (supplierSpendMap.get(po.supplierName) || 0) + po.grandTotal);
    });
    const spendBySupplier = Array.from(supplierSpendMap.entries())
      .map(([name, value]) => ({ name: name.slice(0, 22), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const expenseCatMap = new Map<string, number>();
    data.payments
      .filter((p) => p.recordType === 'expense' && p.status !== 'cancelled')
      .forEach((e) => {
        const k = e.category || 'other';
        expenseCatMap.set(k, (expenseCatMap.get(k) || 0) + (e.baseAmount ?? e.amount));
      });
    const expensesByCategory = Array.from(expenseCatMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    const shipmentModeMap = new Map<string, number>();
    data.shipments.forEach((s) => {
      shipmentModeMap.set(s.shipmentType, (shipmentModeMap.get(s.shipmentType) || 0) + 1);
    });
    const shipmentsByMode = Array.from(shipmentModeMap.entries()).map(([name, value]) => ({
      name: name.toUpperCase(),
      value,
    }));

    const taskStatusMap = new Map<string, number>();
    data.tasks.forEach((tk) => {
      taskStatusMap.set(tk.status, (taskStatusMap.get(tk.status) || 0) + 1);
    });
    const tasksByStatus = Array.from(taskStatusMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    const totalExpenses = data.payments
      .filter((p) => p.recordType === 'expense' && p.status !== 'cancelled')
      .reduce((s, e) => s + (e.baseAmount ?? e.amount), 0);

    const totalContainers = data.shipments.reduce((s, sh) => s + (sh.containers?.length || 0), 0);
    const completedTasksPct =
      data.tasks.length > 0
        ? Math.round((data.tasks.filter((tk) => tk.status === 'completed').length / data.tasks.length) * 100)
        : 0;

    return {
      totalPoSpend,
      localPoCount: localPos.length,
      intlPoCount: intlPos.length,
      localPoSpend,
      intlPoSpend,
      localSharePct,
      intlSharePct,
      localSuppliersCount,
      intlSuppliersCount,
      totalExpenses,
      totalContainers,
      completedTasksPct,
      spendBySupplier,
      expensesByCategory,
      shipmentsByMode,
      tasksByStatus,
    };
  }, [data]);

  const handlePrintExecutive = () => {
    setPrintDocument({
      docType: 'landed_cost',
      titleAr: 'التقرير التنفيذي الشامل للمشتريات المحلية والدولية',
      titleEn: 'Executive Local & International Procurement Summary',
      referenceNumber: `RPT-${new Date().toISOString().slice(0, 10)}`,
      issueDate: new Date().toISOString().slice(0, 10),
      partyName: activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : '',
      currency: defaultCurrency,
      summaryRows: [
        { labelAr: 'إجمالي أوامر الشراء المعتمدة', labelEn: 'Total PO Volume', value: `${data.purchaseOrders.length} (${formatMoney(analytics.totalPoSpend, defaultCurrency)})` },
        { labelAr: 'المشتريات المحلية (أوامر / قيمة)', labelEn: 'Local Procurement (POs / Spend)', value: `${analytics.localPoCount} (${formatMoney(analytics.localPoSpend, defaultCurrency)})` },
        { labelAr: 'المشتريات الدولية والاستيراد (أوامر / قيمة)', labelEn: 'International Procurement (POs / Spend)', value: `${analytics.intlPoCount} (${formatMoney(analytics.intlPoSpend, defaultCurrency)})` },
        { labelAr: 'الموردون (محلي / دولي)', labelEn: 'Suppliers (Local / International)', value: `${analytics.localSuppliersCount} / ${analytics.intlSuppliersCount}` },
        { labelAr: 'الشحنات الدولية / الحاويات', labelEn: 'Shipments / Containers', value: `${data.shipments.length} / ${analytics.totalContainers}` },
        { labelAr: 'إجمالي مصاريف الاستيراد المسجلة', labelEn: 'Total Import Expenses', value: formatMoney(analytics.totalExpenses, defaultCurrency) },
        { labelAr: 'نسبة إنجاز المهام التشغيلية', labelEn: 'Task Completion Rate', value: `${analytics.completedTasksPct}%` },
      ],
    });
  };

  const handleExportActiveTab = () => {
    if (activeTab === 'procurement') {
      exportToCsv('report_procurement_pos', data.purchaseOrders.map((p) => ({ Ref: p.referenceNumber, Scope: resolveScope(p.purchaseScope), Supplier: p.supplierName, Total: p.grandTotal, Currency: p.currency, TaxInvoice: p.taxInvoiceNumber || '', Status: p.status })));
    } else if (activeTab === 'suppliers') {
      exportToCsv('report_suppliers', data.suppliers.map((s) => ({ Code: s.supplierCode, Scope: resolveScope(s.supplierScope), Company: s.companyName, Country: s.country, TaxNumber: s.taxNumber || '', Rating: s.avgRating || 0, Status: s.status })));
    } else if (activeTab === 'shipments') {
      exportToCsv('report_shipments', data.shipments.map((s) => ({ Ref: s.referenceNumber, Mode: s.shipmentType, Origin: s.originPort, Destination: s.destinationPort, ETA: s.eta || '', Freight: s.freightCost || 0, Status: s.status })));
    } else if (activeTab === 'finance') {
      exportToCsv('report_finance', data.payments.map((p) => ({ Ref: p.referenceNumber, Type: p.recordType, Category: p.category || '', Amount: p.amount, Currency: p.currency, BaseAmount: p.baseAmount ?? p.amount, Status: p.status })));
    } else {
      exportToCsv('report_tasks', data.tasks.map((tk) => ({ Title: tk.title, Assignee: tk.assignedToName || '', Priority: tk.priority, DueDate: tk.dueDate || '', Status: tk.status })));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.reports')}`}
        title={isAr ? 'مركز التقارير والتحليلات التنفيذية' : 'Reports & Executive Analytics Hub'}
        description={
          isAr
            ? 'تحليل أداء المشتريات، إنفاق الموردين، حركة الشحنات والحاويات، توزيع المصاريف، وإنجاز المهام مع التصدير الفوري.'
            : 'Analyze procurement spend, supplier performance, shipping volume, expense breakdown, and operational task execution.'
        }
        actions={
          <>
            <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExportActiveTab}>
              {t('common.exportCsv')}
            </Button>
            <Button size="sm" icon={<Printer className="w-4 h-4" />} onClick={handlePrintExecutive}>
              {isAr ? 'طباعة الملخص التنفيذي' : 'Print Summary'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile label={isAr ? 'إجمالي إنفاق المشتريات' : 'Total Procurement Spend'} value={formatMoney(analytics.totalPoSpend, defaultCurrency)} accent="navy" />
        <MetricTile label={isAr ? 'إجمالي مصاريف الاستيراد' : 'Total Import Expenses'} value={formatMoney(analytics.totalExpenses, defaultCurrency)} accent="amber" />
        <MetricTile label={isAr ? 'الحاويات المشحونة' : 'Containers Tracked'} value={analytics.totalContainers} accent="blue" />
        <MetricTile label={isAr ? 'معدل إنجاز المهام' : 'Task Completion Rate'} value={`${analytics.completedTasksPct}%`} accent="teal" />
      </div>

      {/* Report Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            { id: 'procurement', ar: 'المشتريات وأوامر الشراء', en: 'Procurement' },
            { id: 'suppliers', ar: 'الموردون والتقييم', en: 'Suppliers' },
            { id: 'shipments', ar: 'الشحنات والحاويات', en: 'Shipments' },
            { id: 'finance', ar: 'المصاريف والتدفق المالي', en: 'Expenses & Finance' },
            { id: 'tasks', ar: 'المهام والإنجاز', en: 'Tasks & Team' },
          ] as const
        ).map((tb) => (
          <button
            key={tb.id}
            type="button"
            onClick={() => setActiveTab(tb.id)}
            className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === tb.id
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
            }`}
          >
            {isAr ? tb.ar : tb.en}
          </button>
        ))}
      </div>

      {/* Local vs. International Procurement Breakdown */}
      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isAr ? 'مقارنة المشتريات المحلية مقابل الدولية (الاستيراد)' : 'Local vs. International Procurement Mix'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isAr
                ? 'توزيع أوامر الشراء والموردين وحجم الإنفاق بين السوق المحلي والاستيراد الدولي.'
                : 'Distribution of purchase orders, suppliers, and spend across domestic and international sourcing.'}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            {analytics.localSharePct}% {t('common.local')} · {analytics.intlSharePct}% {t('common.international')}
          </span>
        </div>

        {/* Proportional Split Bar */}
        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          <div
            className="h-full bg-[#0F9D80] transition-all"
            style={{ width: `${analytics.localSharePct}%` }}
          />
          <div
            className="h-full bg-[#2563EB] transition-all"
            style={{ width: `${analytics.intlSharePct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F9D80] dark:text-emerald-400">
                <Store className="w-4 h-4" />
                {t('common.scopeLocal')}
              </span>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300">
                {analytics.localSharePct}%
              </span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {formatMoney(analytics.localPoSpend, defaultCurrency)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-emerald-200/60 dark:border-emerald-900/40">
              <span>{isAr ? 'أوامر شراء محلية:' : 'Local POs:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.localPoCount}</strong></span>
              <span>{isAr ? 'موردون محليون:' : 'Local Suppliers:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.localSuppliersCount}</strong></span>
            </div>
          </div>

          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-blue-50/40 dark:bg-blue-950/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] dark:text-blue-400">
                <Globe2 className="w-4 h-4" />
                {t('common.scopeInternational')}
              </span>
              <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-300">
                {analytics.intlSharePct}%
              </span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white">
              {formatMoney(analytics.intlPoSpend, defaultCurrency)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-blue-200/60 dark:border-blue-900/40">
              <span>{isAr ? 'أوامر استيراد دولية:' : 'Intl POs:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.intlPoCount}</strong></span>
              <span>{isAr ? 'موردون دوليون:' : 'Intl Suppliers:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.intlSuppliersCount}</strong></span>
            </div>
          </div>
        </div>
      </Surface>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Surface>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-600" />
            {isAr ? 'الإنفاق حسب المورد' : 'Procurement Spend by Supplier'}
          </h3>
          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.spendBySupplier}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(val) => formatMoney(Number(val), defaultCurrency)} />
                <Bar dataKey="value" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {isAr ? 'توزيع مصاريف الاستيراد حسب البند' : 'Import Expenses by Category'}
          </h3>
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="h-52 sm:h-60 w-full sm:w-56 shrink-0" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.expensesByCategory.length ? analytics.expensesByCategory : [{ name: 'None', value: 1 }]}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={72}
                    paddingAngle={2}
                  >
                    {(analytics.expensesByCategory.length ? analytics.expensesByCategory : [{ name: 'None', value: 1 }]).map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatMoney(Number(val), defaultCurrency)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="w-full flex-1 space-y-2 text-xs">
              {(analytics.expensesByCategory.length ? analytics.expensesByCategory : [{ name: isAr ? 'لا توجد مصاريف' : 'No Expenses', value: 0 }]).map((item, i) => (
                <div key={item.name} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: COLORS[i % COLORS.length] }}
                    />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0">
                    {formatMoney(item.value, defaultCurrency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
};
