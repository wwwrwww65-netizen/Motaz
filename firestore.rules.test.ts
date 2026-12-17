/**
 * Security Rules Specification Verification Harness (Phase 0 TDD)
 * Documents the 12 adversarial payloads ("Dirty Dozen") enforced by firestore.rules.
 */

export interface AdversarialCase {
  id: string;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Read',
    path: '/factories/fac_1/purchaseOrders/po_1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Admin Spoof',
    path: '/admins/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', role: 'admin' },
  },
  {
    id: 'DD-03',
    name: 'Cross-Tenant Factory List Scraping',
    path: '/factories/fac_other/suppliers',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'PII Cross-User Profile Read',
    path: '/users/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Self-Assigned Admin Role Escalation',
    path: '/users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'attacker_uid', role: 'admin', email: 'a@b.com' },
  },
  {
    id: 'DD-06',
    name: 'Shadow Ghost Field Injection',
    path: '/factories/fac_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { isSuperVerified: true },
  },
  {
    id: 'DD-07',
    name: 'Document ID Poisoning',
    path: '/factories/' + 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Owner Identity Spoofing',
    path: '/factories/fac_new',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'other_user_uid', nameAr: 'مصنع', nameEn: 'Factory' },
  },
  {
    id: 'DD-09',
    name: 'Client Timestamp Forgery',
    path: '/factories/fac_1/items/item_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { factoryId: 'fac_1', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-10',
    name: 'Audit Log Immutability Violation',
    path: '/factories/fac_1/auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Financial Payment Deletion Attempt',
    path: '/factories/fac_1/payments/pay_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Terminal State Modification Bypass',
    path: '/factories/fac_1/payments/pay_completed',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { amount: 1, status: 'pending' },
  },
];
