import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Ship,
  Plane,
  Truck,
  Plus,
  Search,
  Printer,
  Container,
  Clock,
  MapPin,
  Download,
  AlertTriangle,
  CheckCircle2,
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
import { buildShipmentsReport } from '../../services/pdfReportsService';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type {
  ShipmentRecord,
  ContainerItem,
  ShipmentTimelineEvent,
} from '../../types/erp';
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

const SHIPMENT_STATUSES = [
  'booked',
  'loaded',
  'in_transit',
  'arrived_port',
  'customs_clearance',
  'released',
  'in_land_transport',
  'delivered',
  'delayed',
  'cancelled',
] as const;

const CONTAINER_TYPES: ContainerItem['containerType'][] = [
  '20FT',
  '40FT',
  '40FT_HC',
  'REEFER',
  'LCL',
];

function computeDelayDays(originalEta?: string, currentEta?: string): number {
  if (!originalEta || !currentEta) return 0;
  const orig = new Date(originalEta).getTime();
  const curr = new Date(currentEta).getTime();
  if (Number.isNaN(orig) || Number.isNaN(curr)) return 0;
  return Math.round((curr - orig) / 86400000);
}

export const ShipmentsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data, loadingWorkspace, refreshWorkspace, user } = useWorkspace();
  const showToast = useAppStore((s) => s.showToast);
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sea' | 'air' | 'land'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<ShipmentRecord | null>(null);
  const [saving, setSaving] = useState(false);

  // Create shipment form state
  const defaultCurrency = activeFactory?.defaultCurrency || 'USD';
  const prefix = activeFactory?.settings?.shipmentPrefix || 'SHP-';
  const [form, setForm] = useState({
    referenceNumber: '',
    shipmentType: 'sea' as 'sea' | 'air' | 'land',
    poId: '',
    supplierName: '',
    shippingCompany: '',
    agentContact: '',
    bookingNumber: '',
    billOfLading: '',
    vesselName: '',
    voyageNumber: '',
    originPort: '',
    originCountry: '',
    destinationPort: '',
    destinationCountry: '',
    lastLocationName: '',
    departureDate: new Date().toISOString().slice(0, 10),
    eta: '',
    originalEta: '',
    incoterm: 'CIF',
    currency: defaultCurrency,
    freightCost: '',
    insuranceCost: '',
    status: 'booked',
    notes: '',
  });

  // Add container inline form
  const [newContainer, setNewContainer] = useState({
    containerNumber: '',
    containerType: '40FT_HC' as ContainerItem['containerType'],
    sealNumber: '',
    grossWeightKg: '',
    netWeightKg: '',
    volumeCbm: '',
    packageCount: '',
  });

  // Add verified timeline event inline form
  const [newEvent, setNewEvent] = useState({
    title: '',
    location: '',
    eventAt: new Date().toISOString().slice(0, 10),
    source: 'Shipping Agent Notice',
    notes: '',
  });

  const filtered = useMemo(() => {
    return data.shipments.filter((s) => {
      if (typeFilter !== 'all' && s.shipmentType !== typeFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.referenceNumber.toLowerCase().includes(q) ||
        (s.billOfLading || '').toLowerCase().includes(q) ||
        (s.vesselName || '').toLowerCase().includes(q) ||
        (s.supplierName || '').toLowerCase().includes(q) ||
        s.originPort.toLowerCase().includes(q) ||
        s.destinationPort.toLowerCase().includes(q)
      );
    });
  }, [data.shipments, typeFilter, statusFilter, search]);

  const metrics = useMemo(() => {
    const active = data.shipments.filter(
      (s) => !['delivered', 'cancelled'].includes(s.status),
    ).length;
    const delayed = data.shipments.filter(
      (s) => s.status === 'delayed' || computeDelayDays(s.originalEta, s.eta) > 0,
    ).length;
    const totalContainers = data.shipments.reduce(
      (sum, s) => sum + (s.containers?.length || 0),
      0,
    );
    const totalFreight = data.shipments.reduce(
      (sum, s) => sum + (s.freightCost || 0) + (s.insuranceCost || 0),
      0,
    );
    return { active, delayed, totalContainers, totalFreight };
  }, [data.shipments]);

  const openCreateModal = () => {
    const nextNum = String(data.shipments.length + 1).padStart(4, '0');
    setForm({
      referenceNumber: `${prefix}${new Date().getFullYear()}-${nextNum}`,
      shipmentType: 'sea',
      poId: '',
      supplierName: '',
      shippingCompany: '',
      agentContact: '',
      bookingNumber: '',
      billOfLading: '',
      vesselName: '',
      voyageNumber: '',
      originPort: '',
      originCountry: '',
      destinationPort: '',
      destinationCountry: '',
      lastLocationName: '',
      departureDate: new Date().toISOString().slice(0, 10),
      eta: '',
      originalEta: '',
      incoterm: 'CIF',
      currency: defaultCurrency,
      freightCost: '',
      insuranceCost: '',
      status: 'booked',
      notes: '',
    });
    setCreateOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    const poParam = searchParams.get('po') || '';
    const matchedPo = poParam
      ? data.purchaseOrders.find((p) => p.referenceNumber === poParam || p.id === poParam)
      : undefined;
    const nextNum = String(data.shipments.length + 1).padStart(4, '0');
    setForm({
      referenceNumber: `${prefix}${new Date().getFullYear()}-${nextNum}`,
      shipmentType: 'sea',
      poId: matchedPo?.id || '',
      supplierName: matchedPo?.supplierName || '',
      shippingCompany: '',
      agentContact: '',
      bookingNumber: '',
      billOfLading: '',
      vesselName: '',
      voyageNumber: '',
      originPort: '',
      originCountry: '',
      destinationPort: '',
      destinationCountry: '',
      lastLocationName: '',
      departureDate: new Date().toISOString().slice(0, 10),
      eta: '',
      originalEta: '',
      incoterm: matchedPo?.deliveryTerms || 'CIF',
      currency: matchedPo?.currency || defaultCurrency,
      freightCost: '',
      insuranceCost: '',
      status: 'booked',
      notes: '',
    });
    setCreateOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, data.purchaseOrders, data.shipments.length, prefix, defaultCurrency]);

  const handleSelectPo = (poId: string) => {
    const po = data.purchaseOrders.find((p) => p.id === poId);
    setForm((prev) => ({
      ...prev,
      poId,
      supplierName: po?.supplierName || prev.supplierName,
      currency: po?.currency || prev.currency,
      incoterm: po?.deliveryTerms?.split(' ')[0]?.slice(0, 10) || prev.incoterm,
    }));
  };

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory) return;
    if (!form.referenceNumber.trim() || !form.originPort.trim() || !form.destinationPort.trim()) {
      showToast(isAr ? 'أكمل الحقول الأساسية للشحنة' : 'Complete required shipment fields', 'error');
      return;
    }
    setSaving(true);
    try {
      const linkedPo = data.purchaseOrders.find((p) => p.id === form.poId);
      const initialEvent: ShipmentTimelineEvent = {
        id: makeId('tl'),
        title: isAr ? 'إنشاء ملف الشحنة وتسجيل الحجز' : 'Shipment record created & booked',
        location: form.originPort.trim(),
        eventAt: form.departureDate || new Date().toISOString().slice(0, 10),
        source: 'Manual System Entry',
        actorName: user?.displayName || user?.email || 'Import Officer',
      };
      await createFactoryDoc(activeFactory.id, 'shipments', {
        referenceNumber: form.referenceNumber.trim().slice(0, 50),
        shipmentType: form.shipmentType,
        supplierId: linkedPo?.supplierId || '',
        supplierName: form.supplierName.trim().slice(0, 160),
        poId: linkedPo?.id || '',
        poReference: linkedPo?.referenceNumber || '',
        shippingCompany: form.shippingCompany.trim().slice(0, 140),
        agentContact: form.agentContact.trim().slice(0, 140),
        bookingNumber: form.bookingNumber.trim().slice(0, 80),
        billOfLading: form.billOfLading.trim().slice(0, 80),
        vesselName: form.vesselName.trim().slice(0, 120),
        voyageNumber: form.voyageNumber.trim().slice(0, 60),
        originPort: form.originPort.trim().slice(0, 120),
        originCountry: form.originCountry.trim().slice(0, 80),
        destinationPort: form.destinationPort.trim().slice(0, 120),
        destinationCountry: form.destinationCountry.trim().slice(0, 80),
        lastLocationName: (form.lastLocationName || form.originPort).trim().slice(0, 140),
        trackingSource: 'Manual Carrier Verification',
        departureDate: form.departureDate,
        eta: form.eta,
        originalEta: form.originalEta || form.eta,
        incoterm: form.incoterm.slice(0, 20),
        currency: form.currency.slice(0, 10),
        freightCost: Number(form.freightCost) || 0,
        insuranceCost: Number(form.insuranceCost) || 0,
        status: form.status,
        containers: [],
        timeline: [initialEvent],
        notes: form.notes.trim().slice(0, 1500),
      });
      await refreshWorkspace();
      setCreateOpen(false);
      showToast(isAr ? 'تم تسجيل الشحنة الدولية بنجاح' : 'International shipment created', 'success');
    } catch {
      showToast(isAr ? 'تعذر حفظ الشحنة' : 'Failed to create shipment', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (shipment: ShipmentRecord, nextStatus: string) => {
    if (!activeFactory || shipment.status === 'cancelled') return;
    try {
      const patch: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === 'arrived_port' && !shipment.actualArrivalAt) {
        patch.actualArrivalAt = new Date().toISOString().slice(0, 10);
      }
      await updateFactoryDoc(activeFactory.id, 'shipments', shipment.id, patch, {
        ar: `تحديث حالة الشحنة ${shipment.referenceNumber} إلى ${nextStatus}`,
        en: `Updated shipment ${shipment.referenceNumber} status to ${nextStatus}`,
        ref: shipment.referenceNumber,
      });
      await refreshWorkspace();
      if (selectedShipment?.id === shipment.id) {
        setSelectedShipment({ ...shipment, status: nextStatus });
      }
      showToast(isAr ? 'تم تحديث حالة الشحنة' : 'Shipment status updated', 'success');
    } catch {
      showToast(isAr ? 'فشل التحديث' : 'Failed to update status', 'error');
    }
  };

  const handleUpdateEta = async (shipment: ShipmentRecord, nextEta: string) => {
    if (!activeFactory || !nextEta) return;
    try {
      await updateFactoryDoc(
        activeFactory.id,
        'shipments',
        shipment.id,
        { eta: nextEta },
        {
          ar: `تعديل موعد الوصول ETA للشحنة ${shipment.referenceNumber} إلى ${nextEta}`,
          en: `Updated ETA for shipment ${shipment.referenceNumber} to ${nextEta}`,
          ref: shipment.referenceNumber,
        },
      );
      await refreshWorkspace();
      setSelectedShipment({ ...shipment, eta: nextEta });
      showToast(isAr ? 'تم تحديث موعد الوصول المتوقع' : 'ETA updated', 'success');
    } catch {
      showToast(isAr ? 'فشل تحديث ETA' : 'Failed to update ETA', 'error');
    }
  };

  const handleAddContainer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !selectedShipment || !newContainer.containerNumber.trim()) return;
    const item: ContainerItem = {
      id: makeId('cnt'),
      containerNumber: newContainer.containerNumber.trim().toUpperCase(),
      containerType: newContainer.containerType,
      sealNumber: newContainer.sealNumber.trim(),
      grossWeightKg: Number(newContainer.grossWeightKg) || 0,
      netWeightKg: Number(newContainer.netWeightKg) || 0,
      volumeCbm: Number(newContainer.volumeCbm) || 0,
      packageCount: Number(newContainer.packageCount) || 0,
      status: selectedShipment.status,
    };
    const updatedList = [...(selectedShipment.containers || []), item].slice(0, 20);
    setSaving(true);
    try {
      await updateFactoryDoc(
        activeFactory.id,
        'shipments',
        selectedShipment.id,
        { containers: updatedList },
        {
          ar: `إضافة حاوية ${item.containerNumber} إلى الشحنة ${selectedShipment.referenceNumber}`,
          en: `Added container ${item.containerNumber} to ${selectedShipment.referenceNumber}`,
          ref: selectedShipment.referenceNumber,
        },
      );
      setSelectedShipment({ ...selectedShipment, containers: updatedList });
      setNewContainer({
        containerNumber: '',
        containerType: '40FT_HC',
        sealNumber: '',
        grossWeightKg: '',
        netWeightKg: '',
        volumeCbm: '',
        packageCount: '',
      });
      await refreshWorkspace();
      showToast(isAr ? 'تمت إضافة الحاوية للشحنة' : 'Container added to shipment', 'success');
    } catch {
      showToast(isAr ? 'تعذر إضافة الحاوية' : 'Failed to add container', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddTimelineEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFactory || !selectedShipment || !newEvent.title.trim()) return;
    const ev: ShipmentTimelineEvent = {
      id: makeId('tl'),
      title: newEvent.title.trim(),
      location: newEvent.location.trim() || selectedShipment.lastLocationName || selectedShipment.destinationPort,
      eventAt: newEvent.eventAt || new Date().toISOString().slice(0, 10),
      source: newEvent.source.trim() || 'Manual Update',
      actorName: user?.displayName || user?.email || 'Import Officer',
      notes: newEvent.notes.trim(),
    };
    const updatedTimeline = [...(selectedShipment.timeline || []), ev].slice(-40);
    setSaving(true);
    try {
      await updateFactoryDoc(
        activeFactory.id,
        'shipments',
        selectedShipment.id,
        {
          timeline: updatedTimeline,
          lastLocationName: ev.location.slice(0, 140),
          trackingSource: ev.source.slice(0, 100),
        },
        {
          ar: `تحديث مسار الشحنة ${selectedShipment.referenceNumber}: ${ev.location}`,
          en: `Logged tracking milestone for ${selectedShipment.referenceNumber}: ${ev.location}`,
          ref: selectedShipment.referenceNumber,
        },
      );
      setSelectedShipment({
        ...selectedShipment,
        timeline: updatedTimeline,
        lastLocationName: ev.location,
        trackingSource: ev.source,
      });
      setNewEvent({
        title: '',
        location: '',
        eventAt: new Date().toISOString().slice(0, 10),
        source: 'Shipping Agent Notice',
        notes: '',
      });
      await refreshWorkspace();
      showToast(isAr ? 'تم توثيق تحديث التتبع في السجل الزمني' : 'Tracking milestone recorded', 'success');
    } catch {
      showToast(isAr ? 'تعذر إضافة التحديث' : 'Failed to log milestone', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePrintShipment = (s: ShipmentRecord) => {
    const delay = computeDelayDays(s.originalEta, s.eta);
    setPrintDocument({
      docType: 'shipment_report',
      titleAr: 'تقرير الشحنة الدولية والحاويات',
      titleEn: 'International Shipment & Container Report',
      referenceNumber: s.referenceNumber,
      issueDate: s.departureDate || new Date().toISOString().slice(0, 10),
      partyName: s.supplierName || s.shippingCompany || '-',
      partyMeta: `${s.originPort} → ${s.destinationPort} | B/L: ${s.billOfLading || '-'}`,
      currency: s.currency || defaultCurrency,
      items: (s.containers || []).map((c) => ({
        sku: c.containerType,
        name: `${c.containerNumber} (Seal: ${c.sealNumber || '-'})`,
        quantity: c.packageCount || 1,
        unit: `${c.grossWeightKg} kg / ${c.volumeCbm} CBM`,
        unitPrice: 0,
        total: 0,
      })),
      summaryRows: [
        { labelAr: 'شركة الشحن / السفينة', labelEn: 'Carrier / Vessel', value: `${s.shippingCompany || '-'} / ${s.vesselName || '-'}` },
        { labelAr: 'رقم بوليصة الشحن B/L', labelEn: 'Bill of Lading', value: s.billOfLading || '-' },
        { labelAr: 'الموقع الأخير الموثق', labelEn: 'Last Verified Location', value: s.lastLocationName || s.originPort },
        { labelAr: 'موعد الوصول المتوقع ETA', labelEn: 'Current ETA', value: `${s.eta || '-'} ${delay > 0 ? `(+${delay}d)` : ''}` },
        { labelAr: 'تكلفة الشحن والتأمين', labelEn: 'Freight & Insurance', value: formatMoney((s.freightCost || 0) + (s.insuranceCost || 0), s.currency || defaultCurrency) },
      ],
      notes: s.notes,
    });
  };

  const handleExportCsv = () => {
    exportToCsv(
      `shipments_${activeFactory?.nameEn || 'factory'}`,
      filtered.map((s) => ({
        Reference: s.referenceNumber,
        Type: s.shipmentType,
        Supplier: s.supplierName || '',
        PO: s.poReference || '',
        Carrier: s.shippingCompany || '',
        Vessel: s.vesselName || '',
        BillOfLading: s.billOfLading || '',
        OriginPort: s.originPort,
        DestinationPort: s.destinationPort,
        Departure: s.departureDate || '',
        OriginalETA: s.originalEta || '',
        CurrentETA: s.eta || '',
        DelayDays: computeDelayDays(s.originalEta, s.eta),
        ContainersCount: s.containers?.length || 0,
        FreightCost: s.freightCost || 0,
        InsuranceCost: s.insuranceCost || 0,
        Currency: s.currency || defaultCurrency,
        Status: s.status,
      })),
    );
  };

  const ModeIcon = ({ type }: { type: ShipmentRecord['shipmentType'] }) => {
    if (type === 'air') return <Plane className="w-4 h-4 text-sky-600 dark:text-sky-400" />;
    if (type === 'land') return <Truck className="w-4 h-4 text-amber-600 dark:text-amber-400" />;
    return <Ship className="w-4 h-4 text-blue-600 dark:text-blue-400" />;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.shipments')}`}
        title={isAr ? 'إدارة الشحنات الدولية والحاويات' : 'International Shipments & Containers'}
        description={
          isAr
            ? 'متابعة الشحن البحري والجوي والبري، الحاويات، بوالص الشحن، مواعيد الوصول ETA، وسجل التتبع الموثق.'
            : 'Track sea, air, and land shipments, container manifests, bills of lading, ETA variance, and verified tracking milestones.'
        }
        actions={
          <>
            <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExportCsv}>
              {t('common.exportCsv')}
            </Button>
            <ExportPdfButton
              buildReport={() =>
                buildShipmentsReport({ factory: activeFactory, data, isAr })
              }
            />
            <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={openCreateModal}>
              {isAr ? 'شحنة دولية جديدة' : 'New Shipment'}
            </Button>
          </>
        }
      />

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <MetricTile
          label={isAr ? 'شحنات نشطة قيد المتابعة' : 'Active Shipments'}
          value={metrics.active}
          meta={`${data.shipments.length} ${isAr ? 'إجمالي السجلات' : 'total records'}`}
          accent="blue"
        />
        <MetricTile
          label={isAr ? 'إجمالي الحاويات المسجلة' : 'Tracked Containers'}
          value={metrics.totalContainers}
          meta={isAr ? '20FT / 40FT / HC / LCL' : '20FT / 40FT / HC / LCL'}
          accent="teal"
        />
        <MetricTile
          label={isAr ? 'شحنات بتأخير في ETA' : 'Delayed ETA Alerts'}
          value={metrics.delayed}
          meta={isAr ? 'مقارنة بالموعد الأصلي' : 'vs original ETA'}
          accent={metrics.delayed > 0 ? 'red' : 'navy'}
        />
        <MetricTile
          label={isAr ? 'إجمالي أجور الشحن والتأمين' : 'Total Freight & Insurance'}
          value={formatMoney(metrics.totalFreight, defaultCurrency)}
          meta={isAr ? 'مرتبطة بمحرك التكلفة الواصلة' : 'Feeds Landed Cost Engine'}
          accent="navy"
        />
      </div>

      {/* Filters */}
      <Surface>
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAr ? 'بحث برقم الشحنة، B/L، السفينة، أو الميناء...' : 'Search by ref, B/L, vessel, or port...'}
              className={`${inputClass} ps-9`}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
              {(['all', 'sea', 'air', 'land'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTypeFilter(mode)}
                  className={`px-3.5 min-h-[40px] rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === mode
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {mode === 'all'
                    ? isAr ? 'الكل' : 'All Modes'
                    : mode === 'sea'
                    ? isAr ? 'بحري' : 'Sea'
                    : mode === 'air'
                    ? isAr ? 'جوي' : 'Air'
                    : isAr ? 'بري' : 'Land'}
                </button>
              ))}
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${inputClass} w-full sm:w-auto`}
            >
              <option value="all">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              {SHIPMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {t(`status.${st}`, st)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Surface>

      {/* Shipments Table */}
      <Surface padding={false}>
        {loadingWorkspace ? (
          <div className="p-5">
            <SkeletonRows rows={5} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={isAr ? 'لا توجد شحنات دولية مطابقة' : 'No matching international shipments'}
              description={
                isAr
                  ? 'ابدأ بتسجيل شحنة جديدة وربطها بأمر شراء وإضافة الحاويات وسجل التتبع.'
                  : 'Create a shipment linked to a purchase order, attach containers, and log verified milestones.'
              }
              action={
                <Button size="sm" icon={<Plus className="w-4 h-4" />} onClick={openCreateModal}>
                  {isAr ? 'إضافة أول شحنة' : 'Create First Shipment'}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Shipment Cards */}
            <div className="md:hidden space-y-3 p-3.5">
              {filtered.map((s) => {
                const delay = computeDelayDays(s.originalEta, s.eta);
                return (
                  <div
                    key={s.id}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                          <ModeIcon type={s.shipmentType} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-sm text-slate-900 dark:text-white truncate">
                            {s.referenceNumber}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {s.poReference || s.supplierName || '-'}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
                        <Container className="w-3.5 h-3.5" />
                        {s.containers?.length || 0}
                      </span>
                    </div>

                    <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 px-3 py-2 space-y-1">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {s.originPort} → {s.destinationPort}
                      </div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0 text-blue-500" />
                        <span className="truncate">{s.lastLocationName || s.originPort}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'الناقل / B/L' : 'Carrier / B/L'}</div>
                        <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {s.shippingCompany || '-'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 truncate">
                          {s.billOfLading || s.bookingNumber || '-'}
                        </div>
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">{isAr ? 'موعد الوصول ETA' : 'ETA'}</div>
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {s.eta || '-'}
                        </div>
                        {delay > 0 && (
                          <div className="text-[11px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />+{delay} {isAr ? 'يوم' : 'd'}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <select
                        value={s.status}
                        disabled={s.status === 'cancelled'}
                        onChange={(e) => handleStatusChange(s, e.target.value)}
                        className="w-full min-h-[42px] rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200"
                      >
                        {SHIPMENT_STATUSES.map((st) => (
                          <option key={st} value={st} className="bg-white dark:bg-slate-900">
                            {t(`status.${st}`, st)}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          className="flex-1"
                          icon={<Eye className="w-4 h-4" />}
                          onClick={() => setSelectedShipment(s)}
                        >
                          {isAr ? 'التفاصيل والحاويات' : 'Manage & Track'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-w-[44px]"
                          icon={<Printer className="w-4 h-4" />}
                          onClick={() => handlePrintShipment(s)}
                          aria-label="Print Shipment Report"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'المرجع / النمط' : 'Ref / Mode'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'المسار البحري / الجوي' : 'Route'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الناقل / B/L' : 'Carrier / B/L'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحاويات' : 'Containers'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'موعد الوصول ETA' : 'ETA & Delay'}</th>
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الحالة' : 'Status'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'إجراءات' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((s) => {
                    const delay = computeDelayDays(s.originalEta, s.eta);
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <ModeIcon type={s.shipmentType} />
                            <div>
                              <div className="font-mono font-semibold text-slate-900 dark:text-white">
                                {s.referenceNumber}
                              </div>
                              <div className="text-xs text-slate-500">
                                {s.poReference || s.supplierName || '-'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-white">
                            {s.originPort} → {s.destinationPort}
                          </div>
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[200px]">
                              {s.lastLocationName || s.originPort}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-slate-900 dark:text-slate-200 font-medium">
                            {s.shippingCompany || '-'}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {s.billOfLading || s.bookingNumber || '-'}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          <span className="inline-flex items-center gap-1 text-slate-800 dark:text-slate-200 font-semibold">
                            <Container className="w-3.5 h-3.5 text-teal-600" />
                            {s.containers?.length || 0}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums">
                          <div className="text-slate-900 dark:text-white">{s.eta || '-'}</div>
                          {delay > 0 && (
                            <div className="text-[11px] font-semibold text-red-600 dark:text-red-400 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />+{delay} {isAr ? 'يوم تأخير' : 'd delay'}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={s.status}
                            disabled={s.status === 'cancelled'}
                            onChange={(e) => handleStatusChange(s, e.target.value)}
                            className="rounded-md bg-transparent border border-slate-200 dark:border-slate-700 px-2 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200"
                          >
                            {SHIPMENT_STATUSES.map((st) => (
                              <option key={st} value={st} className="bg-white dark:bg-slate-900">
                                {t(`status.${st}`, st)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-end">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Eye className="w-3.5 h-3.5" />}
                              onClick={() => setSelectedShipment(s)}
                            >
                              {isAr ? 'التفاصيل' : 'Manage'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<Printer className="w-3.5 h-3.5" />}
                              onClick={() => handlePrintShipment(s)}
                              aria-label="Print Shipment Report"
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

      {/* Create Shipment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isAr ? 'تسجيل شحنة دولية جديدة' : 'Register New International Shipment'}
        size="xl"
      >
        <form onSubmit={handleCreateShipment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'رقم الشحنة' : 'Shipment Ref'} required>
              <input
                required
                value={form.referenceNumber}
                onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'نوع الشحن' : 'Shipment Mode'} required>
              <select
                value={form.shipmentType}
                onChange={(e) =>
                  setForm({ ...form, shipmentType: e.target.value as 'sea' | 'air' | 'land' })
                }
                className={inputClass}
              >
                <option value="sea">{isAr ? 'شحن بحري (Sea Freight)' : 'Sea Freight'}</option>
                <option value="air">{isAr ? 'شحن جوي (Air Freight)' : 'Air Freight'}</option>
                <option value="land">{isAr ? 'شحن بري (Land Freight)' : 'Land Freight'}</option>
              </select>
            </Field>
            <Field label={isAr ? 'ربط بأمر شراء (PO)' : 'Link Purchase Order'}>
              <select
                value={form.poId}
                onChange={(e) => handleSelectPo(e.target.value)}
                className={inputClass}
              >
                <option value="">{isAr ? '— اختياري —' : '— Optional —'}</option>
                {data.purchaseOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.referenceNumber} — {po.supplierName}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Field label={isAr ? 'المورد' : 'Supplier'}>
              <input
                value={form.supplierName}
                onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'شركة الشحن / الخط الملاحي' : 'Shipping Line / Carrier'}>
              <input
                value={form.shippingCompany}
                onChange={(e) => setForm({ ...form, shippingCompany: e.target.value })}
                placeholder="Maersk, MSC, Hapag-Lloyd..."
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'رقم بوليصة الشحن B/L أو AWB' : 'Bill of Lading / AWB'}>
              <input
                value={form.billOfLading}
                onChange={(e) => setForm({ ...form, billOfLading: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label={isAr ? 'ميناء/مطار المغادرة' : 'Origin Port'} required>
              <input
                required
                value={form.originPort}
                onChange={(e) => setForm({ ...form, originPort: e.target.value })}
                placeholder="Shanghai / Busan / Hamburg"
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'بلد المنشأ' : 'Origin Country'}>
              <input
                value={form.originCountry}
                onChange={(e) => setForm({ ...form, originCountry: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'ميناء/مطار الوصول' : 'Destination Port'} required>
              <input
                required
                value={form.destinationPort}
                onChange={(e) => setForm({ ...form, destinationPort: e.target.value })}
                placeholder="Jeddah / Dammam / Jebel Ali"
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'بلد الوجهة' : 'Destination Country'}>
              <input
                value={form.destinationCountry}
                onChange={(e) => setForm({ ...form, destinationCountry: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label={isAr ? 'اسم السفينة / الرحلة' : 'Vessel / Flight'}>
              <input
                value={form.vesselName}
                onChange={(e) => setForm({ ...form, vesselName: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'رقم الحجز Booking' : 'Booking Number'}>
              <input
                value={form.bookingNumber}
                onChange={(e) => setForm({ ...form, bookingNumber: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'تاريخ المغادرة' : 'Departure Date'}>
              <input
                type="date"
                value={form.departureDate}
                onChange={(e) => setForm({ ...form, departureDate: e.target.value })}
                className={inputClass}
              />
            </Field>
            <Field label={isAr ? 'موعد الوصول ETA' : 'Estimated Arrival (ETA)'}>
              <input
                type="date"
                value={form.eta}
                onChange={(e) => setForm({ ...form, eta: e.target.value, originalEta: form.originalEta || e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <Field label={isAr ? 'شروط التسليم Incoterm' : 'Incoterm'}>
              <select
                value={form.incoterm}
                onChange={(e) => setForm({ ...form, incoterm: e.target.value })}
                className={inputClass}
              >
                {['CIF', 'FOB', 'EXW', 'CFR', 'DDP', 'DAP', 'FCA'].map((inc) => (
                  <option key={inc} value={inc}>{inc}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'العملة' : 'Currency'}>
              <select
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className={inputClass}
              >
                {['YER', 'USD', 'SAR', 'EUR', 'AED', 'CNY', 'GBP'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? 'تكلفة الشحن' : 'Freight Cost'}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.freightCost}
                onChange={(e) => setForm({ ...form, freightCost: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
            <Field label={isAr ? 'تكلفة التأمين' : 'Insurance Cost'}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.insuranceCost}
                onChange={(e) => setForm({ ...form, insuranceCost: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </Field>
          </div>

          <Field label={isAr ? 'ملاحظات الشحنة' : 'Shipment Notes'}>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </Field>

          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={() => setCreateOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={saving} className="w-full sm:w-auto">
              {isAr ? 'حفظ الشحنة' : 'Save Shipment'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Shipment Details, Containers & Verified Tracking Timeline Modal */}
      <Modal
        open={Boolean(selectedShipment)}
        onClose={() => setSelectedShipment(null)}
        title={
          selectedShipment
            ? `${selectedShipment.referenceNumber} — ${selectedShipment.originPort} → ${selectedShipment.destinationPort}`
            : ''
        }
        size="xl"
      >
        {selectedShipment && (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'الناقل / السفينة' : 'Carrier / Vessel'}</div>
                <div className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedShipment.shippingCompany || '-'}
                </div>
                <div className="text-xs text-slate-500">{selectedShipment.vesselName || '-'}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'بوليصة الشحن B/L' : 'Bill of Lading'}</div>
                <div className="text-sm font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedShipment.billOfLading || '-'}
                </div>
                <div className="text-xs text-slate-500">{selectedShipment.incoterm || 'CIF'}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'تحديث ETA' : 'Update ETA'}</div>
                <input
                  type="date"
                  value={selectedShipment.eta || ''}
                  onChange={(e) => handleUpdateEta(selectedShipment, e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-mono"
                />
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{isAr ? 'الحالة الحالية' : 'Current Status'}</div>
                <div className="mt-1">
                  <StatusLabel status={selectedShipment.status} />
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  {formatMoney(
                    (selectedShipment.freightCost || 0) + (selectedShipment.insuranceCost || 0),
                    selectedShipment.currency || defaultCurrency,
                  )}
                </div>
              </div>
            </div>

            {/* Containers Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Container className="w-4 h-4 text-teal-600" />
                  {isAr ? 'قائمة الحاويات المرفقة' : 'Attached Containers'} (
                  {selectedShipment.containers?.length || 0})
                </h3>
                <Button
                  size="sm"
                  variant="outline"
                  icon={<Printer className="w-3.5 h-3.5" />}
                  onClick={() => handlePrintShipment(selectedShipment)}
                >
                  {t('common.print')}
                </Button>
              </div>

              {(selectedShipment.containers?.length || 0) > 0 && (
                <>
                  {/* Mobile Container Cards */}
                  <div className="sm:hidden space-y-2">
                    {(selectedShipment.containers || []).map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900 dark:text-white">{c.containerNumber}</span>
                          <span className="font-mono font-semibold text-teal-600 dark:text-teal-400">{c.containerType}</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-500 font-mono">
                          <div>{isAr ? 'الختم:' : 'Seal:'} <span className="text-slate-800 dark:text-slate-200">{c.sealNumber || '-'}</span></div>
                          <div>{c.grossWeightKg.toLocaleString()} kg</div>
                          <div>{c.volumeCbm} CBM · {c.packageCount}</div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Container Table */}
                  <div className="hidden sm:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-900 text-slate-500">
                        <tr>
                          <th className="text-start px-3 py-2">{isAr ? 'رقم الحاوية' : 'Container #'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'النوع' : 'Type'}</th>
                          <th className="text-start px-3 py-2">{isAr ? 'الختم الجمركي' : 'Seal #'}</th>
                          <th className="text-end px-3 py-2">{isAr ? 'الوزن الإجمالي (كجم)' : 'Gross (kg)'}</th>
                          <th className="text-end px-3 py-2">{isAr ? 'الحجم (CBM)' : 'Volume'}</th>
                          <th className="text-end px-3 py-2">{isAr ? 'الطرود' : 'Packages'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
                        {(selectedShipment.containers || []).map((c) => (
                          <tr key={c.id}>
                            <td className="px-3 py-2 font-semibold text-slate-900 dark:text-white">{c.containerNumber}</td>
                            <td className="px-3 py-2">{c.containerType}</td>
                            <td className="px-3 py-2">{c.sealNumber || '-'}</td>
                            <td className="px-3 py-2 text-end">{c.grossWeightKg.toLocaleString()}</td>
                            <td className="px-3 py-2 text-end">{c.volumeCbm}</td>
                            <td className="px-3 py-2 text-end">{c.packageCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <form onSubmit={handleAddContainer} className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <input
                  required
                  placeholder={isAr ? 'رقم الحاوية (MSKU...)' : 'Container #'}
                  value={newContainer.containerNumber}
                  onChange={(e) => setNewContainer({ ...newContainer, containerNumber: e.target.value })}
                  className={`${inputClass} font-mono sm:col-span-2`}
                />
                <select
                  value={newContainer.containerType}
                  onChange={(e) =>
                    setNewContainer({
                      ...newContainer,
                      containerType: e.target.value as ContainerItem['containerType'],
                    })
                  }
                  className={inputClass}
                >
                  {CONTAINER_TYPES.map((ct) => (
                    <option key={ct} value={ct}>{ct}</option>
                  ))}
                </select>
                <input
                  placeholder={isAr ? 'رقم الختم' : 'Seal #'}
                  value={newContainer.sealNumber}
                  onChange={(e) => setNewContainer({ ...newContainer, sealNumber: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
                <input
                  type="number"
                  placeholder={isAr ? 'الوزن kg' : 'Gross kg'}
                  value={newContainer.grossWeightKg}
                  onChange={(e) => setNewContainer({ ...newContainer, grossWeightKg: e.target.value })}
                  className={`${inputClass} font-mono`}
                />
                <Button type="submit" size="sm" loading={saving} className="w-full">
                  {isAr ? '+ حاوية' : '+ Add'}
                </Button>
              </form>
            </div>

            {/* Verified Manual Tracking Timeline */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" />
                {isAr ? 'السجل الزمني الموثق للشحنة (تحديثات حقيقية موثقة)' : 'Verified Shipment Tracking Timeline'}
              </h3>

              <div className="space-y-2 border-s-2 border-slate-200 dark:border-slate-700 ps-4 ms-2">
                {(selectedShipment.timeline || []).map((ev) => (
                  <div key={ev.id} className="relative pb-2">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 bg-white dark:bg-[#111827] absolute -start-[25px] top-0.5" />
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {ev.title}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{ev.eventAt}</span>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {ev.location} · <span className="text-slate-500">{ev.source}</span> ({ev.actorName})
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddTimelineEvent} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50/70 dark:bg-slate-900/40 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <input
                  required
                  placeholder={isAr ? 'وصف الحدث الموثق (مثل: وصول محطة العبور)' : 'Verified milestone title'}
                  value={newEvent.title}
                  onChange={(e) => setNewEvent({ ...newEvent, title: e.target.value })}
                  className={`${inputClass} sm:col-span-2`}
                />
                <input
                  placeholder={isAr ? 'الميناء / الموقع الحالي' : 'Port / Location'}
                  value={newEvent.location}
                  onChange={(e) => setNewEvent({ ...newEvent, location: e.target.value })}
                  className={inputClass}
                />
                <Button type="submit" size="sm" loading={saving} className="w-full">
                  {isAr ? 'توثيق تحديث' : 'Log Event'}
                </Button>
              </form>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
