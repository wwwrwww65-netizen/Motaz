import type {
  Factory,
  UserProfile,
} from '../types/erp';
import type { FactorySubcollection, FactoryWorkspaceData } from './erpService';

export type AuthMode = 'google' | 'local' | 'demo';

export interface AppSessionUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL?: string | null;
  authMode: AuthMode;
}

interface StoredLocalAccount {
  uid: string;
  fullName: string;
  email: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface LocalDbState {
  profiles: Record<string, UserProfile>;
  factories: Record<string, Factory>;
  subcollections: Record<string, Record<FactorySubcollection, Record<string, Record<string, unknown>>>>;
}

const ACCOUNTS_KEY = 'masnaflow_local_accounts_v1';
const SESSION_KEY = 'masnaflow_active_local_session_v1';
const DB_PREFIX = 'masnaflow_local_db_v1_';

export const DEMO_CREDENTIALS = {
  username: '1234',
  password: '7777',
} as const;

// In-memory fallback so demo/local sessions still work even in restricted/private browsers where localStorage throws
const memoryStore = new Map<string, string>();

function safeGetItem(key: string): string | null {
  if (typeof window === 'undefined') return memoryStore.get(key) ?? null;
  try {
    return localStorage.getItem(key) ?? memoryStore.get(key) ?? null;
  } catch {
    return memoryStore.get(key) ?? null;
  }
}

function safeSetItem(key: string, value: string): void {
  memoryStore.set(key, value);
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.warn('localStorage unavailable or quota exceeded; using in-memory fallback:', err);
  }
}

function safeRemoveItem(key: string): void {
  memoryStore.delete(key);
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function normalizeDigits(val: string): string {
  return val
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const SUBCOLLECTIONS: FactorySubcollection[] = [
  'members',
  'items',
  'suppliers',
  'requisitions',
  'rfqs',
  'purchaseOrders',
  'shipments',
  'customs',
  'payments',
  'warehouses',
  'receipts',
  'tasks',
  'documents',
  'notifications',
  'approvals',
  'auditLogs',
];

function emptySubMap(): Record<FactorySubcollection, Record<string, Record<string, unknown>>> {
  return {
    members: {},
    items: {},
    suppliers: {},
    requisitions: {},
    rfqs: {},
    purchaseOrders: {},
    shipments: {},
    customs: {},
    payments: {},
    warehouses: {},
    receipts: {},
    tasks: {},
    documents: {},
    notifications: {},
    approvals: {},
    auditLogs: {},
  };
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash for environments without subtle crypto
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function readAccounts(): StoredLocalAccount[] {
  try {
    const raw = safeGetItem(ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as StoredLocalAccount[]) : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: StoredLocalAccount[]): void {
  safeSetItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getActiveLocalSession(): AppSessionUser | null {
  try {
    const raw = safeGetItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppSessionUser;
    if (!parsed?.uid || (parsed.authMode !== 'local' && parsed.authMode !== 'demo')) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isLocalOrDemoActive(): boolean {
  return getActiveLocalSession() !== null;
}

export function clearLocalSession(): void {
  safeRemoveItem(SESSION_KEY);
}

function setActiveLocalSession(user: AppSessionUser): void {
  safeSetItem(SESSION_KEY, JSON.stringify(user));
}

function readLocalDb(uid: string): LocalDbState {
  try {
    const raw = safeGetItem(`${DB_PREFIX}${uid}`);
    if (!raw) return { profiles: {}, factories: {}, subcollections: {} };
    const parsed = JSON.parse(raw) as LocalDbState;
    return {
      profiles: parsed.profiles || {},
      factories: parsed.factories || {},
      subcollections: parsed.subcollections || {},
    };
  } catch {
    return { profiles: {}, factories: {}, subcollections: {} };
  }
}

function saveLocalDb(uid: string, state: LocalDbState): void {
  safeSetItem(`${DB_PREFIX}${uid}`, JSON.stringify(state));
}

// ==================== Local Auth Operations ====================

export async function registerLocalAccount(
  fullName: string,
  email: string,
  password: string,
): Promise<AppSessionUser> {
  const cleanName = fullName.trim().slice(0, 120);
  const cleanEmail = normalizeDigits(email.trim()).toLowerCase().slice(0, 160);
  const cleanPassword = normalizeDigits(password);
  if (!cleanName || !cleanEmail || cleanPassword.length < 4) {
    throw new Error('INVALID_INPUT');
  }
  if (cleanEmail === DEMO_CREDENTIALS.username || cleanEmail === 'demo@masnaflow.local') {
    throw new Error('EMAIL_EXISTS');
  }
  const accounts = readAccounts();
  if (accounts.some((a) => a.email === cleanEmail)) {
    throw new Error('EMAIL_EXISTS');
  }

  const salt = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const passwordHash = await sha256Hex(`${salt}:${cleanPassword}`);
  const uid = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  accounts.push({
    uid,
    fullName: cleanName,
    email: cleanEmail,
    salt,
    passwordHash,
    createdAt: new Date().toISOString(),
  });
  saveAccounts(accounts);

  const session: AppSessionUser = {
    uid,
    displayName: cleanName,
    email: cleanEmail,
    authMode: 'local',
  };
  setActiveLocalSession(session);
  return session;
}

export async function loginLocalAccount(email: string, password: string): Promise<AppSessionUser> {
  const cleanIdentifier = normalizeDigits(email.trim()).toLowerCase();
  const cleanPassword = normalizeDigits(password.trim());

  // Universal built-in Demo Account (works on any device/browser without prior registration)
  if (cleanIdentifier === DEMO_CREDENTIALS.username || cleanIdentifier === 'demo@masnaflow.local') {
    if (cleanPassword !== DEMO_CREDENTIALS.password) {
      throw new Error('WRONG_PASSWORD');
    }
    return startDemoAccountSession(false);
  }

  const accounts = readAccounts();
  const account = accounts.find((a) => a.email === cleanIdentifier);
  if (!account) {
    throw new Error('ACCOUNT_NOT_FOUND');
  }
  const hash = await sha256Hex(`${account.salt}:${cleanPassword}`);
  if (hash !== account.passwordHash) {
    throw new Error('WRONG_PASSWORD');
  }
  const session: AppSessionUser = {
    uid: account.uid,
    displayName: account.fullName,
    email: account.email,
    authMode: 'local',
  };
  setActiveLocalSession(session);
  return session;
}

export function startDemoAccountSession(resetExisting = false): AppSessionUser {
  const demoUid = 'demo_masnaflow_user';
  const session: AppSessionUser = {
    uid: demoUid,
    displayName: 'م. فيصل العتيبي / Eng. Faisal (Demo)',
    email: '1234 · demo@masnaflow.local',
    authMode: 'demo',
  };
  setActiveLocalSession(session);

  if (resetExisting) {
    safeRemoveItem(`${DB_PREFIX}${demoUid}`);
  }

  const dbState = readLocalDb(demoUid);
  if (Object.keys(dbState.factories).length === 0) {
    populateDemoFactoryState(demoUid);
  }
  return session;
}

function populateDemoFactoryState(uid: string): void {
  const nowIso = new Date().toISOString();
  const fmt = (offsetDays: number) => {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const factoryId = 'fac_demo_ruwad';
  const factory: Factory = {
    id: factoryId,
    ownerId: uid,
    nameAr: 'مصنع الرواد للصناعات المتقدمة',
    nameEn: 'Al-Ruwad Advanced Industries',
    tradeName: 'Ruwad Industrial',
    entityType: 'Industrial Factory',
    industryActivity: 'تشكيل البوليمرات والمنتجات الصناعية / Industrial Polymers & Precision Parts',
    country: 'المملكة العربية السعودية / Saudi Arabia',
    city: 'الرياض — المدينة الصناعية الثانية / Riyadh',
    address: 'المدينة الصناعية الثانية، طريق الخرج، قطعة 142',
    phone: '+966 11 498 2200',
    email: 'procurement@ruwad-demo.local',
    commercialRegistration: '1010849201',
    taxNumber: '310482910400003',
    industrialLicense: 'IND-2024-8812',
    contactPerson: 'م. فيصل العتيبي',
    defaultCurrency: 'USD',
    timezone: 'Asia/Riyadh',
    status: 'active',
    settings: {
      prPrefix: 'PR-',
      rfqPrefix: 'RFQ-',
      poPrefix: 'PO-',
      shipmentPrefix: 'SHP-',
      grnPrefix: 'GRN-',
      defaultTaxRate: 15,
      approvalThreshold: 10000,
      exchangeRates: { USD: 1, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
      notificationsEnabled: true,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const subs = emptySubMap();

  subs.members[uid] = {
    id: uid,
    uid,
    factoryId,
    fullName: 'م. فيصل العتيبي / Eng. Faisal',
    email: 'demo@masnaflow.local',
    department: 'الإدارة التنفيذية وسلاسل الإمداد',
    role: 'factory_owner',
    permissions: ['all'],
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.members['mem_demo_2'] = {
    id: 'mem_demo_2',
    uid: 'mem_demo_2',
    factoryId,
    fullName: 'أ. سارة الحربي / Sara Al-Harbi',
    email: 'sara.proc@ruwad-demo.local',
    department: 'المشتريات الدولية',
    role: 'procurement_manager',
    permissions: ['procurement_manager'],
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.members['mem_demo_3'] = {
    id: 'mem_demo_3',
    uid: 'mem_demo_3',
    factoryId,
    fullName: 'م. خالد المنصور / Khalid Al-Mansour',
    email: 'khalid.logistics@ruwad-demo.local',
    department: 'الاستيراد والتخليص الجمركي',
    role: 'import_manager',
    permissions: ['import_manager'],
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.warehouses['wh_1'] = {
    id: 'wh_1',
    factoryId,
    code: 'WH-MAIN-01',
    name: 'مستودع المواد الخام الرئيسي / Main Raw Materials Warehouse',
    location: 'المدينة الصناعية الثانية — بوابة 4',
    managerName: 'م. خالد العتيبي',
    capacity: '4,500 Pallets',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.warehouses['wh_2'] = {
    id: 'wh_2',
    factoryId,
    code: 'WH-SPARE-02',
    name: 'مستودع قطع الغيار والآلات / Spare Parts & CNC Depot',
    location: 'المبنى الفني B — الدور الأرضي',
    managerName: 'م. طارق السالم',
    capacity: '1,200 Racks',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.items['it_1'] = {
    id: 'it_1',
    factoryId,
    sku: 'RM-HDPE-500',
    nameAr: 'حبيبات بولي إيثيلين عالي الكثافة HDPE',
    nameEn: 'High-Density Polyethylene Resin HDPE-500',
    category: 'مواد خام / Raw Materials',
    unit: 'Ton',
    unitWeight: 1000,
    hsCode: '3901.20.00',
    originCountry: 'South Korea',
    minStock: 25,
    currentStock: 18,
    defaultWarehouse: 'WH-MAIN-01',
    unitPriceEstimate: 1240,
    currency: 'USD',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_2'] = {
    id: 'it_2',
    factoryId,
    sku: 'SP-CNC-420',
    nameAr: 'محرك سيرفو صناعي لخطوط الإنتاج CNC',
    nameEn: 'Industrial CNC Servo Motor 7.5kW',
    category: 'قطع غيار / Spare Parts',
    unit: 'Piece',
    unitWeight: 24,
    hsCode: '8501.52.00',
    originCountry: 'Germany',
    minStock: 4,
    currentStock: 6,
    defaultWarehouse: 'WH-SPARE-02',
    unitPriceEstimate: 1850,
    currency: 'USD',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_3'] = {
    id: 'it_3',
    factoryId,
    sku: 'PK-PAL-880',
    nameAr: 'لفائف تغليف صناعي مقاوم للحرارة',
    nameEn: 'Thermal Industrial Stretch Film Rolls',
    category: 'مواد تعبئة / Packaging',
    unit: 'Roll',
    unitWeight: 18,
    hsCode: '3920.10.00',
    originCountry: 'China',
    minStock: 120,
    currentStock: 95,
    defaultWarehouse: 'WH-MAIN-01',
    unitPriceEstimate: 42,
    currency: 'USD',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.suppliers['sup_1'] = {
    id: 'sup_1',
    factoryId,
    supplierCode: 'SUP-KR-01',
    companyName: 'Hanwha Global Polymers Co.',
    tradeName: 'Hanwha Industrial',
    country: 'South Korea',
    city: 'Busan',
    phone: '+82-51-740-8821',
    email: 'export@hanwha-polymers.example.com',
    contactPerson: 'Min-Jae Park',
    supplierScope: 'international',
    supplierType: 'International Manufacturer',
    paymentTerms: '30% Advance / 70% Against B/L',
    deliveryTerms: 'CIF Jeddah',
    defaultCurrency: 'USD',
    leadTimeDays: 22,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.8,
    evaluations: [
      {
        id: 'ev_1',
        evaluatorName: 'Procurement Dept',
        date: fmt(-14),
        quality: 5,
        delivery: 4.5,
        communication: 5,
        pricing: 4.7,
        notes: 'تغليف تصديري ممتاز والتزام دقيق بشهادات المنشأ.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.suppliers['sup_2'] = {
    id: 'sup_2',
    factoryId,
    supplierCode: 'SUP-DE-02',
    companyName: 'RheinMetall Drive Systems GmbH',
    tradeName: 'RheinDrive',
    country: 'Germany',
    city: 'Hamburg',
    phone: '+49-40-8821-900',
    email: 'sales@rheindrive.example.de',
    contactPerson: 'Lukas Weber',
    supplierScope: 'international',
    supplierType: 'OEM Spare Parts',
    paymentTerms: 'Net 30 Days',
    deliveryTerms: 'FOB Hamburg',
    defaultCurrency: 'USD',
    leadTimeDays: 14,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.6,
    evaluations: [],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.suppliers['sup_3'] = {
    id: 'sup_3',
    factoryId,
    supplierCode: 'SUP-LOC-01',
    companyName: 'الشركة الوطنية للتغليف واللوازم الصناعية / National Packaging Co.',
    tradeName: 'الوطنية للتغليف',
    country: 'المملكة العربية السعودية / Saudi Arabia',
    city: 'الرياض',
    phone: '+966-11-265-4410',
    email: 'sales@natpack-local.example.sa',
    contactPerson: 'أ. عبدالله السديري',
    supplierScope: 'local',
    supplierType: 'مورد محلي معتمد / Local Supplier',
    taxNumber: '310192847500003',
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    defaultCurrency: 'SAR',
    leadTimeDays: 2,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.9,
    evaluations: [
      {
        id: 'ev_loc_1',
        evaluatorName: 'إدارة المشتريات المحلية',
        date: fmt(-7),
        quality: 5,
        delivery: 5,
        communication: 4.8,
        pricing: 4.8,
        notes: 'توصيل سريع خلال 48 ساعة وفواتير ضريبية إلكترونية مطابقة.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.requisitions['pr_1'] = {
    id: 'pr_1',
    factoryId,
    referenceNumber: 'PR-2026-0041',
    purchaseScope: 'international',
    department: 'الإنتاج والتشغيل / Production',
    requesterName: 'م. طارق المنصور',
    purpose: 'تأمين خام HDPE-500 لتشغيل خط الإنتاج الأول والثاني',
    neededDate: fmt(20),
    priority: 'high',
    warehouse: 'WH-MAIN-01',
    status: 'approved',
    currency: 'USD',
    estimatedTotal: 62000,
    items: [
      { itemId: 'it_1', sku: 'RM-HDPE-500', name: 'HDPE-500 Industrial Resin', quantity: 50, unit: 'Ton', unitPrice: 1240, total: 62000 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.requisitions['pr_2'] = {
    id: 'pr_2',
    factoryId,
    referenceNumber: 'PR-2026-0042',
    purchaseScope: 'local',
    department: 'التعبئة والتغليف / Packaging',
    requesterName: 'أ. ماجد الدوسري',
    purpose: 'توريد محلي عاجل للفائف تغليف وكراتين شحن لطلبيات الأسبوع',
    neededDate: fmt(3),
    priority: 'urgent',
    warehouse: 'WH-MAIN-01',
    status: 'approved',
    currency: 'SAR',
    estimatedTotal: 18500,
    items: [
      { itemId: 'it_3', sku: 'PK-PAL-880', name: 'لفائف تغليف صناعي مقاوم للحرارة', quantity: 100, unit: 'Roll', unitPrice: 185, total: 18500 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.rfqs['rfq_1'] = {
    id: 'rfq_1',
    factoryId,
    referenceNumber: 'RFQ-2026-0018',
    purchaseScope: 'international',
    requisitionId: 'pr_1',
    title: 'توريد 50 طن حبيبات HDPE-500 — خط الإنتاج الأول',
    deadline: fmt(5),
    currency: 'USD',
    paymentTerms: '30% Advance / 70% B/L',
    deliveryTerms: 'CIF',
    status: 'awarded',
    items: [
      { itemId: 'it_1', sku: 'RM-HDPE-500', name: 'HDPE-500 Industrial Resin', quantity: 50, unit: 'Ton', unitPrice: 1240, total: 62000 },
    ],
    quotes: [
      {
        id: 'q_1',
        supplierId: 'sup_1',
        supplierName: 'Hanwha Global Polymers Co.',
        unitPrice: 1180,
        quantity: 50,
        discount: 1000,
        shippingCost: 3400,
        taxAmount: 0,
        totalAmount: 61400,
        currency: 'USD',
        leadTimeDays: 20,
        paymentTerms: '30% Adv / 70% B/L',
        deliveryTerms: 'CIF Jeddah',
        originCountry: 'South Korea',
        validUntil: fmt(15),
      },
      {
        id: 'q_2',
        supplierName: 'Shanghai ChemTrade Ltd.',
        unitPrice: 1210,
        quantity: 50,
        discount: 500,
        shippingCost: 3800,
        taxAmount: 0,
        totalAmount: 63800,
        currency: 'USD',
        leadTimeDays: 26,
        paymentTerms: 'LC at Sight',
        deliveryTerms: 'CIF Jeddah',
        originCountry: 'China',
        validUntil: fmt(12),
      },
    ],
    selectedQuoteId: 'q_1',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.rfqs['rfq_2'] = {
    id: 'rfq_2',
    factoryId,
    referenceNumber: 'RFQ-2026-0019',
    purchaseScope: 'local',
    requisitionId: 'pr_2',
    title: 'توريد محلي — 100 لفة تغليف صناعي مقاوم للحرارة',
    deadline: fmt(2),
    currency: 'SAR',
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    status: 'evaluating',
    items: [
      { itemId: 'it_3', sku: 'PK-PAL-880', name: 'لفائف تغليف صناعي مقاوم للحرارة', quantity: 100, unit: 'Roll', unitPrice: 185, total: 18500 },
    ],
    quotes: [
      {
        id: 'q_loc_1',
        supplierId: 'sup_3',
        supplierName: 'الشركة الوطنية للتغليف واللوازم الصناعية / National Packaging Co.',
        unitPrice: 175,
        quantity: 100,
        discount: 500,
        shippingCost: 0,
        taxAmount: 2550,
        totalAmount: 19550,
        currency: 'SAR',
        leadTimeDays: 2,
        paymentTerms: 'آجل 30 يوم',
        deliveryTerms: 'توصيل مجاني للمصنع',
        originCountry: 'الرياض — السعودية',
        validUntil: fmt(7),
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.purchaseOrders['po_1'] = {
    id: 'po_1',
    factoryId,
    referenceNumber: 'PO-2026-0108',
    purchaseScope: 'international',
    supplierId: 'sup_1',
    supplierName: 'Hanwha Global Polymers Co.',
    requisitionId: 'pr_1',
    rfqId: 'rfq_1',
    issueDate: fmt(-12),
    expectedDeliveryDate: fmt(12),
    currency: 'USD',
    exchangeRate: 1,
    subtotal: 59000,
    discountTotal: 1000,
    taxTotal: 0,
    grandTotal: 58000,
    paidTotal: 17400,
    receivedPercent: 0,
    status: 'shipped',
    paymentTerms: '30% Advance / 70% Against B/L',
    deliveryTerms: 'CIF Jeddah Islamic Port',
    items: [
      { itemId: 'it_1', sku: 'RM-HDPE-500', name: 'HDPE-500 Industrial Resin (25kg Bags)', quantity: 50, unit: 'Ton', unitPrice: 1180, discount: 1000, tax: 0, total: 58000 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.purchaseOrders['po_2'] = {
    id: 'po_2',
    factoryId,
    referenceNumber: 'PO-LOC-2026-0024',
    purchaseScope: 'local',
    supplierId: 'sup_3',
    supplierName: 'الشركة الوطنية للتغليف واللوازم الصناعية / National Packaging Co.',
    requisitionId: 'pr_2',
    issueDate: fmt(-2),
    expectedDeliveryDate: fmt(1),
    currency: 'SAR',
    exchangeRate: 1,
    subtotal: 17500,
    discountTotal: 500,
    taxTotal: 2550,
    grandTotal: 19550,
    paidTotal: 0,
    receivedPercent: 0,
    status: 'confirmed',
    paymentTerms: 'تحويل بنكي محلي — آجل 30 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    localDeliveryMethod: 'توصيل مباشر للمصنع / Direct Factory Delivery',
    taxInvoiceNumber: 'VAT-2026-88341',
    items: [
      { itemId: 'it_3', sku: 'PK-PAL-880', name: 'لفائف تغليف صناعي مقاوم للحرارة', quantity: 100, unit: 'Roll', unitPrice: 175, discount: 500, tax: 2550, total: 19550 },
    ],
    notes: 'طلب محلي — استلام مباشر في مستودع المواد الخام الرئيسي دون شحن دولي أو جمارك.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.shipments['shp_1'] = {
    id: 'shp_1',
    factoryId,
    referenceNumber: 'SHP-2026-0092',
    shipmentType: 'sea',
    supplierId: 'sup_1',
    supplierName: 'Hanwha Global Polymers Co.',
    poId: 'po_1',
    poReference: 'PO-2026-0108',
    shippingCompany: 'Maersk Line',
    bookingNumber: 'BKG-KR-884120',
    billOfLading: 'MAEU260941882',
    vesselName: 'MV MAERSK SEVILLE',
    voyageNumber: '428W',
    originPort: 'Busan Port',
    originCountry: 'South Korea',
    originLat: 35.1028,
    originLng: 129.0403,
    destinationPort: 'Jeddah Islamic Port',
    destinationCountry: 'Saudi Arabia',
    destLat: 21.4858,
    destLng: 39.1725,
    lastLocationName: 'Port of Colombo (Verified Checkpoint)',
    lastLat: 6.9497,
    lastLng: 79.8428,
    trackingSource: 'Carrier Manifest Notice',
    departureDate: fmt(-9),
    eta: fmt(6),
    originalEta: fmt(4),
    incoterm: 'CIF',
    currency: 'USD',
    freightCost: 3400,
    insuranceCost: 480,
    status: 'in_transit',
    containers: [
      { id: 'cnt_1', containerNumber: 'MSKU9048217', containerType: '40FT_HC', sealNumber: 'SL-883410', grossWeightKg: 26200, netWeightKg: 25000, volumeCbm: 64, packageCount: 1000, status: 'in_transit' },
      { id: 'cnt_2', containerNumber: 'MSKU9048299', containerType: '40FT_HC', sealNumber: 'SL-883411', grossWeightKg: 26150, netWeightKg: 25000, volumeCbm: 64, packageCount: 1000, status: 'in_transit' },
    ],
    timeline: [
      { id: 'tl_1', title: 'تحميل الحاويتين وإغلاق الأختام في ميناء بوسان', location: 'Busan Port, South Korea', eventAt: fmt(-10), source: 'Packing Report', actorName: 'Import Manager' },
      { id: 'tl_2', title: 'إبحار السفينة MV MAERSK SEVILLE', location: 'Busan Port', eventAt: fmt(-9), source: 'Bill of Lading', actorName: 'Shipping Officer' },
      { id: 'tl_3', title: 'عبور محطة كولومبو — تعديل ETA بمقدار يومين', location: 'Colombo Port, Sri Lanka', eventAt: fmt(-2), source: 'Agent Notice', actorName: 'Import Manager' },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.customs['cus_1'] = {
    id: 'cus_1',
    factoryId,
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-2026-0092',
    declarationNumber: 'BAYAN-2026-77149',
    submissionDate: fmt(-1),
    brokerName: 'مكتب الأفق للتخليص الجمركي',
    clearanceAuthority: 'جمارك ميناء جدة الإسلامي',
    status: 'customs_clearance',
    customsDuty: 2900,
    vatTax: 8700,
    portFees: 950,
    handlingFees: 420,
    demurrageFees: 0,
    currency: 'USD',
    exchangeRate: 1,
    expectedReleaseDate: fmt(8),
    requiredDocs: [
      { id: 'cd_1', name: 'الفاتورة التجارية / Commercial Invoice', received: true, reference: 'INV-8821' },
      { id: 'cd_2', name: 'قائمة التعبئة / Packing List', received: true, reference: 'PKL-8821' },
      { id: 'cd_3', name: 'بوليصة الشحن / Bill of Lading', received: true, reference: 'MAEU260941882' },
      { id: 'cd_4', name: 'شهادة المنشأ / Certificate of Origin', received: true, reference: 'COO-KR-992' },
      { id: 'cd_5', name: 'إيصال سداد الرسوم الجمركية / Duty Payment Receipt', received: false },
    ],
    transportCompany: 'شركة المسار للنقل الثقيل',
    driverName: 'سالم الحربي',
    vehiclePlate: 'KSA-4829-TR',
    transportStatus: 'scheduled',
    transportCost: 850,
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.payments['pay_1'] = {
    id: 'pay_1',
    factoryId,
    referenceNumber: 'PAY-2026-0311',
    recordType: 'payment',
    paymentType: 'advance',
    supplierId: 'sup_1',
    supplierName: 'Hanwha Global Polymers Co.',
    poId: 'po_1',
    poReference: 'PO-2026-0108',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-2026-0092',
    amount: 17400,
    currency: 'USD',
    exchangeRate: 1,
    baseAmount: 17400,
    paymentDate: fmt(-11),
    dueDate: fmt(-11),
    paymentMethod: 'SWIFT Wire Transfer',
    transferRef: 'SWT-99401288',
    status: 'paid',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['exp_1'] = {
    id: 'exp_1',
    factoryId,
    referenceNumber: 'EXP-2026-0144',
    recordType: 'expense',
    category: 'freight',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-2026-0092',
    poId: 'po_1',
    poReference: 'PO-2026-0108',
    amount: 3400,
    currency: 'USD',
    exchangeRate: 1,
    baseAmount: 3400,
    paymentDate: fmt(-8),
    paymentMethod: 'Bank Transfer',
    status: 'paid',
    allocationMethod: 'value',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['exp_2'] = {
    id: 'exp_2',
    factoryId,
    referenceNumber: 'EXP-2026-0145',
    recordType: 'expense',
    category: 'customs',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-2026-0092',
    poId: 'po_1',
    poReference: 'PO-2026-0108',
    amount: 4270,
    currency: 'USD',
    exchangeRate: 1,
    baseAmount: 4270,
    dueDate: fmt(5),
    paymentMethod: 'SADAD Customs',
    status: 'due',
    allocationMethod: 'weight',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.receipts['grn_1'] = {
    id: 'grn_1',
    factoryId,
    referenceNumber: 'GRN-2026-0055',
    warehouseId: 'wh_1',
    warehouseName: 'WH-MAIN-01',
    poId: 'po_1',
    poReference: 'PO-2026-0108',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-2026-0092',
    receivedByName: 'م. خالد العتيبي',
    receivedAt: fmt(6),
    status: 'draft',
    matchStatus: 'pending_arrival',
    items: [
      { itemId: 'it_1', sku: 'RM-HDPE-500', name: 'HDPE-500 Industrial Resin', quantity: 50, unit: 'Ton', unitPrice: 1180, total: 58000, receivedQty: 0, damagedQty: 0, missingQty: 0 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.tasks['tsk_1'] = {
    id: 'tsk_1',
    factoryId,
    title: 'سداد إيصال الرسوم الجمركية للشحنة SHP-2026-0092 قبل الوصول',
    description: 'التحقق من مطابقة بند HS Code 3901.20.00 وسداد الرسوم لتجنب غرامات الأرضية.',
    priority: 'urgent',
    status: 'in_progress',
    startDate: fmt(-1),
    dueDate: fmt(3),
    reminderAt: `${fmt(2)}T09:00`,
    recurrence: 'once',
    assignedToName: 'م. خالد المنصور',
    department: 'الاستيراد والجمارك',
    relatedType: 'shipment',
    relatedLabel: 'SHP-2026-0092',
    comments: [
      { id: 'cm_1', authorName: 'أ. سارة الحربي', text: 'شهادة المنشأ الأصلية جاهزة لدى مكتب التخليص.', createdAt: fmt(-1) },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.tasks['tsk_2'] = {
    id: 'tsk_2',
    factoryId,
    title: 'تجهيز رصيف التفريغ في المستودع WH-MAIN-01 لاستلام حاويتين 40FT',
    priority: 'high',
    status: 'new',
    startDate: fmt(0),
    dueDate: fmt(6),
    assignedToName: 'م. خالد العتيبي',
    department: 'المستودعات',
    relatedLabel: 'GRN-2026-0055',
    comments: [],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.documents['doc_1'] = {
    id: 'doc_1',
    factoryId,
    fileName: 'Bill_of_Lading_MAEU260941882.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 248500,
    category: 'shipping',
    relatedType: 'shipment',
    relatedLabel: 'SHP-2026-0092',
    expirationDate: fmt(90),
    notes: 'بوليصة الشحن البحري الموثقة من Maersk Line',
    archived: false,
    uploadedByName: 'م. خالد المنصور',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.approvals['app_1'] = {
    id: 'app_1',
    factoryId,
    entityType: 'purchase_order',
    entityId: 'po_1',
    entityRef: 'PO-2026-0108',
    title: 'اعتماد الدفعة النهائية (70%) لأمر الشراء PO-2026-0108',
    amount: 40600,
    currency: 'USD',
    currentStep: 2,
    totalSteps: 3,
    status: 'pending',
    requestedByName: 'أ. سارة الحربي',
    steps: [
      { stepNumber: 1, roleTitle: 'مدير المشتريات', approverName: 'سارة الحربي', status: 'approved', decidedAt: fmt(-2) },
      { stepNumber: 2, roleTitle: 'المدير المالي', status: 'pending' },
      { stepNumber: 3, roleTitle: 'المدير العام', status: 'pending' },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  subs.notifications['ntf_1'] = {
    id: 'ntf_1',
    factoryId,
    type: 'shipment_eta',
    titleAr: 'تحديث موعد وصول الشحنة SHP-2026-0092',
    titleEn: 'ETA Updated for Shipment SHP-2026-0092',
    bodyAr: 'تحديث محطة كولومبو: الوصول المتوقع لميناء جدة خلال 6 أيام.',
    bodyEn: 'Colombo checkpoint verified: arriving Jeddah Islamic Port in 6 days.',
    targetRoute: '/shipments',
    read: false,
    channel: 'in_app',
    scheduledFor: fmt(0),
    createdBy: uid,
    createdAt: nowIso,
  };

  subs.auditLogs['aud_1'] = {
    id: 'aud_1',
    factoryId,
    action: 'demo_init',
    entityType: 'factory',
    entityId: factoryId,
    entityRef: 'DEMO-CYCLE',
    summaryAr: 'تجهيز بيئة الحساب التجريبي الكاملة لمصنع الرواد للصناعات المتقدمة',
    summaryEn: 'Initialized full demo factory workspace for Al-Ruwad Advanced Industries',
    actorName: 'MasnaFlow Demo Engine',
    actorEmail: 'demo@masnaflow.local',
    createdBy: uid,
    createdAt: nowIso,
  };

  const state: LocalDbState = {
    profiles: {
      [uid]: {
        uid,
        fullName: 'م. فيصل العتيبي / Eng. Faisal',
        email: 'demo@masnaflow.local',
        language: 'ar',
        theme: 'light',
        timezone: 'Asia/Riyadh',
        activeFactoryId: factoryId,
        onboardingCompleted: true,
        role: 'user',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    factories: {
      [factoryId]: factory,
    },
    subcollections: {
      [factoryId]: subs,
    },
  };
  saveLocalDb(uid, state);
}

// ==================== Local CRUD Mirror for erpService ====================

export function localEnsureUserProfile(session: AppSessionUser): UserProfile {
  const dbState = readLocalDb(session.uid);
  const existing = dbState.profiles[session.uid];
  if (existing) return existing;
  const now = new Date().toISOString();
  const profile: UserProfile = {
    uid: session.uid,
    fullName: session.displayName || session.email?.split('@')[0] || 'Factory Manager',
    email: session.email || 'user@masnaflow.local',
    language: (localStorage.getItem('masnaflow_lang') as 'ar' | 'en') || 'ar',
    theme: (localStorage.getItem('masnaflow_theme') as 'light' | 'dark' | 'system') || 'light',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh',
    activeFactoryId: '',
    onboardingCompleted: false,
    role: 'user',
    createdAt: now,
    updatedAt: now,
  };
  dbState.profiles[session.uid] = profile;
  saveLocalDb(session.uid, dbState);
  return profile;
}

export function localUpdateUserProfile(uid: string, patch: Partial<UserProfile>): void {
  const dbState = readLocalDb(uid);
  const cur = dbState.profiles[uid];
  if (!cur) return;
  dbState.profiles[uid] = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  saveLocalDb(uid, dbState);
}

export function localListUserFactories(uid: string): Factory[] {
  const dbState = readLocalDb(uid);
  return Object.values(dbState.factories).filter((f) => f.ownerId === uid);
}

export function localCreateFactory(
  session: AppSessionUser,
  factoryId: string,
  data: Omit<Factory, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>,
): Factory {
  const dbState = readLocalDb(session.uid);
  const now = new Date().toISOString();
  const factory: Factory = {
    id: factoryId,
    ownerId: session.uid,
    status: 'active',
    ...data,
    settings: data.settings || {
      prPrefix: 'PR-',
      rfqPrefix: 'RFQ-',
      poPrefix: 'PO-',
      shipmentPrefix: 'SHP-',
      grnPrefix: 'GRN-',
      defaultTaxRate: 15,
      approvalThreshold: 10000,
      exchangeRates: { USD: 1, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
      notificationsEnabled: true,
    },
    createdAt: now,
    updatedAt: now,
  };
  dbState.factories[factoryId] = factory;
  const subs = emptySubMap();
  subs.members[session.uid] = {
    id: session.uid,
    uid: session.uid,
    factoryId,
    fullName: session.displayName || 'Factory Owner',
    email: session.email || 'owner@masnaflow.local',
    department: 'Executive Management',
    role: 'factory_owner',
    permissions: ['all'],
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  dbState.subcollections[factoryId] = subs;
  if (dbState.profiles[session.uid]) {
    dbState.profiles[session.uid] = {
      ...dbState.profiles[session.uid],
      activeFactoryId: factoryId,
      onboardingCompleted: true,
      updatedAt: now,
    };
  }
  saveLocalDb(session.uid, dbState);
  return factory;
}

export function localUpdateFactory(
  uid: string,
  factoryId: string,
  patch: Partial<Factory>,
): void {
  const dbState = readLocalDb(uid);
  const cur = dbState.factories[factoryId];
  if (!cur) return;
  dbState.factories[factoryId] = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  saveLocalDb(uid, dbState);
}

export function localListFactoryDocs<T>(
  uid: string,
  factoryId: string,
  sub: FactorySubcollection,
): T[] {
  const dbState = readLocalDb(uid);
  const bucket = dbState.subcollections[factoryId]?.[sub] || {};
  return (Object.values(bucket) as T[]).sort((a, b) => {
    const aStr = String((a as { createdAt?: string }).createdAt || '');
    const bStr = String((b as { createdAt?: string }).createdAt || '');
    return bStr.localeCompare(aStr);
  });
}

export function localCreateFactoryDoc(
  session: AppSessionUser,
  factoryId: string,
  sub: FactorySubcollection,
  id: string,
  data: Record<string, unknown>,
): void {
  const dbState = readLocalDb(session.uid);
  if (!dbState.subcollections[factoryId]) {
    dbState.subcollections[factoryId] = emptySubMap();
  }
  const now = new Date().toISOString();
  dbState.subcollections[factoryId][sub][id] = {
    ...data,
    id,
    factoryId,
    ...(sub !== 'members' ? { createdBy: session.uid } : {}),
    createdAt: now,
    ...(sub !== 'auditLogs' && sub !== 'notifications' ? { updatedAt: now } : {}),
  };
  saveLocalDb(session.uid, dbState);
}

export function localUpdateFactoryDoc(
  uid: string,
  factoryId: string,
  sub: FactorySubcollection,
  id: string,
  patch: Record<string, unknown>,
): void {
  const dbState = readLocalDb(uid);
  const cur = dbState.subcollections[factoryId]?.[sub]?.[id];
  if (!cur) return;
  dbState.subcollections[factoryId][sub][id] = {
    ...cur,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  saveLocalDb(uid, dbState);
}

export function localRemoveFactoryDoc(
  uid: string,
  factoryId: string,
  sub: FactorySubcollection,
  id: string,
): void {
  const dbState = readLocalDb(uid);
  if (dbState.subcollections[factoryId]?.[sub]?.[id]) {
    delete dbState.subcollections[factoryId][sub][id];
    saveLocalDb(uid, dbState);
  }
}

export function localLoadWorkspace(uid: string, factoryId: string): FactoryWorkspaceData {
  const result = {} as Record<FactorySubcollection, unknown[]>;
  for (const sub of SUBCOLLECTIONS) {
    result[sub] = localListFactoryDocs(uid, factoryId, sub);
  }
  return result as unknown as FactoryWorkspaceData;
}
