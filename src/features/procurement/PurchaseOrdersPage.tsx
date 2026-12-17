import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Printer, Ship, Download, Trash2, PackageCheck } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, exportToCsv, formatMoney, updateFactoryDoc } from '../../services/erpService';
import { buildPurchaseOrdersReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { LineItem, ProcurementScope, PurchaseOrder, PurchaseOrderStatus } from '../../types/erp';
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

const PO_STATUSES: PurchaseOrderStatus[] = [
  'draft',
  'pending_approval',
  'approved',
  'sent_to_supplier',
  'confirmed',
  'in_preparation',
  'ready_to_ship',
  'shipped',
  'partially_received',
  'fully_received',
  'completed',
];

export const PurchaseOrdersPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeFactory, data, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);
  const showToast = useAppStore((s) => s.showToast);
  const isRtl = language === 'ar';

  const [scopeFilter, setScopeFilter] = useState<'all' | ProcurementScope>('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [detailPo, setDetailPo] = useState<PurchaseOrder | null>(null);
  const [saving, setSaving] = useState(false);

  const defaultLocalCurrency = activeFactory?.defaultCurrency === 'USD' ? 'SAR' : (activeFactory?.defaultCurrency || 'SAR');

  const buildInitialForm = (scope: ProcurementScope) => ({
    purchaseScope: scope,
    supplierName: '',
    expectedDeliveryDate: new Date(Date.now() + (scope === 'local' ? 3 : 25) * 86400000).toISOString().slice(0, 10),
    currency: scope === 'local' ? defaultLocalCurrency : (activeFactory?.defaultCurrency || 'USD'),
    paymentTerms: scope === 'local' ? 'تحويل بنكي محلي — آجل 30 يوم' : '30% Advance / 70% B/L',
    deliveryTerms: scope === 'local' ? 'توصيل مباشر لمستودع المصنع' : 'CIF',
    localDeliveryMethod: 'توصيل مباشر للمصنع / Direct Factory Delivery',
    taxInvoiceNumber: '',
    discountTotal: 0,
    taxRate: scope === 'local' ? (activeFactory?.settings?.defaultTaxRate ?? 15) : 0,
    notes: '',
  });

  const [form, setForm] = useState(() => buildInitialForm('local'));

  const handleScopeChange = (nextScope: ProcurementScope) => {
    setForm((prev) => ({
      ...buildInitialForm(nextScope),
      supplierName: prev.supplierName,
      notes: prev.notes,
    }));
  };

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const scopeParam = searchParams.get('scope');
    if (scopeParam === 'local' || scopeParam === 'international') {
      setForm(buildInitialForm(scopeParam));
    }
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const [lines, setLines] = useState<LineItem[]>([
    { name: '', quantity: 1, unit: 'Ton', unitPrice: 0, total: 0 },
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

  const subtotal = lines.reduce((acc, l) => acc + l.total, 0);
  const taxTotal = Math.round(Math.max(0, subtotal - form.discountTotal) * (form.taxRate / 100) * 100) / 100;
  const grandTotal = Math.round((subtotal - form.discountTotal + taxTotal) * 100) / 100;

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !form.supplierName.trim()) return;
    const validLines = lines.filter((l) => l.name.trim() && l.quantity > 0);
    if (validLines.length === 0) return;

    setSaving(true);
    try {
      const prefix = activeFactory.settings?.poPrefix || 'PO-';
      const scopeTag = form.purchaseScope === 'local' ? 'LOC-' : '';
      const refNum = `${prefix}${scopeTag}${new Date().getFullYear()}-${String(data.purchaseOrders.length + 1).padStart(4, '0')}`;
      const supMatch = data.suppliers.find((s) => s.companyName === form.supplierName);
      await createFactoryDoc(activeFactory.id, 'purchaseOrders', {
        referenceNumber: refNum,
        purchaseScope: form.purchaseScope,
        supplierId: supMatch?.id || '',
        supplierName: form.supplierName.trim(),
        issueDate: new Date().toISOString().slice(0, 10),
        expectedDeliveryDate: form.expectedDeliveryDate,
        currency: form.currency,
        exchangeRate: 1,
        subtotal,
        discountTotal: Number(form.discountTotal) || 0,
        taxTotal,
        grandTotal,
        paidTotal: 0,
        receivedPercent: 0,
        status: 'approved',
        paymentTerms: form.paymentTerms,
        deliveryTerms: form.purchaseScope === 'local' ? form.localDeliveryMethod : form.deliveryTerms,
        ...(form.purchaseScope === 'local'
          ? {
              localDeliveryMethod: form.localDeliveryMethod,
              taxInvoiceNumber: form.taxInvoiceNumber.trim(),
            }
          : {}),
        shippingAddress: activeFactory.address || activeFactory.city || '',
        items: validLines,
        notes: form.notes,
      });
      setCreateOpen(false);
      setSearchParams({});
      await refreshWorkspace();
      showToast(isRtl ? `تم إصدار أمر الشراء ${refNum}` : `Purchase Order ${refNum} issued`);
    } finally {
      setSaving(false);
    }
  };

  const handleChangeStatus = async (po: PurchaseOrder, nextStatus: PurchaseOrderStatus) => {
    if (!activeFactory) return;
    const patch: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'sent_to_supplier') {
      patch.sentAt = new Date().toISOString().slice(0, 10);
    }
    await updateFactoryDoc(activeFactory.id, 'purchaseOrders', po.id, patch, {
      ar: `تحديث حالة أمر الشراء ${po.referenceNumber} إلى ${nextStatus}`,
      en: `Updated PO ${po.referenceNumber} status to ${nextStatus}`,
      ref: po.referenceNumber,
    });
    await refreshWorkspace();
    if (detailPo?.id === po.id) {
      setDetailPo({ ...po, status: nextStatus });
    }
    showToast(isRtl ? 'تم تحديث حالة أمر الشراء' : 'PO status updated');
  };

  const handlePrintPo = (po: PurchaseOrder) => {
    const isLocal = resolveScope(po.purchaseScope) === 'local';
    setPrintDocument({
      docType: 'purchase_order',
      titleAr: isLocal ? 'أمر شراء محلي رسمي' : 'أمر شراء دولي (استيراد)',
      titleEn: isLocal ? 'Official Local Purchase Order' : 'International Purchase Order',
      referenceNumber: po.referenceNumber,
      issueDate: po.issueDate || new Date().toISOString().slice(0, 10),
      partyName: po.supplierName,
      partyMeta: `${isLocal ? (isRtl ? 'شراء محلي' : 'Local') : (isRtl ? 'استيراد دولي' : 'Import')} · ${po.paymentTerms || ''} · ${po.localDeliveryMethod || po.deliveryTerms || ''}`,
      currency: po.currency,
      items: po.items || [],
      summaryRows: [
        ...(isLocal && po.taxInvoiceNumber
          ? [{ labelAr: 'رقم الفاتورة الضريبية', labelEn: 'Tax Invoice #', value: po.taxInvoiceNumber }]
          : []),
        { labelAr: 'المجموع الفرعي', labelEn: 'Subtotal', value: formatMoney(po.subtotal ?? po.grandTotal, po.currency) },
        { labelAr: 'الخصم', labelEn: 'Discount', value: formatMoney(po.discountTotal ?? 0, po.currency) },
        { labelAr: isLocal ? 'ضريبة القيمة المضافة (VAT)' : 'الضريبة', labelEn: isLocal ? 'VAT' : 'Tax', value: formatMoney(po.taxTotal ?? 0, po.currency) },
        { labelAr: 'الإجمالي النهائي', labelEn: 'Grand Total', value: formatMoney(po.grandTotal, po.currency) },
      ],
      notes: po.notes,
    });
  };

  const scopeCounts = useMemo(() => {
    const local = data.purchaseOrders.filter((p) => resolveScope(p.purchaseScope) === 'local').length;
    return { all: data.purchaseOrders.length, local, international: data.purchaseOrders.length - local };
  }, [data.purchaseOrders]);

  const filtered = useMemo(
    () =>
      data.purchaseOrders.filter((po) => {
        if (scopeFilter !== 'all' && resolveScope(po.purchaseScope) !== scopeFilter) return false;
        return statusFilter === 'all' ? true : po.status === statusFilter;
      }),
    [data.purchaseOrders, scopeFilter, statusFilter],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${t('nav.procurement')} / ${t('nav.purchaseOrders')}`}
        title={t('nav.purchaseOrders')}
        description={
          isRtl
            ? 'إدارة أوامر الشراء المعتمدة، تتبع دورة التجهيز والشحن والاستلام، وطباعة قوالب PDF بهوية المصنع.'
            : 'Manage approved purchase orders, supplier lifecycle, shipment links, and factory-branded A4 PDF printouts.'
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={() =>
                exportToCsv(
                  'purchase-orders.csv',
                  filtered.map((p) => ({
                    PO: p.referenceNumber,
                    Supplier: p.supplierName,
                    IssueDate: p.issueDate || '',
                    GrandTotal: p.grandTotal,
                    Paid: p.paidTotal ?? 0,
                    Currency: p.currency,
                    Status: p.status,
                  })),
                )
              }
            >
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildPurchaseOrdersReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus className="w-4 h-4" />}>
              {isRtl ? 'أمر شراء جديد' : 'New Purchase Order'}
            </Button>
          </>
        }
      />

      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <ScopeFilterStrip value={scopeFilter} onChange={setScopeFilter} counts={scopeCounts} />
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto no-scrollbar max-w-full sm:w-fit">
            {['all', 'approved', 'sent_to_supplier', 'in_preparation', 'shipped', 'completed'].map((st) => (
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
                {isRtl ? 'إصدار أول أمر شراء' : 'Create First PO'}
              </Button>
            }
          />
        ) : (
          <>
            {/* Mobile Native PO Cards */}
            <div className="md:hidden space-y-3">
              {filtered.map((po) => {
                const isLocal = resolveScope(po.purchaseScope) === 'local';
                return (
                <div key={po.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => setDetailPo(po)} className="text-start min-w-0 cursor-pointer">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#2563EB]">{po.referenceNumber}</span>
                        <ScopeLabel scope={po.purchaseScope} />
                      </div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">{po.supplierName}</div>
                      <div className="text-xs text-slate-500 truncate">{po.localDeliveryMethod || po.deliveryTerms || '—'} · {po.issueDate}</div>
                    </button>
                    <div className="text-end font-mono shrink-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {formatMoney(po.grandTotal, po.currency)}
                      </div>
                      <div className="text-[11px] text-emerald-600">
                        {isRtl ? 'مدفوع:' : 'Paid:'} {formatMoney(po.paidTotal ?? 0, po.currency)}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <select
                      value={po.status}
                      disabled={po.status === 'completed' || po.status === 'cancelled'}
                      onChange={(e) => void handleChangeStatus(po, e.target.value as PurchaseOrderStatus)}
                      className="flex-1 min-h-[42px] text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                    >
                      {PO_STATUSES.map((st) => (
                        <option key={st} value={st}>{t(`status.${st}`)}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handlePrintPo(po)}
                      title={t('common.print')}
                      className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" />
                    </button>
                    {isLocal ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/warehouses?new=1&po=${encodeURIComponent(po.id)}`)}
                        title={isRtl ? 'استلام مباشر في المستودع (GRN)' : 'Direct Warehouse Receipt (GRN)'}
                        className="w-11 h-11 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 flex items-center justify-center text-[#0F9D80] shrink-0 cursor-pointer"
                      >
                        <PackageCheck className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate(`/shipments?new=1&po=${encodeURIComponent(po.referenceNumber)}`)}
                        title={isRtl ? 'إنشاء شحنة دولية مرتبطة' : 'Create Linked International Shipment'}
                        className="w-11 h-11 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 flex items-center justify-center text-[#2563EB] shrink-0 cursor-pointer"
                      >
                        <Ship className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'رقم الأمر' : 'PO #'}</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'المورد' : 'Supplier'}</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'التوريد المتوقع' : 'Expected Delivery'}</th>
                    <th className="py-2.5 text-end font-semibold">{isRtl ? 'الإجمالي / المدفوع' : 'Total / Paid'}</th>
                    <th className="py-2.5 text-center font-semibold">{t('common.status')}</th>
                    <th className="py-2.5 text-end font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((po) => {
                    const isLocal = resolveScope(po.purchaseScope) === 'local';
                    return (
                    <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pe-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailPo(po)}
                            className="font-mono text-xs font-bold text-[#2563EB] hover:underline cursor-pointer"
                          >
                            {po.referenceNumber}
                          </button>
                          <ScopeLabel scope={po.purchaseScope} />
                        </div>
                        <div className="text-[11px] text-slate-400">{po.issueDate}</div>
                      </td>
                      <td className="py-3 px-2 font-semibold text-xs text-slate-900 dark:text-white">
                        {po.supplierName}
                        <div className="text-[11px] font-normal text-slate-500">
                          {po.localDeliveryMethod || po.deliveryTerms}
                          {isLocal && po.taxInvoiceNumber ? ` · ${po.taxInvoiceNumber}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-2 font-mono text-xs">{po.expectedDeliveryDate || '—'}</td>
                      <td className="py-3 px-2 text-end font-mono text-xs">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {formatMoney(po.grandTotal, po.currency)}
                        </div>
                        <div className="text-[11px] text-emerald-600">
                          {isRtl ? 'مدفوع:' : 'Paid:'} {formatMoney(po.paidTotal ?? 0, po.currency)}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center">
                        <select
                          value={po.status}
                          disabled={po.status === 'completed' || po.status === 'cancelled'}
                          onChange={(e) => void handleChangeStatus(po, e.target.value as PurchaseOrderStatus)}
                          className="text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1"
                        >
                          {PO_STATUSES.map((st) => (
                            <option key={st} value={st}>{t(`status.${st}`)}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 ps-2 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePrintPo(po)}
                            title={t('common.print')}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {isLocal ? (
                            <button
                              type="button"
                              onClick={() => navigate(`/warehouses?new=1&po=${encodeURIComponent(po.id)}`)}
                              title={isRtl ? 'استلام مباشر في المستودع (GRN)' : 'Direct Warehouse Receipt (GRN)'}
                              className="p-2 rounded-lg text-[#0F9D80] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                            >
                              <PackageCheck className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate(`/shipments?new=1&po=${encodeURIComponent(po.referenceNumber)}`)}
                              title={isRtl ? 'إنشاء شحنة دولية مرتبطة' : 'Create Linked Shipment'}
                              className="p-2 rounded-lg text-[#2563EB] hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                            >
                              <Ship className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Surface>

      {/* Create PO Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setSearchParams({});
        }}
        title={isRtl ? 'إصدار أمر شراء جديد' : 'Create Purchase Order'}
        size="xl"
      >
        <form onSubmit={handleCreatePo} className="space-y-4">
          <ScopeToggle
            value={form.purchaseScope}
            onChange={handleScopeChange}
            localLabelAr="أمر شراء محلي"
            localLabelEn="Local Purchase Order"
            intlLabelAr="أمر شراء دولي (استيراد)"
            intlLabelEn="International Import PO"
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label={form.purchaseScope === 'local' ? (isRtl ? 'المورد المحلي' : 'Local Supplier') : (isRtl ? 'المورد الدولي' : 'International Supplier')} required>
              <input
                list="po-suppliers-list"
                className={inputClass}
                value={form.supplierName}
                onChange={(e) => {
                  const val = e.target.value;
                  const sup = data.suppliers.find((s) => s.companyName === val);
                  setForm((prev) => ({
                    ...prev,
                    supplierName: val,
                    ...(sup?.paymentTerms ? { paymentTerms: sup.paymentTerms } : {}),
                    ...(sup?.defaultCurrency ? { currency: sup.defaultCurrency } : {}),
                  }));
                }}
                required
              />
              <datalist id="po-suppliers-list">
                {data.suppliers
                  .filter((s) => resolveScope(s.supplierScope) === form.purchaseScope)
                  .concat(data.suppliers.filter((s) => resolveScope(s.supplierScope) !== form.purchaseScope))
                  .map((s) => (
                    <option key={s.id} value={s.companyName} />
                  ))}
              </datalist>
            </Field>
            <Field label={isRtl ? 'تاريخ التوريد المطلوب' : 'Expected Delivery'}>
              <input type="date" className={inputClass} value={form.expectedDeliveryDate} onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })} />
            </Field>
            <Field label={t('common.currency')}>
              <select className={inputClass} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                <option value="YER">YER — ر.ي</option>
                <option value="SAR">SAR</option>
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
                <option value="CNY">CNY</option>
              </select>
            </Field>
            <Field label={isRtl ? 'شروط الدفع' : 'Payment Terms'}>
              <input className={inputClass} value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
            </Field>
            {form.purchaseScope === 'local' ? (
              <Field label={isRtl ? 'طريقة التسليم المحلي' : 'Local Delivery Method'}>
                <select
                  className={inputClass}
                  value={form.localDeliveryMethod}
                  onChange={(e) => setForm({ ...form, localDeliveryMethod: e.target.value })}
                >
                  <option value="توصيل مباشر للمصنع / Direct Factory Delivery">
                    {isRtl ? 'توصيل مباشر لمستودع المصنع' : 'Direct Factory Delivery'}
                  </option>
                  <option value="استلام ذاتي من مستودع المورد / Self Pickup">
                    {isRtl ? 'استلام ذاتي من المورد' : 'Self Pickup from Supplier'}
                  </option>
                  <option value="شركة شحن محلي / Domestic Courier">
                    {isRtl ? 'شركة نقل / شحن محلي' : 'Domestic Freight / Courier'}
                  </option>
                </select>
              </Field>
            ) : (
              <Field label="Incoterms">
                <input className={inputClass} value={form.deliveryTerms} onChange={(e) => setForm({ ...form, deliveryTerms: e.target.value })} />
              </Field>
            )}
            <Field label={form.purchaseScope === 'local' ? (isRtl ? 'ضريبة القيمة المضافة VAT (%)' : 'Local VAT Rate (%)') : (isRtl ? 'نسبة الضريبة (%)' : 'Tax Rate (%)')}>
              <input type="number" step="0.5" className={inputClass} value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) })} />
            </Field>
            {form.purchaseScope === 'local' && (
              <Field label={isRtl ? 'رقم الفاتورة الضريبية (اختياري)' : 'Local Tax Invoice # (Optional)'}>
                <input
                  className={inputClass}
                  placeholder="VAT-2026-..."
                  value={form.taxInvoiceNumber}
                  onChange={(e) => setForm({ ...form, taxInvoiceNumber: e.target.value })}
                />
              </Field>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">{isRtl ? 'أصناف أمر الشراء' : 'Order Line Items'}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLines([...lines, { name: '', quantity: 1, unit: 'Ton', unitPrice: 0, total: 0 }])}
                icon={<Plus className="w-3.5 h-3.5" />}
              >
                {isRtl ? 'إضافة سطر' : 'Add Line'}
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 sm:p-0 sm:border-0 sm:bg-transparent sm:grid sm:grid-cols-12 sm:gap-2 sm:items-center"
              >
                <div className="flex items-center gap-2 sm:col-span-5">
                  <input
                    list="po-items-list"
                    placeholder={isRtl ? 'الصنف' : 'Item'}
                    className={inputClass}
                    value={line.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      const match = data.items.find((it) => it.nameEn === val || it.nameAr === val);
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
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:contents">
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'الكمية' : 'Qty'}</span>
                    <input type="number" min={1} className={inputClass} value={line.quantity} onChange={(e) => updateLine(idx, { quantity: Number(e.target.value) })} />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'الوحدة' : 'Unit'}</span>
                    <input className={inputClass} value={line.unit} onChange={(e) => updateLine(idx, { unit: e.target.value })} />
                  </div>
                  <div className="sm:col-span-2">
                    <span className="sm:hidden block text-[10px] font-semibold text-slate-500 mb-1">{isRtl ? 'السعر' : 'Price'}</span>
                    <input type="number" step="0.01" className={inputClass} value={line.unitPrice} onChange={(e) => updateLine(idx, { unitPrice: Number(e.target.value) })} />
                  </div>
                </div>
                <div className="hidden sm:block sm:col-span-1 text-end">
                  {lines.length > 1 && (
                    <button type="button" onClick={() => setLines(lines.filter((_, i) => i !== idx))} className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <datalist id="po-items-list">
              {data.items.map((it) => (
                <option key={it.id} value={isRtl ? it.nameAr : it.nameEn} />
              ))}
            </datalist>
            <div className="text-end text-sm font-mono font-bold pt-2 space-y-0.5">
              <div className="text-xs text-slate-500">Subtotal: {formatMoney(subtotal, form.currency)} · Tax: {formatMoney(taxTotal, form.currency)}</div>
              <div>{t('common.total')}: {formatMoney(grandTotal, form.currency)}</div>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setCreateOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* PO Details Modal */}
      <Modal
        open={!!detailPo}
        onClose={() => setDetailPo(null)}
        title={detailPo ? `${detailPo.referenceNumber} — ${detailPo.supplierName}` : ''}
        size="xl"
      >
        {detailPo && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3 text-xs">
                <StatusLabel status={detailPo.status} />
                <span className="text-slate-400">·</span>
                <span className="font-mono">{detailPo.issueDate}</span>
                <span className="text-slate-400">·</span>
                <span>{detailPo.paymentTerms}</span>
              </div>
              <Button size="sm" variant="outline" icon={<Printer className="w-3.5 h-3.5" />} onClick={() => handlePrintPo(detailPo)}>
                {t('common.print')}
              </Button>
            </div>
            <div className="sm:hidden space-y-2">
              {(detailPo.items || []).map((li, i) => (
                <div key={i} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">{li.name}</div>
                    <div className="font-mono text-slate-500 mt-0.5">
                      {li.quantity} {li.unit} × {formatMoney(li.unitPrice, detailPo.currency)}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                    {formatMoney(li.total, detailPo.currency)}
                  </div>
                </div>
              ))}
            </div>
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 text-start">{isRtl ? 'الصنف' : 'Item'}</th>
                    <th className="py-2 text-end">{isRtl ? 'الكمية' : 'Qty'}</th>
                    <th className="py-2 text-end">{isRtl ? 'السعر' : 'Unit Price'}</th>
                    <th className="py-2 text-end">{isRtl ? 'الإجمالي' : 'Total'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(detailPo.items || []).map((li, i) => (
                    <tr key={i}>
                      <td className="py-2 font-semibold">{li.name}</td>
                      <td className="py-2 text-end font-mono">{li.quantity} {li.unit}</td>
                      <td className="py-2 text-end font-mono">{formatMoney(li.unitPrice, detailPo.currency)}</td>
                      <td className="py-2 text-end font-mono font-bold">{formatMoney(li.total, detailPo.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
