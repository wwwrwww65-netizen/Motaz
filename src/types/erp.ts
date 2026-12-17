import type { Timestamp } from 'firebase/firestore';

export type LanguageCode = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';
export type ProcurementScope = 'local' | 'international';

export type StaffRole =
  | 'factory_owner'
  | 'general_manager'
  | 'procurement_manager'
  | 'purchasing_officer'
  | 'import_manager'
  | 'shipping_officer'
  | 'customs_officer'
  | 'accountant'
  | 'warehouse_manager'
  | 'warehouse_employee'
  | 'task_manager'
  | 'employee';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  language: LanguageCode;
  theme: ThemeMode;
  timezone?: string;
  activeFactoryId?: string;
  onboardingCompleted?: boolean;
  role: 'user';
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface FactorySettings {
  prPrefix?: string;
  rfqPrefix?: string;
  poPrefix?: string;
  shipmentPrefix?: string;
  grnPrefix?: string;
  defaultTaxRate?: number;
  approvalThreshold?: number;
  docHeaderNoteAr?: string;
  docHeaderNoteEn?: string;
  docFooterNoteAr?: string;
  docFooterNoteEn?: string;
  exchangeRates?: Record<string, number>;
  notificationsEnabled?: boolean;
  emailNotifications?: boolean;
  quietHours?: string;
}

export interface Factory {
  id: string;
  ownerId: string;
  nameAr: string;
  nameEn: string;
  tradeName?: string;
  entityType?: string;
  industryActivity?: string;
  description?: string;
  country?: string;
  state?: string;
  city?: string;
  address?: string;
  phone?: string;
  altPhone?: string;
  email?: string;
  website?: string;
  commercialRegistration?: string;
  taxNumber?: string;
  industrialLicense?: string;
  contactPerson?: string;
  foundedDate?: string;
  defaultCurrency: string;
  timezone?: string;
  logoDataUrl?: string;
  status: 'active' | 'archived';
  settings?: FactorySettings;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface FactoryMember {
  id: string;
  uid: string;
  factoryId: string;
  fullName: string;
  email: string;
  department?: string;
  role: StaffRole;
  permissions?: string[];
  status: 'active' | 'inactive';
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface CatalogItem {
  id: string;
  factoryId: string;
  sku: string;
  nameAr: string;
  nameEn: string;
  category: string;
  itemType?: string;
  brand?: string;
  model?: string;
  unit: string;
  unitWeight?: number;
  hsCode?: string;
  originCountry?: string;
  minStock?: number;
  currentStock?: number;
  defaultWarehouse?: string;
  unitPriceEstimate?: number;
  currency?: string;
  specs?: string;
  notes?: string;
  status: 'active' | 'archived';
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface SupplierEvaluation {
  id: string;
  evaluatorName: string;
  date: string;
  quality: number;
  delivery: number;
  communication: number;
  pricing: number;
  notes?: string;
}

export interface Supplier {
  id: string;
  factoryId: string;
  supplierCode: string;
  companyName: string;
  tradeName?: string;
  country: string;
  city?: string;
  address?: string;
  website?: string;
  phone?: string;
  email?: string;
  contactPerson?: string;
  supplierScope?: ProcurementScope;
  supplierType?: string;
  taxNumber?: string;
  paymentTerms?: string;
  deliveryTerms?: string;
  defaultCurrency?: string;
  leadTimeDays?: number;
  status: 'active' | 'under_review' | 'archived';
  notes?: string;
  evaluationsCount?: number;
  avgRating?: number;
  evaluations?: SupplierEvaluation[];
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface LineItem {
  itemId?: string;
  sku?: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discount?: number;
  tax?: number;
  total: number;
  specs?: string;
  receivedQty?: number;
  damagedQty?: number;
  missingQty?: number;
}

export type RequisitionStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'in_procurement'
  | 'fulfilled'
  | 'cancelled';

export interface PurchaseRequisition {
  id: string;
  factoryId: string;
  referenceNumber: string;
  purchaseScope?: ProcurementScope;
  department: string;
  requesterName: string;
  purpose?: string;
  neededDate?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  warehouse?: string;
  status: RequisitionStatus;
  rejectionReason?: string;
  currency?: string;
  estimatedTotal?: number;
  items?: LineItem[];
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface SupplierQuote {
  id: string;
  supplierId?: string;
  supplierName: string;
  unitPrice: number;
  quantity: number;
  discount: number;
  shippingCost: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  leadTimeDays: number;
  paymentTerms: string;
  deliveryTerms: string;
  originCountry: string;
  validUntil: string;
  notes?: string;
}

export interface RfqRecord {
  id: string;
  factoryId: string;
  referenceNumber: string;
  purchaseScope?: ProcurementScope;
  requisitionId?: string;
  title: string;
  deadline?: string;
  currency?: string;
  paymentTerms?: string;
  deliveryTerms?: string;
  status: 'open' | 'evaluating' | 'awarded' | 'closed' | 'cancelled';
  items?: LineItem[];
  quotes?: SupplierQuote[];
  selectedQuoteId?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_review'
  | 'pending_approval'
  | 'approved'
  | 'sent_to_supplier'
  | 'confirmed'
  | 'in_preparation'
  | 'ready_to_ship'
  | 'shipped'
  | 'partially_received'
  | 'fully_received'
  | 'completed'
  | 'cancelled';

export interface PurchaseOrder {
  id: string;
  factoryId: string;
  referenceNumber: string;
  purchaseScope?: ProcurementScope;
  supplierId?: string;
  supplierName: string;
  requisitionId?: string;
  rfqId?: string;
  issueDate?: string;
  expectedDeliveryDate?: string;
  currency: string;
  exchangeRate?: number;
  subtotal?: number;
  discountTotal?: number;
  taxTotal?: number;
  grandTotal: number;
  paidTotal?: number;
  receivedPercent?: number;
  status: PurchaseOrderStatus;
  paymentTerms?: string;
  deliveryTerms?: string;
  localDeliveryMethod?: string;
  taxInvoiceNumber?: string;
  shippingAddress?: string;
  items?: LineItem[];
  notes?: string;
  sentAt?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface ContainerItem {
  id: string;
  containerNumber: string;
  containerType: '20FT' | '40FT' | '40FT_HC' | 'REEFER' | 'LCL';
  sealNumber: string;
  grossWeightKg: number;
  netWeightKg: number;
  volumeCbm: number;
  packageCount: number;
  status: string;
  notes?: string;
}

export interface ShipmentTimelineEvent {
  id: string;
  title: string;
  location: string;
  eventAt: string;
  source: string;
  actorName: string;
  notes?: string;
}

export interface ShipmentRecord {
  id: string;
  factoryId: string;
  referenceNumber: string;
  shipmentType: 'sea' | 'air' | 'land';
  supplierId?: string;
  supplierName?: string;
  poId?: string;
  poReference?: string;
  shippingCompany?: string;
  agentContact?: string;
  bookingNumber?: string;
  billOfLading?: string;
  vesselName?: string;
  voyageNumber?: string;
  originPort: string;
  originCountry?: string;
  originLat?: number;
  originLng?: number;
  destinationPort: string;
  destinationCountry?: string;
  destLat?: number;
  destLng?: number;
  lastLocationName?: string;
  lastLat?: number;
  lastLng?: number;
  trackingSource?: string;
  departureDate?: string;
  eta?: string;
  originalEta?: string;
  actualArrivalAt?: string;
  incoterm?: string;
  currency?: string;
  freightCost?: number;
  insuranceCost?: number;
  status: string;
  containers?: ContainerItem[];
  timeline?: ShipmentTimelineEvent[];
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface CustomsDocCheck {
  id: string;
  name: string;
  received: boolean;
  reference?: string;
}

export interface CustomsRecord {
  id: string;
  factoryId: string;
  shipmentId?: string;
  shipmentRef: string;
  declarationNumber: string;
  submissionDate?: string;
  brokerName?: string;
  clearanceAuthority?: string;
  status: string;
  customsDuty?: number;
  vatTax?: number;
  portFees?: number;
  handlingFees?: number;
  demurrageFees?: number;
  currency?: string;
  exchangeRate?: number;
  expectedReleaseDate?: string;
  actualReleaseDate?: string;
  requiredDocs?: CustomsDocCheck[];
  transportCompany?: string;
  driverName?: string;
  vehiclePlate?: string;
  transportStatus?: string;
  transportCost?: number;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface PaymentExpenseRecord {
  id: string;
  factoryId: string;
  referenceNumber: string;
  recordType: 'payment' | 'expense';
  category?: string;
  paymentType?: string;
  supplierId?: string;
  supplierName?: string;
  poId?: string;
  poReference?: string;
  shipmentId?: string;
  shipmentRef?: string;
  amount: number;
  currency: string;
  exchangeRate?: number;
  baseAmount?: number;
  paymentDate?: string;
  dueDate?: string;
  paymentMethod?: string;
  accountName?: string;
  transferRef?: string;
  status: 'scheduled' | 'due' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled' | 'refunded';
  allocationMethod?: 'value' | 'quantity' | 'weight' | 'volume' | 'manual';
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface WarehouseRecord {
  id: string;
  factoryId: string;
  code: string;
  name: string;
  location?: string;
  managerName?: string;
  capacity?: string;
  status: 'active' | 'inactive';
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface GoodsReceiptRecord {
  id: string;
  factoryId: string;
  referenceNumber: string;
  warehouseId?: string;
  warehouseName: string;
  poId?: string;
  poReference?: string;
  shipmentId?: string;
  shipmentRef?: string;
  receivedByName?: string;
  receivedAt?: string;
  status: 'draft' | 'partial' | 'completed' | 'discrepancy' | 'returned';
  matchStatus?: string;
  items?: LineItem[];
  discrepancyNotes?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface TaskComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export interface TaskRecord {
  id: string;
  factoryId: string;
  title: string;
  description?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'new' | 'not_started' | 'in_progress' | 'waiting' | 'paused' | 'completed' | 'cancelled' | 'overdue';
  startDate?: string;
  dueDate?: string;
  reminderAt?: string;
  recurrence?: string;
  assignedToName?: string;
  department?: string;
  relatedType?: string;
  relatedId?: string;
  relatedLabel?: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentDataUrl?: string;
  completionNote?: string;
  completedAt?: string;
  comments?: TaskComment[];
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface DocumentRecord {
  id: string;
  factoryId: string;
  fileName: string;
  mimeType: string;
  sizeBytes?: number;
  category: string;
  relatedType?: string;
  relatedId?: string;
  relatedLabel?: string;
  visibility?: string;
  expirationDate?: string;
  notes?: string;
  dataUrl?: string;
  archived?: boolean;
  uploadedByName?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface NotificationRecord {
  id: string;
  factoryId: string;
  type: string;
  titleAr: string;
  titleEn: string;
  bodyAr?: string;
  bodyEn?: string;
  relatedType?: string;
  relatedId?: string;
  targetRoute?: string;
  read: boolean;
  channel?: string;
  scheduledFor?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface ApprovalStep {
  stepNumber: number;
  roleTitle: string;
  approverName?: string;
  status: 'pending' | 'approved' | 'rejected' | 'returned';
  decidedAt?: string;
  comment?: string;
}

export interface ApprovalRecord {
  id: string;
  factoryId: string;
  entityType: string;
  entityId?: string;
  entityRef: string;
  title: string;
  amount?: number;
  currency?: string;
  currentStep?: number;
  totalSteps?: number;
  status: 'pending' | 'approved' | 'rejected' | 'returned';
  steps?: ApprovalStep[];
  requestedByName?: string;
  notes?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
  updatedAt?: Timestamp | string;
}

export interface AuditLogRecord {
  id: string;
  factoryId: string;
  action: string;
  entityType: string;
  entityId?: string;
  entityRef?: string;
  summaryAr: string;
  summaryEn: string;
  actorName?: string;
  actorEmail?: string;
  createdBy: string;
  createdAt?: Timestamp | string;
}

export interface PrintableReportKpi {
  labelAr: string;
  labelEn: string;
  value: string;
  subAr?: string;
  subEn?: string;
  tone?: 'navy' | 'blue' | 'teal' | 'amber' | 'rose';
}

export interface PrintableReportColumn {
  key: string;
  labelAr: string;
  labelEn: string;
  align?: 'start' | 'end' | 'center';
  mono?: boolean;
}

export interface PrintableReportSection {
  titleAr: string;
  titleEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  columns: PrintableReportColumn[];
  rows: Record<string, string | number>[];
  footerSummaryAr?: string;
  footerSummaryEn?: string;
}

export interface PrintableDocumentPayload {
  docType:
    | 'purchase_requisition'
    | 'rfq'
    | 'purchase_order'
    | 'payment_voucher'
    | 'shipment_report'
    | 'customs_report'
    | 'grn'
    | 'landed_cost'
    | 'executive_report'
    | 'catalog_report'
    | 'suppliers_report'
    | 'procurement_report'
    | 'rfqs_report'
    | 'finance_report'
    | 'warehouses_report'
    | 'tasks_report'
    | 'approvals_report'
    | 'documents_report';
  titleAr: string;
  titleEn: string;
  subtitleAr?: string;
  subtitleEn?: string;
  departmentAr?: string;
  departmentEn?: string;
  referenceNumber: string;
  issueDate: string;
  partyName?: string;
  partyMeta?: string;
  currency: string;
  kpis?: PrintableReportKpi[];
  items?: LineItem[];
  sections?: PrintableReportSection[];
  summaryRows: { labelAr: string; labelEn: string; value: string }[];
  signatures?: { roleAr: string; roleEn: string; name?: string }[];
  notes?: string;
}
