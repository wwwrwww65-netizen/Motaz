import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Award, Scale, CheckCircle2 } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, formatMoney, updateFactoryDoc } from '../../services/erpService';
import { buildRfqsReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { ProcurementScope, RfqRecord, SupplierQuote } from '../../types/erp';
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

export const RfqsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeFactory, data, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const isRtl = language === 'ar';

  const [scopeFilter, setScopeFilter] = useState<'all' | ProcurementScope>('all');
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [activeRfqId, setActiveRfqId] = useState<string | null>(data.rfqs[0]?.id || null);
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const scopeCounts = useMemo(() => {
    const local = data.rfqs.filter((r) => resolveScope(r.purchaseScope) === 'local').length;
    return { all: data.rfqs.length, local, international: data.rfqs.length - local };
  }, [data.rfqs]);

  const filteredRfqs = useMemo(() => {
    return data.rfqs.filter((r) =>
      scopeFilter === 'all' ? true : resolveScope(r.purchaseScope) === scopeFilter,
    );
  }, [data.rfqs, scopeFilter]);

  const activeRfq: RfqRecord | undefined =
    filteredRfqs.find((r) => r.id === activeRfqId) || filteredRfqs[0];

  const [rfqForm, setRfqForm] = useState({
    purchaseScope: 'local' as ProcurementScope,
    title: '',
    deadline: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
    currency: activeFactory?.defaultCurrency === 'USD' ? 'SAR' : (activeFactory?.defaultCurrency || 'SAR'),
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    itemName: '',
    quantity: 10,
    unit: 'Piece',
    notes: '',
  });

  const handleRfqScopeChange = (nextScope: ProcurementScope) => {
    if (nextScope === 'local') {
      setRfqForm((prev) => ({
        ...prev,
        purchaseScope: 'local',
        deadline: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        currency: activeFactory?.defaultCurrency === 'USD' ? 'SAR' : (activeFactory?.defaultCurrency || 'SAR'),
        paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
        deliveryTerms: 'توصيل مباشر لمستودع المصنع',
      }));
    } else {
      setRfqForm((prev) => ({
        ...prev,
        purchaseScope: 'international',
        deadline: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        currency: 'USD',
        paymentTerms: '30% Advance / 70% B/L',
        deliveryTerms: 'CIF',
      }));
    }
  };

  const [quoteForm, setQuoteForm] = useState({
    supplierName: '',
    unitPrice: 0,
    quantity: 10,
    discount: 0,
    shippingCost: 0,
    taxAmount: 0,
    leadTimeDays: 3,
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر للمصنع',
    originCountry: '',
    validUntil: new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
    notes: '',
  });

  const handleCreateRfq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !rfqForm.title.trim()) return;
    setSaving(true);
    try {
      const prefix = activeFactory.settings?.rfqPrefix || 'RFQ-';
      const refNum = `${prefix}${new Date().getFullYear()}-${String(data.rfqs.length + 1).padStart(4, '0')}`;
      const newId = await createFactoryDoc(activeFactory.id, 'rfqs', {
        referenceNumber: refNum,
        purchaseScope: rfqForm.purchaseScope,
        title: rfqForm.title.trim(),
        deadline: rfqForm.deadline,
        currency: rfqForm.currency || activeFactory.defaultCurrency,
        paymentTerms: rfqForm.paymentTerms,
        deliveryTerms: rfqForm.deliveryTerms,
        status: 'open',
        items: rfqForm.itemName
          ? [{ name: rfqForm.itemName, quantity: Number(rfqForm.quantity) || 1, unit: rfqForm.unit, unitPrice: 0, total: 0 }]
          : [],
        quotes: [],
        notes: rfqForm.notes,
      });
      setActiveRfqId(newId);
      setCreateOpen(false);
      setSearchParams({});
      await refreshWorkspace();
      showToast(isRtl ? `تم إنشاء طلب العروض ${refNum}` : `RFQ ${refNum} created`);
    } finally {
      setSaving(false);
    }
  };

  const handleAddQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !activeRfq || !quoteForm.supplierName.trim()) return;
    setSaving(true);
    try {
      const qty = Number(quoteForm.quantity) || 1;
      const unitPrice = Number(quoteForm.unitPrice) || 0;
      const discount = Number(quoteForm.discount) || 0;
      const shippingCost = Number(quoteForm.shippingCost) || 0;
      const taxAmount = Number(quoteForm.taxAmount) || 0;
      const totalAmount = Math.max(0, Math.round((qty * unitPrice - discount + shippingCost + taxAmount) * 100) / 100);

      const supMatch = data.suppliers.find((s) => s.companyName === quoteForm.supplierName);
      const quote: SupplierQuote = {
        id: `q_${Date.now()}`,
        supplierId: supMatch?.id,
        supplierName: quoteForm.supplierName.trim(),
        unitPrice,
        quantity: qty,
        discount,
        shippingCost,
        taxAmount,
        totalAmount,
        currency: activeRfq.currency || activeFactory.defaultCurrency,
        leadTimeDays: Number(quoteForm.leadTimeDays) || 14,
        paymentTerms: quoteForm.paymentTerms,
        deliveryTerms: quoteForm.deliveryTerms,
        originCountry: quoteForm.originCountry || supMatch?.country || '',
        validUntil: quoteForm.validUntil,
        notes: quoteForm.notes,
      };

      const nextQuotes = [...(activeRfq.quotes || []), quote].slice(0, 15);
      await updateFactoryDoc(
        activeFactory.id,
        'rfqs',
        activeRfq.id,
        { quotes: nextQuotes, status: 'evaluating' },
        {
          ar: `تسجيل عرض سعر من ${quote.supplierName} لطلب ${activeRfq.referenceNumber}`,
          en: `Recorded quote from ${quote.supplierName} for ${activeRfq.referenceNumber}`,
          ref: activeRfq.referenceNumber,
        },
      );
      setQuoteModalOpen(false);
      await refreshWorkspace();
      showToast(isRtl ? 'تم إضافة عرض المورد للمقارنة' : 'Supplier quote added');
    } finally {
      setSaving(false);
    }
  };

  const handleAwardAndCreatePO = async (rfq: RfqRecord, quote: SupplierQuote) => {
    if (!activeFactory) return;
    const prefix = activeFactory.settings?.poPrefix || 'PO-';
    const poRef = `${prefix}${new Date().getFullYear()}-${String(data.purchaseOrders.length + 1).padStart(4, '0')}`;

    await updateFactoryDoc(
      activeFactory.id,
      'rfqs',
      rfq.id,
      { status: 'awarded', selectedQuoteId: quote.id },
      {
        ar: `ترسية ${rfq.referenceNumber} على المورد ${quote.supplierName}`,
        en: `Awarded ${rfq.referenceNumber} to ${quote.supplierName}`,
        ref: rfq.referenceNumber,
      },
    );

    const rfqScope = resolveScope(rfq.purchaseScope);
    const subtotal = Math.round(quote.unitPrice * quote.quantity * 100) / 100;
    await createFactoryDoc(activeFactory.id, 'purchaseOrders', {
      referenceNumber: rfqScope === 'local' ? poRef.replace(prefix, `${prefix}LOC-`) : poRef,
      purchaseScope: rfqScope,
      supplierId: quote.supplierId || '',
      supplierName: quote.supplierName,
      requisitionId: rfq.requisitionId || '',
      rfqId: rfq.id,
      issueDate: new Date().toISOString().slice(0, 10),
      expectedDeliveryDate: new Date(Date.now() + quote.leadTimeDays * 86400000).toISOString().slice(0, 10),
      currency: quote.currency || activeFactory.defaultCurrency,
      exchangeRate: 1,
      subtotal,
      discountTotal: quote.discount,
      taxTotal: quote.taxAmount,
      grandTotal: quote.totalAmount,
      paidTotal: 0,
      receivedPercent: 0,
      status: 'approved',
      paymentTerms: quote.paymentTerms,
      deliveryTerms: quote.deliveryTerms,
      ...(rfqScope === 'local'
        ? { localDeliveryMethod: quote.deliveryTerms || 'توصيل مباشر للمصنع / Direct Factory Delivery' }
        : {}),
      shippingAddress: activeFactory.address || activeFactory.city || '',
      items: [
        {
          name: rfq.items?.[0]?.name || rfq.title,
          quantity: quote.quantity,
          unit: rfq.items?.[0]?.unit || 'Unit',
          unitPrice: quote.unitPrice,
          discount: quote.discount,
          tax: quote.taxAmount,
          total: quote.totalAmount,
        },
      ],
      notes: `Awarded from ${rfq.referenceNumber}`,
    });

    await refreshWorkspace();
    showToast(isRtl ? `تم ترسية العرض وإصدار أمر الشراء ${poRef}` : `Quote awarded & PO ${poRef} generated`);
    navigate('/purchase-orders');
  };

  const quotes = activeRfq?.quotes || [];
  const lowestTotal = quotes.length > 0 ? Math.min(...quotes.map((q) => q.totalAmount)) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${t('nav.procurement')} / ${t('nav.rfqs')}`}
        title={t('nav.rfqs')}
        description={
          isRtl
            ? 'استدراج عروض أسعار من عدة موردين ومقارنتها جنباً إلى جنب مع إبراز الخيار الأقل تكلفة وترسيتها لأمر شراء.'
            : 'Solicit multi-vendor quotes, compare landed terms side-by-side with lowest-cost visibility, and award to Purchase Order.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildRfqsReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus className="w-4 h-4" />}>
              {isRtl ? 'طلب عروض جديد (RFQ)' : 'New RFQ'}
            </Button>
          </>
        }
      />

      <ScopeFilterStrip value={scopeFilter} onChange={setScopeFilter} counts={scopeCounts} />

      {filteredRfqs.length === 0 ? (
        <EmptyState
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)} icon={<Plus className="w-4 h-4" />}>
              {isRtl ? 'إنشاء أول طلب عروض' : 'Create First RFQ'}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* RFQ Selector Column (Horizontal Scroll Strip on Mobile, Vertical List on Desktop) */}
          <Surface className="lg:col-span-4 space-y-2.5">
            <div className="text-xs font-bold text-slate-500">
              {isRtl ? 'طلبات عروض الأسعار' : 'Active RFQs'} ({filteredRfqs.length})
            </div>
            <div className="flex lg:flex-col gap-2.5 overflow-x-auto lg:overflow-visible no-scrollbar pb-1 lg:pb-0 snap-x">
              {filteredRfqs.map((rfq) => {
                const selected = rfq.id === activeRfq?.id;
                return (
                  <button
                    key={rfq.id}
                    type="button"
                    onClick={() => setActiveRfqId(rfq.id)}
                    className={`min-w-[235px] lg:min-w-0 w-[235px] lg:w-full shrink-0 snap-start text-start p-3 rounded-xl border transition-colors touch-manipulation cursor-pointer ${
                      selected
                        ? 'border-[#2563EB] bg-blue-50/50 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rfq.referenceNumber}
                        </span>
                        <ScopeLabel scope={rfq.purchaseScope} />
                      </div>
                      <StatusLabel status={rfq.status} />
                    </div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1 line-clamp-2">
                      {rfq.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1.5 font-mono">
                      {rfq.quotes?.length || 0} {isRtl ? 'عروض مسجلة' : 'quotes'} · {rfq.deadline || '—'}
                    </div>
                  </button>
                );
              })}
            </div>
          </Surface>

          {/* Visual Side-by-Side Comparison Matrix */}
          <Surface className="lg:col-span-8 space-y-5">
            {activeRfq && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-[#2563EB]">{activeRfq.referenceNumber}</span>
                      <ScopeLabel scope={activeRfq.purchaseScope} />
                      <StatusLabel status={activeRfq.status} />
                    </div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white mt-1">{activeRfq.title}</h2>
                  </div>
                  {activeRfq.status !== 'closed' && activeRfq.status !== 'cancelled' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const isLocalRfq = resolveScope(activeRfq.purchaseScope) === 'local';
                        setQuoteForm((prev) => ({
                          ...prev,
                          quantity: activeRfq.items?.[0]?.quantity || 10,
                          leadTimeDays: isLocalRfq ? 3 : 20,
                          paymentTerms: isLocalRfq ? 'تحويل بنكي محلي — آجل 30 يوم' : '30% Adv / 70% B/L',
                          deliveryTerms: isLocalRfq ? 'توصيل مباشر للمصنع' : 'CIF',
                          originCountry: isLocalRfq ? (activeFactory?.city || 'محلي') : '',
                        }));
                        setQuoteModalOpen(true);
                      }}
                      icon={<Plus className="w-4 h-4" />}
                    >
                      {isRtl ? 'إضافة عرض مورد' : 'Add Supplier Quote'}
                    </Button>
                  )}
                </div>

                {quotes.length === 0 ? (
                  <EmptyState
                    title={isRtl ? 'لم تُسجل عروض أسعار بعد' : 'No supplier quotes recorded yet'}
                    description={
                      isRtl
                        ? 'أضف عرضين أو أكثر من الموردين لتفعيل جدول المقارنة المباشر.'
                        : 'Add two or more supplier quotes to compare unit price, freight, lead time, and payment terms.'
                    }
                    action={
                      <Button size="sm" onClick={() => setQuoteModalOpen(true)} icon={<Scale className="w-4 h-4" />}>
                        {isRtl ? 'تسجيل أول عرض مورد' : 'Record First Quote'}
                      </Button>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {quotes.map((q) => {
                      const isLowest = lowestTotal !== null && q.totalAmount === lowestTotal;
                      const isAwarded = activeRfq.selectedQuoteId === q.id;
                      return (
                        <div
                          key={q.id}
                          className={`rounded-xl border p-4 flex flex-col justify-between space-y-4 ${
                            isAwarded
                              ? 'border-[#0F9D80] bg-emerald-50/30 dark:bg-emerald-950/15'
                              : isLowest
                              ? 'border-[#2563EB] bg-blue-50/25 dark:bg-blue-950/15'
                              : 'border-slate-200 dark:border-slate-800'
                          }`}
                        >
                          <div className="space-y-3">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-semibold text-slate-500">
                                  {q.originCountry || '—'}
                                </span>
                                {isAwarded ? (
                                  <span className="text-[11px] font-bold text-[#0F9D80] inline-flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {isRtl ? 'معتمد' : 'Awarded'}
                                  </span>
                                ) : isLowest ? (
                                  <span className="text-[11px] font-bold text-[#2563EB]">
                                    {isRtl ? 'الأقل تكلفة' : 'Lowest Cost'}
                                  </span>
                                ) : null}
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                                {q.supplierName}
                              </h3>
                            </div>

                            <div className="py-2 border-y border-slate-200 dark:border-slate-800">
                              <div className="text-[11px] text-slate-500">{isRtl ? 'الإجمالي النهائي' : 'Total Evaluated Cost'}</div>
                              <div className="text-xl font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                                {formatMoney(q.totalAmount, q.currency)}
                              </div>
                            </div>

                            <dl className="space-y-1.5 text-xs">
                              <div className="flex justify-between">
                                <dt className="text-slate-500">{isRtl ? 'سعر الوحدة' : 'Unit Price'}</dt>
                                <dd className="font-mono font-semibold">{formatMoney(q.unitPrice, q.currency)} × {q.quantity}</dd>
                              </div>
                              <div className="flex justify-between">
                                <dt className="text-slate-500">
                                  {resolveScope(activeRfq.purchaseScope) === 'local'
                                    ? (isRtl ? 'التوصيل المحلي' : 'Local Delivery')
                                    : (isRtl ? 'الشحن المتوقع' : 'Est. Freight')}
                                </dt>
                                <dd className="font-mono">{formatMoney(q.shippingCost, q.currency)}</dd>
                              </div>
                              {q.taxAmount > 0 && (
                                <div className="flex justify-between">
                                  <dt className="text-slate-500">{isRtl ? 'الضريبة (VAT)' : 'VAT / Tax'}</dt>
                                  <dd className="font-mono">{formatMoney(q.taxAmount, q.currency)}</dd>
                                </div>
                              )}
                              <div className="flex justify-between">
                                <dt className="text-slate-500">{isRtl ? 'الخصم' : 'Discount'}</dt>
                                <dd className="font-mono text-emerald-600">-{formatMoney(q.discount, q.currency)}</dd>
                              </div>
                              <div className="flex justify-between">
                                <dt className="text-slate-500">{isRtl ? 'مدة التجهيز' : 'Lead Time'}</dt>
                                <dd className="font-mono">{q.leadTimeDays} {t('common.days')}</dd>
                              </div>
                              <div className="flex justify-between">
                                <dt className="text-slate-500">{isRtl ? 'الدفع' : 'Payment'}</dt>
                                <dd className="truncate max-w-[130px]">{q.paymentTerms}</dd>
                              </div>
                              <div className="flex justify-between">
                                <dt className="text-slate-500">
                                  {resolveScope(activeRfq.purchaseScope) === 'local'
                                    ? (isRtl ? 'التسليم' : 'Delivery')
                                    : 'Incoterms'}
                                </dt>
                                <dd className="truncate max-w-[130px]">{q.deliveryTerms}</dd>
                              </div>
                            </dl>
                          </div>

                          {activeRfq.status !== 'awarded' && (
                            <Button
                              size="sm"
                              variant={isLowest ? 'primary' : 'outline'}
                              className="w-full"
                              icon={<Award className="w-3.5 h-3.5" />}
                              onClick={() => void handleAwardAndCreatePO(activeRfq, q)}
                            >
                              {isRtl ? 'اعتماد وإصدار أمر شراء' : 'Award & Create PO'}
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </Surface>
        </div>
      )}

      {/* Create RFQ Modal */}
      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setSearchParams({});
        }}
        title={isRtl ? 'إنشاء طلب عروض أسعار (RFQ)' : 'Create Request for Quotation (RFQ)'}
        size="lg"
      >
        <form onSubmit={handleCreateRfq} className="space-y-4">
          <ScopeToggle value={rfqForm.purchaseScope} onChange={handleRfqScopeChange} />
          <Field label={isRtl ? 'عنوان طلب العروض' : 'RFQ Title'} required>
            <input className={inputClass} value={rfqForm.title} onChange={(e) => setRfqForm({ ...rfqForm, title: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={isRtl ? 'الصنف الرئيسي' : 'Primary Item'}>
              <input className={inputClass} value={rfqForm.itemName} onChange={(e) => setRfqForm({ ...rfqForm, itemName: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'الكمية' : 'Quantity'}>
              <input type="number" className={inputClass} value={rfqForm.quantity} onChange={(e) => setRfqForm({ ...rfqForm, quantity: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'آخر موعد لاستلام العروض' : 'Submission Deadline'}>
              <input type="date" className={inputClass} value={rfqForm.deadline} onChange={(e) => setRfqForm({ ...rfqForm, deadline: e.target.value })} />
            </Field>
            <Field label={t('common.currency')}>
              <select className={inputClass} value={rfqForm.currency} onChange={(e) => setRfqForm({ ...rfqForm, currency: e.target.value })}>
                <option value="YER">YER — ر.ي</option>
                <option value="SAR">SAR</option>
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
                <option value="CNY">CNY</option>
              </select>
            </Field>
            <Field label={rfqForm.purchaseScope === 'local' ? (isRtl ? 'طريقة التسليم المحلي' : 'Local Delivery Terms') : 'Incoterms'}>
              <input className={inputClass} value={rfqForm.deliveryTerms} onChange={(e) => setRfqForm({ ...rfqForm, deliveryTerms: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'شروط الدفع' : 'Payment Terms'}>
              <input className={inputClass} value={rfqForm.paymentTerms} onChange={(e) => setRfqForm({ ...rfqForm, paymentTerms: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setCreateOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Quote Modal */}
      <Modal
        open={quoteModalOpen}
        onClose={() => setQuoteModalOpen(false)}
        title={isRtl ? 'تسجيل عرض سعر من مورد' : 'Record Supplier Quotation'}
        size="lg"
      >
        <form onSubmit={handleAddQuote} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={isRtl ? 'المورد' : 'Supplier'} required>
              <input
                list="rfq-suppliers-list"
                className={inputClass}
                value={quoteForm.supplierName}
                onChange={(e) => setQuoteForm({ ...quoteForm, supplierName: e.target.value })}
                required
              />
              <datalist id="rfq-suppliers-list">
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.companyName} />
                ))}
              </datalist>
            </Field>
            <Field
              label={
                activeRfq && resolveScope(activeRfq.purchaseScope) === 'local'
                  ? (isRtl ? 'المدينة / المنطقة' : 'City / Region')
                  : (isRtl ? 'بلد المنشأ' : 'Country of Origin')
              }
            >
              <input className={inputClass} value={quoteForm.originCountry} onChange={(e) => setQuoteForm({ ...quoteForm, originCountry: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'سعر الوحدة' : 'Unit Price'} required>
              <input type="number" step="0.01" className={inputClass} value={quoteForm.unitPrice} onChange={(e) => setQuoteForm({ ...quoteForm, unitPrice: Number(e.target.value) })} required />
            </Field>
            <Field label={isRtl ? 'الكمية' : 'Quantity'} required>
              <input type="number" className={inputClass} value={quoteForm.quantity} onChange={(e) => setQuoteForm({ ...quoteForm, quantity: Number(e.target.value) })} required />
            </Field>
            <Field
              label={
                activeRfq && resolveScope(activeRfq.purchaseScope) === 'local'
                  ? (isRtl ? 'تكلفة التوصيل المحلي' : 'Local Delivery Fee')
                  : (isRtl ? 'تكلفة الشحن المتوقعة' : 'Estimated Shipping')
              }
            >
              <input type="number" step="0.01" className={inputClass} value={quoteForm.shippingCost} onChange={(e) => setQuoteForm({ ...quoteForm, shippingCost: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'ضريبة القيمة المضافة (VAT)' : 'VAT / Tax Amount'}>
              <input type="number" step="0.01" className={inputClass} value={quoteForm.taxAmount} onChange={(e) => setQuoteForm({ ...quoteForm, taxAmount: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'الخصم' : 'Discount'}>
              <input type="number" step="0.01" className={inputClass} value={quoteForm.discount} onChange={(e) => setQuoteForm({ ...quoteForm, discount: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'مدة التجهيز (أيام)' : 'Lead Time (Days)'}>
              <input type="number" className={inputClass} value={quoteForm.leadTimeDays} onChange={(e) => setQuoteForm({ ...quoteForm, leadTimeDays: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'شروط الدفع' : 'Payment Terms'}>
              <input className={inputClass} value={quoteForm.paymentTerms} onChange={(e) => setQuoteForm({ ...quoteForm, paymentTerms: e.target.value })} />
            </Field>
            <Field
              label={
                activeRfq && resolveScope(activeRfq.purchaseScope) === 'local'
                  ? (isRtl ? 'طريقة التسليم' : 'Delivery Method')
                  : 'Incoterms'
              }
            >
              <input className={inputClass} value={quoteForm.deliveryTerms} onChange={(e) => setQuoteForm({ ...quoteForm, deliveryTerms: e.target.value })} />
            </Field>
          </div>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setQuoteModalOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
