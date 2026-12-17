import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Download,
  Printer,
  BarChart3,
  Store,
  Globe2,
  FileText,
  ShoppingCart,
  Scale,
  Ship,
  ShieldCheck,
  Boxes,
  Warehouse,
  Users,
  Wallet,
  CheckSquare,
  ClipboardCheck,
  FolderArchive,
  Briefcase,
} from 'lucide-react';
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
  buildExecutiveFullReport,
  buildCatalogInventoryReport,
  buildSuppliersReport,
  buildRequisitionsReport,
  buildRfqsReport,
  buildPurchaseOrdersReport,
  buildShipmentsReport,
  buildCustomsReport,
  buildPaymentsFinanceReport,
  buildWarehousesGrnReport,
  buildTasksReport,
  buildApprovalsReport,
  buildDocumentsArchiveReport,
} from '../../services/pdfReportsService';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  resolveScope,
} from '../../components/ui/DesignSystem';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';

const COLORS = ['#172B4D', '#2563EB', '#0F9D80', '#D97706', '#DC2626', '#6366F1'];

function compactTick(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(0)}K`;
  return String(Math.round(value));
}

export const ReportsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data } = useWorkspace();
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const defaultCurrency = activeFactory?.defaultCurrency || 'YER';
  const [activeTab, setActiveTab] = useState<'procurement' | 'suppliers' | 'shipments' | 'finance' | 'tasks'>('procurement');
  const [reportCategory, setReportCategory] = useState<'all' | 'procurement' | 'logistics' | 'finance_ops'>('all');

  const reportCtx = useMemo(
    () => ({ factory: activeFactory, data, isAr }),
    [activeFactory, data, isAr],
  );

  const pdfReportCards = useMemo(
    () => [
      {
        id: 'executive',
        group: 'all' as const,
        icon: Briefcase,
        accent: 'text-[#172B4D] dark:text-blue-300 bg-slate-900/10 dark:bg-blue-500/15',
        titleAr: 'التقرير الإداري التنفيذي الشامل',
        titleEn: 'Executive Full Supply Chain Report',
        descAr: 'ملخص متكامل للإدارة العليا: المشتريات المحلية والدولية، الشحنات، الخامات، والمالية.',
        descEn: 'Board-ready summary of procurement, sea/land shipments, inventory alerts, and spend.',
        countLabel: isAr ? 'جميع الأقسام' : 'All Modules',
        buildReport: () => buildExecutiveFullReport(reportCtx),
      },
      {
        id: 'po',
        group: 'procurement' as const,
        icon: ShoppingCart,
        accent: 'text-[#2563EB] bg-blue-500/10',
        titleAr: 'تقرير أوامر الشراء (محلي ودولي)',
        titleEn: 'Local & International POs Report',
        descAr: 'جدول أوامر الشراء المعتمدة، المدفوع، المتبقي للموردين، ونسبة التوريد المحلي مقابل الدولي.',
        descEn: 'Approved POs, settled vs. remaining balances, and local vs. international split.',
        countLabel: `${data.purchaseOrders.length} ${isAr ? 'أمر شراء' : 'POs'}`,
        buildReport: () => buildPurchaseOrdersReport(reportCtx),
      },
      {
        id: 'pr',
        group: 'procurement' as const,
        icon: FileText,
        accent: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10',
        titleAr: 'تقرير طلبات الشراء الداخلية (PR)',
        titleEn: 'Purchase Requisitions Report',
        descAr: 'حصر طلبات الاحتياج من الأقسام، الأولويات، القيمة التقديرية، وحالة الاعتماد.',
        descEn: 'Departmental requisitions, urgency levels, estimated values, and approval status.',
        countLabel: `${data.requisitions.length} ${isAr ? 'طلب' : 'PRs'}`,
        buildReport: () => buildRequisitionsReport(reportCtx),
      },
      {
        id: 'rfq',
        group: 'procurement' as const,
        icon: Scale,
        accent: 'text-violet-600 dark:text-violet-400 bg-violet-500/10',
        titleAr: 'تقرير عروض الأسعار والمقارنات (RFQ)',
        titleEn: 'RFQs & Vendor Bid Comparison',
        descAr: 'ملخص استدراج العروض، عدد العروض الواردة، وأفضل الأسعار والترسيات.',
        descEn: 'Solicited RFQs, quote counts, best bids, and awarded suppliers.',
        countLabel: `${data.rfqs.length} ${isAr ? 'منافسة' : 'RFQs'}`,
        buildReport: () => buildRfqsReport(reportCtx),
      },
      {
        id: 'suppliers',
        group: 'procurement' as const,
        icon: Users,
        accent: 'text-teal-600 dark:text-teal-400 bg-teal-500/10',
        titleAr: 'تقرير سجل وتقييم الموردين',
        titleEn: 'Suppliers Directory & Ratings',
        descAr: 'قائمة الموردين المحليين والدوليين، مدة التوريد، تقييم الأداء، وحجم التعامل.',
        descEn: 'Local & international vendors, lead times, quality scores, and total PO volume.',
        countLabel: `${data.suppliers.length} ${isAr ? 'مورد' : 'Suppliers'}`,
        buildReport: () => buildSuppliersReport(reportCtx),
      },
      {
        id: 'shipments',
        group: 'logistics' as const,
        icon: Ship,
        accent: 'text-sky-600 dark:text-sky-400 bg-sky-500/10',
        titleAr: 'تقرير الشحنات البرية والبحرية',
        titleEn: 'Sea & Overland Shipments Report',
        descAr: 'مسارات الموانئ والمنافذ، أرقام الحاويات والبرادات، مواعيد ETA، وتكاليف الشحن.',
        descEn: 'Maritime and land routes, containers/reefers, ETAs, and freight charges.',
        countLabel: `${data.shipments.length} ${isAr ? 'شحنة' : 'Shipments'}`,
        buildReport: () => buildShipmentsReport(reportCtx),
      },
      {
        id: 'customs',
        group: 'logistics' as const,
        icon: ShieldCheck,
        accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/10',
        titleAr: 'تقرير التخليص الجمركي والرسوم',
        titleEn: 'Customs Clearance & Duties Report',
        descAr: 'البيانات الجمركية، الرسوم، الضرائب، الموانئ والمناولة، واكتمال الوثائق.',
        descEn: 'Declarations, duties, VAT, port/handling fees, and document checklists.',
        countLabel: `${data.customs.length} ${isAr ? 'ملف جمركي' : 'Files'}`,
        buildReport: () => buildCustomsReport(reportCtx),
      },
      {
        id: 'inventory',
        group: 'logistics' as const,
        icon: Boxes,
        accent: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
        titleAr: 'تقرير جرد المواد الخام والمخزون',
        titleEn: 'Raw Materials & Packaging Inventory',
        descAr: 'أرصدة الذرة والنكهات ورولات البلاستيك والكراتين، تنبيهات النقص، والتقييم المالي.',
        descEn: 'Current stock vs. minimum thresholds, reorder alerts, and inventory valuation.',
        countLabel: `${data.items.length} ${isAr ? 'صنف' : 'SKUs'}`,
        buildReport: () => buildCatalogInventoryReport(reportCtx),
      },
      {
        id: 'warehouses',
        group: 'logistics' as const,
        icon: Warehouse,
        accent: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/10',
        titleAr: 'تقرير المستودعات وسندات الاستلام (GRN)',
        titleEn: 'Warehouses & GRN Inspection Report',
        descAr: 'دليل المستودعات وسجل سندات الاستلام المباشر والدولي وحالة مطابقة الكميات.',
        descEn: 'Warehouse registry and completed/pending Goods Receipt Notes.',
        countLabel: `${data.receipts.length} ${isAr ? 'سند استلام' : 'GRNs'}`,
        buildReport: () => buildWarehousesGrnReport(reportCtx),
      },
      {
        id: 'finance',
        group: 'finance_ops' as const,
        icon: Wallet,
        accent: 'text-[#0F9D80] bg-emerald-500/10',
        titleAr: 'تقرير المدفوعات ومصاريف التوريد',
        titleEn: 'Payments & Logistics Expenses Ledger',
        descAr: 'كشف مفصل بسندات دفع الموردين ومصاريف الشحن البري والبحري والتخليص بالريال اليمني.',
        descEn: 'Supplier payment vouchers and categorized logistics expenses.',
        countLabel: `${data.payments.length} ${isAr ? 'قيد مالي' : 'Entries'}`,
        buildReport: () => buildPaymentsFinanceReport(reportCtx),
      },
      {
        id: 'tasks',
        group: 'finance_ops' as const,
        icon: CheckSquare,
        accent: 'text-blue-600 dark:text-blue-400 bg-blue-500/10',
        titleAr: 'تقرير المهام التشغيلية والإنجاز',
        titleEn: 'Operational Tasks & Team Execution',
        descAr: 'متابعة المهام المفتوحة والعاجلة والمنجزة حسب القسم والمسؤول وتاريخ الاستحقاق.',
        descEn: 'Team tasks, priorities, due dates, linked references, and completion rate.',
        countLabel: `${data.tasks.length} ${isAr ? 'مهمة' : 'Tasks'}`,
        buildReport: () => buildTasksReport(reportCtx),
      },
      {
        id: 'approvals',
        group: 'finance_ops' as const,
        icon: ClipboardCheck,
        accent: 'text-rose-600 dark:text-rose-400 bg-rose-500/10',
        titleAr: 'تقرير الاعتمادات والموافقات الإدارية',
        titleEn: 'Approvals & Governance Log',
        descAr: 'سجل معاملات الاعتماد المعلقة والمعتمدة والمرفوضة وقيمها المالية.',
        descEn: 'Pending, approved, and rejected governance decisions.',
        countLabel: `${data.approvals.length} ${isAr ? 'اعتماد' : 'Approvals'}`,
        buildReport: () => buildApprovalsReport(reportCtx),
      },
      {
        id: 'documents',
        group: 'finance_ops' as const,
        icon: FolderArchive,
        accent: 'text-slate-600 dark:text-slate-300 bg-slate-500/10',
        titleAr: 'تقرير فهرس أرشيف المستندات',
        titleEn: 'Commercial Documents Archive Index',
        descAr: 'حصر البوالص، الشهادات الصحية، الفواتير، ووثائق الاستيراد المؤرشفة.',
        descEn: 'Complete index of archived shipping, customs, and invoice documents.',
        countLabel: `${data.documents.length} ${isAr ? 'وثيقة' : 'Files'}`,
        buildReport: () => buildDocumentsArchiveReport(reportCtx),
      },
    ],
    [data, isAr, reportCtx],
  );

  const visibleReportCards = useMemo(() => {
    if (reportCategory === 'all') return pdfReportCards;
    return pdfReportCards.filter((c) => c.group === reportCategory || c.id === 'executive');
  }, [pdfReportCards, reportCategory]);

  const analytics = useMemo(() => {
    const activePos = data.purchaseOrders.filter((p) => p.status !== 'cancelled');
    const totalPoSpend = activePos.reduce((s, p) => s + (p.grandTotal || 0), 0);
    const localPos = activePos.filter((p) => resolveScope(p.purchaseScope) === 'local');
    const intlPos = activePos.filter((p) => resolveScope(p.purchaseScope) !== 'local');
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
      const short = po.supplierName.replace(/^شركة\s+|^مصنع\s+/g, '').split(' ').slice(0, 2).join(' ');
      supplierSpendMap.set(short, (supplierSpendMap.get(short) || 0) + po.grandTotal);
    });
    const spendBySupplier = Array.from(supplierSpendMap.entries())
      .map(([name, value]) => ({ name: name.slice(0, 18), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);

    const catLabelsAr: Record<string, string> = {
      freight: 'الشحن البحري',
      inland_transport: 'النقل البري',
      customs: 'الجمارك',
      insurance: 'التأمين',
      port_fees: 'رسوم الموانئ',
      other: 'مصاريف أخرى',
    };
    const expenseCatMap = new Map<string, number>();
    data.payments
      .filter((p) => p.recordType === 'expense' && p.status !== 'cancelled')
      .forEach((e) => {
        const k = e.category || 'other';
        const label = isAr ? catLabelsAr[k] || k : k;
        expenseCatMap.set(label, (expenseCatMap.get(label) || 0) + (e.baseAmount ?? e.amount));
      });
    const expensesByCategory = Array.from(expenseCatMap.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    const totalExpenses = data.payments
      .filter((p) => p.recordType === 'expense' && p.status !== 'cancelled')
      .reduce((s, e) => s + (e.baseAmount ?? e.amount), 0);

    const totalContainers = data.shipments.reduce((s, sh) => s + (sh.containers?.length || 1), 0);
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
    };
  }, [data, isAr]);

  const handleExportActiveTabCsv = () => {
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
        title={isAr ? 'مركز التقارير الرسمية وتصدير PDF' : 'Executive Reports & PDF Export Hub'}
        description={
          isAr
            ? 'إصدار تقارير PDF (A4) حديثة ومنظمة بهوية مصنع رنجو لكل قسم على حدة مع تحليلات المشتريات والشحن والمهام.'
            : 'Generate branded A4 PDF reports for every department with live KPIs, procurement analytics, logistics, and tasks.'
        }
        actions={
          <>
            <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExportActiveTabCsv}>
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              variant="primary"
              label={isAr ? 'تصدير PDF' : 'Export PDF'}
              buildReport={() => buildExecutiveFullReport(reportCtx)}
            />
            <Button
              variant="outline"
              size="sm"
              icon={<Printer className="w-4 h-4" />}
              onClick={() => setPrintDocument(buildExecutiveFullReport(reportCtx))}
            >
              {isAr ? 'طباعة' : 'Print'}
            </Button>
          </>
        }
      />

      {/* Executive KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile label={isAr ? 'إجمالي إنفاق المشتريات' : 'Total Procurement Spend'} value={formatMoney(analytics.totalPoSpend, defaultCurrency)} accent="navy" />
        <MetricTile label={isAr ? 'إجمالي مصاريف التوريد' : 'Total Logistics Expenses'} value={formatMoney(analytics.totalExpenses, defaultCurrency)} accent="amber" />
        <MetricTile label={isAr ? 'الحاويات والبرادات' : 'Tracked Units'} value={analytics.totalContainers} accent="blue" />
        <MetricTile label={isAr ? 'نسبة إنجاز المهام' : 'Task Completion Rate'} value={`${analytics.completedTasksPct}%`} accent="teal" />
      </div>

      {/* Dedicated Per-Department PDF Export Library */}
      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
          <div>
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-white tracking-tight">
              {isAr ? 'مكتبة تقارير PDF الجاهزة لكل قسم (A4)' : 'Departmental A4 PDF Report Library'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isAr
                ? 'اختر أي قسم لإصدار تقرير PDF رسمي منسق يتضمن المؤشرات والجداول والتوقيعات فوراً.'
                : 'Select any module to preview and export a formatted A4 PDF report with KPIs, tables, and signature blocks.'}
            </p>
          </div>

          {/* Category Filter */}
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-0.5 text-xs overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                { id: 'all', ar: 'الكل (13)', en: 'All (13)' },
                { id: 'procurement', ar: 'المشتريات والموردين', en: 'Procurement' },
                { id: 'logistics', ar: 'الشحن والمخزون', en: 'Logistics & Stock' },
                { id: 'finance_ops', ar: 'المالية والمهام', en: 'Finance & Tasks' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setReportCategory(cat.id)}
                className={`px-2.5 py-1.5 rounded-md font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  reportCategory === cat.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                {isAr ? cat.ar : cat.en}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {visibleReportCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.id}
                className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/35 hover:bg-white dark:hover:bg-slate-800/60 hover:border-blue-300 dark:hover:border-blue-700 p-4 transition-all flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${card.accent}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {card.countLabel}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-[13.5px] font-bold text-slate-900 dark:text-white leading-snug">
                      {isAr ? card.titleAr : card.titleEn}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      {isAr ? card.descAr : card.descEn}
                    </p>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-mono text-slate-400">PDF · A4</span>
                  <div className="flex items-center gap-1.5">
                    <ExportPdfButton
                      variant={card.id === 'executive' ? 'primary' : 'outline'}
                      buildReport={card.buildReport}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Printer className="w-3.5 h-3.5" />}
                      onClick={() => setPrintDocument(card.buildReport())}
                    >
                      {isAr ? 'طباعة' : 'Print'}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* CSV Quick Export Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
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
              className={`px-3.5 min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === tb.id
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {isAr ? tb.ar : tb.en}
            </button>
          ))}
        </div>
        <Button variant="outline" size="sm" icon={<Download className="w-3.5 h-3.5" />} onClick={handleExportActiveTabCsv}>
          {isAr ? 'تصدير بيانات التبويب CSV' : 'Export Tab CSV'}
        </Button>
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
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {analytics.localSharePct}% {t('common.local')} · {analytics.intlSharePct}% {t('common.international')}
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
          <div className="h-full bg-[#0F9D80] transition-all" style={{ width: `${analytics.localSharePct}%` }} />
          <div className="h-full bg-[#2563EB] transition-all" style={{ width: `${analytics.intlSharePct}%` }} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/15 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F9D80] dark:text-emerald-400">
                <Store className="w-4 h-4" />
                {t('common.scopeLocal')}
              </span>
              <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {analytics.localSharePct}%
              </span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white tabular-nums">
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
              <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-300 tabular-nums">
                {analytics.intlSharePct}%
              </span>
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 dark:text-white tabular-nums">
              {formatMoney(analytics.intlPoSpend, defaultCurrency)}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 pt-1 border-t border-blue-200/60 dark:border-blue-900/40">
              <span>{isAr ? 'أوامر استيراد دولية:' : 'Intl POs:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.intlPoCount}</strong></span>
              <span>{isAr ? 'موردون دوليون:' : 'Intl Suppliers:'} <strong className="font-mono text-slate-900 dark:text-white">{analytics.intlSuppliersCount}</strong></span>
            </div>
          </div>
        </div>
      </Surface>

      {/* Analytical Charts */}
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
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={compactTick} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={46} />
                <Tooltip formatter={(val) => formatMoney(Number(val), defaultCurrency)} />
                <Bar dataKey="value" fill="#2563EB" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
            {isAr ? 'توزيع مصاريف الشحن والتخليص حسب البند' : 'Logistics Expenses by Category'}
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
                    <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: COLORS[i % COLORS.length] }} />
                    <span className="truncate">{item.name}</span>
                  </span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white shrink-0 tabular-nums">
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
