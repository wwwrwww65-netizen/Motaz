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

export function formatMoney(amount: number | undefined, currency = 'USD'): string {
  const safe = Number.isFinite(amount) ? (amount as number) : 0;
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
        exchangeRates: { USD: 1, SAR: 3.75, EUR: 0.92, AED: 3.67, CNY: 7.24 },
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

export async function seedSampleFactoryCycle(factoryId: string, currency = 'USD'): Promise<void> {
  const today = new Date();
  const fmt = (offsetDays: number) => {
    const d = new Date(today.getTime() + offsetDays * 86400000);
    return d.toISOString().slice(0, 10);
  };

  // 1. Warehouses
  const whId = await createFactoryDoc(factoryId, 'warehouses', {
    code: 'WH-MAIN-01',
    name: 'مستودع المواد الخام الرئيسي / Main Raw Materials Warehouse',
    location: 'المنطقة الصناعية الثانية — بوابة 4 / Industrial Zone 2',
    managerName: 'م. خالد العتيبي / Eng. Khalid',
    capacity: '4,500 Pallet Positions',
    status: 'active',
    notes: 'مستودع مخصص للمواد الخام وقطع الغيار الثقيلة',
  }, undefined, true);

  // 2. Items
  const item1Id = await createFactoryDoc(factoryId, 'items', {
    sku: 'RM-HDPE-500',
    nameAr: 'حبيبات بولي إيثيلين عالي الكثافة HDPE',
    nameEn: 'High-Density Polyethylene Resin HDPE-500',
    category: 'مواد خام / Raw Materials',
    itemType: 'raw_material',
    brand: 'SABIC Industrial',
    model: 'HDPE-F00952',
    unit: 'Ton',
    unitWeight: 1000,
    hsCode: '3901.20.00',
    originCountry: 'South Korea',
    minStock: 25,
    currentStock: 18,
    defaultWarehouse: 'WH-MAIN-01',
    unitPriceEstimate: 1240,
    currency,
    specs: 'MFI 0.05 g/10min, Density 0.952 g/cm3, Food-grade industrial bags 25kg',
    status: 'active',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'items', {
    sku: 'SP-CNC-420',
    nameAr: 'محرك سيرفو صناعي لخطوط الإنتاج CNC',
    nameEn: 'Industrial CNC Servo Motor 7.5kW',
    category: 'قطع غيار / Spare Parts',
    itemType: 'spare_parts',
    brand: 'Siemens Drive',
    model: '1FK7-105',
    unit: 'Piece',
    unitWeight: 24,
    hsCode: '8501.52.00',
    originCountry: 'Germany',
    minStock: 4,
    currentStock: 6,
    defaultWarehouse: 'WH-MAIN-01',
    unitPriceEstimate: 1850,
    currency,
    specs: '3-Phase 400V, 2000 RPM, IP65 sealed enclosure with brake',
    status: 'active',
  }, undefined, true);

  // 3. Suppliers
  const sup1Id = await createFactoryDoc(factoryId, 'suppliers', {
    supplierCode: 'SUP-KR-01',
    companyName: 'Hanwha Global Polymers Co.',
    tradeName: 'Hanwha Industrial',
    country: 'South Korea',
    city: 'Busan',
    address: '45 Centum Central-ro, Haeundae-gu, Busan',
    website: 'https://hanwha-polymers.example.com',
    phone: '+82-51-740-8821',
    email: 'export@hanwha-polymers.example.com',
    contactPerson: 'Min-Jae Park',
    supplierType: 'International Manufacturer',
    paymentTerms: '30% Advance / 70% Against B/L',
    deliveryTerms: 'CIF Jeddah',
    defaultCurrency: currency,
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
        notes: 'Excellent export packaging and timely certificate of origin.',
      },
    ],
    notes: 'Primary polymer resin partner for production line A & B.',
  }, undefined, true);

  const sup2Id = await createFactoryDoc(factoryId, 'suppliers', {
    supplierCode: 'SUP-DE-02',
    companyName: 'RheinMetall Drive Systems GmbH',
    tradeName: 'RheinDrive',
    country: 'Germany',
    city: 'Hamburg',
    address: 'Am Sandtorkai 64, 20457 Hamburg',
    phone: '+49-40-8821-900',
    email: 'sales@rheindrive.example.de',
    contactPerson: 'Lukas Weber',
    supplierType: 'OEM Spare Parts',
    paymentTerms: 'Net 30 Days',
    deliveryTerms: 'FOB Hamburg',
    defaultCurrency: currency,
    leadTimeDays: 14,
    status: 'active',
    evaluationsCount: 1,
    avgRating: 4.6,
    evaluations: [
      {
        id: 'ev_2',
        evaluatorName: 'Engineering Team',
        date: fmt(-20),
        quality: 5,
        delivery: 4.5,
        communication: 4.4,
        pricing: 4.5,
        notes: 'Original German drive assemblies with 24-month warranty.',
      },
    ],
  }, undefined, true);

  // 4. Purchase Requisition
  const reqId = await createFactoryDoc(factoryId, 'requisitions', {
    referenceNumber: 'PR-2026-0041',
    department: 'الإنتاج والتشغيل / Production',
    requesterName: 'م. طارق المنصور / Eng. Tariq',
    purpose: 'تأمين خام البولي إيثيلين لجدول إنتاج الربع القادم',
    neededDate: fmt(28),
    priority: 'high',
    warehouse: 'WH-MAIN-01',
    status: 'approved',
    currency,
    estimatedTotal: 62000,
    items: [
      {
        itemId: item1Id,
        sku: 'RM-HDPE-500',
        name: 'HDPE-500 Industrial Resin',
        quantity: 50,
        unit: 'Ton',
        unitPrice: 1240,
        total: 62000,
      },
    ],
    notes: 'الرصيد الحالي وصل تحت الحد الأدنى للمخزون (18 طن).',
  }, undefined, true);

  // 5. RFQ with 3 competing supplier quotes
  const rfqId = await createFactoryDoc(factoryId, 'rfqs', {
    referenceNumber: 'RFQ-2026-0018',
    requisitionId: reqId,
    title: 'توريد 50 طن حبيبات HDPE-500 — خط الإنتاج الأول',
    deadline: fmt(5),
    currency,
    paymentTerms: '30% Advance / 70% B/L',
    deliveryTerms: 'CIF',
    status: 'awarded',
    items: [
      {
        itemId: item1Id,
        sku: 'RM-HDPE-500',
        name: 'HDPE-500 Industrial Resin',
        quantity: 50,
        unit: 'Ton',
        unitPrice: 1240,
        total: 62000,
      },
    ],
    quotes: [
      {
        id: 'q_hanwha',
        supplierId: sup1Id,
        supplierName: 'Hanwha Global Polymers Co.',
        unitPrice: 1180,
        quantity: 50,
        discount: 1000,
        shippingCost: 3400,
        taxAmount: 0,
        totalAmount: 61400,
        currency,
        leadTimeDays: 20,
        paymentTerms: '30% Adv / 70% B/L',
        deliveryTerms: 'CIF Jeddah',
        originCountry: 'South Korea',
        validUntil: fmt(15),
        notes: 'Includes moisture-proof pallet shrink wrap',
      },
      {
        id: 'q_sinopec',
        supplierName: 'Shanghai ChemTrade Ltd.',
        unitPrice: 1210,
        quantity: 50,
        discount: 500,
        shippingCost: 3800,
        taxAmount: 0,
        totalAmount: 63800,
        currency,
        leadTimeDays: 26,
        paymentTerms: 'LC at Sight',
        deliveryTerms: 'CIF Jeddah',
        originCountry: 'China',
        validUntil: fmt(12),
      },
      {
        id: 'q_euro',
        supplierId: sup2Id,
        supplierName: 'RheinMetall Drive Systems GmbH',
        unitPrice: 1275,
        quantity: 50,
        discount: 0,
        shippingCost: 4100,
        taxAmount: 0,
        totalAmount: 67850,
        currency,
        leadTimeDays: 18,
        paymentTerms: 'Net 30',
        deliveryTerms: 'CIF Jeddah',
        originCountry: 'Germany',
        validUntil: fmt(20),
      },
    ],
    selectedQuoteId: 'q_hanwha',
    notes: 'تم ترسية العرض الأفضل تكلفةً والتزاماً بمدة التوريد بعد مراجعة الجودة.',
  }, undefined, true);

  // 6. Purchase Order
  const poId = await createFactoryDoc(factoryId, 'purchaseOrders', {
    referenceNumber: 'PO-2026-0108',
    supplierId: sup1Id,
    supplierName: 'Hanwha Global Polymers Co.',
    requisitionId: reqId,
    rfqId,
    issueDate: fmt(-12),
    expectedDeliveryDate: fmt(14),
    currency,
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
    shippingAddress: 'المنطقة الصناعية الثانية — مستودع رقم 1',
    items: [
      {
        itemId: item1Id,
        sku: 'RM-HDPE-500',
        name: 'HDPE-500 Industrial Resin (25kg Bags)',
        quantity: 50,
        unit: 'Ton',
        unitPrice: 1180,
        discount: 1000,
        tax: 0,
        total: 58000,
      },
    ],
    sentAt: fmt(-11),
    notes: 'مرتبطة بالشحنة البحرية SHP-2026-0092',
  }, undefined, true);

  // 7. Shipment + 40FT HC Containers + Verified Timeline
  const shipId = await createFactoryDoc(factoryId, 'shipments', {
    referenceNumber: 'SHP-2026-0092',
    shipmentType: 'sea',
    supplierId: sup1Id,
    supplierName: 'Hanwha Global Polymers Co.',
    poId,
    poReference: 'PO-2026-0108',
    shippingCompany: 'Maersk Line',
    agentContact: 'ops-redsea@maersk.example.com',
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
    lastLocationName: 'Port of Colombo (Transshipment Verified)',
    lastLat: 6.9497,
    lastLng: 79.8428,
    trackingSource: 'Carrier Manifest Update (Manual Entry)',
    departureDate: fmt(-9),
    eta: fmt(7),
    originalEta: fmt(5),
    incoterm: 'CIF',
    currency,
    freightCost: 3400,
    insuranceCost: 480,
    status: 'in_transit',
    containers: [
      {
        id: 'cnt_1',
        containerNumber: 'MSKU9048217',
        containerType: '40FT_HC',
        sealNumber: 'SL-883410',
        grossWeightKg: 26200,
        netWeightKg: 25000,
        volumeCbm: 64,
        packageCount: 1000,
        status: 'in_transit',
      },
      {
        id: 'cnt_2',
        containerNumber: 'MSKU9048299',
        containerType: '40FT_HC',
        sealNumber: 'SL-883411',
        grossWeightKg: 26150,
        netWeightKg: 25000,
        volumeCbm: 64,
        packageCount: 1000,
        status: 'in_transit',
      },
    ],
    timeline: [
      {
        id: 'tl_1',
        title: 'تم تحميل الحاويتين وإغلاق الأختام في بوسان',
        location: 'Busan Port, South Korea',
        eventAt: fmt(-10),
        source: 'Supplier Packing Report',
        actorName: 'Import Manager',
      },
      {
        id: 'tl_2',
        title: 'مغادرة السفينة MV MAERSK SEVILLE ميناء المغادرة',
        location: 'Busan Port, South Korea',
        eventAt: fmt(-9),
        source: 'Bill of Lading MAEU260941882',
        actorName: 'Shipping Officer',
      },
      {
        id: 'tl_3',
        title: 'عبور وتحديث محطة كولومبو — تعديل ETA بمقدار يومين',
        location: 'Colombo Port, Sri Lanka',
        eventAt: fmt(-2),
        source: 'Shipping Agent Notice',
        actorName: 'Import Manager',
      },
    ],
    notes: 'الشحنة تحتوي على 2 حاوية 40FT HC محمية ضد الرطوبة.',
  }, undefined, true);

  // 8. Customs Clearance & Inland Transport
  await createFactoryDoc(factoryId, 'customs', {
    shipmentId: shipId,
    shipmentRef: 'SHP-2026-0092',
    declarationNumber: 'BAYAN-2026-77149',
    submissionDate: fmt(-1),
    brokerName: 'مكتب الأفق للتخليص الجمركي / Al-Ufuq Customs Brokers',
    clearanceAuthority: 'هيئة الزكاة والضريبة والجمارك / ZATCA Port Customs',
    status: 'customs_clearance',
    customsDuty: 2900,
    vatTax: 8700,
    portFees: 950,
    handlingFees: 420,
    demurrageFees: 0,
    currency,
    exchangeRate: 1,
    expectedReleaseDate: fmt(9),
    requiredDocs: [
      { id: 'cd_1', name: 'الفاتورة التجارية / Commercial Invoice', received: true, reference: 'INV-8821' },
      { id: 'cd_2', name: 'قائمة التعبئة / Packing List', received: true, reference: 'PKL-8821' },
      { id: 'cd_3', name: 'بوليصة الشحن / Bill of Lading', received: true, reference: 'MAEU260941882' },
      { id: 'cd_4', name: 'شهادة المنشأ / Certificate of Origin', received: true, reference: 'COO-KR-992' },
      { id: 'cd_5', name: 'إيصال سداد الرسوم الجمركية / Duty Payment Receipt', received: false },
    ],
    transportCompany: 'شركة المسار للنقل الثقيل / Al-Masar Logistics',
    driverName: 'سالم الحربي',
    vehiclePlate: 'KSA-4829-TR',
    transportStatus: 'scheduled',
    transportCost: 850,
    notes: 'تم تجهيز ملف التخليص المسبق لتفادي رسوم الأرضيات.',
  }, undefined, true);

  // 9. Payments & Import Expenses (drives Landed Cost Engine!)
  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'PAY-2026-0311',
    recordType: 'payment',
    paymentType: 'advance',
    supplierId: sup1Id,
    supplierName: 'Hanwha Global Polymers Co.',
    poId,
    poReference: 'PO-2026-0108',
    shipmentId: shipId,
    shipmentRef: 'SHP-2026-0092',
    amount: 17400,
    currency,
    exchangeRate: 1,
    baseAmount: 17400,
    paymentDate: fmt(-11),
    dueDate: fmt(-11),
    paymentMethod: 'SWIFT Wire Transfer',
    accountName: 'SNB Corporate Treasury USD',
    transferRef: 'SWT-99401288',
    status: 'paid',
    notes: 'دفعة مقدمة 30% لأمر الشراء PO-2026-0108',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'EXP-2026-0144',
    recordType: 'expense',
    category: 'freight',
    shipmentId: shipId,
    shipmentRef: 'SHP-2026-0092',
    poId,
    poReference: 'PO-2026-0108',
    amount: 3400,
    currency,
    exchangeRate: 1,
    baseAmount: 3400,
    paymentDate: fmt(-8),
    paymentMethod: 'Bank Transfer',
    status: 'paid',
    allocationMethod: 'value',
    notes: 'أجور الشحن البحري لحاويتين 40FT HC — Maersk',
  }, undefined, true);

  await createFactoryDoc(factoryId, 'payments', {
    referenceNumber: 'EXP-2026-0145',
    recordType: 'expense',
    category: 'customs',
    shipmentId: shipId,
    shipmentRef: 'SHP-2026-0092',
    poId,
    poReference: 'PO-2026-0108',
    amount: 4270,
    currency,
    exchangeRate: 1,
    baseAmount: 4270,
    dueDate: fmt(6),
    paymentMethod: 'SADAD Customs',
    status: 'due',
    allocationMethod: 'weight',
    notes: 'رسوم جمركية + رسوم ميناء ومناولة مقدرة للتخليص',
  }, undefined, true);

  // 10. Task with Reminder
  await createFactoryDoc(factoryId, 'tasks', {
    title: 'مراجعة وسداد إيصال الرسوم الجمركية للشحنة SHP-2026-0092',
    description: 'التأكد من مطابقة بند HS Code 3901.20.00 وسداد البيان الجمركي قبل وصول السفينة بيومين لتجنب غرامات الأرضية.',
    priority: 'urgent',
    status: 'in_progress',
    startDate: fmt(-1),
    dueDate: fmt(4),
    reminderAt: `${fmt(3)}T09:00`,
    recurrence: 'once',
    assignedToName: 'مسؤول التخليص الجمركي',
    department: 'الاستيراد والجمارك',
    relatedType: 'shipment',
    relatedId: shipId,
    relatedLabel: 'SHP-2026-0092',
    comments: [
      {
        id: 'cm_1',
        authorName: 'Import Manager',
        text: 'تم استلام شهادة المنشأ الأصلية وجاهزة لتقديمها للمخلص.',
        createdAt: fmt(-1),
      },
    ],
  }, undefined, true);

  // 11. Document
  await createFactoryDoc(factoryId, 'documents', {
    fileName: 'Bill_of_Lading_MAEU260941882.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 248500,
    category: 'shipping',
    relatedType: 'shipment',
    relatedId: shipId,
    relatedLabel: 'SHP-2026-0092',
    visibility: 'restricted',
    expirationDate: fmt(90),
    notes: 'نسخة بوليصة الشحن البحري الموثقة من Maersk Line',
    archived: false,
    uploadedByName: 'Import Manager',
  }, undefined, true);

  // 12. Approval Instance
  await createFactoryDoc(factoryId, 'approvals', {
    entityType: 'purchase_order',
    entityId: poId,
    entityRef: 'PO-2026-0108',
    title: 'اعتماد الدفعة النهائية (70%) لأمر الشراء PO-2026-0108',
    amount: 40600,
    currency,
    currentStep: 2,
    totalSteps: 3,
    status: 'pending',
    requestedByName: 'Procurement Manager',
    steps: [
      { stepNumber: 1, roleTitle: 'مدير المشتريات / Procurement Manager', approverName: 'Ahmed', status: 'approved', decidedAt: fmt(-2) },
      { stepNumber: 2, roleTitle: 'المدير المالي / Finance Director', status: 'pending' },
      { stepNumber: 3, roleTitle: 'المدير العام / General Manager', status: 'pending' },
    ],
    notes: 'مستحقة عند تسليم بوليصة الشحن الأصلية في الميناء.',
  }, undefined, true);

  // 13. Notification
  await createNotification(factoryId, {
    type: 'shipment_eta',
    titleAr: 'تحديث موعد وصول الشحنة SHP-2026-0092',
    titleEn: 'ETA Updated for Shipment SHP-2026-0092',
    bodyAr: 'تم تحديث موعد الوصول المتوقع إلى ميناء جدة الإسلامي بمقدار يومين (محطة كولومبو).',
    bodyEn: 'Expected arrival at Jeddah Islamic Port shifted by +2 days via Colombo transshipment.',
    relatedType: 'shipment',
    relatedId: shipId,
    targetRoute: '/shipments',
    read: false,
    channel: 'in_app',
    scheduledFor: fmt(0),
  });

  // 14. Goods Receipt Sample (Draft awaiting arrival)
  await createFactoryDoc(factoryId, 'receipts', {
    referenceNumber: 'GRN-2026-0055',
    warehouseId: whId,
    warehouseName: 'WH-MAIN-01',
    poId,
    poReference: 'PO-2026-0108',
    shipmentId: shipId,
    shipmentRef: 'SHP-2026-0092',
    receivedByName: 'م. خالد العتيبي',
    receivedAt: fmt(7),
    status: 'draft',
    matchStatus: 'pending_arrival',
    items: [
      {
        itemId: item1Id,
        sku: 'RM-HDPE-500',
        name: 'HDPE-500 Industrial Resin',
        quantity: 50,
        unit: 'Ton',
        unitPrice: 1180,
        total: 58000,
        receivedQty: 0,
        damagedQty: 0,
        missingQty: 0,
      },
    ],
    notes: 'سند استلام مجهز مسبقاً بانتظار وصول الحاويات من الميناء.',
  }, undefined, true);

  await recordAuditLog(factoryId, {
    action: 'seed',
    entityType: 'factory',
    entityId: factoryId,
    entityRef: 'SAMPLE-CYCLE',
    summaryAr: 'تم إنشاء دورة مشتريات واستيراد نموذجية متكاملة للمصنع',
    summaryEn: 'Populated complete sample procurement & import supply chain cycle',
  });
}
