import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Warehouse as WarehouseIcon,
  PackageCheck,
  Plus,
  Printer,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import {
  createFactoryDoc,
  updateFactoryDoc,
} from '../../services/erpService';
import { buildWarehousesGrnReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { GoodsReceiptRecord, LineItem } from '../../types/erp';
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
  resolveScope,
  ScopeLabel,
} from '../../components/ui/DesignSystem';

export const WarehousesPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace, user } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const [tab, setTab] = useState<'grn' | 'warehouses'>('grn');
  const [whOpen, setWhOpen] = useState(false);
  const [grnOpen, setGrnOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [whForm, setWhForm] = useState({
    code: '',
    name: '',
    location: '',
    managerName: '',
    capacity: '',
    notes: '',
  });

  const grnPrefix = activeFactory?.settings?.grnPrefix || 'GRN-';
  const [grnForm, setGrnForm] = useState({
    referenceNumber: '',
    warehouseId: '',
    poId: '',
    shipmentId: '',
    receivedByName: user?.displayName || '',
    receivedAt: new Date().toISOString().slice(0, 10),
    discrepancyNotes: '',
    notes: '',
    items: [] as LineItem[],
  });

  const metrics = useMemo(() => {
    const activeWh = data.warehouses.filter((w) => w.status === 'active').length;
    const completedGrns = data.receipts.filter((r) => r.status === 'completed').length;
    const discrepancyGrns = data.receipts.filter((r) => r.status === 'discrepancy' || r.status === 'partial').length;
    const lowStockItems = data.items.filter(
      (i) => (i.currentStock ?? 0) < (i.minStock ?? 0),
    ).length;
    return { activeWh, completedGrns, discrepancyGrns, lowStockItems };
  }, [data.warehouses, data.receipts, data.items]);

  const openNewGrn = (prefillPoKey?: string) => {
    const nextNum = String(data.receipts.length + 1).padStart(4, '0');
    const firstWh = data.warehouses[0];
    const matchedPo = prefillPoKey
      ? data.purchaseOrders.find(
          (o) => o.id === prefillPoKey || o.referenceNumber === prefillPoKey,
        )
      : undefined;
    const linkedShip = matchedPo
      ? data.shipments.find((s) => s.poId === matchedPo.id)
      : undefined;

    setGrnForm({
      referenceNumber: `${grnPrefix}${new Date().getFullYear()}-${nextNum}`,
      warehouseId: firstWh?.id || '',
      poId: matchedPo?.id || '',
      shipmentId: linkedShip?.id || '',
      receivedByName: user?.displayName || user?.email?.split('@')[0] || '',
      receivedAt: new Date().toISOString().slice(0, 10),
      discrepancyNotes: '',
      notes:
        matchedPo && resolveScope(matchedPo.purchaseScope) === 'local'
          ? isAr
            ? `استلام مباشر من مورد محلي (${matchedPo.supplierName})`
            : `Direct local supplier receipt (${matchedPo.supplierName})`
          : '',
      items: (matchedPo?.items || []).map((it) => ({
        ...it,
        receivedQty: it.quantity,
        damagedQty: 0,
        missingQty: 0,
      })),
    });
    setGrnOpen(true);
  };

  useEffect(() => {
    if (loadingWorkspace) return;
    if (searchParams.get('new') !== '1') return;
    const poParam = searchParams.get('po') || undefined;
    openNewGrn(poParam);
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, loadingWorkspace]);

  const selectedGrnPo = useMemo(
    () => data.purchaseOrders.find((o) => o.id === grnForm.poId),
    [data.purchaseOrders, grnForm.poId],
  );
  const selectedGrnPoIsLocal = selectedGrnPo
    ? resolveScope(selectedGrnPo.purchaseScope) === 'local'
    : false;

  const handleSelectPo = (poId: string) => {
    const po = data.purchaseOrders.find((o) => o.id === poId);
    const linkedShip = data.shipments.find((s) => s.poId === poId);
    const isLocalPo = po ? resolveScope(po.purchaseScope) === 'local' : false;
    setGrnForm((prev) => ({
      ...prev,
      poId,
      shipmentId: isLocalPo ? '' : linkedShip?.id || prev.shipmentId,
      items: (po?.items || []).map((it) => ({
        ...it,
        receivedQty: it.quantity,
        damagedQty: 0,
        missingQty: 0,
      })),
    }));
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !whForm.code.trim() || !whForm.name.trim()) return;
    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'warehouses', {
        code: whForm.code.trim().toUpperCase().slice(0, 40),
        name: whForm.name.trim().slice(0, 140),
        location: whForm.location.trim().slice(0, 200),
        managerName: whForm.managerName.trim().slice(0, 120),
        capacity: whForm.capacity.trim().slice(0, 60),
        status: 'active',
        notes: whForm.notes.trim().slice(0, 1000),
      });
      await refreshWorkspace();
      setWhOpen(false);
      setWhForm({ code: '', name: '', location: '', managerName: '', capacity: '', notes: '' });
      showToast(isAr ? 'تمت إضافة المستودع بنجاح' : 'Warehouse created', 'success');
    } catch {
      showToast(isAr ? 'فشل حفظ المستودع' : 'Failed to create warehouse', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !grnForm.referenceNumber.trim()) return;
    const wh = data.warehouses.find((w) => w.id === grnForm.warehouseId);
    const po = data.purchaseOrders.find((p) => p.id === grnForm.poId);
    const sh = data.shipments.find((s) => s.id === grnForm.shipmentId);

    const hasDiscrepancy = grnForm.items.some(
      (i) => (i.damagedQty || 0) > 0 || (i.missingQty || 0) > 0,
    );
    const totalOrdered = grnForm.items.reduce((s, i) => s + (i.quantity || 0), 0);
    const totalReceived = grnForm.items.reduce((s, i) => s + (i.receivedQty || 0), 0);
    const computedStatus: GoodsReceiptRecord['status'] = hasDiscrepancy
      ? 'discrepancy'
      : totalOrdered > 0 && totalReceived < totalOrdered
      ? 'partial'
      : 'completed';

    setSaving(true);
    try {
      await createFactoryDoc(activeFactory.id, 'receipts', {
        referenceNumber: grnForm.referenceNumber.trim().slice(0, 50),
        warehouseId: wh?.id || '',
        warehouseName: (wh?.name || wh?.code || 'Main Warehouse').slice(0, 140),
        poId: po?.id || '',
        poReference: po?.referenceNumber || '',
        shipmentId: sh?.id || '',
        shipmentRef: sh?.referenceNumber || '',
        receivedByName: grnForm.receivedByName.trim().slice(0, 120),
        receivedAt: grnForm.receivedAt,
        status: computedStatus,
        matchStatus: hasDiscrepancy ? 'discrepancy' : totalReceived >= totalOrdered ? 'matched' : 'partial',
        items: grnForm.items,
        discrepancyNotes: grnForm.discrepancyNotes.trim().slice(0, 1000),
        notes: grnForm.notes.trim().slice(0, 1500),
      });

      // Update catalog stock quantities for received items
      for (const line of grnForm.items) {
        const goodQty = Math.max(0, (line.receivedQty || 0) - (line.damagedQty || 0));
        if (goodQty > 0 && line.itemId) {
          const catalogItem = data.items.find((it) => it.id === line.itemId);
          if (catalogItem) {
            await updateFactoryDoc(activeFactory.id, 'items', catalogItem.id, {
              currentStock: (catalogItem.currentStock || 0) + goodQty,
            });
          }
        }
      }

      // Update linked PO received percent & status if not already completed
      if (po && !['completed', 'cancelled'].includes(po.status) && totalOrdered > 0) {
        const pct = Math.min(100, Math.round((totalReceived / totalOrdered) * 100));
        await updateFactoryDoc(activeFactory.id, 'purchaseOrders', po.id, {
          receivedPercent: pct,
          status: pct >= 100 ? 'fully_received' : 'partially_received',
        });
      }

      await refreshWorkspace();
      setGrnOpen(false);
      showToast(isAr ? 'تم اعتماد سند الاستلام وتحديث أرصدة المخزون' : 'GRN saved & inventory stock updated', 'success');
    } catch {
      showToast(isAr ? 'تعذر حفظ سند الاستلام' : 'Failed to save GRN', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintGrn = (rec: GoodsReceiptRecord) => {
    setPrintDocument({
      docType: 'grn',
      titleAr: 'سند استلام وفحص بضاعة (GRN)',
      titleEn: 'Goods Received Note (GRN)',
      referenceNumber: rec.referenceNumber,
      issueDate: rec.receivedAt || new Date().toISOString().slice(0, 10),
      partyName: rec.warehouseName,
      partyMeta: `PO: ${rec.poReference || '-'} | SHP: ${rec.shipmentRef || '-'}`,
      currency: activeFactory?.defaultCurrency || 'USD',
      items: rec.items || [],
      summaryRows: [
        { labelAr: 'المستلم بالمستودع', labelEn: 'Received By', value: rec.receivedByName || '-' },
        { labelAr: 'حالة المطابقة', labelEn: 'Match Status', value: rec.matchStatus || rec.status },
        { labelAr: 'ملاحظات النقص أو التلف', labelEn: 'Discrepancy Notes', value: rec.discrepancyNotes || (isAr ? 'لا يوجد' : 'None') },
      ],
      notes: rec.notes,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.warehouses')}`}
        title={isAr ? 'المستودعات واستلام البضائع (GRN)' : 'Warehouses & Goods Receiving (GRN)'}
        description={
          isAr
            ? 'إدارة مستودعات المصنع، توثيق الاستلام الكلي والجزئي، تسجيل التلف والنقص، والتحديث الفوري للمخزون وأوامر الشراء.'
            : 'Manage factory warehouses, record full or partial receipts, log damaged/missing discrepancies, and automatically update stock.'
        }
        actions={
          <>
            <ExportPdfButton
              buildReport={() =>
                buildWarehousesGrnReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button variant="outline" size="sm" icon={<WarehouseIcon className="w-4 h-4" />} onClick={() => setWhOpen(true)}>
              {isAr ? 'إضافة مستودع' : 'New Warehouse'}
            </Button>
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={() => openNewGrn()}>
              {isAr ? 'سند استلام جديد (GRN)' : 'New Goods Receipt'}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile label={isAr ? 'المستودعات النشطة' : 'Active Warehouses'} value={metrics.activeWh} accent="navy" />
        <MetricTile label={isAr ? 'سندات استلام مكتملة' : 'Completed GRNs'} value={metrics.completedGrns} accent="teal" />
        <MetricTile
          label={isAr ? 'استلام جزئي / فروقات' : 'Partial / Discrepancies'}
          value={metrics.discrepancyGrns}
          accent={metrics.discrepancyGrns > 0 ? 'amber' : 'navy'}
        />
        <MetricTile
          label={isAr ? 'أصناف تحت الحد الأدنى' : 'Low Stock Alerts'}
          value={metrics.lowStockItems}
          accent={metrics.lowStockItems > 0 ? 'red' : 'teal'}
        />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setTab('grn')}
          className={`px-4 min-h-[42px] rounded-lg text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'grn'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <PackageCheck className="w-4 h-4" />
          {isAr ? 'سندات الاستلام (GRN)' : 'Goods Received Notes'} ({data.receipts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('warehouses')}
          className={`px-4 min-h-[42px] rounded-lg text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
            tab === 'warehouses'
              ? 'bg-slate-900 text-white dark:bg-blue-600'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <WarehouseIcon className="w-4 h-4" />
          {isAr ? 'المستودعات والمواقع' : 'Warehouses'} ({data.warehouses.length})
        </button>
      </div>

      {tab === 'grn' ? (
        <Surface padding={false}>
          {loadingWorkspace ? (
            <div className="p-5"><SkeletonRows rows={4} /></div>
          ) : data.receipts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={isAr ? 'لا توجد سندات استلام بعد' : 'No Goods Receipts yet'}
                action={<Button size="sm" onClick={() => openNewGrn()}>{isAr ? 'إنشاء أول سند استلام' : 'Create First GRN'}</Button>}
              />
            </div>
          ) : (
            <>
              {/* Mobile GRN Cards */}
              <div className="md:hidden space-y-3 p-3.5">
                {data.receipts.map((rec) => {
                  const damaged = (rec.items || []).reduce((s, i) => s + (i.damagedQty || 0), 0);
                  const missing = (rec.items || []).reduce((s, i) => s + (i.missingQty || 0), 0);
                  const linkedPo = rec.poId
                    ? data.purchaseOrders.find((p) => p.id === rec.poId)
                    : undefined;
                  return (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-sm text-slate-900 dark:text-white truncate">
                              {rec.referenceNumber}
                            </span>
                            {linkedPo && <ScopeLabel scope={linkedPo.purchaseScope} />}
                          </div>
                          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate mt-0.5">
                            {rec.warehouseName}
                          </div>
                        </div>
                        <StatusLabel status={rec.status} />
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-lg">
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">{isAr ? 'أمر الشراء / الشحنة' : 'PO / Shipment'}</div>
                          <div className="font-mono text-slate-800 dark:text-slate-200 truncate">{rec.poReference || '-'}</div>
                          {rec.shipmentRef ? (
                            <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate">{rec.shipmentRef}</div>
                          ) : linkedPo && resolveScope(linkedPo.purchaseScope) === 'local' ? (
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 truncate">
                              {isAr ? 'تسليم محلي مباشر' : 'Direct local delivery'}
                            </div>
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-slate-400">{isAr ? 'المستلم / التاريخ' : 'Received By'}</div>
                          <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{rec.receivedByName || '-'}</div>
                          <div className="font-mono text-[11px] text-slate-500">{rec.receivedAt || '-'}</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                        <div>
                          <span className="text-slate-500 me-2">{(rec.items || []).length} {isAr ? 'صنف' : 'lines'}</span>
                          {damaged > 0 || missing > 0 ? (
                            <span className="text-red-600 inline-flex items-center gap-1 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {isAr ? `تالف: ${damaged} | ناقص: ${missing}` : `Dmg: ${damaged} | Miss: ${missing}`}
                            </span>
                          ) : (
                            <span className="text-emerald-600 inline-flex items-center gap-1 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {isAr ? 'مطابق' : 'Matched'}
                            </span>
                          )}
                        </div>
                        <Button variant="outline" size="sm" icon={<Printer className="w-4 h-4" />} onClick={() => handlePrintGrn(rec)}>
                          {t('common.print')}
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
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'رقم السند' : 'GRN Ref'}</th>
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'المستودع' : 'Warehouse'}</th>
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'أمر الشراء / الشحنة' : 'PO / Shipment'}</th>
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'المستلم / التاريخ' : 'Received By / Date'}</th>
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'الأصناف والفحص' : 'Items & Inspection'}</th>
                      <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                      <th className="text-end font-semibold px-4 py-3">{isAr ? 'طباعة' : 'Print'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.receipts.map((rec) => {
                      const damaged = (rec.items || []).reduce((s, i) => s + (i.damagedQty || 0), 0);
                      const missing = (rec.items || []).reduce((s, i) => s + (i.missingQty || 0), 0);
                      const linkedPo = rec.poId
                        ? data.purchaseOrders.find((p) => p.id === rec.poId)
                        : undefined;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            <div className="font-mono font-semibold text-slate-900 dark:text-white">
                              {rec.referenceNumber}
                            </div>
                            {linkedPo && (
                              <div className="mt-0.5">
                                <ScopeLabel scope={linkedPo.purchaseScope} />
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800 dark:text-slate-200">
                            {rec.warehouseName}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            <div>{rec.poReference || '-'}</div>
                            {rec.shipmentRef ? (
                              <div className="text-blue-600 dark:text-blue-400">{rec.shipmentRef}</div>
                            ) : linkedPo && resolveScope(linkedPo.purchaseScope) === 'local' ? (
                              <div className="font-sans text-[11px] text-emerald-600 dark:text-emerald-400">
                                {isAr ? 'تسليم محلي مباشر' : 'Direct local delivery'}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div className="font-medium text-slate-800 dark:text-slate-200">{rec.receivedByName || '-'}</div>
                            <div className="font-mono text-slate-500">{rec.receivedAt || '-'}</div>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <div>{(rec.items || []).length} {isAr ? 'صنف' : 'lines'}</div>
                            {damaged > 0 || missing > 0 ? (
                              <div className="text-red-600 flex items-center gap-1 font-semibold">
                                <AlertTriangle className="w-3 h-3" />
                                {isAr ? `تالف: ${damaged} | ناقص: ${missing}` : `Dmg: ${damaged} | Miss: ${missing}`}
                              </div>
                            ) : (
                              <div className="text-emerald-600 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" /> {isAr ? 'مطابق' : 'Matched'}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StatusLabel status={rec.status} />
                          </td>
                          <td className="px-4 py-3 text-end">
                            <Button variant="ghost" size="sm" icon={<Printer className="w-3.5 h-3.5" />} onClick={() => handlePrintGrn(rec)} />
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
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.warehouses.map((w) => (
            <Surface key={w.id}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400">{w.code}</span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{w.name}</h3>
                </div>
                <StatusLabel status={w.status} />
              </div>
              <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <div><strong>{isAr ? 'الموقع:' : 'Location:'}</strong> {w.location || '-'}</div>
                <div><strong>{isAr ? 'أمين المستودع:' : 'Manager:'}</strong> {w.managerName || '-'}</div>
                <div><strong>{isAr ? 'السعة:' : 'Capacity:'}</strong> {w.capacity || '-'}</div>
              </div>
            </Surface>
          ))}
        </div>
      )}

      {/* New Warehouse Modal */}
      <Modal open={whOpen} onClose={() => setWhOpen(false)} title={isAr ? 'إضافة مستودع جديد' : 'Add New Warehouse'} size="md">
        <form onSubmit={handleCreateWarehouse} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'كود المستودع' : 'Warehouse Code'} required>
              <input required value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value })} placeholder="WH-02" className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'السعة الاستيعابية' : 'Capacity'}>
              <input value={whForm.capacity} onChange={(e) => setWhForm({ ...whForm, capacity: e.target.value })} placeholder="2,000 Pallets" className={inputClass} />
            </Field>
          </div>
          <Field label={isAr ? 'اسم المستودع' : 'Warehouse Name'} required>
            <input required value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} className={inputClass} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={isAr ? 'الموقع / البوابة' : 'Location'}>
              <input value={whForm.location} onChange={(e) => setWhForm({ ...whForm, location: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'مسؤول المستودع' : 'Warehouse Manager'}>
              <input value={whForm.managerName} onChange={(e) => setWhForm({ ...whForm, managerName: e.target.value })} className={inputClass} />
            </Field>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setWhOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{t('common.save')}</Button>
          </div>
        </form>
      </Modal>

      {/* New GRN Modal */}
      <Modal open={grnOpen} onClose={() => setGrnOpen(false)} title={isAr ? 'إنشاء سند استلام وفحص بضاعة (GRN)' : 'Create Goods Received Note (GRN)'} size="xl">
        <form onSubmit={handleCreateGrn} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'رقم سند الاستلام' : 'GRN Reference'} required>
              <input required value={grnForm.referenceNumber} onChange={(e) => setGrnForm({ ...grnForm, referenceNumber: e.target.value })} className={`${inputClass} font-mono`} />
            </Field>
            <Field label={isAr ? 'المستودع المستلم' : 'Receiving Warehouse'} required>
              <select required value={grnForm.warehouseId} onChange={(e) => setGrnForm({ ...grnForm, warehouseId: e.target.value })} className={inputClass}>
                <option value="">{isAr ? '— اختر مستودعاً —' : '— Select Warehouse —'}</option>
                {data.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.code} — {w.name}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'أمر الشراء (PO)' : 'Purchase Order'}>
              <select value={grnForm.poId} onChange={(e) => handleSelectPo(e.target.value)} className={inputClass}>
                <option value="">{isAr ? '— اختر أمر شراء لتحميل الأصناف —' : '— Select PO to load items —'}</option>
                {data.purchaseOrders.map((po) => {
                  const tag =
                    resolveScope(po.purchaseScope) === 'local'
                      ? isAr ? '[محلي]' : '[Local]'
                      : isAr ? '[دولي]' : '[Intl]';
                  return (
                    <option key={po.id} value={po.id}>
                      {tag} {po.referenceNumber} — {po.supplierName}
                    </option>
                  );
                })}
              </select>
            </Field>
          </div>

          {selectedGrnPoIsLocal && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span>
                {isAr
                  ? 'استلام مباشر لأمر شراء محلي — يتم تحديث أرصدة المخزون فوراً دون الحاجة لشحنة دولية أو تخليص جمركي.'
                  : 'Direct warehouse receipt for a Local PO — inventory updates immediately without international shipping or customs.'}
              </span>
              <ScopeLabel scope="local" />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {!selectedGrnPoIsLocal && (
              <Field label={isAr ? 'الشحنة المرتبطة' : 'Linked Shipment'}>
                <select value={grnForm.shipmentId} onChange={(e) => setGrnForm({ ...grnForm, shipmentId: e.target.value })} className={inputClass}>
                  <option value="">{isAr ? '— اختياري —' : '— Optional —'}</option>
                  {data.shipments.map((s) => (
                    <option key={s.id} value={s.id}>{s.referenceNumber}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={isAr ? 'اسم المستلم' : 'Received By'}>
              <input value={grnForm.receivedByName} onChange={(e) => setGrnForm({ ...grnForm, receivedByName: e.target.value })} className={inputClass} />
            </Field>
            <Field label={isAr ? 'تاريخ الاستلام' : 'Receiving Date'}>
              <input type="date" value={grnForm.receivedAt} onChange={(e) => setGrnForm({ ...grnForm, receivedAt: e.target.value })} className={inputClass} />
            </Field>
          </div>

          {/* Line Item Receiving Verification */}
          {grnForm.items.length > 0 && (
            <>
              {/* Mobile Receiving Cards */}
              <div className="md:hidden space-y-3">
                {grnForm.items.map((line, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{line.name}</span>
                      <span className="font-mono text-xs text-slate-500 shrink-0">
                        {isAr ? 'المطلوب:' : 'Ord:'} {line.quantity} {line.unit}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'المستلم' : 'Received'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={line.receivedQty ?? 0}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0;
                            const next = [...grnForm.items];
                            next[idx] = { ...line, receivedQty: val, missingQty: Math.max(0, line.quantity - val) };
                            setGrnForm({ ...grnForm, items: next });
                          }}
                          className={`${inputClass} font-mono text-center px-2`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'تالف' : 'Damaged'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={line.damagedQty ?? 0}
                          onChange={(e) => {
                            const next = [...grnForm.items];
                            next[idx] = { ...line, damagedQty: Number(e.target.value) || 0 };
                            setGrnForm({ ...grnForm, items: next });
                          }}
                          className={`${inputClass} font-mono text-center px-2`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          {isAr ? 'ناقص' : 'Missing'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={line.missingQty ?? 0}
                          onChange={(e) => {
                            const next = [...grnForm.items];
                            next[idx] = { ...line, missingQty: Number(e.target.value) || 0 };
                            setGrnForm({ ...grnForm, items: next });
                          }}
                          className={`${inputClass} font-mono text-center px-2`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Receiving Table */}
              <div className="hidden md:block border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                    <tr>
                      <th className="text-start px-3 py-2">{isAr ? 'الصنف' : 'Item'}</th>
                      <th className="text-end px-3 py-2">{isAr ? 'المطلوب' : 'Ordered'}</th>
                      <th className="text-end px-3 py-2">{isAr ? 'المستلم فعلياً' : 'Received'}</th>
                      <th className="text-end px-3 py-2">{isAr ? 'تالف' : 'Damaged'}</th>
                      <th className="text-end px-3 py-2">{isAr ? 'ناقص' : 'Missing'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {grnForm.items.map((line, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-medium">{line.name}</td>
                        <td className="px-3 py-2 text-end font-mono">{line.quantity} {line.unit}</td>
                        <td className="px-3 py-2 text-end">
                          <input
                            type="number"
                            min="0"
                            value={line.receivedQty ?? 0}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 0;
                              const next = [...grnForm.items];
                              next[idx] = { ...line, receivedQty: val, missingQty: Math.max(0, line.quantity - val) };
                              setGrnForm({ ...grnForm, items: next });
                            }}
                            className="w-20 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-end font-mono"
                          />
                        </td>
                        <td className="px-3 py-2 text-end">
                          <input
                            type="number"
                            min="0"
                            value={line.damagedQty ?? 0}
                            onChange={(e) => {
                              const next = [...grnForm.items];
                              next[idx] = { ...line, damagedQty: Number(e.target.value) || 0 };
                              setGrnForm({ ...grnForm, items: next });
                            }}
                            className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-end font-mono"
                          />
                        </td>
                        <td className="px-3 py-2 text-end">
                          <input
                            type="number"
                            min="0"
                            value={line.missingQty ?? 0}
                            onChange={(e) => {
                              const next = [...grnForm.items];
                              next[idx] = { ...line, missingQty: Number(e.target.value) || 0 };
                              setGrnForm({ ...grnForm, items: next });
                            }}
                            className="w-16 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-end font-mono"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <Field label={isAr ? 'ملاحظات الفحص والفروقات (إن وجدت)' : 'Inspection & Discrepancy Notes'}>
            <textarea rows={2} value={grnForm.discrepancyNotes} onChange={(e) => setGrnForm({ ...grnForm, discrepancyNotes: e.target.value })} className={inputClass} />
          </Field>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setGrnOpen(false)}>{t('common.cancel')}</Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">{isAr ? 'اعتماد الاستلام وتحديث المخزون' : 'Confirm Receipt & Update Stock'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
