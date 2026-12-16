# CampusCore Firestore Security Specification

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`enquiries`, `service_requests`, `users/{userId}/private`, `audit_logs`) must match `request.auth.uid` on creation and preserve ownership immutably on updates.
2. **Privilege Isolation**: Users creating their own `/users/{userId}` document may only assign `role: "student"` (unless verified bootstrapped admin `harshachhr@gmail.com`). Users cannot modify their own `role` field. Only trusted `/admins/{uid}` (or verified bootstrapped admin) can write `/admins`, `/staff`, or update another user's `role`.
3. **PII Isolation**: Emails, IDs, and encrypted contact details live in `/users/{userId}/private/{docId}`, readable and writable solely by the owner or an admin.
4. **Immutable Compliance & Backup Records**: `/audit_logs` and `/backups` are append-only (`update` and `delete` always denied).
5. **Terminal State Locking**: Closed service requests (`status == 'Closed'`) cannot be modified by students; only an admin can override.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Role Escalation**: Student sends `POST /users/{uid}` with `role: "admin"` -> `PERMISSION_DENIED`.
2. **Role Mutation via Update**: Student sends `PATCH /users/{uid}` modifying `role` to `"staff"` -> `PERMISSION_DENIED`.
3. **Ghost Field Injection (Shadow Update)**: Student creates `/enquiries/{id}` with extra field `isVerified: true` -> `PERMISSION_DENIED`.
4. **Spoofed Email Admin**: Unverified token (`email_verified: false`) with admin email attempts to read `/audit_logs` -> `PERMISSION_DENIED`.
5. **Cross-Tenant PII Read**: Student A attempts `GET /users/{studentB}/private/profile` -> `PERMISSION_DENIED`.
6. **Cross-Tenant Enquiry Scrape**: Student A runs `LIST /enquiries` without `ownerId == request.auth.uid` filter -> `PERMISSION_DENIED`.
7. **Owner ID Spoofing**: Student A creates `/service_requests/{id}` with `ownerId: studentB` -> `PERMISSION_DENIED`.
8. **Invalid ID Poisoning**: User creates `/enquiries/..%2Fevil` or 200-char ID -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: User creates `/enquiries/{id}` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
10. **Status Shortcutting**: Student creates `/service_requests/{id}` directly with `status: "Approved"` -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: Staff or student attempts `UPDATE` or `DELETE` on `/audit_logs/{id}` -> `PERMISSION_DENIED`.
12. **Unbounded Array / Payload Exhaustion**: User creates `/enquiries/{id}` with `citations` length > 10 or `question` length > 2000 -> `PERMISSION_DENIED`.
