import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Plus,
  Search,
  Download,
  Printer,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  createFactoryDoc,
  updateFactoryDoc,
  exportToCsv,
  formatMoney,
} from '../../services/erpService';
import { buildPaymentsFinanceReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { PaymentExpenseRecord } from '../../types/erp';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  StatusLabel,
  Modal,
  Field,
  inputClass,
  EmptyState,
  SkeletonRows,
} from '../../components/ui/DesignSystem';

const EXPENSE_CATEGORIES = [
  'freight',
  'insurance',
  'customs',
  'port_fees',
  'broker_fees',
  'inland_transport',
  'inspection',
  'bank_charges',
  'storage',
  'other',
] as const;

const PAYMENT_STATUSES: PaymentExpenseRecord['status'][] = [
  'scheduled',
  'due',
  'partially_paid',
  'paid',
  'overdue',
  'cancelled',
  'refunded',
];

export const PaymentsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const defaultCurrency = activeFactory?.defaultCurrency || 'USD';
  const rates = activeFactory?.settings?.exchangeRates || { USD: 1, YER: 535, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 };

  const [tab, setTab] = useState<'all' | 'payment' | 'expense'>('all');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    recordType: 'payment' as 'payment' | 'expense',
    referenceNumber: '',
    category: 'freight',
    paymentType: 'advance',
    supplierId: '',
    supplierName: '',
    poId: '',
    shipmentId: '',
    amount: '',
    currency: defaultCurrency,
    exchangeRate: '1',
    paymentDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'Bank Wire / SWIFT',
    accountName: '',
    transferRef: '',
    status: 'due' as PaymentExpenseRecord['status'],
    allocationMethod: 'value' as 'value' | 'quantity' | 'weight' | 'volume' | 'manual',
    notes: '',
  });

  const filtered = useMemo(() => {
    return data.payments.filter((p) => {
      if (tab !== 'all' && p.recordType !== tab) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        p.referenceNumber.toLowerCase().includes(q) ||
        (p.supplierName || '').toLowerCase().includes(q) ||
        (p.poReference || '').toLowerCase().includes(q) ||
        (p.shipmentRef || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q)
      );
    });
  }, [data.payments, tab, search]);

  const metrics = useMemo(() => {
    const paidPayments = data.payments
      .filter((p) => p.recordType === 'payment' && p.status === 'paid')
      .reduce((s, p) => s + (p.baseAmount ?? p.amount), 0);
    const duePayments = data.payments
      .filter((p) => ['due', 'scheduled', 'overdue', 'partially_paid'].includes(p.status))
      .reduce((s, p) => s + (p.baseAmount ?? p.amount), 0);
    const totalExpenses = data.payments
      .filter((p) => p.recordType === 'expense' && p.status !== 'cancelled')
      .reduce((s, p) => s + (p.baseAmount ?? p.amount), 0);
    const overdueCount = data.payments.filter((p) => p.status === 'overdue').length;
    return { paidPayments, duePayments, totalExpenses, overdueCount };
  }, [data.payments]);

  const openModal = (type: 'payment' | 'expense') => {
    const nextNum = String(data.payments.length + 1).padStart(4, '0');
    setForm({
      recordType: type,
      referenceNumber: `${type === 'payment' ? 'PAY' : 'EXP'}-${new Date().getFullYear()}-${nextNum}`,
      category: 'freight',
      paymentType: 'advance',
      supplierId: '',
      supplierName: '',
      poId: '',
      shipmentId: '',
      amount: '',
      currency: defaultCurrency,
      exchangeRate: '1',
      paymentDate: new Date().toISOString().slice(0, 10),
      dueDate: new Date().toISOString().slice(0, 10),
      paymentMethod: 'Bank Wire / SWIFT',
      accountName: '',
      transferRef: '',
      status: 'due',
      allocationMethod: 'value',
      notes: '',
    });
    setCreateOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    openModal('payment');
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleCurrencyChange = (currency: string) => {
    const baseRate = rates[defaultCurrency] || 1;
    const targetRate = rates[currency] || 1;
    const computed = currency === defaultCurrency ? 1 : Number((baseRate / targetRate).toFixed(4));
    setForm((prev) => ({ ...prev, currency, exchangeRate: String(computed) }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory) return;
    const amountNum = Number(form.amount);
    if (!form.referenceNumber.trim() || !Number.isFinite(amountNum) || amountNum < 0) {
      showToast(isAr ? 'أدخل مبلغاً صحيحاً' : 'Enter a valid amount', 'error');
      return;
    }
    const rate = Number(form.exchangeRate) || 1;
    const po = data.purchaseOrders.find((o) => o.id === form.poId);
    const sh = data.shipments.find((s) => s.id === form.shipmentId);
    const sup = data.suppliers.find((sp) => sp.id === form.supplierId);

    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'payments', {
        referenceNumber: form.referenceNumber.trim().slice(0, 50),
        recordType: form.recordType,
        category: form.recordType === 'expense' ? form.category : 'supplier_payment',
        paymentType: form.recordType === 'payment' ? form.paymentType : 'expense',
        supplierId: sup?.id || po?.supplierId || '',
        supplierName: (sup?.companyName || po?.supplierName || form.supplierName).trim().slice(0, 160),
        poId: po?.id || '',
        poReference: po?.referenceNumber || '',
        shipmentId: sh?.id || '',
        shipmentRef: sh?.referenceNumber || '',
        amount: amountNum,
        currency: form.currency,
        exchangeRate: rate,
        baseAmount: Number((amountNum * rate).toFixed(2)),
        paymentDate: form.paymentDate,
        dueDate: form.dueDate,
        paymentMethod: form.paymentMethod.slice(0, 60),
        accountName: form.accountName.trim().slice(0, 120),
        transferRef: form.transferRef.trim().slice(0, 100),
        status: form.status,
        allocationMethod: form.allocationMethod,
        notes: form.notes.trim().slice(0, 1500),
      });
      await refreshWorkspace();
      setCreateOpen(false);
      showToast(
        form.recordType === 'payment'
          ? isAr ? 'تم تسجيل الدفعة المالية بنجاح' : 'Payment recorded'
          : isAr ? 'تم تسجيل مصروف الاستيراد بنجاح' : 'Import expense recorded',
        'success',
      );
    } catch {
      showToast(isAr ? 'فشل الحفظ' : 'Failed to save record', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkPaid = async (rec: PaymentExpenseRecord) => {
    if (!activeFactory || ['paid', 'cancelled', 'refunded'].includes(rec.status)) return;
    try {
      await updateFactoryDoc(
        activeFactory.id,
        'payments',
        rec.id,
        {
          status: 'paid',
          paymentDate: new Date().toISOString().slice(0, 10),
        },
        {
          ar: `اعتماد سداد السجل المالي ${rec.referenceNumber}`,
          en: `Marked financial record ${rec.referenceNumber} as paid`,
          ref: rec.referenceNumber,
        },
      );
      await refreshWorkspace();
      showToast(isAr ? 'تم توثيق السداد وإقفال القيد المالي' : 'Marked paid & locked financial record', 'success');
    } catch {
      showToast(isAr ? 'فشل تحديث السجل' : 'Failed to update payment', 'error');
    }
  };

  const handlePrintVoucher = (rec: PaymentExpenseRecord) => {
    setPrintDocument({
      docType: 'payment_voucher',
      titleAr: rec.recordType === 'payment' ? 'سند صرف / دفعة مورد' : 'سند مصروف استيراد وشحن',
      titleEn: rec.recordType === 'payment' ? 'Supplier Payment Voucher' : 'Import Expense Voucher',
      referenceNumber: rec.referenceNumber,
      issueDate: rec.paymentDate || rec.dueDate || new Date().toISOString().slice(0, 10),
      partyName: rec.supplierName || rec.category || '-',
      partyMeta: `${rec.poReference ? `PO: ${rec.poReference}` : ''} ${rec.shipmentRef ? `| SHP: ${rec.shipmentRef}` : ''}`,
      currency: rec.currency,
      summaryRows: [
        { labelAr: 'المبلغ بالعملة الأصلية', labelEn: 'Transaction Amount', value: formatMoney(rec.amount, rec.currency) },
        { labelAr: 'سعر الصرف التاريخي المثبت', labelEn: 'Locked Exchange Rate', value: String(rec.exchangeRate ?? 1) },
        { labelAr: `القيمة المعادلة (${defaultCurrency})`, labelEn: `Base Value (${defaultCurrency})`, value: formatMoney(rec.baseAmount ?? rec.amount, defaultCurrency) },
        { labelAr: 'طريقة الدفع / الحساب', labelEn: 'Method / Account', value: `${rec.paymentMethod || '-'} ${rec.accountName ? `(${rec.accountName})` : ''}` },
        { labelAr: 'مرجع الحوالة / الحالة', labelEn: 'Transfer Ref / Status', value: `${rec.transferRef || '-'} — ${rec.status.toUpperCase()}` },
      ],
      notes: rec.notes,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.payments')}`}
        title={isAr ? 'الدفعات المالية ومصاريف الاستيراد' : 'Payments & Import Expenses'}
        description={
          isAr
            ? 'دفتر موحد لدفعات الموردين ومصاريف الشحن والتخليص مع تثبيت سعر الصرف التاريخي وعدم قابلية تعديل القيود المسددة.'
            : 'Unified ledger for supplier payments and import expenses with locked historical FX rates and financial immutability.'
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={() =>
                exportToCsv(
                  'payments_and_expenses',
                  filtered.map((p) => ({
                    Reference: p.referenceNumber,
                    Type: p.recordType,
                    Category: p.category || p.paymentType || '',
                    Supplier: p.supplierName || '',
                    PO: p.poReference || '',
                    Shipment: p.shipmentRef || '',
                    Amount: p.amount,
                    Currency: p.currency,
                    ExchangeRate: p.exchangeRate ?? 1,
                    BaseAmount: p.baseAmount ?? p.amount,
                    Status: p.status,
                    PaymentDate: p.paymentDate || '',
                    DueDate: p.dueDate || '',
                  })),
                )
              }
            >
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildPaymentsFinanceReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button variant="secondary" size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => openModal('expense')}>
              {isAr ? 'مصروف استيراد' : 'Add Expense'}
            </Button>
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => openModal('payment')}>
              {isAr ? 'دفعة مورد' : 'Record Payment'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label={isAr ? 'دفعات موردين مسددة' : 'Paid to Suppliers'}
          value={formatMoney(metrics.paidPayments, defaultCurrency)}
          accent="teal"
        />
        <MetricTile
          label={isAr ? 'مستحقات وجدول سداد قادم' : 'Due / Scheduled'}
          value={formatMoney(metrics.duePayments, defaultCurrency)}
          accent="amber"
        />
        <MetricTile
          label={isAr ? 'إجمالي مصاريف الاستيراد' : 'Total Import Expenses'}
          value={formatMoney(metrics.totalExpenses, defaultCurrency)}
          accent="blue"
        />
        <MetricTile
          label={isAr ? 'دفعات متأخرة' : 'Overdue Items'}
          value={metrics.overdueCount}
          accent={metrics.overdueCount > 0 ? 'red' : 'navy'}
        />
      </div>

      <Surface>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
            {(['all', 'payment', 'expense'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === k
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {k === 'all'
                  ? isAr ? 'الكل' : 'All Ledger'
                  : k === 'payment'
                  ? isAr ? 'دفعات الموردين' : 'Supplier Payments'
                  : isAr ? 'مصاريف الاستيراد' : 'Import Expenses'}
              </button>
            ))}
          </div>
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث بالمرجع، المورد، PO، أو الشحنة...' : 'Search ref, supplier, PO, shipment...'}
              className={`${inputClass} ps-9`}
            />
          </div>
        </div>
      </Surface>

      <Surface padding={false}>
        {loadingWorkspace ? (
          <div className="p-5"><SkeletonRows rows={5} /></div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={isAr ? 'لا توجد قيود مالية مطابقة' : 'No financial entries found'}
              description={isAr ? 'سجّل دفعات الموردين أو مصاريف الشحن والجمارك لحساب التكلفة الواصلة تلقائياً.' : 'Record supplier payments or import expenses to feed your landed cost calculations.'}
            />
          </div>
        ) : (
          <>
            {/* Mobile Financial Ledger Cards */}
            <div className="md:hidden space-y-3 p-3.5">
              {filtered.map((p) => {
                const locked = ['paid', 'cancelled', 'refunded'].includes(p.status);
                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{p.referenceNumber}</span>
                          {locked && <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
                        </div>
                        <div className="text-xs text-slate-500">
                          {p.recordType === 'payment'
                            ? isAr ? 'دفعة مورد' : 'Supplier Payment'
                            : isAr ? 'مصروف استيراد' : 'Import Expense'}
                          {' · '}
                          <span className="font-mono">{p.paymentDate || p.dueDate || '-'}</span>
                        </div>
                      </div>
                      <StatusLabel status={p.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'الطرف / البند' : 'Party / Category'}</div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {p.supplierName || p.category || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{p.paymentMethod || '-'}</div>
                      </div>
                      <div className="text-end min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'المبلغ' : 'Amount'}</div>
                        <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatMoney(p.amount, p.currency)}
                        </div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-500">
                          ≈ {formatMoney(p.baseAmount ?? p.amount, defaultCurrency)}
                        </div>
                      </div>
                    </div>

                    {(p.poReference || p.shipmentRef) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono bg-slate-50 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-lg">
                        {p.poReference && <span className="text-slate-600 dark:text-slate-300">{p.poReference}</span>}
                        {p.shipmentRef && <span className="text-blue-600 dark:text-blue-400">{p.shipmentRef}</span>}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {!locked && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                          onClick={() => handleMarkPaid(p)}
                        >
                          {isAr ? 'اعتماد السداد' : 'Mark Paid'}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className={locked ? 'flex-1' : 'min-w-[44px]'}
                        icon={<Printer className="w-4 h-4" />}
                        onClick={() => handlePrintVoucher(p)}
                        aria-label="Print Voucher"
                      >
                        {locked ? (isAr ? 'طباعة السند' : 'Print Voucher') : undefined}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500">
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'المرجع / النوع' : 'Ref / Type'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الطرف / البند' : 'Party / Category'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الربط' : 'Linked To'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'المبلغ' : 'Amount'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? `المعادل (${defaultCurrency})` : `Base (${defaultCurrency})`}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'التاريخ' : 'Date'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((p) => {
                    const locked = ['paid', 'cancelled', 'refunded'].includes(p.status);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                            {p.referenceNumber}
                            {locked && <Lock className="w-3 h-3 text-slate-400" />}
                          </div>
                          <div className="text-xs text-slate-500">
                            {p.recordType === 'payment'
                              ? isAr ? 'دفعة مورد' : 'Payment'
                              : isAr ? 'مصروف استيراد' : 'Expense'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {p.supplierName || p.category || '-'}
                          </div>
                          <div className="text-xs text-slate-500">{p.paymentMethod || '-'}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                          <div>{p.poReference || '-'}</div>
                          <div className="text-blue-600 dark:text-blue-400">{p.shipmentRef || ''}</div>
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatMoney(p.baseAmount ?? p.amount, defaultCurrency)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {p.paymentDate || p.dueDate || '-'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel status={p.status} />
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1">
                            {!locked && (
                              <Button
                                variant="ghost"
                                size="sm"
                                icon={<CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                                onClick={() => handleMarkPaid(p)}
                              >
                                {isAr ? 'سداد' : 'Pay'}
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Printer className="w-3.5 h-3.5" />}
                              onClick={() => handlePrintVoucher(p)}
                            />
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

      {/* Create Payment / Expense Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={
          form.recordType === 'payment'
            ? isAr ? 'تسجيل دفعة مورد جديدة' : 'Record Supplier Payment'
            : isAr ? 'تسجيل مصروف استيراد / شحن جديد' : 'Record Import Expense'
        }
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'رقم السند' : 'Voucher Ref'} required>
              <input
                required
                value={form.referenceNumber}
                onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            {form.recordType === 'expense' ? (
              <Field label={isAr ? 'تصنيف المصروف' : 'Expense Category'}>
                <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputClass}>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label={isAr ? 'نوع الدفعة' : 'Payment Type'}>
                <select value={form.paymentType} onChange={(e) => setForm({ ...form, paymentType: e.target.value })} className={inputClass}>
                  <option value="advance">{isAr ? 'دفعة مقدمة' : 'Advance Payment'}</option>
                  <option value="milestone">{isAr ? 'دفعة مرحلية / ضد B/L' : 'Milestone / Against B/L'}</option>
                  <option value="final">{isAr ? 'دفعة نهائية' : 'Final Settlement'}</option>
                  <option value="lc">{isAr ? 'اعتماد مستندي LC' : 'Letter of Credit (LC)'}</option>
                </select>
              </Field>
            )}
            <Field label={isAr ? 'الحالة' : 'Status'}>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as PaymentExpenseRecord['status'] })}
                className={inputClass}
              >
                {PAYMENT_STATUSES.map((st) => (
                  <option key={st} value={st}>{t(`status.${st}`, st)}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'المورد' : 'Supplier'}>
              <select
                value={form.supplierId}
                onChange={(e) => {
                  const sup = data.suppliers.find((s) => s.id === e.target.value);
                  setForm({ ...form, supplierId: e.target.value, supplierName: sup?.companyName || '' });
                }}
                className={inputClass}
              >
                <option value="">{isAr ? '— اختر مورداً —' : '— Select Supplier —'}</option>
                {data.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.companyName}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'أمر الشراء PO' : 'Purchase Order'}>
              <select value={form.poId} onChange={(e) => setForm({ ...form, poId: e.target.value })} className={inputClass}>
                <option value="">{isAr ? '— اختياري —' : '— Optional —'}</option>
                {data.purchaseOrders.map((po) => (
                  <option key={po.id} value={po.id}>{po.referenceNumber} — {po.supplierName}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'الشحنة المرتبطة' : 'Linked Shipment'}>
              <select value={form.shipmentId} onChange={(e) => setForm({ ...form, shipmentId: e.target.value })} className={inputClass}>
                <option value="">{isAr ? '— اختياري —' : '— Optional —'}</option>
                {data.shipments.map((sh) => (
                  <option key={sh.id} value={sh.id}>{sh.referenceNumber}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label={isAr ? 'المبلغ' : 'Amount'} required>
              <input
                type="number"
                required
                min="0"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'العملة' : 'Currency'}>
              <select value={form.currency} onChange={(e) => handleCurrencyChange(e.target.value)} className={inputClass}>
                {['YER', 'USD', 'SAR', 'EUR', 'AED', 'CNY', 'GBP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? `سعر الصرف إلى ${defaultCurrency}` : `FX Rate to ${defaultCurrency}`}>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                value={form.exchangeRate}
                onChange={(e) => setForm({ ...form, exchangeRate: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'تاريخ الاستحقاق / السداد' : 'Due / Payment Date'}>
              <input
                type="date"
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value, dueDate: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'طريقة الدفع' : 'Payment Method'}>
              <input value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'مرجع الحوالة / SWIFT' : 'Transfer / SWIFT Ref'}>
              <input value={form.transferRef} onChange={(e) => setForm({ ...form, transferRef: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'طريقة التوزيع على الأصناف' : 'Landed Cost Allocation'}>
              <select
                value={form.allocationMethod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    allocationMethod: e.target.value as 'value' | 'quantity' | 'weight' | 'volume' | 'manual',
                  })
                }
                className={inputClass}
              >
                <option value="value">{isAr ? 'حسب القيمة' : 'By Value'}</option>
                <option value="quantity">{isAr ? 'حسب الكمية' : 'By Quantity'}</option>
                <option value="weight">{isAr ? 'حسب الوزن' : 'By Weight'}</option>
                <option value="manual">{isAr ? 'بالتساوي / يدوي' : 'Equal / Manual'}</option>
              </select>
            </Field>
          </div>

          <Field label={isAr ? 'ملاحظات' : 'Notes'}>
            <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
