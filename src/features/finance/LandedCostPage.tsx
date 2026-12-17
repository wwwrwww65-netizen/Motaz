import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calculator, Printer, Download } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAppStore } from '../../store/useAppStore';
import { exportToCsv, formatMoney } from '../../services/erpService';
import {
  PageHeader,
  Surface,
  MetricTile,
  Button,
  EmptyState,
  inputClass,
} from '../../components/ui/DesignSystem';
import { ExportPdfButton } from '../../components/printing/ExportPdfButton';
import type { PrintableDocumentPayload } from '../../types/erp';

type AllocationMethod = 'value' | 'quantity' | 'weight' | 'equal';

export const LandedCostPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === 'ar';
  const { activeFactory, data } = useWorkspace();
  const setPrintDocument = useAppStore((s) => s.setPrintDocument);

  const defaultCurrency = activeFactory?.defaultCurrency || 'USD';
  const [selectedShipmentId, setSelectedShipmentId] = useState<string>(
    data.shipments[0]?.id || '',
  );
  const [allocationMethod, setAllocationMethod] = useState<AllocationMethod>('value');
  const [extraEstimatedCost, setExtraEstimatedCost] = useState<number>(0);

  const activeShipment =
    data.shipments.find((s) => s.id === selectedShipmentId) || data.shipments[0] || null;

  const analysis = useMemo(() => {
    if (!activeShipment) return null;

    const linkedPo =
      data.purchaseOrders.find((po) => po.id === activeShipment.poId) ||
      data.purchaseOrders.find((po) => po.referenceNumber === activeShipment.poReference) ||
      null;

    const linkedCustoms = data.customs.filter(
      (c) =>
        c.shipmentId === activeShipment.id || c.shipmentRef === activeShipment.referenceNumber,
    );

    const linkedExpenses = data.payments.filter(
      (p) =>
        p.recordType === 'expense' &&
        p.status !== 'cancelled' &&
        (p.shipmentId === activeShipment.id ||
          p.shipmentRef === activeShipment.referenceNumber ||
          (linkedPo && p.poId === linkedPo.id)),
    );

    const goodsValue = linkedPo?.grandTotal || 0;
    const freight = activeShipment.freightCost || 0;
    const insurance = activeShipment.insuranceCost || 0;
    const customsDuty = linkedCustoms.reduce((s, c) => s + (c.customsDuty || 0), 0);
    const portAndHandling = linkedCustoms.reduce(
      (s, c) => s + (c.portFees || 0) + (c.handlingFees || 0) + (c.demurrageFees || 0),
      0,
    );
    const inlandTransport = linkedCustoms.reduce((s, c) => s + (c.transportCost || 0), 0);

    // Additional ledger expenses not already counted as freight/customs
    const extraLedgerExpenses = linkedExpenses
      .filter((e) => !['freight', 'customs'].includes(e.category || ''))
      .reduce((s, e) => s + (e.baseAmount ?? e.amount), 0);

    const totalIndirectActual =
      freight + insurance + customsDuty + portAndHandling + inlandTransport + extraLedgerExpenses;
    const totalLandedActual = goodsValue + totalIndirectActual;
    const totalLandedEstimated = totalLandedActual + extraEstimatedCost;
    const overheadPercent = goodsValue > 0 ? (totalIndirectActual / goodsValue) * 100 : 0;

    // Build item-level allocation rows
    const rawItems = linkedPo?.items?.length
      ? linkedPo.items
      : [
          {
            sku: activeShipment.referenceNumber,
            name: isAr ? 'إجمالي بضائع الشحنة' : 'Shipment Goods Batch',
            quantity: 1,
            unit: 'Lot',
            unitPrice: goodsValue,
            total: goodsValue,
          },
        ];

    const enriched = rawItems.map((line) => {
      const catalogMatch = data.items.find((it) => it.id === line.itemId || it.sku === line.sku);
      const unitWeight = catalogMatch?.unitWeight || 1;
      const totalWeight = unitWeight * (line.quantity || 1);
      return {
        ...line,
        totalWeight,
      };
    });

    const sumValue = enriched.reduce((s, i) => s + (i.total || 0), 0) || 1;
    const sumQty = enriched.reduce((s, i) => s + (i.quantity || 0), 0) || 1;
    const sumWeight = enriched.reduce((s, i) => s + i.totalWeight, 0) || 1;

    const allocatedItems = enriched.map((line) => {
      let share = 1 / enriched.length;
      if (allocationMethod === 'value') share = (line.total || 0) / sumValue;
      else if (allocationMethod === 'quantity') share = (line.quantity || 0) / sumQty;
      else if (allocationMethod === 'weight') share = line.totalWeight / sumWeight;

      const allocatedIndirect = totalIndirectActual * share;
      const totalItemLanded = (line.total || 0) + allocatedIndirect;
      const unitLandedCost = (line.quantity || 1) > 0 ? totalItemLanded / (line.quantity || 1) : totalItemLanded;

      return {
        ...line,
        sharePercent: share * 100,
        allocatedIndirect,
        totalItemLanded,
        unitLandedCost,
      };
    });

    const chartData = [
      { name: isAr ? 'قيمة البضاعة' : 'Goods FOB/CIF', amount: goodsValue },
      { name: isAr ? 'الشحن والتأمين' : 'Freight & Ins.', amount: freight + insurance },
      { name: isAr ? 'الرسوم الجمركية' : 'Customs Duty', amount: customsDuty },
      { name: isAr ? 'الميناء والمناولة' : 'Port & Handling', amount: portAndHandling },
      { name: isAr ? 'النقل الداخلي' : 'Inland Transport', amount: inlandTransport },
      { name: isAr ? 'مصاريف أخرى' : 'Other Expenses', amount: extraLedgerExpenses },
    ];

    return {
      linkedPo,
      goodsValue,
      freight,
      insurance,
      customsDuty,
      portAndHandling,
      inlandTransport,
      extraLedgerExpenses,
      totalIndirectActual,
      totalLandedActual,
      totalLandedEstimated,
      overheadPercent,
      allocatedItems,
      chartData,
    };
  }, [activeShipment, data.purchaseOrders, data.customs, data.payments, data.items, allocationMethod, extraEstimatedCost, isAr]);

  const buildLandedCostReport = (): PrintableDocumentPayload => ({
    docType: 'landed_cost',
    titleAr: 'تقرير التكلفة النهائية الواصلة للمستودع (Landed Cost)',
    titleEn: 'Final Landed Cost Breakdown Report',
    departmentAr: 'المالية وتكاليف الاستيراد',
    departmentEn: 'Finance & Import Costing',
    referenceNumber: activeShipment?.referenceNumber || 'LC-REPORT',
    issueDate: new Date().toISOString().slice(0, 10),
    partyName: activeShipment?.supplierName || '-',
    partyMeta: activeShipment
      ? `${activeShipment.originPort} → ${activeShipment.destinationPort} | ${isAr ? 'طريقة التوزيع' : 'Allocation'}: ${allocationMethod.toUpperCase()}`
      : '',
    currency: activeShipment?.currency || defaultCurrency,
    items: (analysis?.allocatedItems || []).map((it) => ({
      sku: it.sku,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      unitPrice: Number(it.unitLandedCost.toFixed(2)),
      total: Number(it.totalItemLanded.toFixed(2)),
    })),
    summaryRows: analysis
      ? [
          { labelAr: 'قيمة البضاعة الأساسية', labelEn: 'Base Goods Value', value: formatMoney(analysis.goodsValue, defaultCurrency) },
          { labelAr: 'الشحن الدولي والتأمين', labelEn: 'Freight & Insurance', value: formatMoney(analysis.freight + analysis.insurance, defaultCurrency) },
          { labelAr: 'الرسوم الجمركية والموانئ', labelEn: 'Customs & Port Fees', value: formatMoney(analysis.customsDuty + analysis.portAndHandling, defaultCurrency) },
          { labelAr: 'النقل الداخلي ومصاريف إضافية', labelEn: 'Inland & Other Costs', value: formatMoney(analysis.inlandTransport + analysis.extraLedgerExpenses, defaultCurrency) },
          { labelAr: 'إجمالي التكلفة النهائية الواصلة', labelEn: 'Total Final Landed Cost', value: formatMoney(analysis.totalLandedActual, defaultCurrency) },
        ]
      : [],
  });

  const handlePrint = () => {
    if (!activeShipment || !analysis) return;
    setPrintDocument(buildLandedCostReport());
  };

  const handleExport = () => {
    if (!activeShipment || !analysis) return;
    exportToCsv(
      `landed_cost_${activeShipment.referenceNumber}`,
      analysis.allocatedItems.map((it) => ({
        SKU: it.sku || '',
        Item: it.name,
        Qty: it.quantity,
        Unit: it.unit,
        BaseUnitCost: it.unitPrice,
        BaseTotal: it.total,
        AllocationPercent: it.sharePercent.toFixed(2),
        AllocatedIndirectCost: it.allocatedIndirect.toFixed(2),
        FinalUnitLandedCost: it.unitLandedCost.toFixed(2),
        FinalTotalLandedCost: it.totalItemLanded.toFixed(2),
      })),
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={`${activeFactory ? (isAr ? activeFactory.nameAr : activeFactory.nameEn) : ''} / ${t('nav.landedCost')}`}
        title={isAr ? 'محرك حساب التكلفة النهائية الواصلة (Landed Cost)' : 'Landed Cost Calculation Engine'}
        description={
          isAr
            ? 'تجميع تلقائي لقيمة البضاعة والشحن والتأمين والجمارك والموانئ والنقل الداخلي وتوزيعها بدقة على تكلفة كل وحدة واصلة للمستودع.'
            : 'Automatically aggregate goods value, freight, insurance, customs duties, port handling, and inland transport into true per-unit landed costs.'
        }
        actions={
          activeShipment && analysis ? (
            <>
              <Button variant="outline" size="sm" icon={<Download className="w-4 h-4" />} onClick={handleExport}>
                {t('common.exportCsv')}
              </Button>
              <ExportPdfButton variant="primary" buildReport={buildLandedCostReport} />
              <Button variant="outline" size="sm" icon={<Printer className="w-4 h-4" />} onClick={handlePrint}>
                {isAr ? 'طباعة' : 'Print'}
              </Button>
            </>
          ) : undefined
        }
      />

      {!activeShipment || !analysis ? (
        <Surface>
          <EmptyState
            title={isAr ? 'لا توجد شحنات لحساب التكلفة الواصلة' : 'No shipments available for landed cost calculation'}
            description={isAr ? 'قم بإنشاء أمر شراء وشحنة دولية أولاً لتفعيل محرك حساب التكلفة النهائية.' : 'Create a purchase order and international shipment first to calculate landed cost.'}
          />
        </Surface>
      ) : (
        <>
          {/* Controls */}
          <Surface>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {isAr ? 'اختر الشحنة للتحليل' : 'Select Shipment to Analyze'}
                </label>
                <select
                  value={activeShipment.id}
                  onChange={(e) => setSelectedShipmentId(e.target.value)}
                  className={inputClass}
                >
                  {data.shipments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.referenceNumber} — {s.originPort} → {s.destinationPort}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {isAr ? 'منهجية توزيع التكاليف غير المباشرة' : 'Indirect Cost Allocation Basis'}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'value', ar: 'القيمة', en: 'Value' },
                      { id: 'quantity', ar: 'الكمية', en: 'Qty' },
                      { id: 'weight', ar: 'الوزن', en: 'Weight' },
                      { id: 'equal', ar: 'التساوي', en: 'Equal' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setAllocationMethod(m.id)}
                      className={`min-h-[44px] py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        allocationMethod === m.id
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {isAr ? m.ar : m.en}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {isAr ? 'احتياطي / مصاريف مقدرة إضافية (محاكاة)' : 'Contingency / Simulated Variance'}
                </label>
                <input
                  type="number"
                  step="50"
                  value={extraEstimatedCost}
                  onChange={(e) => setExtraEstimatedCost(Number(e.target.value) || 0)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          </Surface>

          {/* KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <MetricTile
              label={isAr ? 'قيمة البضاعة (PO)' : 'Base Goods Value'}
              value={formatMoney(analysis.goodsValue, defaultCurrency)}
              meta={analysis.linkedPo?.referenceNumber || '-'}
              accent="navy"
            />
            <MetricTile
              label={isAr ? 'إجمالي تكاليف الاستيراد' : 'Total Import Overhead'}
              value={formatMoney(analysis.totalIndirectActual, defaultCurrency)}
              meta={`+${analysis.overheadPercent.toFixed(1)}% ${isAr ? 'فوق سعر المورد' : 'above invoice'}`}
              accent="amber"
            />
            <MetricTile
              label={isAr ? 'التكلفة النهائية الواصلة الفعلية' : 'Actual Total Landed Cost'}
              value={formatMoney(analysis.totalLandedActual, defaultCurrency)}
              meta={isAr ? 'شاملة الشحن والجمارك والنقل' : 'All-in to factory warehouse'}
              accent="teal"
            />
            <MetricTile
              label={isAr ? 'المقدر مقابل الفعلي' : 'Simulated / Estimated Total'}
              value={formatMoney(analysis.totalLandedEstimated, defaultCurrency)}
              meta={
                extraEstimatedCost !== 0
                  ? `${extraEstimatedCost > 0 ? '+' : ''}${formatMoney(extraEstimatedCost, defaultCurrency)}`
                  : isAr ? 'مطابق للفعلي' : 'On budget'
              }
              accent="blue"
            />
          </div>

          {/* Chart & Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <Surface className="lg:col-span-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
                <Calculator className="w-4 h-4 text-blue-600" />
                {isAr ? 'توزيع مكونات التكلفة النهائية' : 'Landed Cost Component Breakdown'}
              </h3>
              <div className="h-64 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analysis.chartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => formatMoney(Number(val), defaultCurrency)} />
                    <Bar dataKey="amount" fill="#2563EB" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Surface>

            <Surface>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-4">
                {isAr ? 'ملخص بنود التكلفة' : 'Cost Ledger Summary'}
              </h3>
              <div className="space-y-2.5 text-sm">
                {[
                  { label: isAr ? 'قيمة البضاعة' : 'Base Goods Value', val: analysis.goodsValue },
                  { label: isAr ? 'أجور الشحن الدولي' : 'International Freight', val: analysis.freight },
                  { label: isAr ? 'التأمين البحري/الجوي' : 'Cargo Insurance', val: analysis.insurance },
                  { label: isAr ? 'الرسوم الجمركية' : 'Customs Duties', val: analysis.customsDuty },
                  { label: isAr ? 'الميناء والمناولة والأرضيات' : 'Port, Handling & Demurrage', val: analysis.portAndHandling },
                  { label: isAr ? 'النقل الداخلي للمصنع' : 'Inland Transport', val: analysis.inlandTransport },
                  { label: isAr ? 'مصاريف إضافية مرتبطة' : 'Other Linked Expenses', val: analysis.extraLedgerExpenses },
                ].map((row) => (
                  <div key={row.label} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <span className="text-slate-600 dark:text-slate-400">{row.label}</span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">
                      {formatMoney(row.val, defaultCurrency)}
                    </span>
                  </div>
                ))}
              </div>
            </Surface>
          </div>

          {/* Per-Unit Allocation Table */}
          <Surface padding={false}>
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {isAr ? 'التكلفة النهائية الموزعة على كل صنف ووحدة' : 'Per-Item & Per-Unit Landed Cost Allocation'}
              </h3>
            </div>
            {/* Mobile Per-Item Landed Cost Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {analysis.allocatedItems.map((it, idx) => (
                <div key={`${it.sku || idx}`} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{it.name}</div>
                      <div className="text-xs font-mono text-slate-500">
                        {it.sku || '-'} · {it.quantity} {it.unit}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-500 shrink-0">
                      {it.sharePercent.toFixed(1)}%
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-900/60 p-2.5 rounded-lg">
                    <div>
                      <div className="font-sans text-[11px] text-slate-400">{isAr ? 'سعر المورد' : 'Supplier Unit'}</div>
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatMoney(it.unitPrice, defaultCurrency)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-400">{isAr ? 'مصاريف محمّلة' : 'Allocated'}</div>
                      <div className="font-semibold text-amber-600 dark:text-amber-400">
                        +{formatMoney(it.allocatedIndirect, defaultCurrency)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-400">{isAr ? 'الوحدة الواصلة' : 'Landed Unit'}</div>
                      <div className="font-bold text-teal-600 dark:text-teal-400">
                        {formatMoney(it.unitLandedCost, defaultCurrency)}
                      </div>
                    </div>
                    <div>
                      <div className="font-sans text-[11px] text-slate-400">{isAr ? 'الإجمالي الواصل' : 'Total Landed'}</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {formatMoney(it.totalItemLanded, defaultCurrency)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500">
                    <th className="text-start font-semibold px-4 py-3">{isAr ? 'الصنف / SKU' : 'Item / SKU'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'الكمية' : 'Qty'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'سعر المورد للوحدة' : 'Supplier Unit Price'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'نسبة التحميل %' : 'Share %'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'المصاريف المحمّلة' : 'Allocated Costs'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'تكلفة الوحدة الواصلة' : 'Landed Unit Cost'}</th>
                    <th className="text-end font-semibold px-4 py-3">{isAr ? 'إجمالي الصنف الواصل' : 'Total Landed'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                  {analysis.allocatedItems.map((it, idx) => (
                    <tr key={`${it.sku || idx}`}>
                      <td className="px-4 py-3 font-sans">
                        <div className="font-semibold text-slate-900 dark:text-white">{it.name}</div>
                        <div className="text-xs font-mono text-slate-500">{it.sku || '-'}</div>
                      </td>
                      <td className="px-4 py-3 text-end">{it.quantity} {it.unit}</td>
                      <td className="px-4 py-3 text-end">{formatMoney(it.unitPrice, defaultCurrency)}</td>
                      <td className="px-4 py-3 text-end text-slate-500">{it.sharePercent.toFixed(1)}%</td>
                      <td className="px-4 py-3 text-end text-amber-600 dark:text-amber-400">
                        +{formatMoney(it.allocatedIndirect, defaultCurrency)}
                      </td>
                      <td className="px-4 py-3 text-end font-bold text-teal-600 dark:text-teal-400">
                        {formatMoney(it.unitLandedCost, defaultCurrency)}
                      </td>
                      <td className="px-4 py-3 text-end font-bold text-slate-900 dark:text-white">
                        {formatMoney(it.totalItemLanded, defaultCurrency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </>
      )}
    </div>
  );
};
