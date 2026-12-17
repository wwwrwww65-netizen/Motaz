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
const DEMO_VERSION_KEY = 'masnaflow_demo_seed_version';
const DEMO_SEED_VERSION = 'v3_rango_foods_yer_ar';
const DEMO_UID = 'demo_masnaflow_user';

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
    if (parsed.uid === DEMO_UID) {
      ensureFreshDemoData();
      if (
        parsed.displayName !== 'م. عبدالكريم الهمداني (تجريبي)' ||
        parsed.email !== '1234 · purchases@rango-foods.ye'
      ) {
        const updated: AppSessionUser = {
          ...parsed,
          displayName: 'م. عبدالكريم الهمداني (تجريبي)',
          email: '1234 · purchases@rango-foods.ye',
        };
        setActiveLocalSession(updated);
        return updated;
      }
    }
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

function ensureFreshDemoData(forceReset = false): void {
  const currentVersion = safeGetItem(DEMO_VERSION_KEY);
  const dbState = readLocalDb(DEMO_UID);
  const needsSeed =
    forceReset ||
    currentVersion !== DEMO_SEED_VERSION ||
    Object.keys(dbState.factories).length === 0 ||
    Boolean(dbState.factories['fac_demo_ruwad']) ||
    Boolean(dbState.factories['fac_demo_yemen_snacks']);

  if (needsSeed) {
    safeRemoveItem(`${DB_PREFIX}${DEMO_UID}`);
    populateDemoFactoryState(DEMO_UID);
    safeSetItem(DEMO_VERSION_KEY, DEMO_SEED_VERSION);
  }
}

export function startDemoAccountSession(resetExisting = false): AppSessionUser {
  const session: AppSessionUser = {
    uid: DEMO_UID,
    displayName: 'م. عبدالكريم الهمداني (تجريبي)',
    email: '1234 · purchases@rango-foods.ye',
    authMode: 'demo',
  };
  setActiveLocalSession(session);
  ensureFreshDemoData(resetExisting);
  return session;
}

function populateDemoFactoryState(uid: string): void {
  const nowIso = new Date().toISOString();
  const fmt = (offsetDays: number) => {
    const d = new Date(Date.now() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };
  const factoryId = 'fac_demo_rango_foods';
  const factory: Factory = {
    id: factoryId,
    ownerId: uid,
    nameAr: 'رنجو للصناعات الغذائية',
    nameEn: 'رنجو للصناعات الغذائية',
    tradeName: 'رنجو الغذائية',
    entityType: 'مصنع صناعات غذائية',
    industryActivity: 'إنتاج رقائق الذرة والمقرمشات المنكهة وتعبئتها',
    country: 'الجمهورية اليمنية',
    city: 'صنعاء — المنطقة الصناعية',
    address: 'المنطقة الصناعية، شارع الستين الشمالي، بوابة المصانع رقم 7',
    phone: '+967 1 548 220',
    email: 'purchases@rango-foods.ye',
    commercialRegistration: 'CR-YE-448210',
    taxNumber: 'TAX-YE-9048215',
    industrialLicense: 'IND-YE-2024-319',
    contactPerson: 'م. عبدالكريم الهمداني',
    defaultCurrency: 'YER',
    timezone: 'Asia/Aden',
    status: 'active',
    settings: {
      prPrefix: 'PR-',
      rfqPrefix: 'RFQ-',
      poPrefix: 'PO-',
      shipmentPrefix: 'SHP-',
      grnPrefix: 'GRN-',
      defaultTaxRate: 5,
      approvalThreshold: 5000000,
      exchangeRates: { USD: 1, YER: 535, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
      notificationsEnabled: true,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const subs = emptySubMap();

  // فريق العمل
  subs.members[uid] = {
    id: uid,
    uid,
    factoryId,
    fullName: 'م. عبدالكريم الهمداني',
    email: 'purchases@rango-foods.ye',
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
    fullName: 'أ. نادية الشامي',
    email: 'nadia.proc@rango-foods.ye',
    department: 'إدارة المشتريات المحلية والدولية',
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
    fullName: 'م. طارق الأغبري',
    email: 'tariq.shipping@rango-foods.ye',
    department: 'الاستيراد والشحن البري والبحري',
    role: 'import_manager',
    permissions: ['import_manager'],
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.members['mem_demo_4'] = {
    id: 'mem_demo_4',
    uid: 'mem_demo_4',
    factoryId,
    fullName: 'أ. ياسر الصبري',
    email: 'yasser.wh@rango-foods.ye',
    department: 'المستودعات وفحص الخامات',
    role: 'warehouse_manager',
    permissions: ['warehouse_manager'],
    status: 'active',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // المستودعات
  subs.warehouses['wh_1'] = {
    id: 'wh_1',
    factoryId,
    code: 'WH-RAW-01',
    name: 'مستودع خامات الذرة والزيوت الرئيسي',
    location: 'المنطقة الصناعية — بوابة 1، صنعاء',
    managerName: 'أ. ياسر الصبري',
    capacity: '3,500 طن',
    status: 'active',
    notes: 'مستودع جاف وجيد التهوية مخصص لجريش الذرة الصفراء والزيوت النباتية.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.warehouses['wh_2'] = {
    id: 'wh_2',
    factoryId,
    code: 'WH-FLV-02',
    name: 'مستودع النكهات المبردة ورولات البلاستيك',
    location: 'المبنى الفني B — مستودع مبرد 18°م',
    managerName: 'م. مازن الحداد',
    capacity: '1,400 طبلية',
    status: 'active',
    notes: 'مخصص لحفظ نكهات رقائق الذرة ورولات التغليف البلاستيكية BOPP.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // كتالوج المواد الخام والتغليف (بالريال اليمني)
  subs.items['it_1'] = {
    id: 'it_1',
    factoryId,
    sku: 'RM-CRN-001',
    nameAr: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)',
    nameEn: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)',
    category: 'مواد خام غذائية',
    itemType: 'raw_material',
    unit: 'طن',
    unitWeight: 1000,
    hsCode: '1103.13.00',
    originCountry: 'الهند',
    minStock: 40,
    currentStock: 26,
    defaultWarehouse: 'WH-RAW-01',
    unitPriceEstimate: 345000,
    currency: 'YER',
    specs: 'جريش ذرة صفراء خالٍ من القشور، رطوبة أقل من 12%، أكياس 50 كجم مخصصة لخطوط النفش والرقائق',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_2'] = {
    id: 'it_2',
    factoryId,
    sku: 'RM-FLV-012',
    nameAr: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة',
    nameEn: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة',
    category: 'نكهات وتوابل غذائية',
    itemType: 'raw_material',
    unit: 'كجم',
    unitWeight: 1,
    hsCode: '2103.90.00',
    originCountry: 'المملكة العربية السعودية',
    minStock: 1200,
    currentStock: 850,
    defaultWarehouse: 'WH-FLV-02',
    unitPriceEstimate: 4800,
    currency: 'YER',
    specs: 'بودرة نكهة جبنة شيدر مركزة للرش، مطابقة للمواصفات القياسية الغذائية، عبوات 25 كجم محكمة',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_3'] = {
    id: 'it_3',
    factoryId,
    sku: 'RM-FLV-018',
    nameAr: 'نكهة الشطة والليمون الحار للرقائق',
    nameEn: 'نكهة الشطة والليمون الحار للرقائق',
    category: 'نكهات وتوابل غذائية',
    itemType: 'raw_material',
    unit: 'كجم',
    unitWeight: 1,
    hsCode: '2103.90.00',
    originCountry: 'المملكة العربية السعودية',
    minStock: 800,
    currentStock: 1050,
    defaultWarehouse: 'WH-FLV-02',
    unitPriceEstimate: 4500,
    currency: 'YER',
    specs: 'خلطة توابل شطة وليمون طبيعي، مقاومة للرطوبة والتكتل، عبوات 25 كجم',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_4'] = {
    id: 'it_4',
    factoryId,
    sku: 'PK-BOPP-300',
    nameAr: 'رولات تغليف بلاستيك BOPP ميتالايزد مطبوعة',
    nameEn: 'رولات تغليف بلاستيك BOPP ميتالايزد مطبوعة',
    category: 'مواد تغليف وبلاستيك',
    itemType: 'packaging',
    unit: 'كجم',
    unitWeight: 1,
    hsCode: '3920.20.00',
    originCountry: 'تركيا',
    minStock: 4000,
    currentStock: 2900,
    defaultWarehouse: 'WH-FLV-02',
    unitPriceEstimate: 2150,
    currency: 'YER',
    specs: 'فيلم بولي بروبيلين متعدد الطبقات سماكة 40 ميكرون، طباعة 8 ألوان عازلة للضوء والرطوبة',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.items['it_5'] = {
    id: 'it_5',
    factoryId,
    sku: 'PK-CTN-105',
    nameAr: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)',
    nameEn: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)',
    category: 'مواد تغليف وكرتون',
    itemType: 'packaging',
    unit: 'كرتون',
    unitWeight: 0.45,
    hsCode: '4819.10.00',
    originCountry: 'الجمهورية اليمنية',
    minStock: 15000,
    currentStock: 19500,
    defaultWarehouse: 'WH-RAW-01',
    unitPriceEstimate: 320,
    currency: 'YER',
    specs: 'كرتون مموج 3 طبقات مطبوع بشعار رنجو للصناعات الغذائية مع أكياس تجميع بلاستيك داخلية',
    status: 'active',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // الموردون (دولي بحري + إقليمي بري + محلي يمني)
  subs.suppliers['sup_1'] = {
    id: 'sup_1',
    factoryId,
    supplierCode: 'SUP-INT-01',
    companyName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    tradeName: 'النخيل الذهبي للحبوب',
    country: 'الهند',
    city: 'مومباي',
    phone: '+91-22-4092-8810',
    email: 'export@goldenpalm-grains.example',
    contactPerson: 'راجيش ميهتا',
    supplierScope: 'international',
    supplierType: 'مورد دولي بحري — خامات غذائية',
    paymentTerms: '30% مقدم / 70% مقابل بوليصة الشحن',
    deliveryTerms: 'CIF ميناء عدن',
    defaultCurrency: 'YER',
    leadTimeDays: 24,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.8,
    evaluations: [
      {
        id: 'ev_1',
        evaluatorName: 'إدارة المشتريات والجودة',
        date: fmt(-14),
        quality: 5,
        delivery: 4.6,
        communication: 4.8,
        pricing: 4.8,
        notes: 'جودة ممتازة لجريش الذرة الصفراء ونسبة رطوبة مطابقة للمواصفات مع شهادات صحية كاملة.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.suppliers['sup_2'] = {
    id: 'sup_2',
    factoryId,
    supplierCode: 'SUP-INT-02',
    companyName: 'شركة الأناضول لفيلم التغليف والبلاستيك الغذائي',
    tradeName: 'الأناضول للبلاستيك',
    country: 'تركيا',
    city: 'إسطنبول',
    phone: '+90-212-658-4410',
    email: 'sales@anadolu-pack.example',
    contactPerson: 'كريم أصلان',
    supplierScope: 'international',
    supplierType: 'مصنع دولي بحري — رولات بلاستيك BOPP',
    paymentTerms: '40% مقدم / 60% عند الشحن البحري',
    deliveryTerms: 'CIF ميناء الحديدة',
    defaultCurrency: 'YER',
    leadTimeDays: 20,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.7,
    evaluations: [
      {
        id: 'ev_2',
        evaluatorName: 'إدارة الإنتاج والتغليف',
        date: fmt(-18),
        quality: 4.9,
        delivery: 4.5,
        communication: 4.7,
        pricing: 4.7,
        notes: 'طباعة عالية الدقة وسماكة منتظمة على خطوط التعبئة الآلية.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.suppliers['sup_3'] = {
    id: 'sup_3',
    factoryId,
    supplierCode: 'SUP-REG-03',
    companyName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    tradeName: 'الخليج للنكهات',
    country: 'المملكة العربية السعودية',
    city: 'جدة',
    phone: '+966-12-637-9920',
    email: 'orders@gulf-flavors.example',
    contactPerson: 'أ. سالم الغامدي',
    supplierScope: 'international',
    supplierType: 'مورد إقليمي — شحن بري مبرد',
    paymentTerms: '50% مقدم / 50% عند الوصول لمنفذ الوديعة',
    deliveryTerms: 'شحن بري مبرد واصل منفذ الوديعة',
    defaultCurrency: 'YER',
    leadTimeDays: 7,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.9,
    evaluations: [
      {
        id: 'ev_3',
        evaluatorName: 'مختبر الجودة والخلطات',
        date: fmt(-10),
        quality: 5,
        delivery: 4.9,
        communication: 4.9,
        pricing: 4.8,
        notes: 'ثبات ممتاز في طعم الجبنة الشيدر والشطة والليمون مع شحن بري سريع ومبرد.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.suppliers['sup_4'] = {
    id: 'sup_4',
    factoryId,
    supplierCode: 'SUP-LOC-01',
    companyName: 'مصنع اليمن الحديث للكرتون ومستلزمات البلاستيك',
    tradeName: 'اليمن الحديث للتغليف',
    country: 'الجمهورية اليمنية',
    city: 'صنعاء',
    phone: '+967-1-442-890',
    email: 'sales@yemen-modernpack.ye',
    contactPerson: 'أ. نبيل المخلافي',
    supplierScope: 'local',
    supplierType: 'مورد محلي معتمد',
    taxNumber: 'TAX-YE-3301842',
    paymentTerms: 'تحويل بنكي محلي — آجل 15 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع بصنعاء',
    defaultCurrency: 'YER',
    leadTimeDays: 2,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.9,
    evaluations: [
      {
        id: 'ev_loc_1',
        evaluatorName: 'إدارة المشتريات المحلية',
        date: fmt(-6),
        quality: 5,
        delivery: 5,
        communication: 4.9,
        pricing: 4.8,
        notes: 'توصيل فوري خلال 48 ساعة وفواتير ضريبية مطابقة.',
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // طلبات الشراء (محلي + دولي)
  subs.requisitions['pr_1'] = {
    id: 'pr_1',
    factoryId,
    referenceNumber: 'PR-2026-0101',
    purchaseScope: 'international',
    department: 'إدارة الإنتاج وخطوط النفش',
    requesterName: 'م. صقر العولقي',
    purpose: 'تأمين 120 طن ذرة صفراء مجروشة لتشغيل خط إنتاج رقائق الذرة للربع القادم',
    neededDate: fmt(18),
    priority: 'urgent',
    warehouse: 'WH-RAW-01',
    status: 'approved',
    currency: 'YER',
    estimatedTotal: 41400000,
    items: [
      { itemId: 'it_1', sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 345000, total: 41400000 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.requisitions['pr_2'] = {
    id: 'pr_2',
    factoryId,
    referenceNumber: 'PR-2026-0102',
    purchaseScope: 'international',
    department: 'قسم التنكيه والجودة',
    requesterName: 'م. وليد الشرجبي',
    purpose: 'توريد بري مبرد لنكهة الجبنة الشيدر والشطة والليمون قبل نفاد المخزون',
    neededDate: fmt(8),
    priority: 'high',
    warehouse: 'WH-FLV-02',
    status: 'approved',
    currency: 'YER',
    estimatedTotal: 21150000,
    items: [
      { itemId: 'it_2', sku: 'RM-FLV-012', name: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة', quantity: 3000, unit: 'كجم', unitPrice: 4800, total: 14400000 },
      { itemId: 'it_3', sku: 'RM-FLV-018', name: 'نكهة الشطة والليمون الحار للرقائق', quantity: 1500, unit: 'كجم', unitPrice: 4500, total: 6750000 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.requisitions['pr_3'] = {
    id: 'pr_3',
    factoryId,
    referenceNumber: 'PR-2026-0103',
    purchaseScope: 'local',
    department: 'التعبئة والتغليف',
    requesterName: 'أ. ياسر الصبري',
    purpose: 'توريد محلي عاجل لكراتين التعبئة المطبوعة لتغطية طلبيات التوزيع الأسبوعية',
    neededDate: fmt(3),
    priority: 'high',
    warehouse: 'WH-RAW-01',
    status: 'approved',
    currency: 'YER',
    estimatedTotal: 8000000,
    items: [
      { itemId: 'it_5', sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 320, total: 8000000 },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // طلبات عروض الأسعار (RFQ)
  subs.rfqs['rfq_1'] = {
    id: 'rfq_1',
    factoryId,
    referenceNumber: 'RFQ-2026-0031',
    purchaseScope: 'international',
    requisitionId: 'pr_1',
    title: 'توريد بحري — 120 طن ذرة صفراء مجروشة (جريش ذرة للرقائق)',
    deadline: fmt(4),
    currency: 'YER',
    paymentTerms: '30% مقدم / 70% مقابل بوليصة الشحن',
    deliveryTerms: 'CIF ميناء عدن',
    status: 'awarded',
    items: [
      { itemId: 'it_1', sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 345000, total: 41400000 },
    ],
    quotes: [
      {
        id: 'q_1',
        supplierId: 'sup_1',
        supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
        unitPrice: 340000,
        quantity: 120,
        discount: 0,
        shippingCost: 2450000,
        taxAmount: 0,
        totalAmount: 43250000,
        currency: 'YER',
        leadTimeDays: 22,
        paymentTerms: '30% مقدم / 70% مقابل البوليصة',
        deliveryTerms: 'CIF ميناء عدن',
        originCountry: 'الهند',
        validUntil: fmt(14),
      },
      {
        id: 'q_2',
        supplierName: 'شركة البحر الأحمر لتجارة الحبوب والغلال',
        unitPrice: 352000,
        quantity: 120,
        discount: 400000,
        shippingCost: 2800000,
        taxAmount: 0,
        totalAmount: 44640000,
        currency: 'YER',
        leadTimeDays: 28,
        paymentTerms: 'اعتماد مستندي',
        deliveryTerms: 'CIF ميناء عدن',
        originCountry: 'البرازيل',
        validUntil: fmt(10),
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
    referenceNumber: 'RFQ-2026-0032',
    purchaseScope: 'local',
    requisitionId: 'pr_3',
    title: 'توريد محلي — 25,000 كرتون تعبئة وتغليف مطبوع',
    deadline: fmt(2),
    currency: 'YER',
    paymentTerms: 'تحويل بنكي محلي — آجل 15 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع بصنعاء',
    status: 'evaluating',
    items: [
      { itemId: 'it_5', sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 320, total: 8000000 },
    ],
    quotes: [
      {
        id: 'q_loc_1',
        supplierId: 'sup_4',
        supplierName: 'مصنع اليمن الحديث للكرتون ومستلزمات البلاستيك',
        unitPrice: 312,
        quantity: 25000,
        discount: 0,
        shippingCost: 0,
        taxAmount: 390000,
        totalAmount: 8190000,
        currency: 'YER',
        leadTimeDays: 2,
        paymentTerms: 'آجل 15 يوم',
        deliveryTerms: 'توصيل مجاني للمصنع',
        originCountry: 'صنعاء — اليمن',
        validUntil: fmt(7),
      },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // أوامر الشراء (بحري + بحري بلاستيك + بري نكهات + محلي كرتون)
  subs.purchaseOrders['po_1'] = {
    id: 'po_1',
    factoryId,
    referenceNumber: 'PO-2026-0201',
    purchaseScope: 'international',
    supplierId: 'sup_1',
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    requisitionId: 'pr_1',
    rfqId: 'rfq_1',
    issueDate: fmt(-12),
    expectedDeliveryDate: fmt(8),
    currency: 'YER',
    exchangeRate: 1,
    subtotal: 40800000,
    discountTotal: 0,
    taxTotal: 0,
    grandTotal: 40800000,
    paidTotal: 12240000,
    receivedPercent: 0,
    status: 'shipped',
    paymentTerms: '30% مقدم / 70% مقابل بوليصة الشحن',
    deliveryTerms: 'CIF ميناء عدن',
    items: [
      { itemId: 'it_1', sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 340000, discount: 0, tax: 0, total: 40800000 },
    ],
    notes: 'شحنة بحرية دولية عبر ميناء عدن — 2 حاوية 40 قدم عالية.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.purchaseOrders['po_2'] = {
    id: 'po_2',
    factoryId,
    referenceNumber: 'PO-2026-0202',
    purchaseScope: 'international',
    supplierId: 'sup_2',
    supplierName: 'شركة الأناضول لفيلم التغليف والبلاستيك الغذائي',
    issueDate: fmt(-16),
    expectedDeliveryDate: fmt(3),
    currency: 'YER',
    exchangeRate: 1,
    subtotal: 18275000,
    discountTotal: 0,
    taxTotal: 0,
    grandTotal: 18275000,
    paidTotal: 7310000,
    receivedPercent: 0,
    status: 'shipped',
    paymentTerms: '40% مقدم / 60% عند الشحن البحري',
    deliveryTerms: 'CIF ميناء الحديدة',
    items: [
      { itemId: 'it_4', sku: 'PK-BOPP-300', name: 'رولات تغليف بلاستيك BOPP ميتالايزد مطبوعة', quantity: 8500, unit: 'كجم', unitPrice: 2150, discount: 0, tax: 0, total: 18275000 },
    ],
    notes: 'شحنة بحرية دولية لرولات البلاستيك المطبوعة لنكهات الجبنة والشطة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.purchaseOrders['po_3'] = {
    id: 'po_3',
    factoryId,
    referenceNumber: 'PO-2026-0203',
    purchaseScope: 'international',
    supplierId: 'sup_3',
    supplierName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    requisitionId: 'pr_2',
    issueDate: fmt(-6),
    expectedDeliveryDate: fmt(2),
    currency: 'YER',
    exchangeRate: 1,
    subtotal: 20700000,
    discountTotal: 0,
    taxTotal: 0,
    grandTotal: 20700000,
    paidTotal: 10350000,
    receivedPercent: 0,
    status: 'shipped',
    paymentTerms: '50% مقدم / 50% عند الوصول لمنفذ الوديعة',
    deliveryTerms: 'شحن بري مبرد واصل منفذ الوديعة',
    items: [
      { itemId: 'it_2', sku: 'RM-FLV-012', name: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة', quantity: 3000, unit: 'كجم', unitPrice: 4700, discount: 0, tax: 0, total: 14100000 },
      { itemId: 'it_3', sku: 'RM-FLV-018', name: 'نكهة الشطة والليمون الحار للرقائق', quantity: 1500, unit: 'كجم', unitPrice: 4400, discount: 0, tax: 0, total: 6600000 },
    ],
    notes: 'شحن بري عبر منفذ الوديعة بشاحنة مبردة 18 درجة مئوية.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.purchaseOrders['po_4'] = {
    id: 'po_4',
    factoryId,
    referenceNumber: 'PO-LOC-2026-0045',
    purchaseScope: 'local',
    supplierId: 'sup_4',
    supplierName: 'مصنع اليمن الحديث للكرتون ومستلزمات البلاستيك',
    requisitionId: 'pr_3',
    issueDate: fmt(-3),
    expectedDeliveryDate: fmt(0),
    currency: 'YER',
    exchangeRate: 1,
    subtotal: 7800000,
    discountTotal: 0,
    taxTotal: 390000,
    grandTotal: 8190000,
    paidTotal: 8190000,
    receivedPercent: 100,
    status: 'fully_received',
    paymentTerms: 'تحويل بنكي محلي — آجل 15 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع بصنعاء',
    localDeliveryMethod: 'توصيل مباشر لمستودع المصنع',
    taxInvoiceNumber: 'INV-YE-2026-4412',
    items: [
      { itemId: 'it_5', sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 312, discount: 0, tax: 390000, total: 8190000 },
    ],
    notes: 'شراء محلي — تم الاستلام المباشر في مستودع المصنع بصنعاء دون شحن دولي أو جمارك.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // الشحنات: دولية بحرية (ذرة + بلاستيك) + دولية برية مبردة (نكهات)
  subs.shipments['shp_1'] = {
    id: 'shp_1',
    factoryId,
    referenceNumber: 'SHP-SEA-2026-011',
    shipmentType: 'sea',
    supplierId: 'sup_1',
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    poId: 'po_1',
    poReference: 'PO-2026-0201',
    shippingCompany: 'الخط الملاحي العالمي MSC',
    bookingNumber: 'BKG-IN-774102',
    billOfLading: 'MSCU-YE-774821',
    vesselName: 'السفينة إم إس سي أرابيا',
    voyageNumber: '412W',
    originPort: 'ميناء مومباي',
    originCountry: 'الهند',
    originLat: 18.948,
    originLng: 72.835,
    destinationPort: 'ميناء عدن',
    destinationCountry: 'الجمهورية اليمنية',
    destLat: 12.7855,
    destLng: 45.0187,
    lastLocationName: 'بحر العرب — قبالة صلالة (تحديث موثق)',
    lastLat: 16.94,
    lastLng: 54.09,
    trackingSource: 'إشعار الوكيل الملاحي',
    departureDate: fmt(-8),
    eta: fmt(5),
    originalEta: fmt(4),
    incoterm: 'CIF',
    currency: 'YER',
    freightCost: 2450000,
    insuranceCost: 320000,
    status: 'in_transit',
    containers: [
      { id: 'cnt_1', containerNumber: 'MSCU8412901', containerType: '40FT_HC', sealNumber: 'SL-40192', grossWeightKg: 26400, netWeightKg: 25000, volumeCbm: 64, packageCount: 500, status: 'in_transit' },
      { id: 'cnt_2', containerNumber: 'MSCU8412944', containerType: '40FT_HC', sealNumber: 'SL-40193', grossWeightKg: 26350, netWeightKg: 25000, volumeCbm: 64, packageCount: 500, status: 'in_transit' },
    ],
    timeline: [
      { id: 'tl_1', title: 'تحميل أكياس جريش الذرة الصفراء وإغلاق الأختام الصحية', location: 'ميناء مومباي، الهند', eventAt: fmt(-9), source: 'تقرير التعبئة', actorName: 'م. طارق الأغبري' },
      { id: 'tl_2', title: 'إبحار السفينة إم إس سي أرابيا باتجاه ميناء عدن', location: 'ميناء مومباي', eventAt: fmt(-8), source: 'بوليصة الشحن البحري', actorName: 'م. طارق الأغبري' },
      { id: 'tl_3', title: 'عبور بحر العرب قبالة صلالة — وصول متوقع خلال 5 أيام', location: 'بحر العرب', eventAt: fmt(-1), source: 'إشعار الوكيل الملاحي', actorName: 'م. طارق الأغبري' },
    ],
    notes: 'شحنة بحرية دولية لمادة الذرة الصفراء المجروشة (جريش الرقائق) مع أكياس مبطنة ضد الرطوبة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.shipments['shp_2'] = {
    id: 'shp_2',
    factoryId,
    referenceNumber: 'SHP-SEA-2026-012',
    shipmentType: 'sea',
    supplierId: 'sup_2',
    supplierName: 'شركة الأناضول لفيلم التغليف والبلاستيك الغذائي',
    poId: 'po_2',
    poReference: 'PO-2026-0202',
    shippingCompany: 'شركة هاباج لويد للملاحة',
    bookingNumber: 'BKG-TR-551908',
    billOfLading: 'HLCU-TR-559012',
    vesselName: 'السفينة هاباج إسطنبول',
    voyageNumber: '209S',
    originPort: 'ميناء إسطنبول',
    originCountry: 'تركيا',
    originLat: 41.0082,
    originLng: 28.9784,
    destinationPort: 'ميناء الحديدة',
    destinationCountry: 'الجمهورية اليمنية',
    destLat: 14.7979,
    destLng: 42.9545,
    lastLocationName: 'ميناء الحديدة — رصيف الحاويات بانتظار التفريغ',
    lastLat: 14.7979,
    lastLng: 42.9545,
    trackingSource: 'بيان وصول الميناء',
    departureDate: fmt(-14),
    eta: fmt(0),
    originalEta: fmt(0),
    incoterm: 'CIF',
    currency: 'YER',
    freightCost: 1680000,
    insuranceCost: 215000,
    status: 'arrived_port',
    containers: [
      { id: 'cnt_3', containerNumber: 'HLXU4092118', containerType: '20FT', sealNumber: 'SL-77219', grossWeightKg: 9100, netWeightKg: 8500, volumeCbm: 31, packageCount: 42, status: 'arrived_port' },
    ],
    timeline: [
      { id: 'tl_4', title: 'شحن 42 طبلية رولات بلاستيك BOPP مطبوعة من إسطنبول', location: 'ميناء إسطنبول، تركيا', eventAt: fmt(-14), source: 'بوليصة الشحن', actorName: 'م. طارق الأغبري' },
      { id: 'tl_5', title: 'عبور قناة السويس ودخول البحر الأحمر', location: 'قناة السويس', eventAt: fmt(-6), source: 'إشعار الخط الملاحي', actorName: 'م. طارق الأغبري' },
      { id: 'tl_6', title: 'وصول السفينة إلى رصيف ميناء الحديدة وتجهيز إذن التسليم', location: 'ميناء الحديدة، اليمن', eventAt: fmt(0), source: 'الوكيل الملاحي', actorName: 'م. طارق الأغبري' },
    ],
    notes: 'رولات تغليف بلاستيك BOPP ميتالايزد لأكياس رقائق الذرة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.shipments['shp_3'] = {
    id: 'shp_3',
    factoryId,
    referenceNumber: 'SHP-LND-2026-019',
    shipmentType: 'land',
    supplierId: 'sup_3',
    supplierName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    poId: 'po_3',
    poReference: 'PO-2026-0203',
    shippingCompany: 'شركة القوافل المبردة للنقل البري الدولي',
    bookingNumber: 'TRK-WDH-3091',
    billOfLading: 'CMR-LND-2026-309',
    vesselName: 'شاحنة براد مبردة — لوحة 4821 أ ي م',
    voyageNumber: 'رحلة برية 19',
    originPort: 'جدة — المدينة الصناعية',
    originCountry: 'المملكة العربية السعودية',
    originLat: 21.4858,
    originLng: 39.1925,
    destinationPort: 'منفذ الوديعة البري ← صنعاء',
    destinationCountry: 'الجمهورية اليمنية',
    destLat: 15.3694,
    destLng: 44.191,
    lastLocationName: 'منفذ الوديعة البري — ساحة التخليص والفحص الغذائي',
    lastLat: 16.95,
    lastLng: 47.09,
    trackingSource: 'اتصال السائق ومندوب المنفذ',
    departureDate: fmt(-4),
    eta: fmt(2),
    originalEta: fmt(2),
    incoterm: 'DAP',
    currency: 'YER',
    freightCost: 980000,
    insuranceCost: 145000,
    status: 'customs_clearance',
    containers: [
      { id: 'cnt_4', containerNumber: 'REEFER-TRK-01', containerType: '40FT_REEFER', sealNumber: 'SL-BR-882', grossWeightKg: 4850, netWeightKg: 4500, volumeCbm: 24, packageCount: 180, status: 'customs_clearance' },
    ],
    timeline: [
      { id: 'tl_7', title: 'تحميل 180 عبوة نكهات جبنة شيدر وشطة وليمون في براد 18°م', location: 'جدة، السعودية', eventAt: fmt(-4), source: 'بيان الشحن البري CMR', actorName: 'م. طارق الأغبري' },
      { id: 'tl_8', title: 'وصول الشاحنة إلى منفذ الوديعة البري وبدء إجراءات الجمارك والمواصفات', location: 'منفذ الوديعة البري', eventAt: fmt(-1), source: 'مندوب التخليص البري', actorName: 'م. طارق الأغبري' },
    ],
    notes: 'شحنة برية دولية مبردة لنكهات رقائق الذرة عبر منفذ الوديعة البري.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // التخليص الجمركي (بحري ميناء عدن + بري منفذ الوديعة)
  subs.customs['cus_1'] = {
    id: 'cus_1',
    factoryId,
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-SEA-2026-011',
    declarationNumber: 'BYN-ADN-2026-412',
    submissionDate: fmt(-1),
    brokerName: 'مكتب الشاطئ للتخليص الجمركي والبحري',
    clearanceAuthority: 'جمرك المنطقة الحرة — ميناء عدن',
    status: 'customs_clearance',
    customsDuty: 2040000,
    vatTax: 2040000,
    portFees: 480000,
    handlingFees: 290000,
    demurrageFees: 0,
    currency: 'YER',
    exchangeRate: 1,
    expectedReleaseDate: fmt(7),
    requiredDocs: [
      { id: 'cd_1', name: 'الفاتورة التجارية المصدقة', received: true, reference: 'INV-IN-8841' },
      { id: 'cd_2', name: 'قائمة التعبئة والأوزان', received: true, reference: 'PKL-IN-8841' },
      { id: 'cd_3', name: 'بوليصة الشحن البحري الأصلية', received: true, reference: 'MSCU-YE-774821' },
      { id: 'cd_4', name: 'شهادة المنشأ والشهادة الصحية الزراعية', received: true, reference: 'PHYTO-IN-991' },
      { id: 'cd_5', name: 'إيصال سداد الرسوم الجمركية والمواصفات', received: false },
    ],
    transportCompany: 'شركة الروابي للنقل الثقيل (عدن — صنعاء)',
    driverName: 'حسين الشبواني',
    vehiclePlate: 'نقل-3918-عدن',
    transportStatus: 'scheduled',
    transportCost: 1150000,
    notes: 'تجهيز ملف التخليص المسبق لتسريع خروج حاويات جريش الذرة فور رسو السفينة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.customs['cus_2'] = {
    id: 'cus_2',
    factoryId,
    shipmentId: 'shp_3',
    shipmentRef: 'SHP-LND-2026-019',
    declarationNumber: 'BYN-WDH-2026-889',
    submissionDate: fmt(-1),
    brokerName: 'مكتب الشرق للتخليص الجمركي البري',
    clearanceAuthority: 'جمرك منفذ الوديعة البري وهيئة المواصفات',
    status: 'customs_clearance',
    customsDuty: 1035000,
    vatTax: 1035000,
    portFees: 120000,
    handlingFees: 120000,
    demurrageFees: 0,
    currency: 'YER',
    exchangeRate: 1,
    expectedReleaseDate: fmt(1),
    requiredDocs: [
      { id: 'cd_6', name: 'بيان الشحن البري (CMR)', received: true, reference: 'CMR-LND-2026-309' },
      { id: 'cd_7', name: 'الشهادة الصحية وتحليل صلاحية النكهات الغذائية', received: true, reference: 'HALAL-SA-229' },
      { id: 'cd_8', name: 'إذن الإفراج من هيئة المواصفات والمقاييس', received: false },
    ],
    transportCompany: 'شركة القوافل المبردة للنقل البري الدولي',
    driverName: 'عبدالله المأربي',
    vehiclePlate: '4821 أ ي م',
    transportStatus: 'in_transit',
    transportCost: 980000,
    notes: 'الشاحنة المبردة قيد الفحص السريع للنكهات في منفذ الوديعة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // المدفوعات والمصاريف (بالريال اليمني)
  subs.payments['pay_1'] = {
    id: 'pay_1',
    factoryId,
    referenceNumber: 'PAY-2026-0401',
    recordType: 'payment',
    paymentType: 'advance',
    supplierId: 'sup_1',
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    poId: 'po_1',
    poReference: 'PO-2026-0201',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-SEA-2026-011',
    amount: 12240000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 12240000,
    paymentDate: fmt(-11),
    dueDate: fmt(-11),
    paymentMethod: 'حوالة بنكية دولية',
    transferRef: 'TRF-YE-901244',
    status: 'paid',
    notes: 'دفعة مقدمة 30% لتوريد 120 طن ذرة صفراء مجروشة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['pay_2'] = {
    id: 'pay_2',
    factoryId,
    referenceNumber: 'PAY-2026-0402',
    recordType: 'payment',
    paymentType: 'advance',
    supplierId: 'sup_3',
    supplierName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    poId: 'po_3',
    poReference: 'PO-2026-0203',
    shipmentId: 'shp_3',
    shipmentRef: 'SHP-LND-2026-019',
    amount: 10350000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 10350000,
    paymentDate: fmt(-5),
    dueDate: fmt(-5),
    paymentMethod: 'حوالة عبر شبكة الصرافة المعتمدة',
    transferRef: 'TRF-YE-904512',
    status: 'paid',
    notes: 'دفعة مقدمة 50% لطلبية نكهات الجبنة الشيدر والشطة والليمون (شحن بري).',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['pay_3'] = {
    id: 'pay_3',
    factoryId,
    referenceNumber: 'PAY-2026-0403',
    recordType: 'payment',
    paymentType: 'final',
    supplierId: 'sup_4',
    supplierName: 'مصنع اليمن الحديث للكرتون ومستلزمات البلاستيك',
    poId: 'po_4',
    poReference: 'PO-LOC-2026-0045',
    amount: 8190000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 8190000,
    paymentDate: fmt(-1),
    dueDate: fmt(-1),
    paymentMethod: 'تحويل محلي — بنك التضامن',
    transferRef: 'LOC-TRF-8821',
    status: 'paid',
    notes: 'سداد فاتورة كراتين التعبئة المطبوعة المحلية شاملة الضريبة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['exp_1'] = {
    id: 'exp_1',
    factoryId,
    referenceNumber: 'EXP-2026-0210',
    recordType: 'expense',
    category: 'freight',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-SEA-2026-011',
    poId: 'po_1',
    poReference: 'PO-2026-0201',
    amount: 2450000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 2450000,
    paymentDate: fmt(-7),
    paymentMethod: 'تحويل للوكيل الملاحي',
    status: 'paid',
    allocationMethod: 'weight',
    notes: 'أجور الشحن البحري لحاويتين ذرة صفراء من مومباي إلى ميناء عدن.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['exp_2'] = {
    id: 'exp_2',
    factoryId,
    referenceNumber: 'EXP-2026-0211',
    recordType: 'expense',
    category: 'inland_transport',
    shipmentId: 'shp_3',
    shipmentRef: 'SHP-LND-2026-019',
    poId: 'po_3',
    poReference: 'PO-2026-0203',
    amount: 980000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 980000,
    paymentDate: fmt(-3),
    paymentMethod: 'سداد لشركة النقل البري',
    status: 'paid',
    allocationMethod: 'value',
    notes: 'أجور النقل البري المبرد لشحنة نكهات الرقائق عبر منفذ الوديعة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.payments['exp_3'] = {
    id: 'exp_3',
    factoryId,
    referenceNumber: 'EXP-2026-0212',
    recordType: 'expense',
    category: 'customs',
    shipmentId: 'shp_1',
    shipmentRef: 'SHP-SEA-2026-011',
    poId: 'po_1',
    poReference: 'PO-2026-0201',
    amount: 2810000,
    currency: 'YER',
    exchangeRate: 1,
    baseAmount: 2810000,
    dueDate: fmt(5),
    paymentMethod: 'سداد جمركي — ميناء عدن',
    status: 'due',
    allocationMethod: 'weight',
    notes: 'رسوم جمركية وميناء ومناولة مقدرة لحاويات جريش الذرة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // سندات الاستلام (GRN)
  subs.receipts['grn_1'] = {
    id: 'grn_1',
    factoryId,
    referenceNumber: 'GRN-2026-0081',
    warehouseId: 'wh_1',
    warehouseName: 'مستودع خامات الذرة والزيوت الرئيسي',
    poId: 'po_4',
    poReference: 'PO-LOC-2026-0045',
    shipmentId: '',
    shipmentRef: '',
    receivedByName: 'أ. ياسر الصبري',
    receivedAt: fmt(-1),
    status: 'completed',
    matchStatus: 'matched',
    items: [
      { itemId: 'it_5', sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 312, total: 7800000, receivedQty: 25000, damagedQty: 0, missingQty: 0 },
    ],
    notes: 'استلام محلي مباشر كامل ومطابق من مصنع اليمن الحديث للكرتون.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.receipts['grn_2'] = {
    id: 'grn_2',
    factoryId,
    referenceNumber: 'GRN-2026-0082',
    warehouseId: 'wh_2',
    warehouseName: 'مستودع النكهات المبردة ورولات البلاستيك',
    poId: 'po_3',
    poReference: 'PO-2026-0203',
    shipmentId: 'shp_3',
    shipmentRef: 'SHP-LND-2026-019',
    receivedByName: 'م. مازن الحداد',
    receivedAt: fmt(2),
    status: 'draft',
    matchStatus: 'pending_arrival',
    items: [
      { itemId: 'it_2', sku: 'RM-FLV-012', name: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة', quantity: 3000, unit: 'كجم', unitPrice: 4700, total: 14100000, receivedQty: 0, damagedQty: 0, missingQty: 0 },
      { itemId: 'it_3', sku: 'RM-FLV-018', name: 'نكهة الشطة والليمون الحار للرقائق', quantity: 1500, unit: 'كجم', unitPrice: 4400, total: 6600000, receivedQty: 0, damagedQty: 0, missingQty: 0 },
    ],
    notes: 'سند استلام مجهز مسبقاً بانتظار وصول البراد من منفذ الوديعة.',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // المهام والتذكيرات
  subs.tasks['tsk_1'] = {
    id: 'tsk_1',
    factoryId,
    title: 'استكمال فحص المواصفات والإفراج البري لشحنة النكهات SHP-LND-2026-019',
    description: 'متابعة مكتب الشرق في منفذ الوديعة لاستلام شهادة الإفراج الغذائي وتوجيه الشاحنة المبردة مباشرة إلى مستودع صنعاء.',
    priority: 'urgent',
    status: 'in_progress',
    startDate: fmt(-1),
    dueDate: fmt(1),
    reminderAt: `${fmt(1)}T09:00`,
    recurrence: 'once',
    assignedToName: 'م. طارق الأغبري',
    department: 'الاستيراد والشحن البري والبحري',
    relatedType: 'shipment',
    relatedLabel: 'SHP-LND-2026-019',
    comments: [
      { id: 'cm_1', authorName: 'أ. نادية الشامي', text: 'تم إرسال الشهادة الصحية الأصلية وشهادة الحلال لمندوب المنفذ.', createdAt: fmt(-1) },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.tasks['tsk_2'] = {
    id: 'tsk_2',
    factoryId,
    title: 'تجهيز مستودع الخامات لاستقبال حاويتين ذرة صفراء مجروشة من ميناء عدن',
    description: 'التأكد من جاهزية الطبليات الجافة وفحص نسبة الرطوبة فور وصول الشحنة SHP-SEA-2026-011.',
    priority: 'high',
    status: 'new',
    startDate: fmt(0),
    dueDate: fmt(5),
    assignedToName: 'أ. ياسر الصبري',
    department: 'المستودعات وفحص الخامات',
    relatedLabel: 'SHP-SEA-2026-011',
    comments: [],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.tasks['tsk_3'] = {
    id: 'tsk_3',
    factoryId,
    title: 'سحب حاوية رولات البلاستيك BOPP من رصيف ميناء الحديدة',
    description: 'استلام إذن التسليم من وكيل هاباج لويد وتحميل الطبلية على شاحنة مغطاة لتجنب حرارة الشمس.',
    priority: 'urgent',
    status: 'in_progress',
    startDate: fmt(0),
    dueDate: fmt(2),
    assignedToName: 'م. طارق الأغبري',
    department: 'الاستيراد والشحن البري والبحري',
    relatedLabel: 'SHP-SEA-2026-012',
    comments: [],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // المستندات
  subs.documents['doc_1'] = {
    id: 'doc_1',
    factoryId,
    fileName: 'بوليصة_الشحن_البحري_ذرة_صفراء_MSCU774821.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 284000,
    category: 'shipping',
    relatedType: 'shipment',
    relatedLabel: 'SHP-SEA-2026-011',
    expirationDate: fmt(90),
    notes: 'بوليصة الشحن البحري لحاويتين جريش ذرة صفراء — ميناء عدن',
    archived: false,
    uploadedByName: 'م. طارق الأغبري',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  subs.documents['doc_2'] = {
    id: 'doc_2',
    factoryId,
    fileName: 'شهادة_صحية_وبيان_شحن_بري_نكهات_الرقائق_CMR309.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 196500,
    category: 'customs',
    relatedType: 'shipment',
    relatedLabel: 'SHP-LND-2026-019',
    expirationDate: fmt(180),
    notes: 'الشهادة الصحية وبيان الشحن البري المبرد لنكهة الجبنة الشيدر والشطة والليمون',
    archived: false,
    uploadedByName: 'أ. نادية الشامي',
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // الاعتمادات
  subs.approvals['app_1'] = {
    id: 'app_1',
    factoryId,
    entityType: 'purchase_order',
    entityId: 'po_1',
    entityRef: 'PO-2026-0201',
    title: 'اعتماد الدفعة النهائية (70%) لشحنة الذرة الصفراء المجروشة PO-2026-0201',
    amount: 28560000,
    currency: 'YER',
    currentStep: 2,
    totalSteps: 3,
    status: 'pending',
    requestedByName: 'أ. نادية الشامي',
    steps: [
      { stepNumber: 1, roleTitle: 'مديرة المشتريات', approverName: 'أ. نادية الشامي', status: 'approved', decidedAt: fmt(-2) },
      { stepNumber: 2, roleTitle: 'المدير المالي', status: 'pending' },
      { stepNumber: 3, roleTitle: 'المدير العام', status: 'pending' },
    ],
    createdBy: uid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  // الإشعارات
  subs.notifications['ntf_1'] = {
    id: 'ntf_1',
    factoryId,
    type: 'shipment_eta',
    titleAr: 'وصول شحنة رولات البلاستيك BOPP إلى ميناء الحديدة',
    titleEn: 'وصول شحنة رولات البلاستيك BOPP إلى ميناء الحديدة',
    bodyAr: 'الشحنة البحرية SHP-SEA-2026-012 وصلت رصيف ميناء الحديدة وجاهزة لإجراءات التسليم.',
    bodyEn: 'الشحنة البحرية SHP-SEA-2026-012 وصلت رصيف ميناء الحديدة وجاهزة لإجراءات التسليم.',
    targetRoute: '/shipments',
    read: false,
    channel: 'in_app',
    scheduledFor: fmt(0),
    createdBy: uid,
    createdAt: nowIso,
  };
  subs.notifications['ntf_2'] = {
    id: 'ntf_2',
    factoryId,
    type: 'customs_alert',
    titleAr: 'شحنة النكهات البرية قيد الفحص في منفذ الوديعة',
    titleEn: 'شحنة النكهات البرية قيد الفحص في منفذ الوديعة',
    bodyAr: 'الشاحنة المبردة SHP-LND-2026-019 (نكهة الجبنة الشيدر والشطة والليمون) في ساحة التخليص البري.',
    bodyEn: 'الشاحنة المبردة SHP-LND-2026-019 (نكهة الجبنة الشيدر والشطة والليمون) في ساحة التخليص البري.',
    targetRoute: '/customs',
    read: false,
    channel: 'in_app',
    scheduledFor: fmt(0),
    createdBy: uid,
    createdAt: nowIso,
  };

  // سجل النشاطات
  subs.auditLogs['aud_1'] = {
    id: 'aud_1',
    factoryId,
    action: 'demo_init',
    entityType: 'factory',
    entityId: factoryId,
    entityRef: 'RANGO-FOODS',
    summaryAr: 'تجهيز بيانات مصنع رنجو للصناعات الغذائية بالريال اليمني (شحنات برية وبحرية ومشتريات محلية)',
    summaryEn: 'تجهيز بيانات مصنع رنجو للصناعات الغذائية بالريال اليمني',
    actorName: 'م. عبدالكريم الهمداني',
    actorEmail: 'purchases@rango-foods.ye',
    createdBy: uid,
    createdAt: nowIso,
  };

  const state: LocalDbState = {
    profiles: {
      [uid]: {
        uid,
        fullName: 'م. عبدالكريم الهمداني',
        email: 'purchases@rango-foods.ye',
        language: 'ar',
        theme: 'light',
        timezone: 'Asia/Aden',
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
      exchangeRates: { USD: 1, YER: 535, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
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
