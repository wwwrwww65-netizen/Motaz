import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Printer, CheckCircle2, XCircle, ArrowRightLeft, Trash2, ShoppingCart } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, formatMoney, updateFactoryDoc } from '../../services/erpService';
import { buildRequisitionsReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { LineItem, ProcurementScope, PurchaseRequisition } from '../../types/erp';
import {
  Button,
  EmptyState,
  Field,
  inputClass,
  Modal,
  PageHeader,
  resolveScope,
  ScopeFilterStrip,
  ScopeLabel,
  ScopeToggle,
  StatusLabel,
  Surface,
} from '../../components/ui/DesignSystem';

export const RequisitionsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, activeFactory, data, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);
  const showToast = useAppStore((s) => s.showToast);
  const isRtl = language === 'ar';

  const [scopeFilter, setScopeFilter] = useState<'all' | ProcurementScope>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const scopeParam = searchParams.get('scope');
    if (scopeParam === 'local' || scopeParam === 'international') {
      setForm((prev) => ({
        ...prev,
        purchaseScope: scopeParam,
        neededDate: new Date(Date.now() + (scopeParam === 'local' ? 3 : 14) * 86400000).toISOString().slice(0, 10),
      }));
    }
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [rejectTarget, setRejectTarget] = useState<PurchaseRequisition | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    purchaseScope: 'local' as ProcurementScope,
    department: 'الإنتاج والتشغيل / Production',
    requesterName: user?.displayName || 'Procurement Officer',
    purpose: '',
    neededDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    priority: 'medium' as 'low' | 'medium' | 'high' | 'urgent',
    warehouse: data.warehouses[0]?.code || 'WH-MAIN-01',
    notes: '',
  });

  const [lines, setLines] = useState<LineItem[]>([
    { name: '', quantity: 1, unit: 'Piece', unitPrice: 0, total: 0 },
  ]);

  const updateLine = (idx: number, patch: Partial<LineItem>) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = { ...row, ...patch };
        next.total = Math.round(next.quantity * next.unitPrice * 100) / 100;
        return next;
      }),
    );
  };

  const estimatedTotal = lines.reduce((acc, l) => acc + l.total, 0);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory) return;
    const validLines = lines.filter((l) => l.name.trim() && l.quantity > 0);
    if (validLines.length === 0) {
      showToast(isRtl ? 'أضف صنفاً واحداً على الأقل' : 'Add at least one line item', 'error');
      return;
    }
    setSaving(true);
    try {
      const prefix = activeFactory.settings?.prPrefix || 'PR-';
      const refNum = `${prefix}${new Date().getFullYear()}-${String(data.requisitions.length + 1).padStart(4, '0')}`;
      const prCurrency =
        form.purchaseScope === 'local'
          ? (activeFactory.defaultCurrency === 'USD' ? 'SAR' : activeFactory.defaultCurrency)
          : activeFactory.defaultCurrency;
      const reqId = await createFactoryDoc(activeFactory.id, 'requisitions', {
        referenceNumber: refNum,
        purchaseScope: form.purchaseScope,
        department: form.department,
        requesterName: form.requesterName,
        purpose: form.purpose,
        neededDate: form.neededDate,
        priority: form.priority,
        warehouse: form.warehouse,
        status: 'pending_approval',
        currency: prCurrency,
        estimatedTotal,
        items: validLines,
        notes: form.notes,
      });

      // Automatically register approval step for high-value requisitions
      await createFactoryDoc(activeFactory.id, 'approvals', {
        entityType: 'purchase_requisition',
        entityId: reqId,
        entityRef: refNum,
        title: `${isRtl ? 'اعتماد طلب شراء' : 'Approve Requisition'} ${refNum}`,
        amount: estimatedTotal,
        currency: activeFactory.defaultCurrency,
        currentStep: 1,
        totalSteps: 2,
        status: 'pending',
        requestedByName: form.requesterName,
        steps: [
          { stepNumber: 1, roleTitle: 'مدير القسم / Dept Manager', status: 'pending' },
          { stepNumber: 2, roleTitle: 'مدير المشتريات / Procurement Manager', status: 'pending' },
        ],
      });

      setCreateOpen(false);
      setSearchParams({});
      setLines([{ name: '', quantity: 1, unit: 'Piece', unitPrice: 0, total: 0 }]);
      await refreshWorkspace();
      showToast(isRtl ? `تم إنشاء طلب الشراء ${refNum}` : `Requisition ${refNum} created`);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (req: PurchaseRequisition) => {
    if (!activeFactory) return;
    await updateFactoryDoc(
      activeFactory.id,
      'requisitions',
      req.id,
      { status: 'approved' },
      { ar: `اعتماد طلب الشراء ${req.referenceNumber}`, en: `Approved requisition ${req.referenceNumber}`, ref: req.referenceNumber },
    );
    await refreshWorkspace();
    showToast(isRtl ? 'تم اعتماد طلب الشراء' : 'Requisition approved');
  };

  const handleRejectConfirm = async () => {
    if (!activeFactory || !rejectTarget || !rejectReason.trim()) return;
    await updateFactoryDoc(
      activeFactory.id,
      'requisitions',
      rejectTarget.id,
      { status: 'rejected', rejectionReason: rejectReason.trim() },
      { ar: `رفض طلب الشراء ${rejectTarget.referenceNumber}: ${rejectReason}`, en: `Rejected ${rejectTarget.referenceNumber}: ${rejectReason}`, ref: rejectTarget.referenceNumber },
    );
    setRejectTarget(null);
    setRejectReason('');
    await refreshWorkspace();
    showToast(isRtl ? 'تم تسجيل رفض الطلب مع السبب' : 'Requisition rejected with reason', 'info');
  };

  const handleConvertToRfq = async (req: PurchaseRequisition) => {
    if (!activeFactory) return;
    const scope = resolveScope(req.purchaseScope);
    const prefix = activeFactory.settings?.rfqPrefix || 'RFQ-';
    const refNum = `${prefix}${new Date().getFullYear()}-${String(data.rfqs.length + 1).padStart(4, '0')}`;
    await createFactoryDoc(activeFactory.id, 'rfqs', {
      referenceNumber: refNum,
      purchaseScope: scope,
      requisitionId: req.id,
      title: `${req.purpose || req.department} (${req.referenceNumber})`,
      deadline: new Date(Date.now() + (scope === 'local' ? 3 : 7) * 86400000).toISOString().slice(0, 10),
      currency: req.currency || activeFactory.defaultCurrency,
      paymentTerms: scope === 'local' ? 'تحويل بنكي محلي — آجل 30 يوم' : '30% Advance / 70% B/L',
      deliveryTerms: scope === 'local' ? 'توصيل مباشر لمستودع المصنع' : 'CIF',
      status: 'open',
      items: req.items || [],
      quotes: [],
      notes: req.notes || '',
    });
    await updateFactoryDoc(activeFactory.id, 'requisitions', req.id, { status: 'in_procurement' });
    await refreshWorkspace();
    showToast(isRtl ? `تم تحويل الطلب إلى RFQ رقم ${refNum}` : `Converted to ${refNum}`);
    navigate('/rfqs');
  };

  const handleDirectLocalPo = async (req: PurchaseRequisition) => {
    if (!activeFactory) return;
    const prefix = activeFactory.settings?.poPrefix || 'PO-';
    const poRef = `${prefix}LOC-${new Date().getFullYear()}-${String(data.purchaseOrders.length + 1).padStart(4, '0')}`;
    const localSup = data.suppliers.find((s) => resolveScope(s.supplierScope) === 'local');
    const subtotalVal = (req.items || []).reduce((acc, it) => acc + (it.total || it.quantity * it.unitPrice), 0);
    const taxRate = activeFactory.settings?.defaultTaxRate ?? 15;
    const taxVal = Math.round(subtotalVal * (taxRate / 100) * 100) / 100;
    const grandVal = Math.round((subtotalVal + taxVal) * 100) / 100;

    await createFactoryDoc(activeFactory.id, 'purchaseOrders', {
      referenceNumber: poRef,
      purchaseScope: 'local',
      supplierId: localSup?.id || '',
      supplierName: localSup?.companyName || (isRtl ? 'مورد محلي مباشر' : 'Direct Local Supplier'),
      requisitionId: req.id,
      issueDate: new Date().toISOString().slice(0, 10),
      expectedDeliveryDate: req.neededDate || new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
      currency: req.currency || (activeFactory.defaultCurrency === 'USD' ? 'SAR' : activeFactory.defaultCurrency),
      exchangeRate: 1,
      subtotal: subtotalVal,
      discountTotal: 0,
      taxTotal: taxVal,
      grandTotal: grandVal,
      paidTotal: 0,
      receivedPercent: 0,
      status: 'approved',
      paymentTerms: localSup?.paymentTerms || 'تحويل بنكي محلي — آجل 30 يوم',
      deliveryTerms: 'توصيل مباشر لمستودع المصنع',
      localDeliveryMethod: 'توصيل مباشر للمصنع / Direct Factory Delivery',
      shippingAddress: activeFactory.address || activeFactory.city || '',
      items: req.items || [],
      notes: `${isRtl ? 'أمر شراء محلي مباشر من طلب' : 'Direct Local PO from'} ${req.referenceNumber}`,
    });
    await updateFactoryDoc(activeFactory.id, 'requisitions', req.id, { status: 'in_procurement' });
    await refreshWorkspace();
    showToast(isRtl ? `تم إصدار أمر الشراء المحلي المباشر ${poRef}` : `Direct Local PO ${poRef} issued`);
    navigate('/purchase-orders');
  };

  const scopeCounts = useMemo(() => {
    const local = data.requisitions.filter((r) => resolveScope(r.purchaseScope) === 'local').length;
    return { all: data.requisitions.length, local, international: data.requisitions.length - local };
  }, [data.requisitions]);

  const filtered = useMemo(() => {
    return data.requisitions.filter((r) => {
      if (scopeFilter !== 'all' && resolveScope(r.purchaseScope) !== scopeFilter) return false;
      return statusFilter === 'all' ? true : r.status === statusFilter;
    });
  }, [data.requisitions, scopeFilter, statusFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${t('nav.procurement')} / ${t('nav.requisitions')}`}
        title={t('nav.requisitions')}
        description={
          isRtl
            ? 'نقطة بداية احتياجات المصنع: إنشاء طلبات شراء متعددة الأصناف، اعتمادها، وتحويلها مباشرة إلى عروض أسعار RFQ.'
            : 'Factory demand intake: multi-item requisitions, approval workflow, and one-click conversion to RFQs.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildRequisitionsReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus className="w-4 h-4" />}>
              {isRtl ? 'طلب شراء جديد' : 'New Requisition'}
            </Button>
          </>
        }
      />

      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <ScopeFilterStrip value={scopeFilter} onChange={setScopeFilter} counts={scopeCounts} />
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto no-scrollbar max-w-full sm:w-fit">
            {['all', 'pending_approval', 'approved', 'in_procurement', 'rejected'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {st === 'all' ? t('common.all') : t(`status.${st}`)}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            action={
              <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus className="w-4 h-4" />}>
                {isRtl ? 'إنشاء أول طلب شراء' : 'Create First Requisition'}
              </Button>
            }
          />
        ) : (
          <>
            {/* Mobile Native Requisition Cards */}
            <div className="md:hidden space-y-3">
              {filtered.map((r) => (
                <div key={r.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{r.referenceNumber}</span>
                        <ScopeLabel scope={r.purchaseScope} />
                      </div>
                      <div className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{r.department}</div>
                      <div className="text-xs text-slate-500">{r.requesterName} · {r.items?.length || 0} {t('common.itemsCount')}</div>
                    </div>
                    <div className="text-end shrink-0 space-y-0.5">
                      <StatusLabel status={r.status} />
                      <div><StatusLabel status={r.priority} /></div>
                    </div>
                  </div>
                  {r.rejectionReason && (
                    <div className="text-xs text-red-600 dark:text-red-400 bg-red-50/70 dark:bg-red-950/30 rounded-lg px-2.5 py-1.5">
                      {r.rejectionReason}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="font-mono text-slate-500">{isRtl ? 'تاريخ الحاجة:' : 'Needed:'} {r.neededDate || '—'}</span>
                    <span className="font-mono font-bold text-sm text-slate-900 dark:text-white">
                      {formatMoney(r.estimatedTotal, r.currency || activeFactory?.defaultCurrency)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {['draft', 'submitted', 'pending_approval', 'under_review'].includes(r.status) && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => void handleApprove(r)}
                          icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                        >
                          {t('common.approve')}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          onClick={() => setRejectTarget(r)}
                          icon={<XCircle className="w-3.5 h-3.5 text-red-500" />}
                        >
                          {t('common.reject')}
                        </Button>
                      </>
                    )}
                    {r.status === 'approved' && (
                      <>
                        {resolveScope(r.purchaseScope) === 'local' && (
                          <Button
                            variant="primary"
                            size="sm"
                            className="flex-1"
                            onClick={() => void handleDirectLocalPo(r)}
                            icon={<ShoppingCart className="w-3.5 h-3.5" />}
                          >
                            {isRtl ? 'أمر شراء محلي' : 'Direct Local PO'}
                          </Button>
                        )}
                        <Button
                          variant={resolveScope(r.purchaseScope) === 'local' ? 'outline' : 'primary'}
                          size="sm"
                          className="flex-1"
                          onClick={() => void handleConvertToRfq(r)}
                          icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                        >
                          {isRtl ? 'تحويل لـ RFQ' : 'To RFQ'}
                        </Button>
                      </>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setPrintDocument({
                          docType: 'purchase_requisition',
                          titleAr: 'طلب شراء داخلي',
                          titleEn: 'Purchase Requisition',
                          referenceNumber: r.referenceNumber,
                          issueDate: r.neededDate || new Date().toISOString().slice(0, 10),
                          partyName: r.department,
                          partyMeta: `${r.requesterName} · ${r.warehouse || ''}`,
                          currency: r.currency || activeFactory?.defaultCurrency || 'USD',
                          items: r.items || [],
                          summaryRows: [
                            {
                              labelAr: 'التكلفة التقديرية',
                              labelEn: 'Estimated Total',
                              value: formatMoney(r.estimatedTotal, r.currency || activeFactory?.defaultCurrency),
                            },
                          ],
                          notes: r.purpose || r.notes,
                        })
                      }
                      icon={<Printer className="w-4 h-4" />}
                    >
                      {t('common.print')}
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'رقم الطلب' : 'Ref #'}</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'القسم / مقدم الطلب' : 'Dept / Requester'}</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'تاريخ الحاجة' : 'Needed By'}</th>
                    <th className="py-2.5 text-end font-semibold">{isRtl ? 'التكلفة المقدرة' : 'Est. Total'}</th>
                    <th className="py-2.5 text-center font-semibold">{t('common.priority')}</th>
                    <th className="py-2.5 text-center font-semibold">{t('common.status')}</th>
                    <th className="py-2.5 text-end font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pe-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">{r.referenceNumber}</span>
                          <ScopeLabel scope={r.purchaseScope} />
                        </div>
                        <div className="text-[11px] text-slate-500">{r.items?.length || 0} {t('common.itemsCount')}</div>
                      </td>
                      <td className="py-3 px-2 text-xs">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{r.department}</div>
                        <div className="text-slate-500">{r.requesterName}</div>
                      </td>
                      <td className="py-3 px-2 font-mono text-xs">{r.neededDate || '—'}</td>
                      <td className="py-3 px-2 text-end font-mono text-xs font-bold">
                        {formatMoney(r.estimatedTotal, r.currency || activeFactory?.defaultCurrency)}
                      </td>
                      <td className="py-3 px-2 text-center"><StatusLabel status={r.priority} /></td>
                      <td className="py-3 px-2 text-center">
                        <StatusLabel status={r.status} />
                        {r.rejectionReason && (
                          <div className="text-[10px] text-red-500 max-w-[140px] truncate">{r.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3 ps-2 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          {['draft', 'submitted', 'pending_approval', 'under_review'].includes(r.status) && (
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => void handleApprove(r)}
                                icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                              >
                                {t('common.approve')}
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setRejectTarget(r)}
                                icon={<XCircle className="w-3.5 h-3.5 text-red-500" />}
                              >
                                {t('common.reject')}
                              </Button>
                            </>
                          )}
                          {r.status === 'approved' && (
                            <>
                              {resolveScope(r.purchaseScope) === 'local' && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  onClick={() => void handleDirectLocalPo(r)}
                                  icon={<ShoppingCart className="w-3.5 h-3.5" />}
                                >
                                  {isRtl ? 'أمر محلي مباشر' : 'Direct PO'}
                                </Button>
                              )}
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void handleConvertToRfq(r)}
                                icon={<ArrowRightLeft className="w-3.5 h-3.5" />}
                              >
                                {isRtl ? 'تحويل لـ RFQ' : 'To RFQ'}
                              </Button>
                            </>
                          )}
                          <button
                            type="button"
                            title={t('common.print')}
                            onClick={() =>
                              setPrintDocument({
                                docType: 'purchase_requisition',
                                titleAr: 'طلب شراء داخلي',
                                titleEn: 'Purchase Requisition',
                                referenceNumber: r.referenceNumber,
                                issueDate: r.neededDate || new Date().toISOString().slice(0, 10),
                                partyName: r.department,
                                partyMeta: `${r.requesterName} · ${r.warehouse || ''}`,
                                currency: r.currency || activeFactory?.defaultCurrency || 'USD',
                                items: r.items || [],
                                summaryRows: [
                                  {
                                    labelAr: 'التكلفة التقديرية',
                                    labelEn: 'Estimated Total',
                                    value: formatMoney(r.estimatedTotal, r.currency || activeFactory?.defaultCurrency),
                                  },
                                ],
                                notes: r.purpose || r.notes,
                              })
                            }
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Surface>

      {/* Create Requisition Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setSearchParams({});
        }}
        title={isRtl ? 'إنشاء طلب شراء جديد' : 'Create Purchase Requisition'}
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <ScopeToggle
            value={form.purchaseScope}
            onChange={(nextScope) =>
              setForm((prev) => ({
                ...prev,
                purchaseScope: nextScope,
                neededDate: new Date(Date.now() + (nextScope === 'local' ? 3 : 14) * 86400000).toISOString().slice(0, 10),
              }))
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label={isRtl ? 'القسم الطالب' : 'Department'} required>
              <input className={inputClass} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'مقدم الطلب' : 'Requester'} required>
              <input className={inputClass} value={form.requesterName} onChange={(e) => setForm({ ...form, requesterName: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'تاريخ الحاجة' : 'Needed Date'}>
              <input type="date" className={inputClass} value={form.neededDate} onChange={(e) => setForm({ ...form, neededDate: e.target.value })} />
            </Field>
            <Field label={t('common.priority')}>
              <select className={inputClass} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as 'low' | 'medium' | 'high' | 'urgent' })}>
                <option value="low">{t('status.low')}</option>
                <option value="medium">{t('status.medium')}</option>
                <option value="high">{t('status.high')}</option>
                <option value="urgent">{t('status.urgent')}</option>
              </select>
            </Field>
            <Field label={isRtl ? 'المخزن المستهدف' : 'Target Warehouse'}>
              <input className={inputClass} value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'سبب الطلب' : 'Purpose'}>
              <input className={inputClass} value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })} />
            </Field>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {isRtl ? 'الأصناف المطلوبة' : 'Requested Line Items'}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines([...lines, { name: '', quantity: 1, unit: 'Piece', unitPrice: 0, total: 0 }])}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                {isRtl ? 'إضافة صنف' : 'Add Line'}
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 sm:p-0 sm:border-0 sm:bg-transparent sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center"
              >
                <div className="flex items-center gap-2 sm:col-span-5">
                  <input
                    list="catalog-items-list"
                    placeholder={isRtl ? 'اسم الصنف أو اختر من الكتالوج' : 'Item name or pick from catalog'}
                    className={inputClass}
                    value={line.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      const match = data.items.find((it) => it.nameEn === val || it.nameAr === val || it.sku === val);
                      updateLine(idx, {
                        name: val,
                        itemId: match?.id,
                        sku: match?.sku,
                        unit: match?.unit || line.unit,
                        unitPrice: match?.unitPriceEstimate || line.unitPrice,
                      });
                    }}
                  />
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      className="sm:hidden w-10 h-10 rounded-xl flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 shrink-0 cursor-pointer"
                      aria-label="Remove line"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:contents">
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'الكمية' : 'Qty'}</span>
                    <input
                      type="number"
                      min={1}
                      className={inputClass}
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })}
                      placeholder="Qty"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'الوحدة' : 'Unit'}</span>
                    <input
                      className={inputClass}
                      value={line.unit}
                      onChange={(e) => updateLine(idx, { unit: e.target.value })}
                      placeholder="Unit"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'السعر' : 'Price'}</span>
                    <input
                      type="number"
                      step="0.01"
                      className={inputClass}
                      value={line.unitPrice}
                      onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })}
                      placeholder="Price"
                    />
                  </div>
                </div>
                <div className="hidden sm:block sm:col-span-1 text-end">
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <datalist id="catalog-items-list">
              {data.items.map((it) => (
                <option key={it.id} value={isRtl ? it.nameAr : it.nameEn} />
              ))}
            </datalist>
            <div className="text-end text-sm font-mono font-bold pt-2">
              {t('common.total')}: {formatMoney(estimatedTotal, activeFactory?.defaultCurrency)}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setCreateOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Rejection Reason Modal */}
      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title={isRtl ? 'تسجيل سبب رفض الطلب' : 'Record Rejection Reason'}
        size="md"
      >
        <div className="space-y-4">
          <Field label={isRtl ? 'سبب الرفض (إلزامي)' : 'Rejection Reason (Required)'} required>
            <textarea
              rows={3}
              className={inputClass}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </Field>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button variant="danger" onClick={() => void handleRejectConfirm()} className="w-full sm:w-auto">
              {t('common.reject')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
