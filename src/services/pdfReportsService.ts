import type {
  Factory,
  PrintableDocumentPayload,
} from '../types/erp';
import type { FactoryWorkspaceData } from './erpService';
import { formatMoney } from './erpService';
import { resolveScope } from '../components/ui/DesignSystem';

export interface ReportContext {
  factory: Factory | null;
  data: FactoryWorkspaceData;
  isAr: boolean;
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function statusLabel(status: string | undefined, isAr: boolean): string {
  const s = (status || '').toLowerCase();
  const mapAr: Record<string, string> = {
    draft: 'مسودة',
    submitted: 'مُقدم',
    under_review: 'قيد المراجعة',
    pending_approval: 'بانتظار الاعتماد',
    pending: 'قيد الانتظار',
    approved: 'معتمد',
    rejected: 'مرفوض',
    evaluating: 'قيد التقييم',
    awarded: 'تمت الترسية',
    sent_to_supplier: 'مرسل للمورد',
    in_production: 'قيد التجهيز',
    shipped: 'تم الشحن',
    partially_received: 'استلام جزئي',
    fully_received: 'مستلم بالكامل',
    in_transit: 'في الطريق',
    arrived_port: 'وصل الميناء',
    customs_clearance: 'تخليص جمركي',
    cleared: 'تم الإفراج',
    released: 'مفرج عنه',
    delivered: 'تم التسليم',
    completed: 'مكتمل',
    cancelled: 'ملغي',
    delayed: 'متأخر',
    active: 'نشط',
    inactive: 'غير نشط',
    paid: 'مدفوع',
    partial: 'مدفوع جزئياً',
    unpaid: 'غير مدفوع',
    open: 'مفتوحة',
    in_progress: 'قيد التنفيذ',
    matched: 'مطابق',
    pending_arrival: 'بانتظار الوصول',
    discrepancy: 'يوجد فرق',
    urgent: 'عاجل',
    high: 'مرتفعة',
    medium: 'متوسطة',
    low: 'منخفضة',
  };
  const mapEn: Record<string, string> = {
    draft: 'Draft',
    submitted: 'Submitted',
    under_review: 'Under Review',
    pending_approval: 'Pending Approval',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    evaluating: 'Evaluating',
    awarded: 'Awarded',
    sent_to_supplier: 'Sent to Supplier',
    in_production: 'In Production',
    shipped: 'Shipped',
    partially_received: 'Partially Received',
    fully_received: 'Fully Received',
    in_transit: 'In Transit',
    arrived_port: 'Arrived Port',
    customs_clearance: 'Customs Clearance',
    cleared: 'Cleared',
    released: 'Released',
    delivered: 'Delivered',
    completed: 'Completed',
    cancelled: 'Cancelled',
    delayed: 'Delayed',
    active: 'Active',
    inactive: 'Inactive',
    paid: 'Paid',
    partial: 'Partial',
    unpaid: 'Unpaid',
    open: 'Open',
    in_progress: 'In Progress',
    matched: 'Matched',
    pending_arrival: 'Pending Arrival',
    discrepancy: 'Discrepancy',
    urgent: 'Urgent',
    high: 'High',
    medium: 'Medium',
    low: 'Low',
  };
  return (isAr ? mapAr[s] : mapEn[s]) || status || '—';
}

function scopeLabel(scope: 'local' | 'international' | undefined, isAr: boolean): string {
  const resolved = resolveScope(scope);
  if (resolved === 'local') return isAr ? 'محلي' : 'Local';
  return isAr ? 'دولي' : 'International';
}

function modeLabel(mode: string | undefined, isAr: boolean): string {
  if (mode === 'sea') return isAr ? 'بحري' : 'Sea';
  if (mode === 'land') return isAr ? 'بري' : 'Land';
  if (mode === 'air') return isAr ? 'جوي' : 'Air';
  return mode || '—';
}

function expenseCatLabel(cat: string | undefined, isAr: boolean): string {
  const ar: Record<string, string> = {
    freight: 'شحن بحري',
    inland_transport: 'نقل بري',
    customs: 'رسوم جمركية',
    insurance: 'تأمين',
    port_fees: 'رسوم موانئ',
    handling: 'مناولة وتفريغ',
    demurrage: 'أرضيات وتأخير',
    other: 'مصاريف أخرى',
  };
  const en: Record<string, string> = {
    freight: 'Sea Freight',
    inland_transport: 'Overland',
    customs: 'Customs Duty',
    insurance: 'Insurance',
    port_fees: 'Port Fees',
    handling: 'Handling',
    demurrage: 'Demurrage',
    other: 'Other',
  };
  const key = cat || 'other';
  return (isAr ? ar[key] : en[key]) || key;
}

// 1. التقرير الإداري التنفيذي الشامل
export function buildExecutiveFullReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const activePos = data.purchaseOrders.filter((p) => p.status !== 'cancelled');
  const totalPoSpend = activePos.reduce((s, p) => s + (p.grandTotal || 0), 0);
  const localPos = activePos.filter((p) => resolveScope(p.purchaseScope) === 'local');
  const intlPos = activePos.filter((p) => resolveScope(p.purchaseScope) !== 'local');
  const localSpend = localPos.reduce((s, p) => s + (p.grandTotal || 0), 0);
  const intlSpend = intlPos.reduce((s, p) => s + (p.grandTotal || 0), 0);
  const totalPaid = data.payments
    .filter((p) => p.status !== 'cancelled')
    .reduce((s, p) => s + (p.baseAmount ?? p.amount ?? 0), 0);
  const activeShipments = data.shipments.filter(
    (s) => !['completed', 'cancelled', 'delivered'].includes(s.status),
  );
  const lowStock = data.items.filter(
    (it) => (it.minStock ?? 0) > 0 && (it.currentStock ?? 0) < (it.minStock ?? 0),
  );
  const completedTasks = data.tasks.filter((tk) => tk.status === 'completed').length;
  const taskPct = data.tasks.length > 0 ? Math.round((completedTasks / data.tasks.length) * 100) : 100;

  return {
    docType: 'executive_report',
    departmentAr: 'الإدارة التنفيذية وسلاسل الإمداد',
    departmentEn: 'Executive Supply Chain Management',
    titleAr: 'التقرير الإداري التنفيذي الشامل',
    titleEn: 'Comprehensive Executive Supply Chain Report',
    subtitleAr: 'ملخص المشتريات المحلية والدولية، الشحن البري والبحري، أرصدة الخامات، والمهام',
    subtitleEn: 'Procurement, Sea & Overland Logistics, Raw Materials Stock, Finance & Tasks',
    referenceNumber: `RPT-EXEC-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      {
        labelAr: 'إجمالي أوامر الشراء',
        labelEn: 'Total PO Volume',
        value: formatMoney(totalPoSpend, currency),
        subAr: `${intlPos.length} دولي · ${localPos.length} محلي`,
        subEn: `${intlPos.length} Intl · ${localPos.length} Local`,
        tone: 'blue',
      },
      {
        labelAr: 'الشحنات النشطة',
        labelEn: 'Active Shipments',
        value: String(activeShipments.length),
        subAr: `${data.shipments.filter((s) => s.shipmentType === 'sea').length} بحري · ${data.shipments.filter((s) => s.shipmentType === 'land').length} بري`,
        subEn: `${data.shipments.filter((s) => s.shipmentType === 'sea').length} Sea · ${data.shipments.filter((s) => s.shipmentType === 'land').length} Land`,
        tone: 'teal',
      },
      {
        labelAr: 'تنبيهات مخزون الخامات',
        labelEn: 'Low Stock Alerts',
        value: `${lowStock.length} / ${data.items.length}`,
        subAr: lowStock.length > 0 ? 'أصناف تحت الحد الأدنى' : 'جميع الأرصدة آمنة',
        subEn: lowStock.length > 0 ? 'Below reorder point' : 'All healthy',
        tone: lowStock.length > 0 ? 'rose' : 'teal',
      },
      {
        labelAr: 'إجمالي المدفوعات والمصاريف',
        labelEn: 'Total Financial Outflow',
        value: formatMoney(totalPaid, currency),
        subAr: `إنجاز المهام ${taskPct}%`,
        subEn: `Tasks ${taskPct}% done`,
        tone: 'navy',
      },
    ],
    sections: [
      {
        titleAr: 'ملخص أوامر الشراء المحلية والدولية',
        titleEn: 'Local & International Purchase Orders',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'scope', labelAr: 'النطاق', labelEn: 'Scope', align: 'center' },
          { key: 'supplier', labelAr: 'المورد', labelEn: 'Supplier' },
          { key: 'total', labelAr: 'الإجمالي', labelEn: 'Grand Total', align: 'end', mono: true },
          { key: 'paid', labelAr: 'المسدد', labelEn: 'Paid', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: activePos.map((po) => ({
          ref: po.referenceNumber,
          scope: scopeLabel(po.purchaseScope, isAr),
          supplier: po.supplierName,
          total: formatMoney(po.grandTotal, po.currency || currency),
          paid: formatMoney(po.paidTotal || 0, po.currency || currency),
          status: statusLabel(po.status, isAr),
        })),
        footerSummaryAr: `استيراد دولي: ${formatMoney(intlSpend, currency)}  |  شراء محلي: ${formatMoney(localSpend, currency)}`,
        footerSummaryEn: `Intl: ${formatMoney(intlSpend, currency)}  |  Local: ${formatMoney(localSpend, currency)}`,
      },
      {
        titleAr: 'حالة الشحنات البرية والبحرية النشطة',
        titleEn: 'Active Sea & Overland Shipments',
        columns: [
          { key: 'ref', labelAr: 'رقم الشحنة', labelEn: 'Shipment Ref', mono: true },
          { key: 'mode', labelAr: 'النوع', labelEn: 'Mode', align: 'center' },
          { key: 'route', labelAr: 'المسار', labelEn: 'Route' },
          { key: 'lastLoc', labelAr: 'آخر نقطة محدثة', labelEn: 'Last Checkpoint' },
          { key: 'eta', labelAr: 'الوصول المتوقع', labelEn: 'ETA', align: 'center', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.shipments.map((s) => ({
          ref: s.referenceNumber,
          mode: modeLabel(s.shipmentType, isAr),
          route: `${s.originPort} ← ${s.destinationPort}`,
          lastLoc: s.lastLocationName || s.destinationPort,
          eta: s.eta || '—',
          status: statusLabel(s.status, isAr),
        })),
      },
      {
        titleAr: 'موقف أرصدة المواد الخام والتغليف',
        titleEn: 'Raw Materials & Packaging Stock Position',
        columns: [
          { key: 'sku', labelAr: 'الرمز', labelEn: 'SKU', mono: true },
          { key: 'name', labelAr: 'الصنف', labelEn: 'Material' },
          { key: 'stock', labelAr: 'الرصيد الحالي', labelEn: 'Current', align: 'end', mono: true },
          { key: 'min', labelAr: 'الحد الأدنى', labelEn: 'Min Stock', align: 'end', mono: true },
          { key: 'alert', labelAr: 'التقييم', labelEn: 'Health', align: 'center' },
        ],
        rows: data.items.map((it) => {
          const isLow = (it.minStock ?? 0) > 0 && (it.currentStock ?? 0) < (it.minStock ?? 0);
          return {
            sku: it.sku,
            name: isAr ? it.nameAr : it.nameEn || it.nameAr,
            stock: `${(it.currentStock ?? 0).toLocaleString('en-US')} ${it.unit}`,
            min: `${(it.minStock ?? 0).toLocaleString('en-US')} ${it.unit}`,
            alert: isLow ? (isAr ? 'تحت الحد — يطلب توريد' : 'Low — Reorder') : (isAr ? 'آمن' : 'Healthy'),
          };
        }),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي المشتريات الدولية والاستيراد', labelEn: 'International Procurement', value: formatMoney(intlSpend, currency) },
      { labelAr: 'إجمالي المشتريات المحلية', labelEn: 'Local Procurement', value: formatMoney(localSpend, currency) },
      { labelAr: 'إجمالي المبالغ المسددة والمصاريف', labelEn: 'Total Paid & Expenses', value: formatMoney(totalPaid, currency) },
      { labelAr: 'صافي حجم أوامر الشراء المعتمدة', labelEn: 'Net Approved PO Volume', value: formatMoney(totalPoSpend, currency) },
    ],
  };
}

// 2. تقرير كتالوج المواد الخام وأرصدة المخزون
export function buildCatalogInventoryReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const lowItems = data.items.filter(
    (it) => (it.minStock ?? 0) > 0 && (it.currentStock ?? 0) < (it.minStock ?? 0),
  );
  const totalEstValue = data.items.reduce(
    (acc, it) => acc + (it.currentStock ?? 0) * (it.unitPriceEstimate ?? 0),
    0,
  );

  return {
    docType: 'catalog_report',
    departmentAr: 'إدارة المخزون والمواد الخام',
    departmentEn: 'Inventory & Raw Materials Department',
    titleAr: 'تقرير جرد المواد الخام ومستلزمات التغليف',
    titleEn: 'Raw Materials & Packaging Inventory Report',
    subtitleAr: 'الأرصدة الفعلية، حدود إعادة الطلب، المستودعات، والقيمة التقديرية للمخزون',
    subtitleEn: 'Current stock balances, reorder points, warehouses, and estimated stock valuation',
    referenceNumber: `RPT-INV-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الأصناف', labelEn: 'Total SKUs', value: String(data.items.length), tone: 'navy' },
      { labelAr: 'أصناف آمنة', labelEn: 'Healthy Stock', value: String(data.items.length - lowItems.length), tone: 'teal' },
      { labelAr: 'تحت الحد الأدنى', labelEn: 'Low Stock Alerts', value: String(lowItems.length), tone: lowItems.length > 0 ? 'rose' : 'teal' },
      { labelAr: 'القيمة التقديرية للمخزون', labelEn: 'Est. Stock Value', value: formatMoney(totalEstValue, currency), tone: 'blue' },
    ],
    sections: [
      {
        titleAr: 'تفاصيل أرصدة المواد الخام والتغليف',
        titleEn: 'Catalog Stock Breakdown',
        columns: [
          { key: 'sku', labelAr: 'رمز الصنف', labelEn: 'SKU', mono: true },
          { key: 'name', labelAr: 'اسم المادة / الخام', labelEn: 'Material Name' },
          { key: 'cat', labelAr: 'التصنيف', labelEn: 'Category' },
          { key: 'wh', labelAr: 'المستودع', labelEn: 'Warehouse', mono: true },
          { key: 'stock', labelAr: 'الرصيد الحالي', labelEn: 'Current Stock', align: 'end', mono: true },
          { key: 'min', labelAr: 'الحد الأدنى', labelEn: 'Min Stock', align: 'end', mono: true },
          { key: 'val', labelAr: 'القيمة التقديرية', labelEn: 'Est. Value', align: 'end', mono: true },
          { key: 'state', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.items.map((it) => {
          const cur = it.currentStock ?? 0;
          const min = it.minStock ?? 0;
          const isLow = min > 0 && cur < min;
          return {
            sku: it.sku,
            name: isAr ? it.nameAr : it.nameEn || it.nameAr,
            cat: it.category,
            wh: it.defaultWarehouse || '—',
            stock: `${cur.toLocaleString('en-US')} ${it.unit}`,
            min: `${min.toLocaleString('en-US')} ${it.unit}`,
            val: formatMoney(cur * (it.unitPriceEstimate ?? 0), it.currency || currency),
            state: isLow ? (isAr ? 'نقص — إعادة طلب' : 'Reorder') : (isAr ? 'آمن' : 'OK'),
          };
        }),
      },
    ],
    summaryRows: [
      { labelAr: 'عدد الأصناف النشطة', labelEn: 'Active SKUs', value: String(data.items.length) },
      { labelAr: 'أصناف بحاجة لتوريد عاجل', labelEn: 'Urgent Reorder SKUs', value: String(lowItems.length) },
      { labelAr: 'إجمالي القيمة التقديرية للمخزون', labelEn: 'Total Estimated Valuation', value: formatMoney(totalEstValue, currency) },
    ],
  };
}

// 3. تقرير الموردين المحليين والدوليين
export function buildSuppliersReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const localCount = data.suppliers.filter((s) => resolveScope(s.supplierScope) === 'local').length;
  const intlCount = data.suppliers.length - localCount;
  const avgRating =
    data.suppliers.length > 0
      ? (data.suppliers.reduce((s, x) => s + (x.avgRating || 0), 0) / data.suppliers.length).toFixed(1)
      : '—';

  const spendMap = new Map<string, number>();
  data.purchaseOrders.forEach((po) => {
    if (po.status !== 'cancelled' && po.supplierId) {
      spendMap.set(po.supplierId, (spendMap.get(po.supplierId) || 0) + (po.grandTotal || 0));
    }
  });
  const totalOrdersVal = Array.from(spendMap.values()).reduce((a, b) => a + b, 0);

  return {
    docType: 'suppliers_report',
    departmentAr: 'إدارة المشتريات وتأهيل الموردين',
    departmentEn: 'Supplier Management & Sourcing',
    titleAr: 'تقرير سجل وتقييم الموردين (محلي ودولي)',
    titleEn: 'Approved Suppliers Directory & Performance Report',
    subtitleAr: 'تصنيف الموردين، شروط الدفع والتسليم، مدة التوريد، وحجم التعامل المالي',
    subtitleEn: 'Local & international suppliers, terms, lead times, ratings, and PO spend',
    referenceNumber: `RPT-SUP-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الموردين', labelEn: 'Total Suppliers', value: String(data.suppliers.length), tone: 'navy' },
      { labelAr: 'موردون دوليون', labelEn: 'International', value: String(intlCount), tone: 'blue' },
      { labelAr: 'موردون محليون', labelEn: 'Local', value: String(localCount), tone: 'teal' },
      { labelAr: 'متوسط التقييم', labelEn: 'Avg Rating', value: `${avgRating} / 5`, tone: 'amber' },
    ],
    sections: [
      {
        titleAr: 'قائمة الموردين وحجم التوريدات',
        titleEn: 'Suppliers Register & Volume',
        columns: [
          { key: 'code', labelAr: 'الكود', labelEn: 'Code', mono: true },
          { key: 'scope', labelAr: 'النطاق', labelEn: 'Scope', align: 'center' },
          { key: 'company', labelAr: 'الشركة / المورد', labelEn: 'Company' },
          { key: 'loc', labelAr: 'الدولة / المدينة', labelEn: 'Location' },
          { key: 'lead', labelAr: 'مدة التوريد', labelEn: 'Lead Time', align: 'center', mono: true },
          { key: 'rating', labelAr: 'التقييم', labelEn: 'Rating', align: 'center', mono: true },
          { key: 'spend', labelAr: 'إجمالي الأوامر', labelEn: 'Total POs', align: 'end', mono: true },
        ],
        rows: data.suppliers.map((s) => ({
          code: s.supplierCode,
          scope: scopeLabel(s.supplierScope, isAr),
          company: s.companyName,
          loc: `${s.country}${s.city ? ` — ${s.city}` : ''}`,
          lead: s.leadTimeDays ? `${s.leadTimeDays} ${isAr ? 'يوم' : 'd'}` : '—',
          rating: s.avgRating ? `${s.avgRating.toFixed(1)} ★` : '—',
          spend: formatMoney(spendMap.get(s.id) || 0, currency),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'الموردون المحليون / الدوليون', labelEn: 'Local / International', value: `${localCount} / ${intlCount}` },
      { labelAr: 'متوسط تقييم الجودة والالتزام', labelEn: 'Average Performance Rating', value: `${avgRating} / 5` },
      { labelAr: 'إجمالي حجم التعاملات المعتمدة', labelEn: 'Total Active Supplier Spend', value: formatMoney(totalOrdersVal, currency) },
    ],
  };
}

// 4. تقرير طلبات الشراء (PR)
export function buildRequisitionsReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const totalEst = data.requisitions.reduce((s, r) => s + (r.estimatedTotal || 0), 0);
  const approvedCount = data.requisitions.filter((r) => r.status === 'approved').length;
  const pendingCount = data.requisitions.filter((r) =>
    ['submitted', 'under_review', 'pending_approval'].includes(r.status),
  ).length;
  const localCount = data.requisitions.filter((r) => resolveScope(r.purchaseScope) === 'local').length;

  return {
    docType: 'purchase_requisition',
    departmentAr: 'إدارة طلبات الشراء الداخلية',
    departmentEn: 'Purchase Requisitions Department',
    titleAr: 'تقرير طلبات الشراء (محلي ودولي)',
    titleEn: 'Purchase Requisitions (PR) Summary Report',
    subtitleAr: 'حصر جميع طلبات الاحتياج المرفوعة من الأقسام التشغيلية وحالة اعتمادها',
    subtitleEn: 'Summary of internal material requisitions, priorities, and approval status',
    referenceNumber: `RPT-PR-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الطلبات', labelEn: 'Total PRs', value: String(data.requisitions.length), tone: 'navy' },
      { labelAr: 'طلبات معتمدة', labelEn: 'Approved', value: String(approvedCount), tone: 'teal' },
      { labelAr: 'قيد المراجعة', labelEn: 'Pending Review', value: String(pendingCount), tone: 'amber' },
      { labelAr: 'القيمة التقديرية', labelEn: 'Estimated Value', value: formatMoney(totalEst, currency), tone: 'blue' },
    ],
    sections: [
      {
        titleAr: 'سجل طلبات الشراء',
        titleEn: 'Requisitions Register',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'scope', labelAr: 'النطاق', labelEn: 'Scope', align: 'center' },
          { key: 'dept', labelAr: 'القسم / مقدم الطلب', labelEn: 'Dept / Requester' },
          { key: 'purpose', labelAr: 'الغرض / البيان', labelEn: 'Purpose' },
          { key: 'needed', labelAr: 'تاريخ الحاجة', labelEn: 'Needed By', align: 'center', mono: true },
          { key: 'total', labelAr: 'التقديري', labelEn: 'Est. Total', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.requisitions.map((r) => ({
          ref: r.referenceNumber,
          scope: scopeLabel(r.purchaseScope, isAr),
          dept: `${r.department} (${r.requesterName})`,
          purpose: r.purpose || '—',
          needed: r.neededDate || '—',
          total: formatMoney(r.estimatedTotal, r.currency || currency),
          status: statusLabel(r.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'طلبات محلية / دولية', labelEn: 'Local / International PRs', value: `${localCount} / ${data.requisitions.length - localCount}` },
      { labelAr: 'طلبات معتمدة', labelEn: 'Approved PRs', value: String(approvedCount) },
      { labelAr: 'إجمالي القيمة التقديرية', labelEn: 'Total Estimated Value', value: formatMoney(totalEst, currency) },
    ],
  };
}

// 5. تقرير عروض الأسعار والمقارنات (RFQ)
export function buildRfqsReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const awardedCount = data.rfqs.filter((r) => r.status === 'awarded').length;
  const totalQuotes = data.rfqs.reduce((acc, r) => acc + (r.quotes?.length || 0), 0);

  return {
    docType: 'rfqs_report',
    departmentAr: 'إدارة المناقصات وعروض الأسعار',
    departmentEn: 'RFQ & Bid Evaluation',
    titleAr: 'تقرير طلبات عروض الأسعار ومقارنة الموردين (RFQ)',
    titleEn: 'Request for Quotations (RFQ) & Bid Comparison Report',
    subtitleAr: 'ملخص المنافسات، عدد العروض المستلمة، وأفضل عرض تم ترسيته',
    subtitleEn: 'Summary of RFQs, supplier quotes received, and awarded pricing',
    referenceNumber: `RPT-RFQ-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي طلبات الأسعار', labelEn: 'Total RFQs', value: String(data.rfqs.length), tone: 'navy' },
      { labelAr: 'تمت الترسية', labelEn: 'Awarded', value: String(awardedCount), tone: 'teal' },
      { labelAr: 'إجمالي العروض الواردة', labelEn: 'Quotes Received', value: String(totalQuotes), tone: 'blue' },
      { labelAr: 'قيد التقييم', labelEn: 'Evaluating', value: String(data.rfqs.length - awardedCount), tone: 'amber' },
    ],
    sections: [
      {
        titleAr: 'جدول طلبات عروض الأسعار والترسية',
        titleEn: 'RFQ & Quote Summary',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'scope', labelAr: 'النطاق', labelEn: 'Scope', align: 'center' },
          { key: 'title', labelAr: 'عنوان الطلب', labelEn: 'Title' },
          { key: 'quotes', labelAr: 'العروض', labelEn: 'Quotes', align: 'center', mono: true },
          { key: 'best', labelAr: 'أفضل / المرسى عليه', labelEn: 'Best / Awarded', align: 'end', mono: true },
          { key: 'deadline', labelAr: 'الموعد النهائي', labelEn: 'Deadline', align: 'center', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.rfqs.map((rfq) => {
          const selected =
            rfq.quotes?.find((q) => q.id === rfq.selectedQuoteId) ||
            [...(rfq.quotes || [])].sort((a, b) => a.totalAmount - b.totalAmount)[0];
          return {
            ref: rfq.referenceNumber,
            scope: scopeLabel(rfq.purchaseScope, isAr),
            title: rfq.title,
            quotes: String(rfq.quotes?.length || 0),
            best: selected ? formatMoney(selected.totalAmount, selected.currency || currency) : '—',
            deadline: rfq.deadline || '—',
            status: statusLabel(rfq.status, isAr),
          };
        }),
      },
    ],
    summaryRows: [
      { labelAr: 'عدد طلبات عروض الأسعار', labelEn: 'Total RFQs', value: String(data.rfqs.length) },
      { labelAr: 'عدد العروض المقارنة', labelEn: 'Total Compared Quotes', value: String(totalQuotes) },
      { labelAr: 'الطلبات المرساة بنجاح', labelEn: 'Awarded RFQs', value: String(awardedCount) },
    ],
  };
}

// 6. تقرير أوامر الشراء المحلية والدولية (PO)
export function buildPurchaseOrdersReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const activePos = data.purchaseOrders.filter((p) => p.status !== 'cancelled');
  const totalGrand = activePos.reduce((s, p) => s + (p.grandTotal || 0), 0);
  const totalPaid = activePos.reduce((s, p) => s + (p.paidTotal || 0), 0);
  const totalRemaining = Math.max(0, totalGrand - totalPaid);
  const localPos = activePos.filter((p) => resolveScope(p.purchaseScope) === 'local');
  const intlPos = activePos.filter((p) => resolveScope(p.purchaseScope) !== 'local');

  return {
    docType: 'procurement_report',
    departmentAr: 'إدارة المشتريات المحلية والدولية',
    departmentEn: 'Local & International Procurement',
    titleAr: 'تقرير أوامر الشراء المحلية والدولية (PO)',
    titleEn: 'Local & International Purchase Orders Report',
    subtitleAr: 'حصر أوامر الشراء المعتمدة، المدفوعات المسددة، المتبقي للموردين، ونسب الاستلام',
    subtitleEn: 'Approved POs, paid installments, outstanding balances, and receiving progress',
    referenceNumber: `RPT-PO-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الأوامر', labelEn: 'Total POs', value: String(activePos.length), subAr: `${intlPos.length} دولي · ${localPos.length} محلي`, tone: 'navy' },
      { labelAr: 'إجمالي قيمة الأوامر', labelEn: 'Total Value', value: formatMoney(totalGrand, currency), tone: 'blue' },
      { labelAr: 'إجمالي المسدد', labelEn: 'Total Settled', value: formatMoney(totalPaid, currency), tone: 'teal' },
      { labelAr: 'الرصيد المتبقي', labelEn: 'Remaining Balance', value: formatMoney(totalRemaining, currency), tone: 'amber' },
    ],
    sections: [
      {
        titleAr: 'جدول أوامر الشراء التفصيلي',
        titleEn: 'Detailed Purchase Orders Schedule',
        columns: [
          { key: 'ref', labelAr: 'رقم الأمر', labelEn: 'PO #', mono: true },
          { key: 'scope', labelAr: 'النوع', labelEn: 'Scope', align: 'center' },
          { key: 'supplier', labelAr: 'المورد', labelEn: 'Supplier' },
          { key: 'date', labelAr: 'الإصدار', labelEn: 'Issued', align: 'center', mono: true },
          { key: 'total', labelAr: 'الإجمالي', labelEn: 'Grand Total', align: 'end', mono: true },
          { key: 'paid', labelAr: 'المسدد', labelEn: 'Paid', align: 'end', mono: true },
          { key: 'rem', labelAr: 'المتبقي', labelEn: 'Balance', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: activePos.map((po) => ({
          ref: po.referenceNumber,
          scope: scopeLabel(po.purchaseScope, isAr),
          supplier: po.supplierName,
          date: po.issueDate || '—',
          total: formatMoney(po.grandTotal, po.currency || currency),
          paid: formatMoney(po.paidTotal || 0, po.currency || currency),
          rem: formatMoney(Math.max(0, (po.grandTotal || 0) - (po.paidTotal || 0)), po.currency || currency),
          status: statusLabel(po.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'أوامر الاستيراد الدولية', labelEn: 'International POs', value: `${intlPos.length} (${formatMoney(intlPos.reduce((s, p) => s + p.grandTotal, 0), currency)})` },
      { labelAr: 'أوامر الشراء المحلية', labelEn: 'Local POs', value: `${localPos.length} (${formatMoney(localPos.reduce((s, p) => s + p.grandTotal, 0), currency)})` },
      { labelAr: 'المسدد فعلياً للموردين', labelEn: 'Paid to Suppliers', value: formatMoney(totalPaid, currency) },
      { labelAr: 'الإجمالي العام لأوامر الشراء', labelEn: 'Total PO Commitments', value: formatMoney(totalGrand, currency) },
    ],
  };
}

// 7. تقرير الشحنات البرية والبحرية والحاويات
export function buildShipmentsReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const seaCount = data.shipments.filter((s) => s.shipmentType === 'sea').length;
  const landCount = data.shipments.filter((s) => s.shipmentType === 'land').length;
  const totalUnits = data.shipments.reduce((acc, s) => acc + (s.containers?.length || 1), 0);
  const totalFreight = data.shipments.reduce(
    (acc, s) => acc + (s.freightCost || 0) + (s.insuranceCost || 0),
    0,
  );

  return {
    docType: 'shipment_report',
    departmentAr: 'إدارة الشحن واللوجستيات الدولية',
    departmentEn: 'International Logistics & Freight',
    titleAr: 'تقرير الشحنات البرية والبحرية والحاويات',
    titleEn: 'Sea & Overland Shipments Tracking Report',
    subtitleAr: 'مسارات الشحن، البوالص، أرقام الحاويات/البرادات، تواريخ الوصول ETA، وتكاليف النقل',
    subtitleEn: 'Freight corridors, B/L & CMR refs, container counts, ETAs, and freight costs',
    referenceNumber: `RPT-SHP-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الشحنات', labelEn: 'Total Shipments', value: String(data.shipments.length), tone: 'navy' },
      { labelAr: 'شحنات بحرية / برية', labelEn: 'Sea / Overland', value: `${seaCount} / ${landCount}`, tone: 'blue' },
      { labelAr: 'الحاويات والبرادات', labelEn: 'Containers / Trucks', value: String(totalUnits), tone: 'teal' },
      { labelAr: 'تكاليف الشحن والتأمين', labelEn: 'Freight & Insurance', value: formatMoney(totalFreight, currency), tone: 'amber' },
    ],
    sections: [
      {
        titleAr: 'سجل الشحنات والمسارات اللوجستية',
        titleEn: 'Shipments & Corridors Log',
        columns: [
          { key: 'ref', labelAr: 'رقم الشحنة', labelEn: 'Ref', mono: true },
          { key: 'mode', labelAr: 'الوسيلة', labelEn: 'Mode', align: 'center' },
          { key: 'route', labelAr: 'المسار', labelEn: 'Origin → Dest' },
          { key: 'carrier', labelAr: 'الناقل / السفينة', labelEn: 'Carrier / Vessel' },
          { key: 'units', labelAr: 'الحاويات', labelEn: 'Units', align: 'center', mono: true },
          { key: 'eta', labelAr: 'الوصول ETA', labelEn: 'ETA', align: 'center', mono: true },
          { key: 'freight', labelAr: 'تكلفة الشحن', labelEn: 'Freight', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.shipments.map((s) => ({
          ref: s.referenceNumber,
          mode: modeLabel(s.shipmentType, isAr),
          route: `${s.originPort} ← ${s.destinationPort}`,
          carrier: s.vesselName || s.shippingCompany || '—',
          units: String(s.containers?.length || 1),
          eta: s.eta || '—',
          freight: formatMoney((s.freightCost || 0) + (s.insuranceCost || 0), s.currency || currency),
          status: statusLabel(s.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'الشحنات البحرية (عدن / الحديدة)', labelEn: 'Sea Shipments', value: String(seaCount) },
      { labelAr: 'الشحنات البرية (منفذ الوديعة)', labelEn: 'Overland Shipments', value: String(landCount) },
      { labelAr: 'إجمالي الحاويات والشاحنات المبردة', labelEn: 'Total Containers / Reefers', value: String(totalUnits) },
      { labelAr: 'إجمالي تكاليف الشحن والتأمين', labelEn: 'Total Freight & Insurance', value: formatMoney(totalFreight, currency) },
    ],
  };
}

// 8. تقرير التخليص الجمركي والرسوم
export function buildCustomsReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const totalDuty = data.customs.reduce((s, c) => s + (c.customsDuty || 0), 0);
  const totalVat = data.customs.reduce((s, c) => s + (c.vatTax || 0), 0);
  const totalFees = data.customs.reduce(
    (s, c) => s + (c.portFees || 0) + (c.handlingFees || 0) + (c.demurrageFees || 0) + (c.transportCost || 0),
    0,
  );
  const grandTotal = totalDuty + totalVat + totalFees;

  return {
    docType: 'customs_report',
    departmentAr: 'إدارة التخليص الجمركي والمنافذ',
    departmentEn: 'Customs Clearance & Port Operations',
    titleAr: 'تقرير ملفات التخليص الجمركي والرسوم والمناولة',
    titleEn: 'Customs Clearance & Duties Report',
    subtitleAr: 'البيانات الجمركية بالموانئ البحرية والمنافذ البرية، الرسوم، والمستندات المطلوبة',
    subtitleEn: 'Customs declarations, duties, VAT, port/handling fees, and release tracking',
    referenceNumber: `RPT-CUS-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'ملفات التخليص', labelEn: 'Declarations', value: String(data.customs.length), tone: 'navy' },
      { labelAr: 'الرسوم الجمركية', labelEn: 'Customs Duty', value: formatMoney(totalDuty, currency), tone: 'blue' },
      { labelAr: 'الضرائب والمناولة', labelEn: 'VAT & Port Fees', value: formatMoney(totalVat + totalFees, currency), tone: 'amber' },
      { labelAr: 'الإجمالي الكلي', labelEn: 'Total Clearance', value: formatMoney(grandTotal, currency), tone: 'teal' },
    ],
    sections: [
      {
        titleAr: 'تفاصيل البيانات الجمركية',
        titleEn: 'Customs Declarations Schedule',
        columns: [
          { key: 'decl', labelAr: 'رقم البيان', labelEn: 'Declaration', mono: true },
          { key: 'ship', labelAr: 'الشحنة', labelEn: 'Shipment', mono: true },
          { key: 'auth', labelAr: 'المنفذ / الجمرك', labelEn: 'Port / Authority' },
          { key: 'broker', labelAr: 'المخلص الجمركي', labelEn: 'Broker' },
          { key: 'docs', labelAr: 'المستندات', labelEn: 'Docs', align: 'center', mono: true },
          { key: 'total', labelAr: 'إجمالي الرسوم', labelEn: 'Total Cost', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.customs.map((c) => {
          const totalC =
            (c.customsDuty || 0) +
            (c.vatTax || 0) +
            (c.portFees || 0) +
            (c.handlingFees || 0) +
            (c.demurrageFees || 0) +
            (c.transportCost || 0);
          const gotDocs = (c.requiredDocs || []).filter((d) => d.received).length;
          const allDocs = (c.requiredDocs || []).length;
          return {
            decl: c.declarationNumber || '—',
            ship: c.shipmentRef || '—',
            auth: c.clearanceAuthority || '—',
            broker: c.brokerName || '—',
            docs: allDocs > 0 ? `${gotDocs}/${allDocs}` : '—',
            total: formatMoney(totalC, c.currency || currency),
            status: statusLabel(c.status, isAr),
          };
        }),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي الرسوم الجمركية', labelEn: 'Total Customs Duty', value: formatMoney(totalDuty, currency) },
      { labelAr: 'إجمالي ضريبة المبيعات/القيمة', labelEn: 'Total VAT', value: formatMoney(totalVat, currency) },
      { labelAr: 'رسوم الموانئ والمناولة والنقل الداخلي', labelEn: 'Port, Handling & Transport', value: formatMoney(totalFees, currency) },
      { labelAr: 'الإجمالي الكلي لتكاليف التخليص', labelEn: 'Grand Total Clearance Cost', value: formatMoney(grandTotal, currency) },
    ],
  };
}

// 9. تقرير المدفوعات والمصاريف والتدفق المالي
export function buildPaymentsFinanceReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const valid = data.payments.filter((p) => p.status !== 'cancelled');
  const supplierPayments = valid.filter((p) => p.recordType === 'payment');
  const expenses = valid.filter((p) => p.recordType === 'expense');
  const totalPay = supplierPayments.reduce((s, p) => s + (p.baseAmount ?? p.amount ?? 0), 0);
  const totalExp = expenses.reduce((s, p) => s + (p.baseAmount ?? p.amount ?? 0), 0);
  const grandTotal = totalPay + totalExp;

  return {
    docType: 'finance_report',
    departmentAr: 'الإدارة المالية والمحاسبة',
    departmentEn: 'Finance & Treasury Department',
    titleAr: 'تقرير المدفوعات للموردين ومصاريف التوريد',
    titleEn: 'Supplier Payments & Logistics Expenses Financial Report',
    subtitleAr: 'كشف تفصيلي بالدفعات المحولة للموردين ومصاريف الشحن البري والبحري والتخليص',
    subtitleEn: 'Detailed ledger of supplier disbursements and import/logistics expenses',
    referenceNumber: `RPT-FIN-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'دفعات الموردين', labelEn: 'Supplier Payments', value: formatMoney(totalPay, currency), subAr: `${supplierPayments.length} سند دفع`, tone: 'blue' },
      { labelAr: 'مصاريف الشحن واللوجستيات', labelEn: 'Logistics Expenses', value: formatMoney(totalExp, currency), subAr: `${expenses.length} قيد مصروف`, tone: 'amber' },
      { labelAr: 'إجمالي التدفقات الخارجة', labelEn: 'Total Outflows', value: formatMoney(grandTotal, currency), tone: 'navy' },
      { labelAr: 'السندات المسددة', labelEn: 'Settled Entries', value: String(valid.filter((v) => v.status === 'paid').length), tone: 'teal' },
    ],
    sections: [
      {
        titleAr: 'سندات مدفوعات الموردين',
        titleEn: 'Supplier Payment Vouchers',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'supplier', labelAr: 'المورد', labelEn: 'Supplier' },
          { key: 'po', labelAr: 'أمر الشراء', labelEn: 'PO Ref', mono: true },
          { key: 'method', labelAr: 'طريقة الدفع', labelEn: 'Method' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date', align: 'center', mono: true },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: supplierPayments.map((p) => ({
          ref: p.referenceNumber,
          supplier: p.supplierName || '—',
          po: p.poReference || '—',
          method: p.paymentMethod || '—',
          date: p.paymentDate || '—',
          amount: formatMoney(p.baseAmount ?? p.amount, currency),
          status: statusLabel(p.status, isAr),
        })),
      },
      {
        titleAr: 'مصاريف الشحن والتخليص والنقل',
        titleEn: 'Freight, Customs & Transport Expenses',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'cat', labelAr: 'البند', labelEn: 'Category' },
          { key: 'ship', labelAr: 'الشحنة / الأمر', labelEn: 'Shipment / PO', mono: true },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date', align: 'center', mono: true },
          { key: 'amount', labelAr: 'المبلغ', labelEn: 'Amount', align: 'end', mono: true },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: expenses.map((e) => ({
          ref: e.referenceNumber,
          cat: expenseCatLabel(e.category, isAr),
          ship: e.shipmentRef || e.poReference || '—',
          date: e.paymentDate || '—',
          amount: formatMoney(e.baseAmount ?? e.amount, currency),
          status: statusLabel(e.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي مدفوعات الموردين', labelEn: 'Total Supplier Payments', value: formatMoney(totalPay, currency) },
      { labelAr: 'إجمالي مصاريف الشحن والتخليص', labelEn: 'Total Logistics Expenses', value: formatMoney(totalExp, currency) },
      { labelAr: 'الإجمالي العام للمنصرفات المالية', labelEn: 'Total Financial Outflows', value: formatMoney(grandTotal, currency) },
    ],
  };
}

// 10. تقرير المستودعات وسندات الاستلام (GRN)
export function buildWarehousesGrnReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const completedGrns = data.receipts.filter((r) => r.status === 'completed').length;

  return {
    docType: 'warehouses_report',
    departmentAr: 'إدارة المستودعات وفحص الجودة',
    departmentEn: 'Warehouses & Goods Receiving',
    titleAr: 'تقرير المستودعات وسندات الاستلام المخزني (GRN)',
    titleEn: 'Warehouses & Goods Receipt Notes (GRN) Report',
    subtitleAr: 'بيانات المستودعات التشغيلية وحصر سندات الاستلام المباشر والدولي ومطابقة الكميات',
    subtitleEn: 'Warehouse capacities and local/international GRN inspection records',
    referenceNumber: `RPT-WH-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'المستودعات النشطة', labelEn: 'Warehouses', value: String(data.warehouses.length), tone: 'navy' },
      { labelAr: 'سندات الاستلام GRN', labelEn: 'Total GRNs', value: String(data.receipts.length), tone: 'blue' },
      { labelAr: 'سندات مكتملة ومطابقة', labelEn: 'Completed GRNs', value: String(completedGrns), tone: 'teal' },
      { labelAr: 'بانتظار الوصول', labelEn: 'Pending Arrival', value: String(data.receipts.length - completedGrns), tone: 'amber' },
    ],
    sections: [
      {
        titleAr: 'دليل المستودعات التشغيلية',
        titleEn: 'Active Warehouses Directory',
        columns: [
          { key: 'code', labelAr: 'الرمز', labelEn: 'Code', mono: true },
          { key: 'name', labelAr: 'اسم المستودع', labelEn: 'Warehouse Name' },
          { key: 'loc', labelAr: 'الموقع', labelEn: 'Location' },
          { key: 'mgr', labelAr: 'أمين المستودع', labelEn: 'Manager' },
          { key: 'cap', labelAr: 'السعة الاستيعابية', labelEn: 'Capacity', align: 'center' },
        ],
        rows: data.warehouses.map((w) => ({
          code: w.code,
          name: w.name,
          loc: w.location || '—',
          mgr: w.managerName || '—',
          cap: w.capacity || '—',
        })),
      },
      {
        titleAr: 'سجل سندات الاستلام المخزني (GRN)',
        titleEn: 'Goods Receipt Notes (GRN) Log',
        columns: [
          { key: 'ref', labelAr: 'رقم السند', labelEn: 'GRN #', mono: true },
          { key: 'wh', labelAr: 'المستودع', labelEn: 'Warehouse' },
          { key: 'po', labelAr: 'أمر الشراء', labelEn: 'PO Ref', mono: true },
          { key: 'channel', labelAr: 'المصدر', labelEn: 'Channel', align: 'center' },
          { key: 'date', labelAr: 'التاريخ', labelEn: 'Date', align: 'center', mono: true },
          { key: 'match', labelAr: 'المطابقة', labelEn: 'Match', align: 'center' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.receipts.map((r) => ({
          ref: r.referenceNumber,
          wh: r.warehouseName,
          po: r.poReference || '—',
          channel: r.shipmentRef ? `${isAr ? 'دولي' : 'Intl'} (${r.shipmentRef})` : isAr ? 'محلي مباشر' : 'Direct Local',
          date: r.receivedAt || '—',
          match: statusLabel(r.matchStatus, isAr),
          status: statusLabel(r.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي المستودعات المعتمدة', labelEn: 'Active Warehouses', value: String(data.warehouses.length) },
      { labelAr: 'إجمالي سندات الاستلام المسجلة', labelEn: 'Total GRN Records', value: String(data.receipts.length) },
      { labelAr: 'سندات تم استلامها ومطابقتها', labelEn: 'Completed & Matched GRNs', value: String(completedGrns) },
    ],
  };
}

// 11. تقرير المهام التشغيلية ومتابعة الأداء
export function buildTasksReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const total = data.tasks.length;
  const completed = data.tasks.filter((tk) => tk.status === 'completed').length;
  const inProgress = data.tasks.filter((tk) => tk.status === 'in_progress').length;
  const urgent = data.tasks.filter(
    (tk) => (tk.priority === 'urgent' || tk.priority === 'high') && tk.status !== 'completed',
  ).length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    docType: 'tasks_report',
    departmentAr: 'إدارة المهام والمتابعة التشغيلية',
    departmentEn: 'Operations & Task Management',
    titleAr: 'تقرير المهام التشغيلية ومؤشر الإنجاز',
    titleEn: 'Operational Tasks & Execution Performance Report',
    subtitleAr: 'متابعة توزيع المهام على الفريق، الأولويات العاجلة، المواعيد النهائية، ونسبة الإنجاز',
    subtitleEn: 'Team task assignments, urgent priorities, due dates, and completion rate',
    referenceNumber: `RPT-TSK-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي المهام', labelEn: 'Total Tasks', value: String(total), tone: 'navy' },
      { labelAr: 'مهام مكتملة', labelEn: 'Completed', value: String(completed), subAr: `نسبة الإنجاز ${pct}%`, tone: 'teal' },
      { labelAr: 'قيد التنفيذ', labelEn: 'In Progress', value: String(inProgress), tone: 'blue' },
      { labelAr: 'عاجلة / ذات أولوية', labelEn: 'Urgent / High', value: String(urgent), tone: urgent > 0 ? 'rose' : 'teal' },
    ],
    sections: [
      {
        titleAr: 'جدول المهام وتوزيع المسؤوليات',
        titleEn: 'Task Register & Assignments',
        columns: [
          { key: 'title', labelAr: 'عنوان المهمة', labelEn: 'Task Title' },
          { key: 'dept', labelAr: 'القسم', labelEn: 'Department' },
          { key: 'assignee', labelAr: 'المسؤول', labelEn: 'Assignee' },
          { key: 'rel', labelAr: 'المرجع المرتبط', labelEn: 'Linked Ref', mono: true },
          { key: 'due', labelAr: 'تاريخ الاستحقاق', labelEn: 'Due Date', align: 'center', mono: true },
          { key: 'priority', labelAr: 'الأولوية', labelEn: 'Priority', align: 'center' },
          { key: 'status', labelAr: 'الحالة', labelEn: 'Status', align: 'center' },
        ],
        rows: data.tasks.map((tk) => ({
          title: tk.title,
          dept: tk.department || '—',
          assignee: tk.assignedToName || '—',
          rel: tk.relatedLabel || '—',
          due: tk.dueDate || '—',
          priority: statusLabel(tk.priority, isAr),
          status: statusLabel(tk.status, isAr),
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي المهام المسجلة', labelEn: 'Total Tasks', value: String(total) },
      { labelAr: 'المهام المنجزة / المفتوحة', labelEn: 'Completed / Open', value: `${completed} / ${total - completed}` },
      { labelAr: 'نسبة الإنجاز الإجمالية', labelEn: 'Overall Completion Rate', value: `${pct}%` },
    ],
  };
}

// 12. تقرير الاعتمادات والموافقات الإدارية
export function buildApprovalsReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const pending = data.approvals.filter((a) => a.status === 'pending').length;
  const approved = data.approvals.filter((a) => a.status === 'approved').length;
  const rejected = data.approvals.filter((a) => a.status === 'rejected').length;
  const totalVal = data.approvals.reduce((s, a) => s + (a.amount || 0), 0);

  return {
    docType: 'approvals_report',
    departmentAr: 'إدارة الحوكمة والاعتمادات العليا',
    departmentEn: 'Executive Governance & Approvals',
    titleAr: 'تقرير سجل الاعتمادات والموافقات الإدارية',
    titleEn: 'Management Approvals & Governance Report',
    subtitleAr: 'حصر طلبات الاعتماد المالي والتشغيلي والقرارات المتخذة',
    subtitleEn: 'Summary of pending, approved, and rejected financial and operational approvals',
    referenceNumber: `RPT-APR-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الطلبات', labelEn: 'Total Requests', value: String(data.approvals.length), tone: 'navy' },
      { labelAr: 'بانتظار الاعتماد', labelEn: 'Pending', value: String(pending), tone: 'amber' },
      { labelAr: 'تم اعتمادها', labelEn: 'Approved', value: String(approved), tone: 'teal' },
      { labelAr: 'إجمالي القيم المعروضة', labelEn: 'Total Value', value: formatMoney(totalVal, currency), tone: 'blue' },
    ],
    sections: [
      {
        titleAr: 'سجل قرارات الاعتماد',
        titleEn: 'Approvals Decision Log',
        columns: [
          { key: 'ref', labelAr: 'المرجع', labelEn: 'Ref', mono: true },
          { key: 'title', labelAr: 'موضوع الاعتماد', labelEn: 'Subject' },
          { key: 'reqBy', labelAr: 'مقدم الطلب', labelEn: 'Requested By' },
          { key: 'amount', labelAr: 'القيمة', labelEn: 'Amount', align: 'end', mono: true },
          { key: 'status', labelAr: 'القرار', labelEn: 'Decision', align: 'center' },
          { key: 'note', labelAr: 'ملاحظات', labelEn: 'Notes' },
        ],
        rows: data.approvals.map((ap) => ({
          ref: ap.entityRef || '—',
          title: ap.title,
          reqBy: ap.requestedByName || '—',
          amount: ap.amount ? formatMoney(ap.amount, ap.currency || currency) : '—',
          status: statusLabel(ap.status, isAr),
          note: ap.notes || '—',
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'طلبات بانتظار الاعتماد', labelEn: 'Pending Approvals', value: String(pending) },
      { labelAr: 'معتمدة / مرفوضة', labelEn: 'Approved / Rejected', value: `${approved} / ${rejected}` },
      { labelAr: 'إجمالي قيمة معاملات الاعتماد', labelEn: 'Total Approval Value', value: formatMoney(totalVal, currency) },
    ],
  };
}

// 13. تقرير أرشيف المستندات والوثائق الرسمية
export function buildDocumentsArchiveReport({ factory, data, isAr }: ReportContext): PrintableDocumentPayload {
  const currency = factory?.defaultCurrency || 'YER';
  const categories = new Set(data.documents.map((d) => d.category)).size;

  return {
    docType: 'documents_report',
    departmentAr: 'مركز الأرشيف والوثائق التجارية',
    departmentEn: 'Document Control & Archive',
    titleAr: 'تقرير فهرس أرشيف المستندات والوثائق الرسمية',
    titleEn: 'Official Commercial Documents Archive Index',
    subtitleAr: 'حصر البوالص، الشهادات الصحية، الفواتير التجارية، ووثائق التخليص المؤرشفة',
    subtitleEn: 'Index of B/L, health certificates, invoices, and customs documents',
    referenceNumber: `RPT-DOC-${todayStr()}`,
    issueDate: todayStr(),
    currency,
    kpis: [
      { labelAr: 'إجمالي الوثائق', labelEn: 'Total Documents', value: String(data.documents.length), tone: 'navy' },
      { labelAr: 'التصنيفات', labelEn: 'Categories', value: String(categories), tone: 'blue' },
    ],
    sections: [
      {
        titleAr: 'فهرس المستندات المؤرشفة',
        titleEn: 'Archived Documents Register',
        columns: [
          { key: 'title', labelAr: 'عنوان الوثيقة', labelEn: 'Document Title' },
          { key: 'cat', labelAr: 'التصنيف', labelEn: 'Category' },
          { key: 'file', labelAr: 'اسم الملف', labelEn: 'File Name', mono: true },
          { key: 'rel', labelAr: 'المرجع المرتبط', labelEn: 'Linked Ref', mono: true },
          { key: 'by', labelAr: 'رفع بواسطة', labelEn: 'Uploaded By' },
        ],
        rows: data.documents.map((d) => ({
          title: d.notes || d.fileName,
          cat: d.category || '—',
          file: d.fileName || '—',
          rel: d.relatedLabel || '—',
          by: d.uploadedByName || '—',
        })),
      },
    ],
    summaryRows: [
      { labelAr: 'إجمالي المستندات المؤرشفة', labelEn: 'Total Archived Files', value: String(data.documents.length) },
    ],
  };
}
