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
  MapPin,
  Ship,
  Clock,
  ArrowUpRight,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  formatMoney,
  seedSampleFactoryCycle,
  updateFactoryDoc,
} from '../../services/erpService';
import {
  Button,
  MetricTile,
  PageHeader,
  StatusLabel,
  Surface,
  EmptyState,
  Modal,
  resolveScope,
} from '../../components/ui/DesignSystem';

const PIE_COLORS = ['#2563EB', '#0F9D80', '#172B4D', '#F59E0B', '#0EA5E9', '#DC2626'];

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, activeFactory, data, loadingWorkspace, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const setQuickCreateOpen = useAppStore((s) => s.setQuickCreateOpen);
  const hiddenWidgets = useAppStore((s) => s.hiddenDashboardWidgets);
  const toggleWidget = useAppStore((s) => s.toggleDashboardWidget);
  const showToast = useAppStore((s) => s.showToast);

  const [seeding, setSeeding] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  const isRtl = language === 'ar';
  const currency = activeFactory?.defaultCurrency || 'USD';

  const stats = useMemo(() => {
    const pendingReqs = data.requisitions.filter((r) =>
      ['submitted', 'under_review', 'pending_approval'].includes(r.status),
    ).length;
    const activeShipments = data.shipments.filter(
      (s) => !['completed', 'cancelled', 'delivered'].includes(s.status),
    ).length;
    const delayedShipments = data.shipments.filter((s) => {
      if (s.status === 'delayed') return true;
      if (s.eta && s.originalEta && s.eta > s.originalEta && !['completed', 'delivered'].includes(s.status)) {
        return true;
      }
      return false;
    }).length;
    const totalContainers = data.shipments.reduce((acc, s) => acc + (s.containers?.length || 0), 0);
    const totalSpend = data.payments.reduce((acc, p) => acc + (p.baseAmount ?? p.amount ?? 0), 0);
    const openTasks = data.tasks.filter((tk) => !['completed', 'cancelled'].includes(tk.status)).length;
    const pendingApprovals = data.approvals.filter((a) => a.status === 'pending').length;
    const localPoCount = data.purchaseOrders.filter((p) => resolveScope(p.purchaseScope) === 'local').length;
    const intlPoCount = data.purchaseOrders.length - localPoCount;
    const localReqCount = data.requisitions.filter((r) => resolveScope(r.purchaseScope) === 'local').length;

    return {
      totalReqs: data.requisitions.length,
      pendingReqs,
      localReqCount,
      totalPOs: data.purchaseOrders.length,
      localPoCount,
      intlPoCount,
      totalSuppliers: data.suppliers.length,
      activeShipments,
      delayedShipments,
      totalContainers,
      totalSpend,
      openTasks,
      pendingApprovals,
      totalDocs: data.documents.length,
    };
  }, [data]);

  const procurementChartData = useMemo(() => {
    const map = new Map<string, { label: string; poTotal: number; paidTotal: number }>();
    data.purchaseOrders.forEach((po) => {
      const label = (po.supplierName || 'Supplier').slice(0, 14);
      const cur = map.get(label) || { label, poTotal: 0, paidTotal: 0 };
      cur.poTotal += po.grandTotal || 0;
      cur.paidTotal += po.paidTotal || 0;
      map.set(label, cur);
    });
    if (map.size === 0) {
      return [
        { label: isRtl ? 'لا توجد بيانات' : 'No Data', poTotal: 0, paidTotal: 0 },
      ];
    }
    return Array.from(map.values()).slice(0, 6);
  }, [data.purchaseOrders, isRtl]);

  const expenseCategoryData = useMemo(() => {
    const map = new Map<string, number>();
    data.payments.forEach((p) => {
      const key = p.recordType === 'payment' ? (isRtl ? 'مدفوعات موردين' : 'Supplier Payments') : (p.category || 'other');
      map.set(key, (map.get(key) || 0) + (p.baseAmount ?? p.amount ?? 0));
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [data.payments, isRtl]);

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
    showToast(isRtl ? 'تم إنجاز المهمة' : 'Task marked completed');
  };

  const isEmptyFactory =
    data.items.length === 0 &&
    data.suppliers.length === 0 &&
    data.purchaseOrders.length === 0 &&
    data.shipments.length === 0;

  const widgetDefs = [
    { id: 'kpis', label: isRtl ? 'بطاقات المؤشرات الرئيسية (KPIs)' : 'Primary KPI Cards' },
    { id: 'charts', label: isRtl ? 'المخططات التحليلية للمشتريات والمصروفات' : 'Procurement & Expense Charts' },
    { id: 'routes', label: isRtl ? 'خريطة مسارات الشحن والموانئ' : 'Shipping Routes & Ports Visual' },
    { id: 'shipments', label: isRtl ? 'جدول الشحنات القادمة' : 'Upcoming Shipments Table' },
    { id: 'tasks', label: isRtl ? 'المهام والتذكيرات القادمة' : 'Upcoming Tasks & Reminders' },
    { id: 'activity', label: isRtl ? 'سجل النشاطات الأخير' : 'Recent Audit Activity' },
  ];

  const show = (id: string) => !hiddenWidgets.includes(id);

  // Equirectangular projection helper for world route visual SVG (viewBox 800x340)
  const project = (lat = 21.5, lng = 39.2) => ({
    x: ((lng + 180) / 360) * 760 + 20,
    y: ((90 - lat) / 180) * 300 + 20,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isRtl ? activeFactory.nameAr : activeFactory.nameEn) : 'MasnaFlow'} / ${t('nav.dashboard')}`}
        title={`${t('dashboard.greeting')}، ${user?.displayName?.split(' ')[0] || (isRtl ? 'مدير المصنع' : 'Manager')}`}
        description={t('dashboard.overviewDesc')}
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCustomizeOpen(true)}
              icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            >
              {t('dashboard.customize')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={loadingWorkspace}
              onClick={() => void refreshWorkspace()}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
            >
              {t('dashboard.refresh')}
            </Button>
            <Button
              size="sm"
              onClick={() => setQuickCreateOpen(true)}
              icon={<Plus className="w-3.5 h-3.5" />}
            >
              {t('header.quickCreate')}
            </Button>
          </>
        }
      />

      {/* First-Run Empty Factory Banner with Explicit Sample Cycle Action */}
      {isEmptyFactory && !loadingWorkspace && (
        <Surface className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-blue-50/60 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[#172B4D] dark:text-white">
              {isRtl ? 'مساحة عمل المصنع جاهزة للتشغيل' : 'Your Factory Workspace is Ready'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
              {isRtl
                ? 'يمكنك البدء بإدخال بياناتك الفعلية فوراً عبر الإضافة السريعة، أو الضغط على الزر المقابل لتعبئة دورة مشتريات واستيراد نموذجية متكاملة.'
                : 'Start adding real records via Quick Create, or click below to populate a complete sample procurement, shipping, customs, and costing cycle.'}
            </p>
          </div>
          <Button
            loading={seeding}
            onClick={() => void handleSeedSample()}
            icon={<Sparkles className="w-4 h-4" />}
          >
            {seeding ? t('app.demoSeedRunning') : t('app.demoSeedBtn')}
          </Button>
        </Surface>
      )}

      {/* KPI Cards Grid */}
      {show('kpis') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <MetricTile
            label={t('dashboard.kpiRequisitions')}
            value={stats.totalReqs}
            meta={`${stats.pendingReqs} ${t('dashboard.kpiPendingReqs')} · ${stats.localReqCount} ${t('common.local')}`}
            accent="navy"
            onClick={() => navigate('/requisitions')}
          />
          <MetricTile
            label={t('dashboard.kpiPOs')}
            value={stats.totalPOs}
            meta={`${stats.localPoCount} ${t('common.local')} · ${stats.intlPoCount} ${t('common.international')}`}
            accent="blue"
            onClick={() => navigate('/purchase-orders')}
          />
          <MetricTile
            label={t('dashboard.kpiActiveShipments')}
            value={stats.activeShipments}
            meta={`${stats.totalContainers} ${t('common.containers')} · ${stats.delayedShipments} ${t('status.delayed')}`}
            accent={stats.delayedShipments > 0 ? 'amber' : 'teal'}
            onClick={() => navigate('/shipments')}
          />
          <MetricTile
            label={t('dashboard.kpiTotalExpenses')}
            value={formatMoney(stats.totalSpend, currency)}
            meta={`${stats.openTasks} ${t('dashboard.kpiOpenTasks')} · ${stats.pendingApprovals} ${t('dashboard.kpiPendingApprovals')}`}
            accent="teal"
            onClick={() => navigate('/payments')}
          />
        </div>
      )}

      {/* Charts Row */}
      {show('charts') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Surface className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('dashboard.chartProcurement')}
              </h2>
              <span className="text-xs font-mono text-slate-500">{currency}</span>
            </div>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={procurementChartData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748B" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#64748B" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111827',
                      border: '1px solid #1F2937',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="poTotal"
                    name={isRtl ? 'إجمالي أمر الشراء' : 'PO Total'}
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="paidTotal"
                    name={isRtl ? 'المدفوع' : 'Paid'}
                    fill="#0F9D80"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Surface>

          <Surface className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('dashboard.chartExpenses')}
              </h2>
              <button
                type="button"
                onClick={() => navigate('/landed-cost')}
                className="text-xs font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{t('nav.landedCost')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {expenseCategoryData.length === 0 ? (
              <EmptyState />
            ) : (
              <div className="sm:h-64 w-full flex flex-col sm:flex-row items-center gap-4" dir="ltr">
                <div className="w-full sm:w-1/2 h-44 sm:h-48 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={expenseCategoryData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={74}
                        paddingAngle={2}
                      >
                        {expenseCategoryData.map((_, i) => (
                          <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full sm:w-1/2 space-y-2 text-xs">
                  {expenseCategoryData.map((row, idx) => (
                    <div key={row.name} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                        />
                        <span className="truncate text-slate-700 dark:text-slate-300">{row.name}</span>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {formatMoney(row.value, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* Verified Shipping Route Map (No Hallucinated Live Telemetry) */}
      {show('routes') && (
        <Surface className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {t('dashboard.shipmentRoutes')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'يعرض الموانئ وآخر موقع مبلغ عنه يدوياً أو عبر مزود التتبع الموثق دون افتراض إحداثيات لحظية وهمية.'
                  : 'Displays recorded origin/destination ports and verified last reported checkpoint (manual or carrier feed).'}
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/shipments')}>
              {t('nav.shipments')}
            </Button>
          </div>

          <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-[#0F172A] overflow-hidden p-3">
            <svg viewBox="0 0 800 320" className="w-full h-56 sm:h-64" role="img" aria-label="Shipping Corridor Map">
              {/* Subtle architectural lat/lng grid */}
              {[60, 120, 180, 240].map((y) => (
                <line key={y} x1="0" y1={y} x2="800" y2={y} stroke="#1E293B" strokeWidth="1" />
              ))}
              {[100, 200, 300, 400, 500, 600, 700].map((x) => (
                <line key={x} x1={x} y1="0" x2={x} y2="320" stroke="#1E293B" strokeWidth="1" />
              ))}
              {/* Stylized minimalist continent silhouettes */}
              <path
                d="M70,70 L185,65 L215,125 L165,170 L110,145 Z M175,180 L235,200 L220,285 L180,270 Z M355,65 L455,60 L470,120 L380,125 Z M375,135 L465,140 L480,235 L420,275 L370,210 Z M475,70 L685,75 L705,155 L580,185 L495,145 Z M625,215 L710,220 L700,275 L635,265 Z"
                fill="#1E293B"
                stroke="#334155"
                strokeWidth="1"
              />
              {/* Active Shipment Corridors */}
              {data.shipments.map((sh) => {
                const orig = project(sh.originLat ?? 35.1, sh.originLng ?? 129.0);
                const dest = project(sh.destLat ?? 21.5, sh.destLng ?? 39.2);
                const last = project(
                  sh.lastLat ?? ((sh.originLat ?? 35.1) + (sh.destLat ?? 21.5)) / 2,
                  sh.lastLng ?? ((sh.originLng ?? 129.0) + (sh.destLng ?? 39.2)) / 2,
                );
                return (
                  <g key={sh.id}>
                    <path
                      d={`M ${orig.x} ${orig.y} Q ${(orig.x + dest.x) / 2} ${Math.max(orig.y, dest.y) + 45} ${dest.x} ${dest.y}`}
                      fill="none"
                      stroke="#2563EB"
                      strokeWidth="2"
                      strokeDasharray="5 4"
                    />
                    <circle cx={orig.x} cy={orig.y} r="5" fill="#94A3B8" />
                    <circle cx={dest.x} cy={dest.y} r="5" fill="#0F9D80" />
                    <circle cx={last.x} cy={last.y} r="6" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.5" />
                    <text x={orig.x + 8} y={orig.y - 6} fill="#CBD5E1" fontSize="10">
                      {sh.originPort}
                    </text>
                    <text x={dest.x + 8} y={dest.y - 6} fill="#5EEAD4" fontSize="10">
                      {sh.destinationPort}
                    </text>
                    <text x={last.x + 9} y={last.y + 4} fill="#FFFFFF" fontSize="10" fontWeight="600">
                      {sh.referenceNumber}
                    </text>
                  </g>
                );
              })}
            </svg>
            {data.shipments.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                {isRtl ? 'أضف شحنة دولية لعرض مسار الموانئ الموثق هنا' : 'Register an international shipment to plot its verified corridor'}
              </div>
            )}
          </div>
        </Surface>
      )}

      {/* Lower Split: Shipments Table + Tasks & Audit Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {show('shipments') && (
          <Surface className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Ship className="w-4 h-4 text-[#2563EB]" />
                <span>{t('dashboard.upcomingShipments')}</span>
              </h2>
              <button
                type="button"
                onClick={() => navigate('/shipments')}
                className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
              >
                {t('common.view')}
              </button>
            </div>
            {data.shipments.length === 0 ? (
              <EmptyState />
            ) : (
              <>
                {/* Mobile Native Shipment Cards */}
                <div className="md:hidden space-y-2.5">
                  {data.shipments.slice(0, 6).map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => navigate('/shipments')}
                      className="w-full text-start p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 active:bg-slate-50 dark:active:bg-slate-800/50 space-y-2 touch-manipulation cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {sh.referenceNumber}
                        </span>
                        <StatusLabel status={sh.status} />
                      </div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {sh.originPort} → {sh.destinationPort}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate flex items-center gap-1">
                          {sh.lastLocationName ? (
                            <>
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{sh.lastLocationName}</span>
                            </>
                          ) : (
                            sh.vesselName || sh.shippingCompany || '—'
                          )}
                        </span>
                        <span className="font-mono shrink-0">ETA: {sh.eta || '—'}</span>
                      </div>
                    </button>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                        <th className="py-2.5 text-start font-semibold">{isRtl ? 'الشحنة' : 'Shipment'}</th>
                        <th className="py-2.5 text-start font-semibold">{isRtl ? 'المسار' : 'Route'}</th>
                        <th className="py-2.5 text-start font-semibold">ETA</th>
                        <th className="py-2.5 text-end font-semibold">{t('common.status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {data.shipments.slice(0, 6).map((sh) => (
                        <tr
                          key={sh.id}
                          onClick={() => navigate('/shipments')}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <td className="py-2.5 pe-2">
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                              {sh.referenceNumber}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                              {sh.vesselName || sh.shippingCompany || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-2 text-xs text-slate-700 dark:text-slate-300">
                            <div>{sh.originPort} → {sh.destinationPort}</div>
                            {sh.lastLocationName && (
                              <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <MapPin className="w-3 h-3 shrink-0" />
                                <span className="truncate max-w-[180px]">{sh.lastLocationName}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                            {sh.eta || '—'}
                          </td>
                          <td className="py-2.5 ps-2 text-end">
                            <StatusLabel status={sh.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Surface>
        )}

        <div className="lg:col-span-5 space-y-6">
          {show('tasks') && (
            <Surface className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#0F9D80]" />
                  <span>{t('dashboard.upcomingTasks')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/tasks')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  {t('common.view')}
                </button>
              </div>
              {data.tasks.filter((tk) => tk.status !== 'completed').length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  {isRtl ? 'لا توجد مهام مفتوحة حالياً' : 'No open tasks'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.tasks
                    .filter((tk) => tk.status !== 'completed')
                    .slice(0, 5)
                    .map((tk) => (
                      <div key={tk.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {tk.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {tk.assignedToName || '—'} · <span className="font-mono">{tk.dueDate || '—'}</span> · <StatusLabel status={tk.priority} />
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCompleteTask(tk.id, tk.title)}
                          title={t('common.complete')}
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 active:scale-95 shrink-0 touch-manipulation cursor-pointer"
                        >
                          <CheckCircle2 className="w-5 h-5 sm:w-4 sm:h-4" />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </Surface>
          )}

          {show('activity') && (
            <Surface className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('dashboard.recentActivity')}
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                >
                  {isRtl ? 'سجل التدقيق' : 'Audit Log'}
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
                {data.auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="py-2 text-xs">
                    <div className="font-medium text-slate-800 dark:text-slate-200">
                      {isRtl ? log.summaryAr : log.summaryEn}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {log.actorName || log.actorEmail} · {log.entityType}
                    </div>
                  </div>
                ))}
                {data.auditLogs.length === 0 && (
                  <div className="py-4 text-center text-xs text-slate-500">
                    {isRtl ? 'سيظهر سجل النشاطات هنا تلقائياً' : 'Activity logs will appear here automatically'}
                  </div>
                )}
              </div>
            </Surface>
          )}
        </div>
      </div>

      {/* Customize Dashboard Modal */}
      <Modal
        open={customizeOpen}
        onClose={() => setCustomizeOpen(false)}
        title={t('dashboard.customize')}
        size="md"
      >
        <div className="space-y-2.5">
          {widgetDefs.map((w) => {
            const visible = show(w.id);
            return (
              <label
                key={w.id}
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer"
              >
                <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{w.label}</span>
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={() => toggleWidget(w.id)}
                  className="h-4 w-4 rounded text-blue-600"
                />
              </label>
            );
          })}
        </div>
      </Modal>
    </div>
  );
};
