# Security Specification & Payload-First TDD — MasnaFlow ERP

## 1. Data Invariants
1. **Strict Multi-Tenant Factory Isolation**: Every operational record (`items`, `suppliers`, `requisitions`, `rfqs`, `purchaseOrders`, `shipments`, `customs`, `payments`, `warehouses`, `receipts`, `tasks`, `documents`, `notifications`, `approvals`, `auditLogs`) lives under `/factories/{factoryId}/...` and requires active verified membership (`ownerId == uid` or active `/members/{uid}`) on the parent factory.
2. **PII Isolation**: User profile documents (`/users/{userId}`) containing email and preferences are readable and writable strictly by the owning authenticated user (`userId == request.auth.uid`) or a verified platform admin.
3. **No Self-Role Escalation**: A user creating or updating `/users/{userId}` can only hold `role == 'user'`. Only verified admins can write `/admins/{userId}`, and only factory owners/managers can manage `/factories/{factoryId}/members/{memberId}`.
4. **Financial & Audit Immutability**: `/auditLogs/{logId}` is append-only (no `update`, no `delete`). `/payments/{paymentId}` forbids deletion and locks terminal `paid` records from non-admin modification.
5. **Temporal & Structural Integrity**: `createdAt` must equal `request.time` on creation and remain immutable on update. `updatedAt` must equal `request.time` on update. All string fields enforce `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Reading `/factories/f1/purchaseOrders/po1` without auth.
2. **Unverified Email Spoof**: Writing with `email: 'wwwrwww65@gmail.com'` when `email_verified: false`.
3. **Cross-Tenant Data Scraping**: Authenticated user of Factory A attempting `list` or `get` on `/factories/factoryB/suppliers`.
4. **PII Cross-User Read**: Authenticated User A attempting `get` on `/users/userB`.
5. **Self-Role Escalation**: User creating `/users/{uid}` with `role: 'admin'`.
6. **Shadow Ghost Field Injection**: Creating/updating a factory with an unlisted field `isSuperVerified: true`.
7. **ID Poisoning**: Creating a document with a 500-character ID or invalid path chars (`../admin`).
8. **Owner Spoofing**: Creating a factory with `ownerId: 'victim_uid'` instead of `request.auth.uid`.
9. **Client Timestamp Forgery**: Creating a purchase order with `createdAt: '2020-01-01T00:00:00Z'` instead of `serverTimestamp()`.
10. **Audit Log Tampering**: Attempting `update` or `delete` on `/factories/f1/auditLogs/log1`.
11. **Financial Record Deletion**: Attempting `delete` on `/factories/f1/payments/pay1`.
12. **Terminal State Bypass**: Non-admin attempting to edit a `purchaseOrders` or `payments` document whose status is already `completed`/`paid`.
