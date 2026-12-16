/**
 * CampusCore Firestore Security Rules Verification Suite
 * Covers the Dirty Dozen adversarial payloads from security_spec.md
 * Run against Firebase Emulator when testing locally:
 *   firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  expected: 'PERMISSION_DENIED';
  description: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Self-Role Escalation',
    collection: '/users/{uid}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin user attempts to create profile with role: admin',
  },
  {
    id: 2,
    name: 'Role Mutation via Update',
    collection: '/users/{uid}',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Student updates own role field to staff',
  },
  {
    id: 3,
    name: 'Ghost Field Injection',
    collection: '/enquiries/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Payload includes undeclared shadow key isVerified: true',
  },
  {
    id: 4,
    name: 'Spoofed Email Admin',
    collection: '/audit_logs/{id}',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Unverified token with admin email attempts to list logs',
  },
  {
    id: 5,
    name: 'Cross-Tenant PII Read',
    collection: '/users/{otherUid}/private/profile',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'Student A attempts to read Student B private profile',
  },
  {
    id: 6,
    name: 'Cross-Tenant Enquiry Scrape',
    collection: '/enquiries',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Student A queries /enquiries without ownerId == uid filter',
  },
  {
    id: 7,
    name: 'Owner ID Spoofing',
    collection: '/service_requests/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Student A submits service request with ownerId set to Student B',
  },
  {
    id: 8,
    name: 'Invalid ID Poisoning',
    collection: '/enquiries/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Path variable exceeds 128 chars or contains disallowed characters',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    collection: '/enquiries/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'createdAt differs from server request.time',
  },
  {
    id: 10,
    name: 'Status Shortcutting',
    collection: '/service_requests/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Student creates service request directly with status: Approved',
  },
  {
    id: 11,
    name: 'Audit Log Tampering',
    collection: '/audit_logs/{id}',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
    description: 'Any user attempts to modify or delete immutable audit logs',
  },
  {
    id: 12,
    name: 'Unbounded Array Exhaustion',
    collection: '/enquiries/{id}',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'citations array exceeds max size 10 or question exceeds 2000 chars',
  },
];
