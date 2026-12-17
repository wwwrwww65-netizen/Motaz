import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Download, Search, Star, LayoutGrid, List } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, exportToCsv, formatMoney, updateFactoryDoc } from '../../services/erpService';
import { buildSuppliersReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { ProcurementScope, Supplier, SupplierEvaluation } from '../../types/erp';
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

export const SuppliersPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, activeFactory, data, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const isRtl = language === 'ar';

  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [scopeFilter, setScopeFilter] = useState<'all' | ProcurementScope>('all');
  const [searchText, setSearchText] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    setModalOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams]);
  const [profileSupplier, setProfileSupplier] = useState<Supplier | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'orders' | 'evaluations'>('overview');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    supplierScope: 'local' as ProcurementScope,
    supplierCode: `SUP-LOC-${Math.floor(100 + Math.random() * 900)}`,
    companyName: '',
    tradeName: '',
    country: activeFactory?.country || 'المملكة العربية السعودية / Saudi Arabia',
    city: activeFactory?.city || '',
    address: '',
    website: '',
    phone: '',
    email: '',
    contactPerson: '',
    supplierType: 'مورد محلي / Local Supplier',
    taxNumber: '',
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    defaultCurrency: 'SAR',
    leadTimeDays: 3,
    notes: '',
  });

  const handleScopeSwitch = (nextScope: ProcurementScope) => {
    const rnd = Math.floor(100 + Math.random() * 900);
    if (nextScope === 'local') {
      setForm((prev) => ({
        ...prev,
        supplierScope: 'local',
        supplierCode: prev.supplierCode.startsWith('SUP-') ? `SUP-LOC-${rnd}` : prev.supplierCode,
        country: activeFactory?.country || 'المملكة العربية السعودية / Saudi Arabia',
        city: activeFactory?.city || prev.city,
        supplierType: 'مورد محلي / Local Supplier',
        paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
        deliveryTerms: 'توصيل مباشر لمستودع المصنع',
        defaultCurrency: activeFactory?.defaultCurrency === 'USD' ? 'SAR' : (activeFactory?.defaultCurrency || 'SAR'),
        leadTimeDays: 3,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        supplierScope: 'international',
        supplierCode: prev.supplierCode.startsWith('SUP-') ? `SUP-INT-${rnd}` : prev.supplierCode,
        country: prev.country === (activeFactory?.country || 'المملكة العربية السعودية / Saudi Arabia') ? '' : prev.country,
        supplierType: 'International Manufacturer',
        paymentTerms: '30% Advance / 70% B/L',
        deliveryTerms: 'CIF',
        defaultCurrency: 'USD',
        leadTimeDays: 21,
      }));
    }
  };

  const [evalForm, setEvalForm] = useState({
    quality: 5,
    delivery: 4,
    communication: 5,
    pricing: 4,
    notes: '',
  });

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !form.companyName.trim() || !form.country.trim()) return;
    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'suppliers', {
        ...form,
        leadTimeDays: Number(form.leadTimeDays) || 14,
        status: 'active',
        evaluationsCount: 0,
        avgRating: 0,
        evaluations: [],
      });
      setModalOpen(false);
      setSearchParams({});
      await refreshWorkspace();
      showToast(isRtl ? 'تم إضافة المورد بنجاح' : 'Supplier added successfully');
    } finally {
      setSaving(false);
    }
  };

  const handleAddEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !profileSupplier) return;
    setSaving(true);
    try {
      const nextEval: SupplierEvaluation = {
        id: `ev_${Date.now()}`,
        evaluatorName: user?.displayName || user?.email || 'Reviewer',
        date: new Date().toISOString().slice(0, 10),
        quality: Number(evalForm.quality),
        delivery: Number(evalForm.delivery),
        communication: Number(evalForm.communication),
        pricing: Number(evalForm.pricing),
        notes: evalForm.notes.trim(),
      };
      const allEvals = [...(profileSupplier.evaluations || []), nextEval].slice(-25);
      const avg =
        allEvals.reduce((acc, ev) => acc + (ev.quality + ev.delivery + ev.communication + ev.pricing) / 4, 0) /
        allEvals.length;
      const rounded = Math.round(avg * 10) / 10;

      await updateFactoryDoc(
        activeFactory.id,
        'suppliers',
        profileSupplier.id,
        { evaluations: allEvals, evaluationsCount: allEvals.length, avgRating: rounded },
        {
          ar: `تسجيل تقييم أداء للمورد ${profileSupplier.companyName} (${rounded}/5)`,
          en: `Logged performance review for ${profileSupplier.companyName} (${rounded}/5)`,
          ref: profileSupplier.supplierCode,
        },
      );
      setProfileSupplier({
        ...profileSupplier,
        evaluations: allEvals,
        evaluationsCount: allEvals.length,
        avgRating: rounded,
      });
      setEvalForm({ quality: 5, delivery: 4, communication: 5, pricing: 4, notes: '' });
      await refreshWorkspace();
      showToast(isRtl ? 'تم حفظ التقييم' : 'Evaluation recorded');
    } finally {
      setSaving(false);
    }
  };

  const scopeCounts = useMemo(() => {
    const local = data.suppliers.filter((s) => resolveScope(s.supplierScope) === 'local').length;
    return { all: data.suppliers.length, local, international: data.suppliers.length - local };
  }, [data.suppliers]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return data.suppliers.filter((s) => {
      if (scopeFilter !== 'all' && resolveScope(s.supplierScope) !== scopeFilter) return false;
      if (!q) return true;
      return `${s.supplierCode} ${s.companyName} ${s.country} ${s.city || ''} ${s.contactPerson || ''} ${s.taxNumber || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [data.suppliers, scopeFilter, searchText]);

  const supplierOrderVolume = (supId: string, supName: string) =>
    data.purchaseOrders
      .filter((po) => po.supplierId === supId || po.supplierName === supName)
      .reduce((acc, po) => acc + (po.grandTotal || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${t('nav.suppliersGroup')} / ${t('nav.suppliers')}`}
        title={t('nav.suppliers')}
        description={
          isRtl
            ? 'إدارة الموردين المحليين والدوليين، شروط الدفع والتسليم Incoterms، سجل التعاملات وتقييم الأداء الموثق.'
            : 'Manage domestic and international suppliers, payment/delivery terms, order history, and verified performance reviews.'
        }
        actions={
          <>
            <div className="hidden md:flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-2 rounded-md cursor-pointer ${viewMode === 'table' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-2 rounded-md cursor-pointer ${viewMode === 'cards' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'}`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={() =>
                exportToCsv(
                  'suppliers.csv',
                  filtered.map((s) => ({
                    Code: s.supplierCode,
                    Scope: resolveScope(s.supplierScope),
                    Company: s.companyName,
                    TaxNumber: s.taxNumber || '',
                    Country: s.country,
                    City: s.city || '',
                    Contact: s.contactPerson || '',
                    Email: s.email || '',
                    Terms: s.paymentTerms || '',
                    Rating: s.evaluationsCount ? s.avgRating : 'N/A',
                  })),
                )
              }
            >
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildSuppliersReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button size="sm" onClick={() => setModalOpen(true)} icon={<Plus className="w-4 h-4" />}>
              {t('common.create')}
            </Button>
          </>
        }
      />

      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <ScopeFilterStrip value={scopeFilter} onChange={setScopeFilter} counts={scopeCounts} />
          <div className="relative w-full sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute top-3.5 start-3.5" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder={isRtl ? 'بحث باسم المورد، الرمز أو الرقم الضريبي...' : 'Search by supplier, code, or VAT...'}
              className={`${inputClass} ps-10`}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            action={
              <Button size="sm" onClick={() => setModalOpen(true)} icon={<Plus className="w-4 h-4" />}>
                {t('common.create')}
              </Button>
            }
          />
        ) : (
          <>
            {/* Mobile Automatic Card List (never forces horizontal scroll on phone) */}
            <div className={viewMode === 'cards' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5' : 'md:hidden space-y-2.5'}>
              {filtered.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setProfileSupplier(s);
                    setProfileTab('overview');
                  }}
                  className="w-full text-start p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500/50 active:bg-slate-50 dark:active:bg-slate-800/50 cursor-pointer space-y-2.5 touch-manipulation transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-400">{s.supplierCode}</span>
                        <ScopeLabel scope={s.supplierScope} />
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">{s.companyName}</h3>
                    </div>
                    <StatusLabel status={s.status} />
                  </div>
                  <div className="text-xs text-slate-500">
                    {s.country}{s.city ? ` · ${s.city}` : ''}
                    {s.contactPerson ? ` · ${s.contactPerson}` : ''}
                  </div>
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-500 truncate">{s.deliveryTerms || s.paymentTerms || '—'}</span>
                      {s.evaluationsCount && s.evaluationsCount > 0 ? (
                        <span className="inline-flex items-center gap-0.5 font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                          <Star className="w-3 h-3 fill-current" />
                          {s.avgRating}
                        </span>
                      ) : null}
                    </div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white shrink-0">
                      {formatMoney(supplierOrderVolume(s.id, s.companyName), s.defaultCurrency || activeFactory?.defaultCurrency)}
                    </span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table when viewMode === 'table' */}
            {viewMode === 'table' && (
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                      <th className="py-2.5 text-start font-semibold">{isRtl ? 'الرمز / المورد' : 'Code / Supplier'}</th>
                      <th className="py-2.5 text-start font-semibold">{isRtl ? 'الدولة' : 'Location'}</th>
                      <th className="py-2.5 text-start font-semibold">{isRtl ? 'الشخص المسؤول' : 'Contact'}</th>
                      <th className="py-2.5 text-start font-semibold">{isRtl ? 'شروط الدفع والتسليم' : 'Terms'}</th>
                      <th className="py-2.5 text-end font-semibold">{isRtl ? 'التعاملات' : 'Volume'}</th>
                      <th className="py-2.5 text-end font-semibold">{isRtl ? 'التقييم' : 'Rating'}</th>
                      <th className="py-2.5 text-end font-semibold">{t('common.status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filtered.map((s) => (
                      <tr
                        key={s.id}
                        onClick={() => {
                          setProfileSupplier(s);
                          setProfileTab('overview');
                        }}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                      >
                        <td className="py-3 pe-2">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">{s.companyName}</span>
                            <ScopeLabel scope={s.supplierScope} />
                          </div>
                          <div className="text-xs font-mono text-slate-400">
                            {s.supplierCode}
                            {s.taxNumber ? ` · VAT: ${s.taxNumber}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                          {s.country}{s.city ? ` · ${s.city}` : ''}
                        </td>
                        <td className="py-3 px-2 text-xs">
                          <div>{s.contactPerson || '—'}</div>
                          <div className="text-slate-400">{s.email || s.phone || ''}</div>
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">
                          {s.paymentTerms || '—'} · {s.deliveryTerms || '—'}
                        </td>
                        <td className="py-3 px-2 text-end font-mono text-xs font-semibold">
                          {formatMoney(supplierOrderVolume(s.id, s.companyName), s.defaultCurrency || activeFactory?.defaultCurrency)}
                        </td>
                        <td className="py-3 px-2 text-end font-mono text-xs">
                          {s.evaluationsCount && s.evaluationsCount > 0 ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              {s.avgRating}/5
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3 ps-2 text-end">
                          <StatusLabel status={s.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Surface>

      {/* Add Supplier Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setSearchParams({});
        }}
        title={isRtl ? 'إضافة مورد جديد' : 'Add New Supplier'}
        size="lg"
      >
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <ScopeToggle
            value={form.supplierScope}
            onChange={handleScopeSwitch}
            localLabelAr="مورد محلي"
            localLabelEn="Local Supplier"
            intlLabelAr="مورد دولي (خارجي)"
            intlLabelEn="International Supplier"
            localHintAr="توريد داخل الدولة، رقم ضريبي، وتسليم مباشر للمصنع"
            localHintEn="Domestic vendor, VAT Tax ID, and direct factory delivery"
            intlHintAr="مورد خارجي، شروط شحن Incoterms، وعملات أجنبية"
            intlHintEn="Overseas exporter, Incoterms, and international freight"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={isRtl ? 'رمز المورد' : 'Supplier Code'} required>
              <input className={inputClass} value={form.supplierCode} onChange={(e) => setForm({ ...form, supplierCode: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'اسم الشركة' : 'Company Name'} required>
              <input className={inputClass} value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'الدولة' : 'Country'} required>
              <input className={inputClass} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'المدينة' : 'City'}>
              <input className={inputClass} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </Field>
            {form.supplierScope === 'local' && (
              <Field label={isRtl ? 'الرقم الضريبي (VAT)' : 'VAT / Tax Registration #'}>
                <input className={inputClass} placeholder="300xxxxxxxxx003" value={form.taxNumber} onChange={(e) => setForm({ ...form, taxNumber: e.target.value })} />
              </Field>
            )}
            <Field label={t('common.currency')}>
              <select className={inputClass} value={form.defaultCurrency} onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}>
                <option value="YER">YER — ر.ي</option>
                <option value="SAR">SAR</option>
                <option value="USD">USD</option>
                <option value="AED">AED</option>
                <option value="EUR">EUR</option>
                <option value="CNY">CNY</option>
              </select>
            </Field>
            <Field label={isRtl ? 'الشخص المسؤول' : 'Contact Person'}>
              <input className={inputClass} value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'البريد الإلكتروني' : 'Email'}>
              <input type="email" className={inputClass} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'الهاتف' : 'Phone'}>
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'شروط الدفع' : 'Payment Terms'}>
              <input className={inputClass} value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
            </Field>
            <Field label={form.supplierScope === 'local' ? (isRtl ? 'طريقة التسليم المحلي' : 'Local Delivery Terms') : (isRtl ? 'شروط التسليم (Incoterms)' : 'Delivery Terms (Incoterms)')}>
              <input className={inputClass} value={form.deliveryTerms} onChange={(e) => setForm({ ...form, deliveryTerms: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'مدة التجهيز (أيام)' : 'Lead Time (Days)'}>
              <input type="number" className={inputClass} value={form.leadTimeDays} onChange={(e) => setForm({ ...form, leadTimeDays: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label={t('common.notes')}>
            <textarea rows={2} className={inputClass} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setModalOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Supplier Multi-Tab Profile & Performance Evaluation Modal */}
      <Modal
        open={!!profileSupplier}
        onClose={() => setProfileSupplier(null)}
        title={profileSupplier ? `${profileSupplier.companyName} (${profileSupplier.supplierCode})` : ''}
        size="xl"
      >
        {profileSupplier && (
          <div className="space-y-5">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl overflow-x-auto no-scrollbar max-w-full sm:w-fit">
              {[
                { id: 'overview', label: isRtl ? 'نظرة عامة' : 'Overview' },
                { id: 'orders', label: isRtl ? 'أوامر الشراء والمدفوعات' : 'Orders & Payments' },
                { id: 'evaluations', label: isRtl ? 'تقييم الأداء' : 'Performance Reviews' },
              ].map((tb) => (
                <button
                  key={tb.id}
                  type="button"
                  onClick={() => setProfileTab(tb.id as 'overview' | 'orders' | 'evaluations')}
                  className={`px-3 py-2 min-h-[38px] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    profileTab === tb.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  {tb.label}
                </button>
              ))}
            </div>

            {profileTab === 'overview' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1.5">
                  <div className="text-xs text-slate-500">{isRtl ? 'بيانات الاتصال' : 'Contact Info'}</div>
                  <div className="font-semibold">{profileSupplier.contactPerson || '—'}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">{profileSupplier.email || '—'} · {profileSupplier.phone || '—'}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-400">{profileSupplier.country} — {profileSupplier.city}</div>
                </div>
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/50 space-y-1.5">
                  <div className="text-xs text-slate-500">{isRtl ? 'الشروط التجارية' : 'Commercial Terms'}</div>
                  <div className="text-xs">{isRtl ? 'شروط الدفع:' : 'Payment:'} <strong>{profileSupplier.paymentTerms || '—'}</strong></div>
                  <div className="text-xs">{isRtl ? 'شروط التسليم:' : 'Incoterms:'} <strong>{profileSupplier.deliveryTerms || '—'}</strong></div>
                  <div className="text-xs">{isRtl ? 'مدة التجهيز:' : 'Lead Time:'} <strong className="font-mono">{profileSupplier.leadTimeDays || 0} {t('common.days')}</strong></div>
                </div>
              </div>
            )}

            {profileTab === 'orders' && (
              <div className="space-y-3">
                {data.purchaseOrders
                  .filter((po) => po.supplierId === profileSupplier.id || po.supplierName === profileSupplier.companyName)
                  .map((po) => (
                    <div key={po.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-bold">{po.referenceNumber}</span> · {po.issueDate}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono font-bold">{formatMoney(po.grandTotal, po.currency)}</span>
                        <StatusLabel status={po.status} />
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {profileTab === 'evaluations' && (
              <div className="space-y-5">
                <form onSubmit={handleAddEvaluation} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    {isRtl ? 'إضافة تقييم أداء موثق (1 إلى 5)' : 'Record Verified Performance Review (1–5)'}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <Field label={isRtl ? 'الجودة' : 'Quality'}>
                      <input type="number" min={1} max={5} className={inputClass} value={evalForm.quality} onChange={(e) => setEvalForm({ ...evalForm, quality: Number(e.target.value) })} />
                    </Field>
                    <Field label={isRtl ? 'المواعيد' : 'Delivery'}>
                      <input type="number" min={1} max={5} className={inputClass} value={evalForm.delivery} onChange={(e) => setEvalForm({ ...evalForm, delivery: Number(e.target.value) })} />
                    </Field>
                    <Field label={isRtl ? 'الاستجابة' : 'Response'}>
                      <input type="number" min={1} max={5} className={inputClass} value={evalForm.communication} onChange={(e) => setEvalForm({ ...evalForm, communication: Number(e.target.value) })} />
                    </Field>
                    <Field label={isRtl ? 'الأسعار' : 'Pricing'}>
                      <input type="number" min={1} max={5} className={inputClass} value={evalForm.pricing} onChange={(e) => setEvalForm({ ...evalForm, pricing: Number(e.target.value) })} />
                    </Field>
                  </div>
                  <input
                    className={inputClass}
                    placeholder={isRtl ? 'ملاحظات التقييم...' : 'Review notes...'}
                    value={evalForm.notes}
                    onChange={(e) => setEvalForm({ ...evalForm, notes: e.target.value })}
                  />
                  <Button type="submit" size="sm" loading={saving}>
                    {isRtl ? 'حفظ التقييم' : 'Save Evaluation'}
                  </Button>
                </form>

                <div className="space-y-2">
                  {(profileSupplier.evaluations || []).map((ev) => (
                    <div key={ev.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{ev.evaluatorName}</span>
                        <span className="font-mono text-slate-400">{ev.date}</span>
                      </div>
                      <div className="font-mono text-slate-600 dark:text-slate-300">
                        Q: {ev.quality} · D: {ev.delivery} · C: {ev.communication} · P: {ev.pricing}
                      </div>
                      {ev.notes && <p className="text-slate-500">{ev.notes}</p>}
                    </div>
                  ))}
                  {(!profileSupplier.evaluations || profileSupplier.evaluations.length === 0) && (
                    <div className="text-xs text-slate-500 text-center py-4">
                      {isRtl ? 'لا توجد تقييمات مسجلة بعد — لن يُعرض تقييم تلقائي دون بيانات فعلية.' : 'No evaluations logged yet.'}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
