import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Factory,
  FactoryMember,
  UserProfile,
  CatalogItem,
  Supplier,
  PurchaseRequisition,
  RfqRecord,
  PurchaseOrder,
  ShipmentRecord,
  CustomsRecord,
  PaymentExpenseRecord,
  WarehouseRecord,
  GoodsReceiptRecord,
  TaskRecord,
  DocumentRecord,
  NotificationRecord,
  ApprovalRecord,
  AuditLogRecord,
} from '../types/erp';

import {
  getActiveLocalSession,
  localCreateFactory,
  localCreateFactoryDoc,
  localEnsureUserProfile,
  localListFactoryDocs,
  localListUserFactories,
  localLoadWorkspace,
  localRemoveFactoryDoc,
  localUpdateFactory,
  localUpdateFactoryDoc,
  localUpdateUserProfile,
} from './localAuthAndStore';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function cleanPayload<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function formatMoney(amount: number | undefined, currency = 'YER'): string {
  const safe = Number.isFinite(amount) ? (amount as number) : 0;
  if (currency === 'YER') {
    const isAr =
      typeof document !== 'undefined' ? document.documentElement.lang === 'ar' : true;
    const formatted = new Intl.NumberFormat('en-US', {
      maximumFractionDigits: 0,
    }).format(Math.round(safe));
    return isAr ? `${formatted} ر.ي` : `${formatted} YER`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.length === 3 ? currency : 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe);
  } catch {
    return `${safe.toFixed(2)} ${currency}`;
  }
}

export function exportToCsv(filename: string, rows: Record<string, unknown>[]): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const csvLines = [
    headers.join(','),
    ...rows.map((row) =>
      headers
        .map((h) => {
          const val = row[h];
          const str = val === null || val === undefined ? '' : String(val);
          return `"${str.replace(/"/g, '""')}"`;
        })
        .join(','),
    ),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ==================== User Profile ====================

export async function ensureUserProfile(): Promise<UserProfile | null> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    return localEnsureUserProfile(localSess);
  }
  const user = auth.currentUser;
  if (!user) return null;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile = {
      uid: user.uid,
      fullName: (user.displayName || user.email?.split('@')[0] || 'Factory Manager').slice(0, 120),
      email: (user.email || 'user@masnaflow.local').slice(0, 160),
      avatarUrl: (user.photoURL || '').slice(0, 500),
      language: 'ar' as const,
      theme: 'light' as const,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Riyadh',
      activeFactoryId: '',
      onboardingCompleted: false,
      role: 'user' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return { ...profile, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Partial<Pick<UserProfile, 'fullName' | 'language' | 'theme' | 'timezone' | 'activeFactoryId' | 'onboardingCompleted'>>,
): Promise<void> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    localUpdateUserProfile(uid, patch);
    return;
  }
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    await updateDoc(ref, cleanPayload({ ...patch, updatedAt: serverTimestamp() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==================== Factories (Multi-Tenant) ====================

export async function listUserFactories(uid: string): Promise<Factory[]> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    return localListUserFactories(uid);
  }
  const path = 'factories';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Factory, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFactory(
  data: Omit<Factory, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<Factory> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    const factoryId = makeId('fac');
    const created = localCreateFactory(localSess, factoryId, data);
    await recordAuditLog(factoryId, {
      action: 'create',
      entityType: 'factory',
      entityId: factoryId,
      entityRef: factoryId,
      summaryAr: `تأسيس مصنع جديد: ${data.nameAr}`,
      summaryEn: `Created new factory: ${data.nameEn}`,
    });
    return created;
  }

  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated');
  const factoryId = makeId('fac');
  const path = `factories/${factoryId}`;
  try {
    const payload = cleanPayload({
      ownerId: user.uid,
      nameAr: data.nameAr.slice(0, 160),
      nameEn: data.nameEn.slice(0, 160),
      tradeName: (data.tradeName || '').slice(0, 160),
      entityType: (data.entityType || 'Industrial Factory').slice(0, 80),
      industryActivity: (data.industryActivity || '').slice(0, 160),
      description: (data.description || '').slice(0, 1000),
      country: (data.country || '').slice(0, 80),
      state: (data.state || '').slice(0, 80),
      city: (data.city || '').slice(0, 80),
      address: (data.address || '').slice(0, 300),
      phone: (data.phone || '').slice(0, 40),
      altPhone: (data.altPhone || '').slice(0, 40),
      email: (data.email || user.email || '').slice(0, 160),
      website: (data.website || '').slice(0, 200),
      commercialRegistration: (data.commercialRegistration || '').slice(0, 80),
      taxNumber: (data.taxNumber || '').slice(0, 80),
      industrialLicense: (data.industrialLicense || '').slice(0, 80),
      contactPerson: (data.contactPerson || user.displayName || '').slice(0, 120),
      foundedDate: (data.foundedDate || '').slice(0, 32),
      defaultCurrency: (data.defaultCurrency || 'USD').slice(0, 10),
      timezone: (data.timezone || 'Asia/Riyadh').slice(0, 64),
      logoDataUrl: (data.logoDataUrl || '').slice(0, 290000),
      status: 'active',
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
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'factories', factoryId), payload);

    // Register owner as active RBAC member
    const memberRef = doc(db, 'factories', factoryId, 'members', user.uid);
    await setDoc(memberRef, {
      uid: user.uid,
      factoryId,
      fullName: (user.displayName || user.email?.split('@')[0] || 'Factory Owner').slice(0, 120),
      email: (user.email || 'owner@masnaflow.local').slice(0, 160),
      department: 'Executive Management',
      role: 'factory_owner',
      permissions: ['all'],
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateUserProfile(user.uid, { activeFactoryId: factoryId, onboardingCompleted: true });

    await recordAuditLog(factoryId, {
      action: 'create',
      entityType: 'factory',
      entityId: factoryId,
      entityRef: factoryId,
      summaryAr: `تأسيس مصنع جديد: ${data.nameAr}`,
      summaryEn: `Created new factory: ${data.nameEn}`,
    });

    return {
      id: factoryId,
      ownerId: user.uid,
      status: 'active',
      ...data,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFactory(
  factoryId: string,
  patch: Partial<Omit<Factory, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    localUpdateFactory(localSess.uid, factoryId, patch);
    await recordAuditLog(factoryId, {
      action: 'update',
      entityType: 'factory',
      entityId: factoryId,
      entityRef: factoryId,
      summaryAr: 'تحديث إعدادات وبيانات المصنع',
      summaryEn: 'Updated factory settings & commercial identity',
    });
    return;
  }

  const path = `factories/${factoryId}`;
  try {
    await updateDoc(doc(db, 'factories', factoryId), cleanPayload({ ...patch, updatedAt: serverTimestamp() }));
    await recordAuditLog(factoryId, {
      action: 'update',
      entityType: 'factory',
      entityId: factoryId,
      entityRef: factoryId,
      summaryAr: 'تحديث إعدادات وبيانات المصنع',
      summaryEn: 'Updated factory settings & commercial identity',
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ==================== Generic Scoped Factory Collection Helpers ====================

export type FactorySubcollection =
  | 'members'
  | 'items'
  | 'suppliers'
  | 'requisitions'
  | 'rfqs'
  | 'purchaseOrders'
  | 'shipments'
  | 'customs'
  | 'payments'
  | 'warehouses'
  | 'receipts'
  | 'tasks'
  | 'documents'
  | 'notifications'
  | 'approvals'
  | 'auditLogs';

export async function listFactoryDocs<T>(
  factoryId: string,
  sub: FactorySubcollection,
  maxRows = 100,
): Promise<T[]> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    return localListFactoryDocs<T>(localSess.uid, factoryId, sub).slice(0, maxRows);
  }
  const path = `factories/${factoryId}/${sub}`;
  try {
    const q = query(collection(db, path), where('factoryId', '==', factoryId), limit(maxRows));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) })) as T[];
    return items.sort((a, b) => {
      const aTs = (a as { createdAt?: { seconds?: number } }).createdAt?.seconds ?? 0;
      const bTs = (b as { createdAt?: { seconds?: number } }).createdAt?.seconds ?? 0;
      return bTs - aTs;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createFactoryDoc<T extends Record<string, unknown>>(
  factoryId: string,
  sub: FactorySubcollection,
  data: T,
  customId?: string,
  skipAudit = false,
): Promise<string> {
  const localSess = getActiveLocalSession();
  const id = customId || makeId(sub.slice(0, 4));
  if (localSess) {
    localCreateFactoryDoc(localSess, factoryId, sub, id, cleanPayload(data));
    if (!skipAudit && sub !== 'auditLogs' && sub !== 'notifications') {
      const refLabel = String(data.referenceNumber || data.sku || data.supplierCode || data.title || data.fileName || data.name || id);
      await recordAuditLog(factoryId, {
        action: 'create',
        entityType: sub,
        entityId: id,
        entityRef: refLabel.slice(0, 60),
        summaryAr: `إنشاء سجل جديد في (${sub}): ${refLabel}`,
        summaryEn: `Created record in (${sub}): ${refLabel}`,
      });
    }
    return id;
  }

  const user = auth.currentUser;
  if (!user) throw new Error('User not authenticated');
  const path = `factories/${factoryId}/${sub}/${id}`;
  try {
    const baseFields: Record<string, unknown> =
      sub === 'members'
        ? { factoryId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
        : sub === 'auditLogs'
        ? { factoryId, createdBy: user.uid, createdAt: serverTimestamp() }
        : sub === 'notifications'
        ? { factoryId, createdBy: user.uid, createdAt: serverTimestamp() }
        : { factoryId, createdBy: user.uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };

    const payload = cleanPayload({ ...data, ...baseFields });
    await setDoc(doc(db, 'factories', factoryId, sub, id), payload);

    if (!skipAudit && sub !== 'auditLogs' && sub !== 'notifications') {
      const refLabel = String(data.referenceNumber || data.sku || data.supplierCode || data.title || data.fileName || data.name || id);
      await recordAuditLog(factoryId, {
        action: 'create',
        entityType: sub,
        entityId: id,
        entityRef: refLabel.slice(0, 60),
        summaryAr: `إنشاء سجل جديد في (${sub}): ${refLabel}`,
        summaryEn: `Created record in (${sub}): ${refLabel}`,
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateFactoryDoc(
  factoryId: string,
  sub: FactorySubcollection,
  id: string,
  patch: Record<string, unknown>,
  auditSummary?: { ar: string; en: string; ref?: string },
): Promise<void> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    localUpdateFactoryDoc(localSess.uid, factoryId, sub, id, cleanPayload(patch));
    if (auditSummary && sub !== 'auditLogs' && sub !== 'notifications') {
      await recordAuditLog(factoryId, {
        action: 'update',
        entityType: sub,
        entityId: id,
        entityRef: (auditSummary.ref || id).slice(0, 60),
        summaryAr: auditSummary.ar.slice(0, 400),
        summaryEn: auditSummary.en.slice(0, 400),
      });
    }
    return;
  }

  const path = `factories/${factoryId}/${sub}/${id}`;
  try {
    await updateDoc(
      doc(db, 'factories', factoryId, sub, id),
      cleanPayload({ ...patch, updatedAt: serverTimestamp() }),
    );
    if (auditSummary && sub !== 'auditLogs' && sub !== 'notifications') {
      await recordAuditLog(factoryId, {
        action: 'update',
        entityType: sub,
        entityId: id,
        entityRef: (auditSummary.ref || id).slice(0, 60),
        summaryAr: auditSummary.ar.slice(0, 400),
        summaryEn: auditSummary.en.slice(0, 400),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeFactoryDoc(
  factoryId: string,
  sub: 'tasks' | 'members',
  id: string,
): Promise<void> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    localRemoveFactoryDoc(localSess.uid, factoryId, sub, id);
    await recordAuditLog(factoryId, {
      action: 'delete',
      entityType: sub,
      entityId: id,
      entityRef: id,
      summaryAr: `حذف سجل من (${sub}): ${id}`,
      summaryEn: `Deleted record from (${sub}): ${id}`,
    });
    return;
  }

  const path = `factories/${factoryId}/${sub}/${id}`;
  try {
    await deleteDoc(doc(db, 'factories', factoryId, sub, id));
    await recordAuditLog(factoryId, {
      action: 'delete',
      entityType: sub,
      entityId: id,
      entityRef: id,
      summaryAr: `حذف سجل من (${sub}): ${id}`,
      summaryEn: `Deleted record from (${sub}): ${id}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordAuditLog(
  factoryId: string,
  entry: {
    action: string;
    entityType: string;
    entityId?: string;
    entityRef?: string;
    summaryAr: string;
    summaryEn: string;
  },
): Promise<void> {
  const localSess = getActiveLocalSession();
  const id = makeId('aud');
  if (localSess) {
    localCreateFactoryDoc(localSess, factoryId, 'auditLogs', id, {
      action: entry.action.slice(0, 50),
      entityType: entry.entityType.slice(0, 60),
      entityId: (entry.entityId || '').slice(0, 128),
      entityRef: (entry.entityRef || '').slice(0, 60),
      summaryAr: entry.summaryAr.slice(0, 400),
      summaryEn: entry.summaryEn.slice(0, 400),
      actorName: (localSess.displayName || 'Local User').slice(0, 120),
      actorEmail: (localSess.email || '').slice(0, 160),
    });
    return;
  }

  const user = auth.currentUser;
  if (!user) return;
  const path = `factories/${factoryId}/auditLogs/${id}`;
  try {
    await setDoc(doc(db, 'factories', factoryId, 'auditLogs', id), {
      factoryId,
      action: entry.action.slice(0, 50),
      entityType: entry.entityType.slice(0, 60),
      entityId: (entry.entityId || '').slice(0, 128),
      entityRef: (entry.entityRef || '').slice(0, 60),
      summaryAr: entry.summaryAr.slice(0, 400),
      summaryEn: entry.summaryEn.slice(0, 400),
      actorName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
      actorEmail: (user.email || '').slice(0, 160),
      createdBy: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log write warning:', error);
  }
}

export async function createNotification(
  factoryId: string,
  notif: Omit<NotificationRecord, 'id' | 'factoryId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  return createFactoryDoc(factoryId, 'notifications', notif, undefined, true);
}

// ==================== Complete Factory Workspace Loader ====================

export interface FactoryWorkspaceData {
  members: FactoryMember[];
  items: CatalogItem[];
  suppliers: Supplier[];
  requisitions: PurchaseRequisition[];
  rfqs: RfqRecord[];
  purchaseOrders: PurchaseOrder[];
  shipments: ShipmentRecord[];
  customs: CustomsRecord[];
  payments: PaymentExpenseRecord[];
  warehouses: WarehouseRecord[];
  receipts: GoodsReceiptRecord[];
  tasks: TaskRecord[];
  documents: DocumentRecord[];
  notifications: NotificationRecord[];
  approvals: ApprovalRecord[];
  auditLogs: AuditLogRecord[];
}

export async function loadFactoryWorkspace(factoryId: string): Promise<FactoryWorkspaceData> {
  const localSess = getActiveLocalSession();
  if (localSess) {
    return localLoadWorkspace(localSess.uid, factoryId);
  }

  const [
    members,
    items,
    suppliers,
    requisitions,
    rfqs,
    purchaseOrders,
    shipments,
    customs,
    payments,
    warehouses,
    receipts,
    tasks,
    documents,
    notifications,
    approvals,
    auditLogs,
  ] = await Promise.all([
    listFactoryDocs<FactoryMember>(factoryId, 'members', 50),
    listFactoryDocs<CatalogItem>(factoryId, 'items', 100),
    listFactoryDocs<Supplier>(factoryId, 'suppliers', 100),
    listFactoryDocs<PurchaseRequisition>(factoryId, 'requisitions', 100),
    listFactoryDocs<RfqRecord>(factoryId, 'rfqs', 60),
    listFactoryDocs<PurchaseOrder>(factoryId, 'purchaseOrders', 100),
    listFactoryDocs<ShipmentRecord>(factoryId, 'shipments', 80),
    listFactoryDocs<CustomsRecord>(factoryId, 'customs', 60),
    listFactoryDocs<PaymentExpenseRecord>(factoryId, 'payments', 100),
    listFactoryDocs<WarehouseRecord>(factoryId, 'warehouses', 40),
    listFactoryDocs<GoodsReceiptRecord>(factoryId, 'receipts', 80),
    listFactoryDocs<TaskRecord>(factoryId, 'tasks', 100),
    listFactoryDocs<DocumentRecord>(factoryId, 'documents', 100),
    listFactoryDocs<NotificationRecord>(factoryId, 'notifications', 50),
    listFactoryDocs<ApprovalRecord>(factoryId, 'approvals', 60),
    listFactoryDocs<AuditLogRecord>(factoryId, 'auditLogs', 60),
  ]);

  return {
    members,
    items,
    suppliers,
    requisitions,
    rfqs,
    purchaseOrders,
    shipments,
    customs,
    payments,
    warehouses,
    receipts,
    tasks,
    documents,
    notifications,
    approvals,
    auditLogs,
  };
}

// ==================== Explicit User-Triggered Sample Supply Chain Seeder ====================

export async function seedSampleFactoryCycle(factoryId: string, currency = 'YER'): Promise<void> {
  const activeCurrency = currency || 'YER';
  const today = new Date();
  const fmt = (offsetDays: number) => {
    const d = new Date(today.getTime() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };

  // 1. المستودعات
  const whRawId = await createFactoryDoc(factoryId, 'warehouses', {
    code: 'WH-RAW-01',
    name: 'مستودع خامات الذرة والزيوت الرئيسي',
    location: 'المنطقة الصناعية — بوابة 1، صنعاء',
    managerName: 'أ. ياسر الصبري',
    capacity: '3,500 طن',
    status: 'active',
    notes: 'مستودع جاف ومجهز لجريش الذرة الصفراء والزيوت ومواد التعبئة',
  }, undefined, true);

  const whFlvId = await createFactoryDoc(factoryId, 'warehouses', {
    code: 'WH-FLV-02',
    name: 'مستودع النكهات المبردة ورولات البلاستيك',
    location: 'المبنى الفني B — مستودع مبرد 18°م',
    managerName: 'م. مازن الحداد',
    capacity: '1,400 طبلية',
    status: 'active',
    notes: 'مخصص لحفظ نكهات رقائق الذرة ورولات التغليف البلاستيكية BOPP',
  }, undefined, true);

  // 2. كتالوج المواد الخام والتغليف
  const itemCornId = await createFactoryDoc(factoryId, 'items', {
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
    currency: activeCurrency,
    specs: 'جريش ذرة صفراء خالٍ من القشور، رطوبة أقل من 12%، أكياس 50 كجم لخطوط النفش',
    status: 'active',
  }, undefined, true);

  const itemFlavorId = await createFactoryDoc(factoryId, 'items', {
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
    currency: activeCurrency,
    specs: 'بودرة نكهة جبنة شيدر مركزة للرش، عبوات 25 كجم محكمة ضد الرطوبة',
    status: 'active',
  }, undefined, true);

  const itemPlasticId = await createFactoryDoc(factoryId, 'items', {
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
    currency: activeCurrency,
    specs: 'فيلم بولي بروبيلين سماكة 40 ميكرون عازل للضوء والرطوبة طباعة 8 ألوان',
    status: 'active',
  }, undefined, true);

  const itemCartonId = await createFactoryDoc(factoryId, 'items', {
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
    currency: activeCurrency,
    specs: 'كرتون مموج 3 طبقات مطبوع بشعار رنجو للصناعات الغذائية مع أكياس تجميع بلاستيك',
    status: 'active',
  }, undefined, true);

  // 3. الموردون (بحري دولي + بري إقليمي + محلي يمني)
  const supSeaCornId = await createFactoryDoc(factoryId, 'suppliers', {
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
    defaultCurrency: activeCurrency,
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
        notes: 'جريش ذرة صفراء عالي الجودة والتزام تام بالشهادات الصحية والمنشأ.',
      },
    ],
  }, undefined, true);

  const supSeaPlasticId = await createFactoryDoc(factoryId, 'suppliers', {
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
    defaultCurrency: activeCurrency,
    leadTimeDays: 20,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.7,
    evaluations: [],
  }, undefined, true);

  const supLandFlavorId = await createFactoryDoc(factoryId, 'suppliers', {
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
    defaultCurrency: activeCurrency,
    leadTimeDays: 7,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.9,
    evaluations: [],
  }, undefined, true);

  const supLocalId = await createFactoryDoc(factoryId, 'suppliers', {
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
    paymentTerms: 'تحويل محلي — آجل 15 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    defaultCurrency: activeCurrency,
    leadTimeDays: 2,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.9,
    evaluations: [],
  }, undefined, true);

  // 4. طلبات الشراء
  const reqCornId = await createFactoryDoc(factoryId, 'requisitions', {
    referenceNumber: 'PR-2026-0101',
    purchaseScope: 'international',
    department: 'إدارة الإنتاج وخطوط النفش',
    requesterName: 'م. صقر العولقي',
    purpose: 'تأمين 120 طن ذرة صفراء مجروشة لخط إنتاج رقائق الذرة',
    neededDate: fmt(18),
    priority: 'urgent',
    warehouse: 'WH-RAW-01',
    status: 'approved',
    currency: activeCurrency,
    estimatedTotal: 41400000,
    items: [
      { itemId: itemCornId, sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 345000, total: 41400000 },
    ],
  }, undefined, true);

  const reqLocalId = await createFactoryDoc(factoryId, 'requisitions', {
    referenceNumber: 'PR-2026-0103',
    purchaseScope: 'local',
    department: 'التعبئة والتغليف',
    requesterName: 'أ. ياسر الصبري',
    purpose: 'توريد محلي عاجل لكراتين التعبئة المطبوعة',
    neededDate: fmt(3),
    priority: 'high',
    warehouse: 'WH-RAW-01',
    status: 'approved',
    currency: activeCurrency,
    estimatedTotal: 8000000,
    items: [
      { itemId: itemCartonId, sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 320, total: 8000000 },
    ],
  }, undefined, true);

  // 5. طلب عرض أسعار
  const rfqId = await createFactoryDoc(factoryId, 'rfqs', {
    referenceNumber: 'RFQ-2026-0031',
    purchaseScope: 'international',
    requisitionId: reqCornId,
    title: 'توريد بحري — 120 طن ذرة صفراء مجروشة للرقائق',
    deadline: fmt(4),
    currency: activeCurrency,
    paymentTerms: '30% مقدم / 70% مقابل البوليصة',
    deliveryTerms: 'CIF ميناء عدن',
    status: 'awarded',
    items: [
      { itemId: itemCornId, sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 345000, total: 41400000 },
    ],
    quotes: [
      {
        id: 'q_palm',
        supplierId: supSeaCornId,
        supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
        unitPrice: 340000,
        quantity: 120,
        discount: 0,
        shippingCost: 2450000,
        taxAmount: 0,
        totalAmount: 43250000,
        currency: activeCurrency,
        leadTimeDays: 22,
        paymentTerms: '30% مقدم / 70% مقابل البوليصة',
        deliveryTerms: 'CIF ميناء عدن',
        originCountry: 'الهند',
        validUntil: fmt(14),
      },
      {
        id: 'q_redsea',
        supplierName: 'شركة البحر الأحمر لتجارة الحبوب والغلال',
        unitPrice: 352000,
        quantity: 120,
        discount: 400000,
        shippingCost: 2800000,
        taxAmount: 0,
        totalAmount: 44640000,
        currency: activeCurrency,
        leadTimeDays: 28,
        paymentTerms: 'اعتماد مستندي',
        deliveryTerms: 'CIF ميناء عدن',
        originCountry: 'البرازيل',
        validUntil: fmt(10),
      },
    ],
    selectedQuoteId: 'q_palm',
  }, undefined, true);

  // 6. أوامر الشراء (ذرة بحري + بلاستيك بحري + نكهات بري + كرتون محلي)
  const poCornId = await createFactoryDoc(factoryId, 'purchaseOrders', {
    referenceNumber: 'PO-2026-0201',
    purchaseScope: 'international',
    supplierId: supSeaCornId,
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    requisitionId: reqCornId,
    rfqId,
    issueDate: fmt(-12),
    expectedDeliveryDate: fmt(8),
    currency: activeCurrency,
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
      { itemId: itemCornId, sku: 'RM-CRN-001', name: 'ذرة صفراء مجروشة (جريش ذرة لرقائق المقرمشات)', quantity: 120, unit: 'طن', unitPrice: 340000, discount: 0, tax: 0, total: 40800000 },
    ],
  }, undefined, true);

  const poPlasticId = await createFactoryDoc(factoryId, 'purchaseOrders', {
    referenceNumber: 'PO-2026-0202',
    purchaseScope: 'international',
    supplierId: supSeaPlasticId,
    supplierName: 'شركة الأناضول لفيلم التغليف والبلاستيك الغذائي',
    issueDate: fmt(-16),
    expectedDeliveryDate: fmt(3),
    currency: activeCurrency,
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
      { itemId: itemPlasticId, sku: 'PK-BOPP-300', name: 'رولات تغليف بلاستيك BOPP ميتالايزد مطبوعة', quantity: 8500, unit: 'كجم', unitPrice: 2150, discount: 0, tax: 0, total: 18275000 },
    ],
  }, undefined, true);

  const poFlavorId = await createFactoryDoc(factoryId, 'purchaseOrders', {
    referenceNumber: 'PO-2026-0203',
    purchaseScope: 'international',
    supplierId: supLandFlavorId,
    supplierName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    issueDate: fmt(-6),
    expectedDeliveryDate: fmt(2),
    currency: activeCurrency,
    exchangeRate: 1,
    subtotal: 14100000,
    discountTotal: 0,
    taxTotal: 0,
    grandTotal: 14100000,
    paidTotal: 7050000,
    receivedPercent: 0,
    status: 'shipped',
    paymentTerms: '50% مقدم / 50% عند الوصول لمنفذ الوديعة',
    deliveryTerms: 'شحن بري مبرد واصل منفذ الوديعة',
    items: [
      { itemId: itemFlavorId, sku: 'RM-FLV-012', name: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة', quantity: 3000, unit: 'كجم', unitPrice: 4700, discount: 0, tax: 0, total: 14100000 },
    ],
  }, undefined, true);

  const poLocalId = await createFactoryDoc(factoryId, 'purchaseOrders', {
    referenceNumber: 'PO-LOC-2026-0045',
    purchaseScope: 'local',
    supplierId: supLocalId,
    supplierName: 'مصنع اليمن الحديث للكرتون ومستلزمات البلاستيك',
    requisitionId: reqLocalId,
    issueDate: fmt(-3),
    expectedDeliveryDate: fmt(0),
    currency: activeCurrency,
    exchangeRate: 1,
    subtotal: 7800000,
    discountTotal: 0,
    taxTotal: 390000,
    grandTotal: 8190000,
    paidTotal: 8190000,
    receivedPercent: 100,
    status: 'fully_received',
    paymentTerms: 'تحويل محلي — آجل 15 يوم',
    deliveryTerms: 'توصيل مباشر لمستودع المصنع',
    localDeliveryMethod: 'توصيل مباشر لمستودع المصنع',
    taxInvoiceNumber: 'INV-YE-2026-4412',
    items: [
      { itemId: itemCartonId, sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 312, discount: 0, tax: 390000, total: 8190000 },
    ],
  }, undefined, true);

  // 7. الشحنات: دولية بحرية (ذرة + بلاستيك) + دولية برية (نكهات)
  const shipSeaCornId = await createFactoryDoc(factoryId, 'shipments', {
    referenceNumber: 'SHP-SEA-2026-011',
    shipmentType: 'sea',
    supplierId: supSeaCornId,
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    poId: poCornId,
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
    lastLocationName: 'بحر العرب — قبالة صلالة',
    lastLat: 16.94,
    lastLng: 54.09,
    trackingSource: 'إشعار الوكيل الملاحي',
    departureDate: fmt(-8),
    eta: fmt(5),
    originalEta: fmt(4),
    incoterm: 'CIF',
    currency: activeCurrency,
    freightCost: 2450000,
    insuranceCost: 320000,
    status: 'in_transit',
    containers: [
      { id: 'cnt_1', containerNumber: 'MSCU8412901', containerType: '40FT_HC', sealNumber: 'SL-40192', grossWeightKg: 26400, netWeightKg: 25000, volumeCbm: 64, packageCount: 500, status: 'in_transit' },
      { id: 'cnt_2', containerNumber: 'MSCU8412944', containerType: '40FT_HC', sealNumber: 'SL-40193', grossWeightKg: 26350, netWeightKg: 25000, volumeCbm: 64, packageCount: 500, status: 'in_transit' },
    ],
    timeline: [
      { id: 'tl_1', title: 'تحميل أكياس جريش الذرة الصفراء وإغلاق الأختام', location: 'ميناء مومباي، الهند', eventAt: fmt(-9), source: 'تقرير التعبئة', actorName: 'م. طارق الأغبري' },
      { id: 'tl_2', title: 'إبحار السفينة إم إس سي أرابيا باتجاه ميناء عدن', location: 'ميناء مومباي', eventAt: fmt(-8), source: 'بوليصة الشحن البحري', actorName: 'م. طارق الأغبري' },
    ],
    notes: 'شحنة بحرية دولية لخام الذرة الصفراء المجروشة.',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'shipments', {
    referenceNumber: 'SHP-SEA-2026-012',
    shipmentType: 'sea',
    supplierId: supSeaPlasticId,
    supplierName: 'شركة الأناضول لفيلم التغليف والبلاستيك الغذائي',
    poId: poPlasticId,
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
    lastLocationName: 'ميناء الحديدة — رصيف الحاويات',
    lastLat: 14.7979,
    lastLng: 42.9545,
    trackingSource: 'بيان وصول الميناء',
    departureDate: fmt(-14),
    eta: fmt(0),
    originalEta: fmt(0),
    incoterm: 'CIF',
    currency: activeCurrency,
    freightCost: 1680000,
    insuranceCost: 215000,
    status: 'arrived_port',
    containers: [
      { id: 'cnt_3', containerNumber: 'HLXU4092118', containerType: '20FT', sealNumber: 'SL-77219', grossWeightKg: 9100, netWeightKg: 8500, volumeCbm: 31, packageCount: 42, status: 'arrived_port' },
    ],
    timeline: [
      { id: 'tl_3', title: 'وصول حاوية رولات التغليف البلاستيكية BOPP إلى ميناء الحديدة', location: 'ميناء الحديدة، اليمن', eventAt: fmt(0), source: 'الوكيل الملاحي', actorName: 'م. طارق الأغبري' },
    ],
  }, undefined, true);

  const shipLandFlavorId = await createFactoryDoc(factoryId, 'shipments', {
    referenceNumber: 'SHP-LND-2026-019',
    shipmentType: 'land',
    supplierId: supLandFlavorId,
    supplierName: 'مصنع الخليج للنكهات والتوابل الغذائية',
    poId: poFlavorId,
    poReference: 'PO-2026-0203',
    shippingCompany: 'شركة القوافل المبردة للنقل البري الدولي',
    bookingNumber: 'TRK-WDH-3091',
    billOfLading: 'CMR-LND-2026-309',
    vesselName: 'شاحنة براد مبردة — لوحة 4821 أ ي م',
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
    trackingSource: 'مندوب المنفذ البري',
    departureDate: fmt(-4),
    eta: fmt(2),
    originalEta: fmt(2),
    incoterm: 'DAP',
    currency: activeCurrency,
    freightCost: 980000,
    insuranceCost: 145000,
    status: 'customs_clearance',
    containers: [
      { id: 'cnt_4', containerNumber: 'REEFER-TRK-01', containerType: '40FT_REEFER', sealNumber: 'SL-BR-882', grossWeightKg: 3250, netWeightKg: 3000, volumeCbm: 18, packageCount: 120, status: 'customs_clearance' },
    ],
    timeline: [
      { id: 'tl_4', title: 'وصول الشاحنة المبردة إلى منفذ الوديعة البري وبدء إجراءات الجمارك', location: 'منفذ الوديعة البري', eventAt: fmt(-1), source: 'مندوب التخليص البري', actorName: 'م. طارق الأغبري' },
    ],
    notes: 'شحنة برية دولية مبردة لنكهات رقائق الذرة.',
  }, undefined, true);

  // 8. التخليص الجمركي
  await createFactoryDoc(factoryId, 'customs', {
    shipmentId: shipSeaCornId,
    shipmentRef: 'SHP-SEA-2026-011',
    declarationNumber: 'BYN-ADN-2026-412',
    submissionDate: fmt(-1),
    brokerName: 'مكتب الشاطئ للتخليص الجمركي والبحري',
    clearanceAuthority: 'جمرك ميناء عدن',
    status: 'customs_clearance',
    customsDuty: 2040000,
    vatTax: 2040000,
    portFees: 480000,
    handlingFees: 290000,
    demurrageFees: 0,
    currency: activeCurrency,
    exchangeRate: 1,
    expectedReleaseDate: fmt(7),
    requiredDocs: [
      { id: 'cd_1', name: 'الفاتورة التجارية المصدقة', received: true, reference: 'INV-IN-8841' },
      { id: 'cd_2', name: 'بوليصة الشحن البحري', received: true, reference: 'MSCU-YE-774821' },
      { id: 'cd_3', name: 'الشهادة الصحية والزراعية', received: true, reference: 'PHYTO-IN-991' },
      { id: 'cd_4', name: 'إيصال سداد الرسوم الجمركية', received: false },
    ],
    transportCompany: 'شركة الروابي للنقل الثقيل (عدن — صنعاء)',
    driverName: 'حسين الشبواني',
    vehiclePlate: 'نقل-3918-عدن',
    transportStatus: 'scheduled',
    transportCost: 1150000,
  }, undefined, true);

  // 9. المدفوعات والمصاريف
  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'PAY-2026-0401',
    recordType: 'payment',
    paymentType: 'advance',
    supplierId: supSeaCornId,
    supplierName: 'شركة النخيل الذهبي لتجارة الحبوب وجريش الذرة',
    poId: poCornId,
    poReference: 'PO-2026-0201',
    shipmentId: shipSeaCornId,
    shipmentRef: 'SHP-SEA-2026-011',
    amount: 12240000,
    currency: activeCurrency,
    exchangeRate: 1,
    baseAmount: 12240000,
    paymentDate: fmt(-11),
    paymentMethod: 'حوالة بنكية دولية',
    status: 'paid',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'EXP-2026-0210',
    recordType: 'expense',
    category: 'freight',
    shipmentId: shipSeaCornId,
    shipmentRef: 'SHP-SEA-2026-011',
    poId: poCornId,
    poReference: 'PO-2026-0201',
    amount: 2450000,
    currency: activeCurrency,
    exchangeRate: 1,
    baseAmount: 2450000,
    paymentDate: fmt(-7),
    paymentMethod: 'تحويل للوكيل الملاحي',
    status: 'paid',
    allocationMethod: 'weight',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'EXP-2026-0211',
    recordType: 'expense',
    category: 'inland_transport',
    shipmentId: shipLandFlavorId,
    shipmentRef: 'SHP-LND-2026-019',
    poId: poFlavorId,
    poReference: 'PO-2026-0203',
    amount: 980000,
    currency: activeCurrency,
    exchangeRate: 1,
    baseAmount: 980000,
    paymentDate: fmt(-3),
    paymentMethod: 'سداد لشركة النقل البري',
    status: 'paid',
    allocationMethod: 'value',
  }, undefined, true);

  // 10. المهام
  await createFactoryDoc(factoryId, 'tasks', {
    title: 'استكمال الإفراج البري لشحنة النكهات SHP-LND-2026-019 في منفذ الوديعة',
    description: 'متابعة مكتب الشرق للتخليص البري لاستلام إذن المواصفات وتوجيه البراد إلى مستودع صنعاء.',
    priority: 'urgent',
    status: 'in_progress',
    startDate: fmt(-1),
    dueDate: fmt(1),
    assignedToName: 'م. طارق الأغبري',
    department: 'الاستيراد والشحن البري والبحري',
    relatedType: 'shipment',
    relatedId: shipLandFlavorId,
    relatedLabel: 'SHP-LND-2026-019',
    comments: [],
  }, undefined, true);

  // 11. سندات الاستلام
  await createFactoryDoc(factoryId, 'receipts', {
    referenceNumber: 'GRN-2026-0081',
    warehouseId: whRawId,
    warehouseName: 'مستودع خامات الذرة والزيوت الرئيسي',
    poId: poLocalId,
    poReference: 'PO-LOC-2026-0045',
    shipmentId: '',
    shipmentRef: '',
    receivedByName: 'أ. ياسر الصبري',
    receivedAt: fmt(-1),
    status: 'completed',
    matchStatus: 'matched',
    items: [
      { itemId: itemCartonId, sku: 'PK-CTN-105', name: 'كراتين تعبئة وتغليف مطبوعة (سعة 24 كيس)', quantity: 25000, unit: 'كرتون', unitPrice: 312, total: 7800000, receivedQty: 25000, damagedQty: 0, missingQty: 0 },
    ],
    notes: 'استلام محلي مباشر كامل ومطابق.',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'receipts', {
    referenceNumber: 'GRN-2026-0082',
    warehouseId: whFlvId,
    warehouseName: 'مستودع النكهات المبردة ورولات البلاستيك',
    poId: poFlavorId,
    poReference: 'PO-2026-0203',
    shipmentId: shipLandFlavorId,
    shipmentRef: 'SHP-LND-2026-019',
    receivedByName: 'م. مازن الحداد',
    receivedAt: fmt(2),
    status: 'draft',
    matchStatus: 'pending_arrival',
    items: [
      { itemId: itemFlavorId, sku: 'RM-FLV-012', name: 'نكهة الجبنة الشيدر والبابريكا لرقائق الذرة', quantity: 3000, unit: 'كجم', unitPrice: 4700, total: 14100000, receivedQty: 0, damagedQty: 0, missingQty: 0 },
    ],
    notes: 'بانتظار وصول الشاحنة المبردة من منفذ الوديعة.',
  }, undefined, true);

  // 12. إشعار
  await createNotification(factoryId, {
    type: 'shipment_eta',
    titleAr: 'تم تجهيز دورة المشتريات والشحنات البرية والبحرية بالريال اليمني',
    titleEn: 'تم تجهيز دورة المشتريات والشحنات البرية والبحرية بالريال اليمني',
    bodyAr: 'تتضمن البيانات خام الذرة الصفراء ونكهات الرقائق ورولات البلاستيك مع شحنات برية وبحرية ومشتريات محلية.',
    bodyEn: 'تتضمن البيانات خام الذرة الصفراء ونكهات الرقائق ورولات البلاستيك مع شحنات برية وبحرية ومشتريات محلية.',
    targetRoute: '/shipments',
    read: false,
    channel: 'in_app',
    scheduledFor: fmt(0),
  });

  await recordAuditLog(factoryId, {
    action: 'seed',
    entityType: 'factory',
    entityId: factoryId,
    entityRef: 'SAMPLE-CYCLE',
    summaryAr: 'إنشاء بيانات نموذجية عربية لمصنع رنجو للصناعات الغذائية بالريال اليمني (بري وبحري ومحلي)',
    summaryEn: 'إنشاء بيانات نموذجية عربية لمصنع رنجو للصناعات الغذائية بالريال اليمني',
  });
}
