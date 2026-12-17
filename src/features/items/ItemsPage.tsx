import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Download, Search, AlertTriangle } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { createFactoryDoc, exportToCsv, formatMoney, updateFactoryDoc } from '../../services/erpService';
import { buildCatalogInventoryReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { CatalogItem } from '../../types/erp';
import {
  Button,
  EmptyState,
  Field,
  inputClass,
  Modal,
  PageHeader,
  StatusLabel,
  Surface,
} from '../../components/ui/DesignSystem';

const UNITS = ['Piece', 'Box', 'Carton', 'Kg', 'Ton', 'Liter', 'Meter', 'SqM', 'CBM', 'Set', 'Container'];
const CATEGORIES = [
  'مواد خام / Raw Materials',
  'قطع غيار / Spare Parts',
  'معدات وآلات / Machinery',
  'تعبئة وتغليف / Packaging',
  'مواد كيميائية / Chemicals',
  'صيانة وتشغيل / Maintenance',
  'خدمات / Services',
];

export const ItemsPage: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeFactory, data, refreshWorkspace } = useWorkspace();
  const language = useAppStore((s) => s.language);
  const showToast = useAppStore((s) => s.showToast);
  const isRtl = language === 'ar';

  const [queryText, setQueryText] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    sku: '',
    nameAr: '',
    nameEn: '',
    category: CATEGORIES[0],
    brand: '',
    model: '',
    unit: 'Ton',
    unitWeight: 0,
    hsCode: '',
    originCountry: '',
    minStock: 10,
    currentStock: 0,
    defaultWarehouse: '',
    unitPriceEstimate: 0,
    specs: '',
    notes: '',
  });

  const openCreate = () => {
    setEditing(null);
    setForm({
      sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
      nameAr: '',
      nameEn: '',
      category: CATEGORIES[0],
      brand: '',
      model: '',
      unit: 'Piece',
      unitWeight: 0,
      hsCode: '',
      originCountry: '',
      minStock: 5,
      currentStock: 0,
      defaultWarehouse: data.warehouses[0]?.code || '',
      unitPriceEstimate: 0,
      specs: '',
      notes: '',
    });
    setModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    openCreate();
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const openEdit = (item: CatalogItem) => {
    setEditing(item);
    setForm({
      sku: item.sku,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      category: item.category,
      brand: item.brand || '',
      model: item.model || '',
      unit: item.unit,
      unitWeight: item.unitWeight || 0,
      hsCode: item.hsCode || '',
      originCountry: item.originCountry || '',
      minStock: item.minStock || 0,
      currentStock: item.currentStock || 0,
      defaultWarehouse: item.defaultWarehouse || '',
      unitPriceEstimate: item.unitPriceEstimate || 0,
      specs: item.specs || '',
      notes: item.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory) return;
    if (!form.sku.trim() || !form.nameAr.trim() || !form.nameEn.trim()) {
      showToast(isRtl ? 'يرجى تعبئة رمز الصنف والاسم بالعربية والإنجليزية' : 'SKU and Arabic/English names are required', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sku: form.sku.trim(),
        nameAr: form.nameAr.trim(),
        nameEn: form.nameEn.trim(),
        category: form.category,
        brand: form.brand.trim(),
        model: form.model.trim(),
        unit: form.unit,
        unitWeight: Number(form.unitWeight) || 0,
        hsCode: form.hsCode.trim(),
        originCountry: form.originCountry.trim(),
        minStock: Number(form.minStock) || 0,
        currentStock: Number(form.currentStock) || 0,
        defaultWarehouse: form.defaultWarehouse.trim(),
        unitPriceEstimate: Number(form.unitPriceEstimate) || 0,
        currency: activeFactory.defaultCurrency,
        specs: form.specs.trim(),
        notes: form.notes.trim(),
        status: 'active',
      };
      if (editing) {
        await updateFactoryDoc(activeFactory.id, 'items', editing.id, payload, {
          ar: `تحديث بيانات الصنف ${payload.sku}`,
          en: `Updated catalog item ${payload.sku}`,
          ref: payload.sku,
        });
      } else {
        await createFactoryDoc(activeFactory.id, 'items', payload);
      }
      setModalOpen(false);
      setSearchParams({});
      await refreshWorkspace();
      showToast(isRtl ? 'تم حفظ الصنف بنجاح' : 'Catalog item saved');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return data.items.filter((it) => {
      if (catFilter !== 'all' && it.category !== catFilter) return false;
      if (!q) return true;
      return `${it.sku} ${it.nameAr} ${it.nameEn} ${it.hsCode || ''} ${it.brand || ''}`.toLowerCase().includes(q);
    });
  }, [data.items, queryText, catFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${t('nav.suppliersGroup')} / ${t('nav.items')}`}
        title={t('nav.items')}
        description={
          isRtl
            ? 'الكتالوج المركزي للمواد الخام وقطع الغيار والمعدات مع أكواد الجمارك HS Code ووحدات القياس وحدود المخزون.'
            : 'Central catalog of raw materials, spare parts, and equipment with HS codes, units, and stock thresholds.'
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={() =>
                exportToCsv(
                  'factory-items.csv',
                  filtered.map((i) => ({
                    SKU: i.sku,
                    NameAr: i.nameAr,
                    NameEn: i.nameEn,
                    Category: i.category,
                    Unit: i.unit,
                    HSCode: i.hsCode || '',
                    CurrentStock: i.currentStock ?? 0,
                    MinStock: i.minStock ?? 0,
                    EstPrice: i.unitPriceEstimate ?? 0,
                  })),
                )
              }
            >
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildCatalogInventoryReport({ factory: activeFactory, data, isAr: isRtl })
              }
            />
            <Button size="sm" onClick={openCreate} icon={<Plus className="w-4 h-4" />}>
              {t('common.create')}
            </Button>
          </>
        }
      />

      <Surface className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-3.5 start-3.5" />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={isRtl ? 'بحث بالاسم أو SKU أو HS Code...' : 'Search by name, SKU, or HS Code...'}
              className={`${inputClass} ps-10`}
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className={`${inputClass} sm:w-64`}
          >
            <option value="all">{t('common.all')}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            action={
              <Button size="sm" onClick={openCreate} icon={<Plus className="w-4 h-4" />}>
                {t('common.create')}
              </Button>
            }
          />
        ) : (
          <>
            {/* Mobile Native Item Cards */}
            <div className="md:hidden space-y-2.5">
              {filtered.map((it) => {
                const lowStock = (it.currentStock ?? 0) < (it.minStock ?? 0);
                return (
                  <div
                    key={it.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedItem(it)}
                        className="text-start min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                          <span className="font-bold text-slate-700 dark:text-slate-300">{it.sku}</span>
                          {it.hsCode && <span>· HS {it.hsCode}</span>}
                        </div>
                        <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 leading-snug">
                          {isRtl ? it.nameAr : it.nameEn}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {it.category}
                        </div>
                      </button>
                      <Button variant="outline" size="sm" onClick={() => openEdit(it)}>
                        {t('common.edit')}
                      </Button>
                    </div>
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <span
                        className={
                          lowStock
                            ? 'font-mono text-[#DC2626] font-bold inline-flex items-center gap-1'
                            : 'font-mono text-slate-600 dark:text-slate-300'
                        }
                      >
                        {lowStock && <AlertTriangle className="w-3.5 h-3.5" />}
                        {it.currentStock ?? 0} / {it.minStock ?? 0} {it.unit}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {formatMoney(it.unitPriceEstimate, it.currency || activeFactory?.defaultCurrency)}
                      </span>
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
                    <th className="py-2.5 text-start font-semibold">SKU / HS</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'الصنف' : 'Item'}</th>
                    <th className="py-2.5 text-start font-semibold">{isRtl ? 'التصنيف' : 'Category'}</th>
                    <th className="py-2.5 text-end font-semibold">{isRtl ? 'المخزون / الحد الأدنى' : 'Stock / Min'}</th>
                    <th className="py-2.5 text-end font-semibold">{isRtl ? 'السعر التقديري' : 'Est. Price'}</th>
                    <th className="py-2.5 text-end font-semibold">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((it) => {
                    const lowStock = (it.currentStock ?? 0) < (it.minStock ?? 0);
                    return (
                      <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pe-2 font-mono text-xs">
                          <div className="font-bold text-slate-900 dark:text-white">{it.sku}</div>
                          <div className="text-[11px] text-slate-400">{it.hsCode || '—'}</div>
                        </td>
                        <td className="py-3 px-2">
                          <button
                            type="button"
                            onClick={() => setSelectedItem(it)}
                            className="text-start hover:text-[#2563EB] cursor-pointer"
                          >
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {isRtl ? it.nameAr : it.nameEn}
                            </div>
                            <div className="text-xs text-slate-500">
                              {it.brand || '—'} · {it.originCountry || '—'}
                            </div>
                          </button>
                        </td>
                        <td className="py-3 px-2 text-xs text-slate-600 dark:text-slate-300">{it.category}</td>
                        <td className="py-3 px-2 text-end font-mono text-xs">
                          <span className={lowStock ? 'text-[#DC2626] font-bold inline-flex items-center gap-1' : 'text-slate-800 dark:text-slate-200'}>
                            {lowStock && <AlertTriangle className="w-3.5 h-3.5" />}
                            {it.currentStock ?? 0} / {it.minStock ?? 0} {it.unit}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-end font-mono text-xs font-semibold">
                          {formatMoney(it.unitPriceEstimate, it.currency || activeFactory?.defaultCurrency)}
                        </td>
                        <td className="py-3 ps-2 text-end">
                          <div className="inline-flex items-center gap-2">
                            <Button variant="ghost" size="sm" onClick={() => openEdit(it)}>
                              {t('common.edit')}
                            </Button>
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

      {/* Create / Edit Item Modal */}
      <Modal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setSearchParams({});
        }}
        title={editing ? (isRtl ? 'تعديل الصنف' : 'Edit Item') : (isRtl ? 'إضافة صنف جديد' : 'Add New Item')}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="SKU" required>
              <input className={inputClass} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'رمز الجمارك HS Code' : 'Customs HS Code'}>
              <input className={inputClass} value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} placeholder="3901.20.00" />
            </Field>
            <Field label={isRtl ? 'اسم الصنف بالعربية' : 'Item Name (Arabic)'} required>
              <input className={inputClass} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'اسم الصنف بالإنجليزية' : 'Item Name (English)'} required>
              <input className={inputClass} value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} required />
            </Field>
            <Field label={isRtl ? 'التصنيف' : 'Category'}>
              <select className={inputClass} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={isRtl ? 'وحدة القياس' : 'Unit of Measure'}>
              <select className={inputClass} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field label={isRtl ? 'العلامة التجارية' : 'Brand'}>
              <input className={inputClass} value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'بلد المنشأ' : 'Country of Origin'}>
              <input className={inputClass} value={form.originCountry} onChange={(e) => setForm({ ...form, originCountry: e.target.value })} />
            </Field>
            <Field label={isRtl ? 'الوزن للوحدة (كجم)' : 'Unit Weight (kg)'}>
              <input type="number" step="0.01" className={inputClass} value={form.unitWeight} onChange={(e) => setForm({ ...form, unitWeight: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'السعر التقديري' : 'Estimated Unit Price'}>
              <input type="number" step="0.01" className={inputClass} value={form.unitPriceEstimate} onChange={(e) => setForm({ ...form, unitPriceEstimate: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'الرصيد الحالي' : 'Current Stock'}>
              <input type="number" step="0.01" className={inputClass} value={form.currentStock} onChange={(e) => setForm({ ...form, currentStock: Number(e.target.value) })} />
            </Field>
            <Field label={isRtl ? 'الحد الأدنى للمخزون' : 'Minimum Stock Alert'}>
              <input type="number" step="0.01" className={inputClass} value={form.minStock} onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} />
            </Field>
          </div>
          <Field label={isRtl ? 'المواصفات الفنية' : 'Technical Specifications'}>
            <textarea rows={2} className={inputClass} value={form.specs} onChange={(e) => setForm({ ...form, specs: e.target.value })} />
          </Field>
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button variant="outline" onClick={() => setModalOpen(false)} className="w-full sm:w-auto">{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* Item Detail Modal with Historical PO Pricing */}
      <Modal
        open={!!selectedItem}
        onClose={() => setSelectedItem(null)}
        title={selectedItem ? `${selectedItem.sku} — ${isRtl ? selectedItem.nameAr : selectedItem.nameEn}` : ''}
        size="lg"
      >
        {selectedItem && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="text-[11px] text-slate-500">HS Code</div>
                <div className="font-mono font-bold mt-0.5">{selectedItem.hsCode || '—'}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="text-[11px] text-slate-500">{isRtl ? 'الوحدة' : 'Unit'}</div>
                <div className="font-semibold mt-0.5">{selectedItem.unit}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="text-[11px] text-slate-500">{isRtl ? 'المنشأ' : 'Origin'}</div>
                <div className="font-semibold mt-0.5">{selectedItem.originCountry || '—'}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="text-[11px] text-slate-500">{t('common.status')}</div>
                <div className="mt-0.5"><StatusLabel status={selectedItem.status} /></div>
              </div>
            </div>
            {selectedItem.specs && (
              <div>
                <div className="text-xs font-semibold text-slate-500 mb-1">{isRtl ? 'المواصفات الفنية' : 'Specifications'}</div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{selectedItem.specs}</p>
              </div>
            )}
            <div>
              <div className="text-xs font-semibold text-slate-500 mb-2">
                {isRtl ? 'أوامر الشراء المرتبطة بهذا الصنف' : 'Historical Purchase Orders for this Item'}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {data.purchaseOrders
                  .filter((po) => (po.items || []).some((li) => li.itemId === selectedItem.id || li.sku === selectedItem.sku))
                  .map((po) => (
                    <div key={po.id} className="px-3 py-2 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-mono font-bold">{po.referenceNumber}</span> · {po.supplierName}
                      </div>
                      <span className="font-mono font-semibold">{formatMoney(po.grandTotal, po.currency)}</span>
                    </div>
                  ))}
                {data.purchaseOrders.filter((po) => (po.items || []).some((li) => li.itemId === selectedItem.id || li.sku === selectedItem.sku)).length === 0 && (
                  <div className="p-3 text-center text-xs text-slate-500">
                    {isRtl ? 'لا توجد أوامر شراء سابقة مسجلة لهذا الصنف' : 'No historical purchase orders yet'}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
