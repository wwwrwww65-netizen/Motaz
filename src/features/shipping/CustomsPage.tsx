import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileCheck2,
  Plus,
  Calculator,
  Truck,
  CheckSquare,
  Square,
  Printer,
  Download,
  Search,
  Eye,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  createFactoryDoc,
  updateFactoryDoc,
  exportToCsv,
  formatMoney,
  makeId,
} from '../../services/erpService';
import { buildCustomsReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { CustomsRecord, CustomsDocCheck } from '../../types/erp';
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

const CUSTOMS_STATUSES = [
  'pending_docs',
  'submitted',
  'under_review',
  'customs_clearance',
  'inspection',
  'duty_paid',
  'released',
  'delayed',
] as const;

const TRANSPORT_STATUSES = ['pending', 'scheduled', 'dispatched', 'in_transit', 'delivered'] as const;

const DEFAULT_CHECKLIST: CustomsDocCheck[] = [
  { id: 'd1', name: 'الفاتورة التجارية / Commercial Invoice', received: true },
  { id: 'd2', name: 'قائمة التعبئة / Packing List', received: true },
  { id: 'd3', name: 'بوليصة الشحن / Bill of Lading', received: true },
  { id: 'd4', name: 'شهادة المنشأ / Certificate of Origin', received: false },
  { id: 'd5', name: 'شهادة المطابقة / Conformity Certificate', received: false },
  { id: 'd6', name: 'إيصال سداد الرسوم الجمركية / Duty Payment Receipt', received: false },
];

export const CustomsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const defaultCurrency = activeFactory?.defaultCurrency || 'USD';
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [selected, setSelected] = useState<CustomsRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Flexible Duty & Tax Calculator (zero hardcoded country rates — user sets exact tariff % & VAT %)
  const [calc, setCalc] = useState({
    cifValue: 50000,
    dutyRatePercent: 5,
    vatRatePercent: activeFactory?.settings?.defaultTaxRate ?? 15,
    portAndHandling: 1200,
    demurrage: 0,
  });

  const calcResult = useMemo(() => {
    const duty = (calc.cifValue * calc.dutyRatePercent) / 100;
    const vatBase = calc.cifValue + duty;
    const vat = (vatBase * calc.vatRatePercent) / 100;
    const total = duty + vat + calc.portAndHandling + calc.demurrage;
    return { duty, vat, total };
  }, [calc]);

  const [form, setForm] = useState({
    shipmentId: '',
    shipmentRef: '',
    declarationNumber: '',
    submissionDate: new Date().toISOString().slice(0, 10),
    brokerName: '',
    clearanceAuthority: '',
    status: 'submitted',
    customsDuty: '',
    vatTax: '',
    portFees: '',
    handlingFees: '',
    demurrageFees: '',
    currency: defaultCurrency,
    expectedReleaseDate: '',
    transportCompany: '',
    driverName: '',
    vehiclePlate: '',
    transportStatus: 'scheduled',
    transportCost: '',
    notes: '',
  });

  const [newDocName, setNewDocName] = useState('');

  const filtered = useMemo(() => {
    return data.customs.filter((c) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        c.declarationNumber.toLowerCase().includes(q) ||
        c.shipmentRef.toLowerCase().includes(q) ||
        (c.brokerName || '').toLowerCase().includes(q) ||
        (c.transportCompany || '').toLowerCase().includes(q)
      );
    });
  }, [data.customs, search]);

  const metrics = useMemo(() => {
    const inClearance = data.customs.filter((c) => c.status !== 'released').length;
    const released = data.customs.filter((c) => c.status === 'released').length;
    const totalFees = data.customs.reduce(
      (sum, c) =>
        sum +
        (c.customsDuty || 0) +
        (c.vatTax || 0) +
        (c.portFees || 0) +
        (c.handlingFees || 0) +
        (c.demurrageFees || 0),
      0,
    );
    const totalTransport = data.customs.reduce((sum, c) => sum + (c.transportCost || 0), 0);
    return { inClearance, released, totalFees, totalTransport };
  }, [data.customs]);

  const handleSelectShipment = (shipId: string) => {
    const s = data.shipments.find((sh) => sh.id === shipId);
    setForm((prev) => ({
      ...prev,
      shipmentId: shipId,
      shipmentRef: s?.referenceNumber || prev.shipmentRef,
      currency: s?.currency || prev.currency,
    }));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !form.declarationNumber.trim() || !form.shipmentRef.trim()) return;
    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'customs', {
        shipmentId: form.shipmentId,
        shipmentRef: form.shipmentRef.trim().slice(0, 60),
        declarationNumber: form.declarationNumber.trim().slice(0, 80),
        submissionDate: form.submissionDate,
        brokerName: form.brokerName.trim().slice(0, 140),
        clearanceAuthority: form.clearanceAuthority.trim().slice(0, 140),
        status: form.status,
        customsDuty: Number(form.customsDuty) || 0,
        vatTax: Number(form.vatTax) || 0,
        portFees: Number(form.portFees) || 0,
        handlingFees: Number(form.handlingFees) || 0,
        demurrageFees: Number(form.demurrageFees) || 0,
        currency: form.currency,
        exchangeRate: 1,
        expectedReleaseDate: form.expectedReleaseDate,
        requiredDocs: DEFAULT_CHECKLIST,
        transportCompany: form.transportCompany.trim().slice(0, 140),
        driverName: form.driverName.trim().slice(0, 120),
        vehiclePlate: form.vehiclePlate.trim().slice(0, 40),
        transportStatus: form.transportStatus,
        transportCost: Number(form.transportCost) || 0,
        notes: form.notes.trim().slice(0, 1500),
      });
      await refreshWorkspace();
      setCreateOpen(false);
      showToast(isAr ? 'تم إنشاء ملف التخليص الجمركي بنجاح' : 'Customs clearance file created', 'success');
    } catch {
      showToast(isAr ? 'تعذر حفظ ملف التخليص' : 'Failed to save customs clearance', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleDocReceived = async (rec: CustomsRecord, docId: string) => {
    if (!activeFactory) return;
    const nextDocs = (rec.requiredDocs || []).map((d) =>
      d.id === docId ? { ...d, received: !d.received } : d,
    );
    try {
      await updateFactoryDoc(activeFactory.id, 'customs', rec.id, { requiredDocs: nextDocs });
      setSelected({ ...rec, requiredDocs: nextDocs });
      await refreshWorkspace();
    } catch {
      showToast(isAr ? 'فشل تحديث قائمة المستندات' : 'Failed to update checklist', 'error');
    }
  };

  const handleAddChecklistDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !selected || !newDocName.trim()) return;
    const nextDocs = [
      ...(selected.requiredDocs || []),
      { id: makeId('cd'), name: newDocName.trim(), received: false },
    ].slice(0, 20);
    await updateFactoryDoc(activeFactory.id, 'customs', selected.id, { requiredDocs: nextDocs });
    setSelected({ ...selected, requiredDocs: nextDocs });
    setNewDocName('');
    await refreshWorkspace();
  };

  const handleQuickPatch = async (rec: CustomsRecord, patch: Record<string, unknown>) => {
    if (!activeFactory) return;
    try {
      await updateFactoryDoc(activeFactory.id, 'customs', rec.id, patch, {
        ar: `تحديث ملف التخليص الجمركي ${rec.declarationNumber}`,
        en: `Updated customs declaration ${rec.declarationNumber}`,
        ref: rec.declarationNumber,
      });
      setSelected({ ...rec, ...patch } as CustomsRecord);
      await refreshWorkspace();
      showToast(isAr ? 'تم التحديث بنجاح' : 'Updated successfully', 'success');
    } catch {
      showToast(isAr ? 'تعذر التحديث' : 'Update failed', 'error');
    }
  };

  const handlePrint = (rec: CustomsRecord) => {
    const feesTotal =
      (rec.customsDuty || 0) +
      (rec.vatTax || 0) +
      (rec.portFees || 0) +
      (rec.handlingFees || 0) +
      (rec.demurrageFees || 0);
    setPrintDocument({
      docType: 'customs_report',
      titleAr: 'بيان التخليص الجمركي والنقل الداخلي',
      titleEn: 'Customs Clearance & Inland Transport Report',
      referenceNumber: rec.declarationNumber,
      issueDate: rec.submissionDate || new Date().toISOString().slice(0, 10),
      partyName: rec.brokerName || '-',
      partyMeta: `${isAr ? 'الشحنة' : 'Shipment'}: ${rec.shipmentRef} | ${rec.clearanceAuthority || ''}`,
      currency: rec.currency || defaultCurrency,
      summaryRows: [
        { labelAr: 'الرسوم الجمركية', labelEn: 'Customs Duty', value: formatMoney(rec.customsDuty, rec.currency || defaultCurrency) },
        { labelAr: 'ضريبة القيمة المضافة', labelEn: 'VAT Tax', value: formatMoney(rec.vatTax, rec.currency || defaultCurrency) },
        { labelAr: 'رسوم الميناء والمناولة والأرضيات', labelEn: 'Port / Handling / Demurrage', value: formatMoney((rec.portFees || 0) + (rec.handlingFees || 0) + (rec.demurrageFees || 0), rec.currency || defaultCurrency) },
        { labelAr: 'إجمالي رسوم التخليص', labelEn: 'Total Clearance Fees', value: formatMoney(feesTotal, rec.currency || defaultCurrency) },
        { labelAr: 'النقل الداخلي للمصنع', labelEn: 'Inland Transport Cost', value: `${rec.transportCompany || '-'} — ${formatMoney(rec.transportCost, rec.currency || defaultCurrency)}` },
      ],
      notes: rec.notes,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.customs')}`}
        title={isAr ? 'التخليص الجمركي والموانئ والنقل الداخلي' : 'Customs Clearance, Ports & Inland Transport'}
        description={
          isAr
            ? 'إدارة البيانات الجمركية، المخلصين، قوائم المستندات المطلوبة، حاسبة الرسوم والضرائب، وتتبع النقل حتى المصنع.'
            : 'Manage customs declarations, brokers, document checklists, flexible tariff calculations, and port-to-factory transport.'
        }
        actions={
          <>
            <Button variant="outline" size="sm" icon={<Calculator className="w-4 h-4" />} onClick={() => setCalcOpen(true)}>
              {isAr ? 'حاسبة الرسوم والضرائب' : 'Duty & Tax Calculator'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={() =>
                exportToCsv(
                  'customs_clearances',
                  filtered.map((c) => ({
                    Declaration: c.declarationNumber,
                    Shipment: c.shipmentRef,
                    Broker: c.brokerName || '',
                    Status: c.status,
                    CustomsDuty: c.customsDuty || 0,
                    VAT: c.vatTax || 0,
                    PortFees: c.portFees || 0,
                    Handling: c.handlingFees || 0,
                    Demurrage: c.demurrageFees || 0,
                    TransportCompany: c.transportCompany || '',
                    TransportCost: c.transportCost || 0,
                  })),
                )
              }
            >
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildCustomsReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => setCreateOpen(true)}>
              {isAr ? 'ملف تخليص جديد' : 'New Clearance'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label={isAr ? 'ملفات قيد التخليص' : 'Active Clearances'}
          value={metrics.inClearance}
          accent="amber"
        />
        <MetricTile
          label={isAr ? 'شحنات مفسوحة' : 'Released Clearances'}
          value={metrics.released}
          accent="teal"
        />
        <MetricTile
          label={isAr ? 'إجمالي الرسوم والضرائب' : 'Total Duties & Port Fees'}
          value={formatMoney(metrics.totalFees, defaultCurrency)}
          accent="navy"
        />
        <MetricTile
          label={isAr ? 'تكاليف النقل الداخلي' : 'Inland Transport Costs'}
          value={formatMoney(metrics.totalTransport, defaultCurrency)}
          accent="blue"
        />
      </div>

      <Surface>
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isAr ? 'بحث برقم البيان الجمركي، الشحنة، أو المخلص...' : 'Search by declaration #, shipment, or broker...'}
            className={`${inputClass} ps-9`}
          />
        </div>
      </Surface>

      <Surface padding={false}>
        {loadingWorkspace ? (
          <div className="p-5"><SkeletonRows rows={4} /></div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={isAr ? 'لا توجد ملفات تخليص جمركي' : 'No customs clearance files'}
              description={isAr ? 'أنشئ ملف تخليص مرتبطاً بشحنة لمتابعة المستندات والرسوم والنقل الداخلي.' : 'Link a shipment to manage broker docs, duties, and inland transport.'}
              action={<Button size="sm" onClick={() => setCreateOpen(true)}>{isAr ? 'إضافة ملف تخليص' : 'Add Clearance'}</Button>}
            />
          </div>
        ) : (
          <>
            {/* Mobile Customs Cards */}
            <div className="md:hidden space-y-3 p-3.5">
              {filtered.map((c) => {
                const docs = c.requiredDocs || [];
                const doneDocs = docs.filter((d) => d.received).length;
                const totalFees =
                  (c.customsDuty || 0) +
                  (c.vatTax || 0) +
                  (c.portFees || 0) +
                  (c.handlingFees || 0) +
                  (c.demurrageFees || 0);
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-sm text-slate-900 dark:text-white truncate">
                          {c.declarationNumber}
                        </div>
                        <div className="text-xs font-mono text-blue-600 dark:text-blue-400 truncate">
                          {c.shipmentRef}
                        </div>
                      </div>
                      <StatusLabel status={c.status} />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'المخلص / الجهة' : 'Broker / Authority'}</div>
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{c.brokerName || '-'}</div>
                        <div className="text-[11px] text-slate-500 truncate">{c.clearanceAuthority || '-'}</div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'إجمالي الرسوم' : 'Total Fees'}</div>
                        <div className="font-mono font-bold text-slate-900 dark:text-white">
                          {formatMoney(totalFees, c.currency || defaultCurrency)}
                        </div>
                        <div className={`text-[11px] font-mono font-semibold ${doneDocs === docs.length && docs.length > 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {isAr ? 'المستندات:' : 'Docs:'} {doneDocs}/{docs.length}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 truncate">
                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{c.transportCompany || '-'}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 shrink-0">
                        {c.transportStatus || 'pending'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        icon={<Eye className="w-4 h-4" />}
                        onClick={() => setSelected(c)}
                      >
                        {isAr ? 'إدارة المستندات والحالة' : 'Manage Clearance'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="min-w-[44px]"
                        icon={<Printer className="w-4 h-4" />}
                        onClick={() => handlePrint(c)}
                        aria-label="Print Customs Report"
                      />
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
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'رقم البيان / الشحنة' : 'Declaration / Shipment'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'المخلص / الجهة' : 'Broker / Authority'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'اكتمال المستندات' : 'Docs Checklist'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'إجمالي الرسوم' : 'Total Fees'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'النقل الداخلي' : 'Inland Transport'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((c) => {
                    const docs = c.requiredDocs || [];
                    const doneDocs = docs.filter((d) => d.received).length;
                    const totalFees =
                      (c.customsDuty || 0) +
                      (c.vatTax || 0) +
                      (c.portFees || 0) +
                      (c.handlingFees || 0) +
                      (c.demurrageFees || 0);
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-slate-900 dark:text-white">
                            {c.declarationNumber}
                          </div>
                          <div className="text-xs font-mono text-blue-600 dark:text-blue-400">
                            {c.shipmentRef}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">{c.brokerName || '-'}</div>
                          <div className="text-xs text-slate-500">{c.clearanceAuthority || '-'}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">
                          <span className={doneDocs === docs.length && docs.length > 0 ? 'text-emerald-600 font-semibold' : 'text-amber-600 font-semibold'}>
                            {doneDocs}/{docs.length}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-end font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatMoney(totalFees, c.currency || defaultCurrency)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1">
                            <Truck className="w-3.5 h-3.5 text-slate-400" />
                            {c.transportCompany || '-'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {c.driverName ? `${c.driverName} · ` : ''}{c.transportStatus || 'pending'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusLabel status={c.status} />
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1">
                            <Button variant="ghost" size="sm" icon={<Eye className="w-3.5 h-3.5" />} onClick={() => setSelected(c)}>
                              {isAr ? 'إدارة' : 'Manage'}
                            </Button>
                            <Button variant="ghost" size="sm" icon={<Printer className="w-3.5 h-3.5" />} onClick={() => handlePrint(c)} />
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

      {/* Create Clearance Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isAr ? 'إنشاء ملف تخليص جمركي ونقل داخلي' : 'New Customs Clearance & Inland Transport'}
        size="xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'اختر الشحنة' : 'Linked Shipment'}>
              <select
                value={form.shipmentId}
                onChange={(e) => handleSelectShipment(e.target.value)}
                className={inputClass}
              >
                <option value="">{isAr ? '— اختر شحنة —' : '— Select Shipment —'}</option>
                {data.shipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.referenceNumber} ({s.originPort} → {s.destinationPort})
                  </option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'مرجع الشحنة' : 'Shipment Ref'} required>
              <input
                required
                value={form.shipmentRef}
                onChange={(e) => setForm({ ...form, shipmentRef: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'رقم البيان الجمركي' : 'Declaration Number'} required>
              <input
                required
                value={form.declarationNumber}
                onChange={(e) => setForm({ ...form, declarationNumber: e.target.value })}
                placeholder="BAYAN-2026-..."
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'المخلص الجمركي' : 'Customs Broker'}>
              <input value={form.brokerName} onChange={(e) => setForm({ ...form, brokerName: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'الجهة الجمركية / الميناء' : 'Customs Authority'}>
              <input value={form.clearanceAuthority} onChange={(e) => setForm({ ...form, clearanceAuthority: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'موعد الفسح المتوقع' : 'Expected Release Date'}>
              <input type="date" value={form.expectedReleaseDate} onChange={(e) => setForm({ ...form, expectedReleaseDate: e.target.value })} className={inputClass} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Field label={isAr ? 'الرسوم الجمركية' : 'Customs Duty'}>
              <input type="number" step="0.01" min="0" value={form.customsDuty} onChange={(e) => setForm({ ...form, customsDuty: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'ضريبة VAT' : 'VAT Tax'}>
              <input type="number" step="0.01" min="0" value={form.vatTax} onChange={(e) => setForm({ ...form, vatTax: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'رسوم الميناء' : 'Port Fees'}>
              <input type="number" step="0.01" min="0" value={form.portFees} onChange={(e) => setForm({ ...form, portFees: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'المناولة والتفريغ' : 'Handling Fees'}>
              <input type="number" step="0.01" min="0" value={form.handlingFees} onChange={(e) => setForm({ ...form, handlingFees: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'الأرضيات/التأخير' : 'Demurrage'}>
              <input type="number" step="0.01" min="0" value={form.demurrageFees} onChange={(e) => setForm({ ...form, demurrageFees: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Field label={isAr ? 'شركة النقل الداخلي' : 'Inland Carrier'}>
              <input value={form.transportCompany} onChange={(e) => setForm({ ...form, transportCompany: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'اسم السائق' : 'Driver Name'}>
              <input value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'لوحة الشاحنة' : 'Vehicle Plate'}>
              <input value={form.vehiclePlate} onChange={(e) => setForm({ ...form, vehiclePlate: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'تكلفة النقل الداخلي' : 'Transport Cost'}>
              <input type="number" step="0.01" min="0" value={form.transportCost} onChange={(e) => setForm({ ...form, transportCost: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
          </div>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setCreateOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{isAr ? 'حفظ ملف التخليص' : 'Save Clearance'}</Button>
          </div>
        </form>
      </Modal>

      {/* Manage Clearance Details Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.declarationNumber} — ${selected.shipmentRef}` : ''}
        size="lg"
      >
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={isAr ? 'حالة التخليص الجمركي' : 'Clearance Status'}>
                <select
                  value={selected.status}
                  onChange={(e) =>
                    handleQuickPatch(selected, {
                      status: e.target.value,
                      ...(e.target.value === 'released' ? { actualReleaseDate: new Date().toISOString().slice(0, 10) } : {}),
                    })
                  }
                  className={inputClass}
                >
                  {CUSTOMS_STATUSES.map((st) => (
                    <option key={st} value={st}>{t(`status.${st}`, st)}</option>
                  ))}
                </select>
              </Field>
              <Field label={isAr ? 'حالة النقل الداخلي للمصنع' : 'Inland Transport Status'}>
                <select
                  value={selected.transportStatus || 'pending'}
                  onChange={(e) => handleQuickPatch(selected, { transportStatus: e.target.value })}
                  className={inputClass}
                >
                  {TRANSPORT_STATUSES.map((st) => (
                    <option key={st} value={st}>{t(`status.${st}`, st)}</option>
                  ))}
                </select>
              </Field>
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-teal-600" />
                {isAr ? 'قائمة المستندات المطلوبة للتخليص' : 'Customs Document Checklist'}
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {(selected.requiredDocs || []).map((docItem) => (
                  <button
                    key={docItem.id}
                    type="button"
                    onClick={() => toggleDocReceived(selected, docItem.id)}
                    className="w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 text-sm">
                      {docItem.received ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className={docItem.received ? 'line-through text-slate-500' : 'text-slate-900 dark:text-slate-100'}>
                        {docItem.name}
                      </span>
                    </span>
                    <span className="text-xs font-mono text-slate-400">{docItem.reference || ''}</span>
                  </button>
                ))}
              </div>

              <form onSubmit={handleAddChecklistDoc} className="flex flex-col sm:flex-row gap-2">
                <input
                  value={newDocName}
                  onChange={(e) => setNewDocName(e.target.value)}
                  placeholder={isAr ? 'إضافة مستند مخصص (مثل: إذن فسح غذائي/صناعي)...' : 'Add custom required document...'}
                  className={inputClass}
                />
                <Button type="submit" size="sm" variant="outline" className="w-full sm:w-auto shrink-0">{isAr ? 'إضافة' : 'Add'}</Button>
              </form>
            </div>
          </div>
        )}
      </Modal>

      {/* Flexible Duty & Tax Calculator Modal */}
      <Modal
        open={calcOpen}
        onClose={() => setCalcOpen(false)}
        title={isAr ? 'حاسبة الرسوم الجمركية والضرائب المرنة' : 'Flexible Customs Duty & Tax Calculator'}
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isAr
              ? 'أدخل قيمة البضاعة (CIF) ونسبة التعرفة الجمركية والضريبة حسب بلدك وبند HS Code للحصول على التقدير الدقيق.'
              : 'Enter CIF shipment value along with your applicable tariff and VAT rates to estimate clearance charges.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'قيمة الشحنة (CIF)' : 'CIF Value'}>
              <input
                type="number"
                value={calc.cifValue}
                onChange={(e) => setCalc({ ...calc, cifValue: Number(e.target.value) || 0 })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'نسبة الرسم الجمركي (%)' : 'Tariff Rate (%)'}>
              <input
                type="number"
                step="0.1"
                value={calc.dutyRatePercent}
                onChange={(e) => setCalc({ ...calc, dutyRatePercent: Number(e.target.value) || 0 })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'نسبة الضريبة VAT (%)' : 'VAT Rate (%)'}>
              <input
                type="number"
                step="0.1"
                value={calc.vatRatePercent}
                onChange={(e) => setCalc({ ...calc, vatRatePercent: Number(e.target.value) || 0 })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'رسوم الميناء والمناولة' : 'Port & Handling'}>
              <input
                type="number"
                value={calc.portAndHandling}
                onChange={(e) => setCalc({ ...calc, portAndHandling: Number(e.target.value) || 0 })}
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>
          <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 font-mono text-sm">
            <div className="flex justify-between">
              <span className="font-sans text-slate-500">{isAr ? 'الرسوم الجمركية' : 'Estimated Duty'}</span>
              <span className="font-semibold">{formatMoney(calcResult.duty, defaultCurrency)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-sans text-slate-500">{isAr ? 'ضريبة القيمة المضافة VAT' : 'Estimated VAT'}</span>
              <span className="font-semibold">{formatMoney(calcResult.vat, defaultCurrency)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-base font-bold text-blue-600 dark:text-blue-400">
              <span className="font-sans">{isAr ? 'إجمالي تكاليف التخليص' : 'Total Estimated Clearance'}</span>
              <span>{formatMoney(calcResult.total, defaultCurrency)}</span>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
