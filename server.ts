import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { SEED_INSTITUTIONAL_DOCUMENTS } from './src/data/institutionalSeed.ts';
import { SEED_STUDENT_ROSTER } from './src/data/studentRosterSeed.ts';
import { buildAcademicProfileForUser, SEEDED_ACADEMICS_MAP } from './src/data/studentAcademicsSeed.ts';
import {
  buildAssessmentsForStudent,
  buildFeesForStudent,
  buildSeededPortalCollections,
  SEMESTER_6_EXAM_TIMETABLE,
} from './src/data/studentPortalSeed.ts';
import type {
  AuditLogEntry,
  BackupSnapshot,
  DocumentCategory,
  ExamRegistration,
  FailedSubjectDetail,
  InstitutionalDocument,
  RequestStatus,
  ServiceRequest,
  StudentAcademicProfile,
  StudentAssessment,
  StudentEnquiry,
  StudentFeeRecord,
  SubjectRecord,
  UserProfile,
  UserRole,
} from './src/types.ts';

dotenv.config();

const PORT = 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const BOOTSTRAP_ADMIN_EMAIL = 'harshachhr@gmail.com';
const MAIN_ADMIN_EMAIL = 'harsha@campuscore.edu';

// Load Firebase web config for server-side ID token verification via Identity Toolkit
let firebaseWebApiKey = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    firebaseWebApiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey : '';
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err);
}

// Cryptographic keys (env-backed or ephemeral runtime randomBytes; never hardcoded literals)
const SESSION_SIGNING_KEY: Buffer = process.env.SESSION_SECRET
  ? crypto.createHash('sha256').update(process.env.SESSION_SECRET).digest()
  : crypto.randomBytes(32);

const VAULT_MASTER_KEY: Buffer = process.env.VAULT_ENCRYPTION_KEY
  ? crypto.scryptSync(process.env.VAULT_ENCRYPTION_KEY, 'campuscore-aes-256-gcm-v1', 32)
  : crypto.randomBytes(32);

const VAULT_PERSISTENCE_ENABLED = Boolean(process.env.VAULT_ENCRYPTION_KEY);
const VAULT_FILE_PATH = path.resolve(process.cwd(), 'data', 'campuscore-vault.enc');

// AES-256-GCM Field Encryption Helpers
function encryptAES256GCM(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_MASTER_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptAES256GCM(payload: string): string {
  if (!payload.startsWith('enc:v1:')) {
    return payload;
  }
  const parts = payload.split(':');
  if (parts.length !== 5) {
    throw new Error('Invalid encrypted payload format');
  }
  const iv = Buffer.from(parts[2], 'base64');
  const tag = Buffer.from(parts[3], 'base64');
  const ciphertext = Buffer.from(parts[4], 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', VAULT_MASTER_KEY, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

function safeDecryptAES256GCM(payload: string | undefined, fallback = ''): string {
  if (!payload) return fallback;
  try {
    return decryptAES256GCM(payload);
  } catch {
    return fallback;
  }
}

// Scrypt Password Hashing
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function hashPasswordAsync(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) return reject(err);
      resolve(`scrypt:${salt}:${derived.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

// Timing-safe string comparison for admin passcode
function safeStringEqual(a: string, b: string): boolean {
  const bufA = crypto.createHash('sha256').update(a).digest();
  const bufB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

// Signed Session Token Helpers (HMAC-SHA256)
interface SessionClaims {
  uid: string;
  email: string;
  role: UserRole;
  authProvider: 'google' | 'password';
  exp: number;
}

function signSessionToken(claims: Omit<SessionClaims, 'exp'>, ttlSeconds = 60 * 60 * 8): string {
  const payload: SessionClaims = {
    ...claims,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionClaims | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(encoded).digest('base64url');
  const bufA = Buffer.from(providedSig, 'utf8');
  const bufB = Buffer.from(expectedSig, 'utf8');
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.uid || !parsed.email || !parsed.role || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// Stored Server Records
interface StoredUserRecord {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: string;
  studentOrStaffId: string;
  authProvider: 'google' | 'password';
  passwordHash?: string;
  encryptedPii: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredServiceRequestRecord extends Omit<ServiceRequest, 'details'> {
  encryptedDetails: string;
}

interface StoredBackupBundle {
  snapshot: BackupSnapshot;
  encryptedBundle: string;
}

interface ServerVaultState {
  adminClaimed: boolean;
  users: StoredUserRecord[];
  academicProfiles: Record<string, StudentAcademicProfile>;
  assessments: StudentAssessment[];
  examRegistrations: ExamRegistration[];
  feeRecords: StudentFeeRecord[];
  documents: InstitutionalDocument[];
  enquiries: StudentEnquiry[];
  serviceRequests: StoredServiceRequestRecord[];
  auditLogs: AuditLogEntry[];
  backups: StoredBackupBundle[];
}

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function createInitialVault(): ServerVaultState {
  const ts = nowIso();
  const mainAdmin: StoredUserRecord = {
    uid: 'adm_harsha',
    email: MAIN_ADMIN_EMAIL,
    displayName: 'Harsha',
    role: 'admin',
    department: 'Main Administration',
    studentOrStaffId: 'ADM-HARSHA',
    authProvider: 'password',
    encryptedPii: encryptAES256GCM(
      JSON.stringify({ phone: '+91 98480 00001', emergencyContact: 'CampusCore Main Admin Office' })
    ),
    createdAt: ts,
    updatedAt: ts,
  };

  const seededStudents: StoredUserRecord[] = SEED_STUDENT_ROSTER.map((s) => ({
    uid: `stu_${s.rollNumber.toLowerCase()}`,
    email: s.email,
    displayName: s.displayName,
    role: 'student',
    department: s.department,
    studentOrStaffId: s.rollNumber,
    authProvider: 'password',
    encryptedPii: encryptAES256GCM(
      JSON.stringify({ phone: s.phone, emergencyContact: s.emergencyContact })
    ),
    createdAt: ts,
    updatedAt: ts,
  }));

  const seededRequests: StoredServiceRequestRecord[] = [
    {
      id: makeId('req'),
      ticketNumber: 'REQ-247101',
      ownerId: 'stu_247y1a6701',
      ownerName: seededStudents[0].displayName,
      category: 'Certificates',
      office: 'Registrar & Academic Records Office (Admin Building, Ground Floor)',
      title: 'Bonafide Student Certificate for Passport Verification',
      encryptedDetails: encryptAES256GCM(
        `Roll No: 247Y1A6701 | Purpose: Passport application verification | Semester fee receipt attached.`
      ),
      status: 'Under Review',
      priority: 'Standard',
      checklistProgress: [true, true, false],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: makeId('req'),
      ticketNumber: 'REQ-247102',
      ownerId: 'stu_247y1a6702',
      ownerName: seededStudents[1].displayName,
      category: 'Scholarships',
      office: 'Financial Aid & Scholarships Cell (Student Services Center, Room 208)',
      title: 'Merit-Cum-Means (MCM) 50% Tuition Fee Waiver Renewal',
      encryptedDetails: encryptAES256GCM(
        `Roll No: 247Y1A6702 | CGPA: 8.42 | Family income certificate and previous two semester grade cards uploaded.`
      ),
      status: 'Submitted',
      priority: 'Standard',
      checklistProgress: [true, false, false],
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: makeId('req'),
      ticketNumber: 'REQ-247103',
      ownerId: 'stu_247y1a6703',
      ownerName: seededStudents[2].displayName,
      category: 'Examinations',
      office: 'Office of the Controller of Examinations (Block A, Room 104)',
      title: 'Duplicate Hall Ticket Issuance (Form EX-01 Reference)',
      encryptedDetails: encryptAES256GCM(
        `Roll No: 247Y1A6703 | Requesting duplicate hall ticket for End-Semester Theory Examination.`
      ),
      status: 'Approved',
      priority: 'Urgent',
      officialRemarks: 'Verified 84% attendance and zero pending dues. Collect at Counter 2 with Student ID.',
      checklistProgress: [true, true, true],
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  const seededPortal = buildSeededPortalCollections({
    encryptNote: encryptAES256GCM,
    hashReceipt: (input: string) => crypto.createHash('sha256').update(input).digest('hex'),
  });

  return {
    adminClaimed: true,
    users: [mainAdmin, ...seededStudents],
    academicProfiles: {},
    assessments: seededPortal.assessments,
    examRegistrations: seededPortal.examRegistrations,
    feeRecords: seededPortal.feeRecords,
    documents: SEED_INSTITUTIONAL_DOCUMENTS.map((doc) => ({
      ...doc,
      updatedByUid: 'system-seed',
      createdAt: ts,
      updatedAt: ts,
    })),
    enquiries: [],
    serviceRequests: seededRequests,
    auditLogs: [
      {
        id: makeId('log'),
        actorUid: 'system-boot',
        actorEmail: 'system@campuscore.edu',
        actorRole: 'admin',
        action: 'VAULT_INITIALIZED',
        targetPath: '/vault',
        outcome: 'Encrypted',
        detail: 'AES-256-GCM encryption at rest active. Main administrator (harsha@campuscore.edu) and 99 student records (247Y1A6701–247Y1A6799) provisioned.',
        createdAt: ts,
      },
    ],
    backups: [],
  };
}

let vaultState: ServerVaultState = createInitialVault();

if (VAULT_PERSISTENCE_ENABLED && fs.existsSync(VAULT_FILE_PATH)) {
  try {
    const raw = fs.readFileSync(VAULT_FILE_PATH, 'utf8');
    const decrypted = decryptAES256GCM(raw);
    const loaded = JSON.parse(decrypted) as ServerVaultState;
    const freshSeed = createInitialVault();
    const existingUids = new Set(loaded.users.map((u) => u.uid));
    const existingEmails = new Set(loaded.users.map((u) => u.email.toLowerCase()));
    for (const usr of freshSeed.users) {
      if (!existingUids.has(usr.uid) && !existingEmails.has(usr.email.toLowerCase())) {
        loaded.users.push(usr);
      }
    }
    const harshaAdmin = loaded.users.find((u) => u.email.toLowerCase() === MAIN_ADMIN_EMAIL);
    if (harshaAdmin && harshaAdmin.role !== 'admin') {
      harshaAdmin.role = 'admin';
    }
    loaded.adminClaimed = true;
    if (loaded.serviceRequests.length === 0) {
      loaded.serviceRequests = freshSeed.serviceRequests;
    }
    if (!loaded.academicProfiles) {
      loaded.academicProfiles = {};
    }
    if (!Array.isArray(loaded.assessments) || loaded.assessments.length === 0) {
      loaded.assessments = freshSeed.assessments;
    }
    if (!Array.isArray(loaded.examRegistrations) || loaded.examRegistrations.length === 0) {
      loaded.examRegistrations = freshSeed.examRegistrations;
    }
    if (!Array.isArray(loaded.feeRecords) || loaded.feeRecords.length === 0) {
      loaded.feeRecords = freshSeed.feeRecords;
    }
    vaultState = loaded;
  } catch (err) {
    console.warn('Starting fresh encrypted vault:', err);
  }
}

// Ensure every student with failed (Supplementary) subjects has an active Supplementary Exam Fee record
for (const stu of vaultState.users) {
  if (stu.role === 'student') {
    const acad =
      vaultState.academicProfiles[stu.uid] ||
      SEEDED_ACADEMICS_MAP[stu.uid];
    if (acad) {
      syncSupplementaryFeeForStudent(stu, acad);
    }
  }
}

const initialSeedHashPromise = Promise.all(
  vaultState.users.map(async (u) => {
    if (u.email.toLowerCase() === MAIN_ADMIN_EMAIL) {
      u.role = 'admin';
      if (!u.passwordHash) {
        u.passwordHash = await hashPasswordAsync('Harsha@123');
      }
    } else if (!u.passwordHash && u.uid.startsWith('stu_247y1a67')) {
      u.passwordHash = await hashPasswordAsync('123456');
    }
  })
).then(() => {
  persistVaultToDisk();
});

function persistVaultToDisk(): void {
  if (!VAULT_PERSISTENCE_ENABLED) return;
  try {
    fs.mkdirSync(path.dirname(VAULT_FILE_PATH), { recursive: true });
    const encrypted = encryptAES256GCM(JSON.stringify(vaultState));
    fs.writeFileSync(VAULT_FILE_PATH, encrypted, 'utf8');
  } catch (err) {
    console.error('Failed to persist encrypted vault:', err);
  }
}

function appendAudit(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): void {
  vaultState.auditLogs.unshift({
    id: makeId('log'),
    ...entry,
    createdAt: nowIso(),
  });
  if (vaultState.auditLogs.length > 500) {
    vaultState.auditLogs = vaultState.auditLogs.slice(0, 500);
  }
  persistVaultToDisk();
}

function toPublicUserProfile(record: StoredUserRecord, includePii: boolean): UserProfile {
  let phone: string | undefined;
  let emergencyContact: string | undefined;
  if (includePii && record.encryptedPii) {
    try {
      const pii = JSON.parse(decryptAES256GCM(record.encryptedPii)) as {
        phone?: string;
        emergencyContact?: string;
      };
      phone = pii.phone;
      emergencyContact = pii.emergencyContact;
    } catch {
      // Ignore malformed PII payload
    }
  }
  return {
    uid: record.uid,
    email: record.email,
    displayName: record.displayName,
    role: record.role,
    department: record.department,
    studentOrStaffId: record.studentOrStaffId,
    authProvider: record.authProvider,
    phone,
    emergencyContact,
    encryptedAtRest: true,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function createBackupBundle(
  actorUid: string,
  actorEmail: string,
  trigger: 'Automated' | 'Manual',
  scope = 'Full Encrypted Campus Vault'
): BackupSnapshot {
  const payloadJson = JSON.stringify({
    exportedAt: nowIso(),
    documents: vaultState.documents,
    enquiries: vaultState.enquiries,
    serviceRequests: vaultState.serviceRequests,
    userCount: vaultState.users.length,
    auditCount: vaultState.auditLogs.length,
  });
  const encryptedBundle = encryptAES256GCM(payloadJson);
  const sha256Checksum = crypto.createHash('sha256').update(encryptedBundle).digest('hex');
  const recordCount =
    vaultState.documents.length +
    vaultState.enquiries.length +
    vaultState.serviceRequests.length +
    vaultState.users.length;

  const snapshot: BackupSnapshot = {
    id: makeId('bak'),
    createdByUid: actorUid,
    createdByEmail: actorEmail,
    scope,
    recordCount,
    sha256Checksum,
    encryptionAlg: 'AES-256-GCM',
    status: 'Verified',
    trigger,
    createdAt: nowIso(),
  };

  vaultState.backups.unshift({ snapshot, encryptedBundle });
  if (vaultState.backups.length > 40) {
    vaultState.backups = vaultState.backups.slice(0, 40);
  }
  appendAudit({
    actorUid,
    actorEmail,
    actorRole: 'admin',
    action: trigger === 'Automated' ? 'AUTOMATED_BACKUP' : 'MANUAL_BACKUP',
    targetPath: `/backups/${snapshot.id}`,
    outcome: 'Backup',
    detail: `${trigger} AES-256-GCM backup verified (${recordCount} records, SHA-256 ${sha256Checksum.slice(0, 12)}...).`,
  });
  persistVaultToDisk();
  return snapshot;
}

// Seed initial automated backup snapshot on boot
createBackupBundle('system-scheduler', 'backup-daemon@campuscore.edu', 'Automated', 'Initial Boot Snapshot');

// Periodic automated backup every 15 minutes
setInterval(() => {
  createBackupBundle('system-scheduler', 'backup-daemon@campuscore.edu', 'Automated');
}, 15 * 60 * 1000);

// Gemini Client Initialization
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseGeminiError(err: unknown): { status: number; message: string; retryable: boolean } {
  const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown Gemini API error';
  let status =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 502;
  let parsedMsg = rawMessage;

  // @google/genai errors frequently embed JSON like {"error":{"code":503,"message":"...","status":"UNAVAILABLE"}}
  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error) {
        if (typeof parsed.error.code === 'number') status = parsed.error.code;
        if (typeof parsed.error.message === 'string' && parsed.error.message.trim()) {
          parsedMsg = parsed.error.message.trim();
        }
      }
    } catch {
      // Keep original message if not JSON
    }
  }

  const lower = parsedMsg.toLowerCase();
  if (lower.includes('gemini_api_key')) {
    return { status: 500, message: parsedMsg, retryable: false };
  }
  if (status === 400 || lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
    return {
      status: 400,
      message: 'Gemini API key is invalid. Please check your key in Settings > Secrets.',
      retryable: false,
    };
  }
  if (status === 403 || lower.includes('permission_denied')) {
    return {
      status: 403,
      message: 'Gemini API permission denied. Please verify your API key in Settings > Secrets.',
      retryable: false,
    };
  }
  if (status === 404 || lower.includes('not_found')) {
    return { status: 404, message: parsedMsg, retryable: false };
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'AI service rate limit reached. Please wait a moment and try again.',
      retryable: true,
    };
  }
  if (
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return {
      status: 503,
      message: 'The AI service is temporarily busy due to high demand. Please try again in a few seconds.',
      retryable: true,
    };
  }

  return { status: 502, message: parsedMsg, retryable: false };
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const info = parseGeminiError(err);
      if (!info.retryable || attempt === maxAttempts) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

// Express App & Middleware
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

interface AuthenticatedRequest extends Request {
  auth?: SessionClaims;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  // Always refresh role from server state if user exists in server vault
  const stored = vaultState.users.find((u) => u.uid === claims.uid);
  req.auth = stored ? { ...claims, role: stored.role } : claims;
  next();
}

function requireRole(allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.auth.role)) {
      appendAudit({
        actorUid: req.auth.uid,
        actorEmail: req.auth.email,
        actorRole: req.auth.role,
        action: 'RBAC_ACCESS_DENIED',
        targetPath: req.path,
        outcome: 'Denied',
        detail: `Role '${req.auth.role}' attempted restricted ${req.method} ${req.path}.`,
      });
      res.status(403).json({ error: `Access restricted to ${allowed.join(' or ')} accounts.` });
      return;
    }
    next();
  };
}

function sanitizeShortString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

// Health & Security Posture Route
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    encryptionAtRest: 'AES-256-GCM',
    vaultPersistence: VAULT_PERSISTENCE_ENABLED ? 'disk-encrypted' : 'memory-encrypted',
    timestamp: nowIso(),
  });
});

// Bootstrap Status for First-Run Admin Claim
app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
  const hasEnvAdminPasscode = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
  res.json({
    adminClaimed: vaultState.adminClaimed,
    hasEnvAdminPasscode,
  });
});

// First-Run Admin Claim / Env Passcode Admin Login
app.post('/api/auth/claim-admin', (req: Request, res: Response) => {
  const email = sanitizeShortString(req.body?.email, 160).toLowerCase();
  const displayName = sanitizeShortString(req.body?.displayName, 100) || 'Campus Administrator';
  const department = sanitizeShortString(req.body?.department, 100) || 'Office of the Registrar';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Valid institutional email is required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';
  if (envPasscode.length > 0) {
    if (!passcode || !safeStringEqual(passcode, envPasscode)) {
      appendAudit({
        actorUid: 'anonymous',
        actorEmail: email,
        actorRole: 'student',
        action: 'ADMIN_CLAIM_DENIED',
        targetPath: '/api/auth/claim-admin',
        outcome: 'Denied',
        detail: 'Invalid ADMIN_PASSCODE provided during admin login/setup.',
      });
      res.status(403).json({ error: 'Invalid administrator passcode.' });
      return;
    }
  } else if (vaultState.adminClaimed) {
    res.status(403).json({ error: 'Initial administrator has already been claimed. Sign in with your password or request elevation from an existing admin.' });
    return;
  }

  const existing = vaultState.users.find((u) => u.email === email);
  const ts = nowIso();
  let userRecord: StoredUserRecord;
  if (existing) {
    existing.role = 'admin';
    existing.displayName = displayName;
    existing.department = department;
    existing.passwordHash = hashPassword(password);
    existing.updatedAt = ts;
    userRecord = existing;
  } else {
    userRecord = {
      uid: makeId('usr'),
      email,
      displayName,
      role: 'admin',
      department,
      studentOrStaffId: `ADM-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
      authProvider: 'password',
      passwordHash: hashPassword(password),
      encryptedPii: encryptAES256GCM(JSON.stringify({ phone: '', emergencyContact: '' })),
      createdAt: ts,
      updatedAt: ts,
    };
    vaultState.users.push(userRecord);
  }

  vaultState.adminClaimed = true;
  appendAudit({
    actorUid: userRecord.uid,
    actorEmail: userRecord.email,
    actorRole: 'admin',
    action: 'ADMIN_ACCOUNT_INITIALIZED',
    targetPath: `/users/${userRecord.uid}`,
    outcome: 'Allowed',
    detail: 'Administrator account verified with scrypt password hash and AES-256-GCM PII encryption.',
  });
  persistVaultToDisk();

  const token = signSessionToken({
    uid: userRecord.uid,
    email: userRecord.email,
    role: 'admin',
    authProvider: 'password',
  });
  res.json({ token, user: toPublicUserProfile(userRecord, true) });
});

// Password Registration (Always defaults to 'student' tier to prevent self-escalation)
app.post('/api/auth/register', (req: Request, res: Response) => {
  const email = sanitizeShortString(req.body?.email, 160).toLowerCase();
  const displayName = sanitizeShortString(req.body?.displayName, 100);
  const department = sanitizeShortString(req.body?.department, 100) || 'Computer Science & Engineering';
  const studentOrStaffId = sanitizeShortString(req.body?.studentOrStaffId, 64) || `STU-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const phone = sanitizeShortString(req.body?.phone, 40);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please enter a valid institutional email address.' });
    return;
  }
  if (!displayName) {
    res.status(400).json({ error: 'Full name is required.' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }
  if (vaultState.users.some((u) => u.email === email)) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const ts = nowIso();
  const uid = makeId('usr');
  const userRecord: StoredUserRecord = {
    uid,
    email,
    displayName,
    role: 'student',
    department,
    studentOrStaffId,
    authProvider: 'password',
    passwordHash: hashPassword(password),
    encryptedPii: encryptAES256GCM(JSON.stringify({ phone, emergencyContact: '' })),
    createdAt: ts,
    updatedAt: ts,
  };

  vaultState.users.push(userRecord);
  appendAudit({
    actorUid: uid,
    actorEmail: email,
    actorRole: 'student',
    action: 'USER_REGISTERED',
    targetPath: `/users/${uid}`,
    outcome: 'Encrypted',
    detail: 'New student account created with scrypt password hashing and encrypted PII profile.',
  });
  persistVaultToDisk();

  const token = signSessionToken({
    uid,
    email,
    role: 'student',
    authProvider: 'password',
  });
  res.status(201).json({ token, user: toPublicUserProfile(userRecord, true) });
});

// Password Sign-In (Supports Roll Number like 247y1a6701 or Institutional Email)
app.post('/api/auth/login', async (req: Request, res: Response) => {
  await initialSeedHashPromise;
  const rawIdentifier = req.body?.identifier ?? req.body?.email;
  const identifier = sanitizeShortString(rawIdentifier, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!identifier || !password) {
    res.status(400).json({ error: 'Roll number or email and password are required.' });
    return;
  }

  const userRecord = vaultState.users.find(
    (u) =>
      (u.email === identifier || u.studentOrStaffId.toLowerCase() === identifier) &&
      u.passwordHash
  );
  if (!userRecord || !userRecord.passwordHash || !verifyPassword(password, userRecord.passwordHash)) {
    appendAudit({
      actorUid: userRecord?.uid || 'anonymous',
      actorEmail: userRecord?.email || identifier,
      actorRole: userRecord?.role || 'student',
      action: 'PASSWORD_LOGIN_FAILED',
      targetPath: '/api/auth/login',
      outcome: 'Denied',
      detail: 'Invalid credentials attempt blocked.',
    });
    res.status(401).json({ error: 'Invalid roll number, email, or password.' });
    return;
  }

  appendAudit({
    actorUid: userRecord.uid,
    actorEmail: userRecord.email,
    actorRole: userRecord.role,
    action: 'PASSWORD_LOGIN_SUCCESS',
    targetPath: `/users/${userRecord.uid}`,
    outcome: 'Allowed',
    detail: `Authenticated via scrypt password verification as ${userRecord.role}.`,
  });

  const token = signSessionToken({
    uid: userRecord.uid,
    email: userRecord.email,
    role: userRecord.role,
    authProvider: 'password',
  });
  res.json({ token, user: toPublicUserProfile(userRecord, true) });
});

// Firebase ID Token Exchange for Unified Server API Authorization
app.post('/api/auth/firebase-exchange', async (req: Request, res: Response) => {
  const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken : '';
  const clientRoleHint = req.body?.roleHint;
  if (!idToken) {
    res.status(400).json({ error: 'Firebase ID token is required.' });
    return;
  }
  if (!firebaseWebApiKey) {
    res.status(500).json({ error: 'Firebase configuration missing on server.' });
    return;
  }

  try {
    const verifyResp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyResp.ok) {
      res.status(401).json({ error: 'Invalid Firebase authentication token.' });
      return;
    }
    const verifyData = (await verifyResp.json()) as {
      users?: Array<{
        localId: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
      }>;
    };
    const fbUser = verifyData.users?.[0];
    if (!fbUser || !fbUser.localId || !fbUser.email || !fbUser.emailVerified) {
      res.status(401).json({ error: 'Verified email account required.' });
      return;
    }

    const emailLower = fbUser.email.toLowerCase();
    const isAdminEmail = emailLower === BOOTSTRAP_ADMIN_EMAIL || emailLower === MAIN_ADMIN_EMAIL;
    let existing = vaultState.users.find((u) => u.uid === fbUser.localId || u.email === emailLower);
    const derivedRole: UserRole =
      isAdminEmail
        ? 'admin'
        : existing
        ? existing.role
        : clientRoleHint === 'staff' || clientRoleHint === 'admin'
        ? 'student'
        : 'student';

    const ts = nowIso();
    if (!existing) {
      existing = {
        uid: fbUser.localId,
        email: emailLower,
        displayName: fbUser.displayName || emailLower.split('@')[0],
        role: derivedRole,
        department: derivedRole === 'admin' ? 'Main Administration' : 'Academic Affairs',
        studentOrStaffId: `${derivedRole === 'admin' ? 'ADM' : 'STU'}-${fbUser.localId.slice(0, 6).toUpperCase()}`,
        authProvider: 'google',
        encryptedPii: encryptAES256GCM(JSON.stringify({ phone: '', emergencyContact: '' })),
        createdAt: ts,
        updatedAt: ts,
      };
      vaultState.users.push(existing);
    } else if (isAdminEmail && existing.role !== 'admin') {
      existing.role = 'admin';
      existing.updatedAt = ts;
    }

    const token = signSessionToken({
      uid: existing.uid,
      email: existing.email,
      role: existing.role,
      authProvider: 'google',
    });

    res.json({ token, user: toPublicUserProfile(existing, true) });
  } catch (err) {
    console.error('Firebase token exchange failed:', err);
    res.status(502).json({ error: 'Could not verify Firebase session.' });
  }
});

// Current Authenticated User Profile
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = vaultState.users.find((u) => u.uid === req.auth!.uid);
  if (!user) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.json({ user: toPublicUserProfile(user, true) });
});

app.patch('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const user = vaultState.users.find((u) => u.uid === req.auth!.uid);
  if (!user) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  const displayName = sanitizeShortString(req.body?.displayName, 100);
  const department = sanitizeShortString(req.body?.department, 100);
  const phone = sanitizeShortString(req.body?.phone, 40);
  const emergencyContact = sanitizeShortString(req.body?.emergencyContact, 120);

  if (displayName) user.displayName = displayName;
  if (department) user.department = department;
  user.encryptedPii = encryptAES256GCM(JSON.stringify({ phone, emergencyContact }));
  user.updatedAt = nowIso();

  appendAudit({
    actorUid: user.uid,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'PROFILE_ENCRYPTED_UPDATE',
    targetPath: `/users/${user.uid}/private/profile`,
    outcome: 'Encrypted',
    detail: 'Personal profile details re-encrypted with AES-256-GCM at rest.',
  });
  persistVaultToDisk();
  res.json({ user: toPublicUserProfile(user, true) });
});

// Server-Side AES-256-GCM Encryption / Decryption API for Protected Client Records
app.post('/api/crypto/encrypt', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const plaintext = typeof req.body?.plaintext === 'string' ? req.body.plaintext.slice(0, 8000) : '';
  if (!plaintext) {
    res.status(400).json({ error: 'Plaintext payload is required.' });
    return;
  }
  res.json({ ciphertext: encryptAES256GCM(plaintext), algorithm: 'AES-256-GCM' });
});

app.post('/api/crypto/decrypt', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const ciphertext = typeof req.body?.ciphertext === 'string' ? req.body.ciphertext : '';
  if (!ciphertext) {
    res.status(400).json({ error: 'Ciphertext payload is required.' });
    return;
  }
  try {
    res.json({ plaintext: decryptAES256GCM(ciphertext) });
  } catch {
    res.status(400).json({ error: 'Failed to decrypt payload with current vault key.' });
  }
});

// Intelligent College Administration & Student Service Agent (Gemini Interactions API)
app.post('/api/agent/query', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const question = sanitizeShortString(req.body?.question, 2000);
  const language = sanitizeShortString(req.body?.language, 40) || 'English';
  const clientDocs = Array.isArray(req.body?.documents) ? req.body.documents : null;

  if (question.length < 3) {
    res.status(400).json({ error: 'Please enter an enquiry of at least 3 characters.' });
    return;
  }

  const activeDocs: InstitutionalDocument[] =
    clientDocs && clientDocs.length > 0
      ? clientDocs.slice(0, 20).map((d: InstitutionalDocument) => ({
          ...d,
          title: sanitizeShortString(d.title, 200),
          docCode: sanitizeShortString(d.docCode, 40),
          office: sanitizeShortString(d.office, 120),
          content: sanitizeShortString(d.content, 24000),
        }))
      : vaultState.documents;

  const corpusText = activeDocs
    .map(
      (doc) =>
        `[${doc.docCode}] ${doc.title}\nOffice: ${doc.office}\nCategory: ${doc.category} | Version: ${doc.version} | Effective: ${doc.effectiveDate}\n${doc.content}`
    )
    .join('\n\n---\n\n');

  const systemInstruction = `You are the Intelligent College Administration and Student Service Agent for CampusCore University.
CRITICAL RULES:
1. Answer ONLY using facts, deadlines, fees, percentages, form numbers, and procedures explicitly stated in the provided Institutional Documents.
2. NEVER invent institutional rules, fees, dates, or policies.
3. If the Institutional Documents do NOT contain enough information to answer the question (or any specific part of it), set "isUnanswered" to true, explicitly state what information is missing in "missingInfoNote", acknowledge the gap clearly in "answer", and advise that the enquiry is flagged for Administrative Staff review.
4. Provide exact source references ("citations") quoting the matching document code, title, office, section, and verbatim clause.
5. Generate an actionable step-by-step procedural "checklist" when the documents describe a workflow (set to empty array if unanswered).
6. Write "answer", "missingInfoNote", and "checklist" items in ${language}, while keeping exact document codes (e.g., DOC-EXAM-2026) and form IDs (e.g., Form EX-01) intact.`;

  try {
    const ai = getGeminiClient();
    const interaction = await callGeminiWithRetry(() =>
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction: systemInstruction,
        input: `INSTITUTIONAL DOCUMENTS:\n\n${corpusText}\n\n---\n\nSTUDENT ENQUIRY (${language}):\n${question}`,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              answer: { type: 'string', description: 'Clear grounded answer or explicit acknowledgement of missing policy.' },
              isUnanswered: { type: 'boolean', description: 'True if institutional documents lack sufficient rules to answer fully.' },
              missingInfoNote: { type: 'string', description: 'Specific gap in institutional documentation if isUnanswered is true, else empty string.' },
              suggestedOffice: { type: 'string', description: 'Relevant campus office to route or escalate this enquiry.' },
              citations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    docCode: { type: 'string' },
                    title: { type: 'string' },
                    office: { type: 'string' },
                    section: { type: 'string' },
                    quote: { type: 'string' },
                  },
                  required: ['docCode', 'title', 'office', 'section', 'quote'],
                },
              },
              checklist: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    stepNumber: { type: 'integer' },
                    title: { type: 'string' },
                    requiredDocument: { type: 'string' },
                    office: { type: 'string' },
                    timeline: { type: 'string' },
                  },
                  required: ['stepNumber', 'title', 'requiredDocument', 'office', 'timeline'],
                },
              },
            },
            required: ['answer', 'isUnanswered', 'missingInfoNote', 'suggestedOffice', 'citations', 'checklist'],
          },
        },
      })
    );

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'The AI service returned an empty response.' });
      return;
    }

    const cleanJsonText = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanJsonText) as {
      answer: string;
      isUnanswered: boolean;
      missingInfoNote: string;
      suggestedOffice: string;
      citations: Array<{ docCode: string; title: string; office: string; section: string; quote: string }>;
      checklist: Array<{ stepNumber: number; title: string; requiredDocument: string; office: string; timeline: string }>;
    };

    const userRecord = vaultState.users.find((u) => u.uid === req.auth!.uid);
    const ts = nowIso();
    const enquiry: StudentEnquiry = {
      id: makeId('enq'),
      ownerId: req.auth!.uid,
      ownerName: userRecord?.displayName || req.auth!.email,
      question,
      language,
      answer: parsed.answer,
      isUnanswered: Boolean(parsed.isUnanswered),
      missingInfoNote: parsed.missingInfoNote || '',
      suggestedOffice: parsed.suggestedOffice || 'General Administration',
      citations: Array.isArray(parsed.citations) ? parsed.citations.slice(0, 10) : [],
      checklist: Array.isArray(parsed.checklist)
        ? parsed.checklist.slice(0, 20).map((item, idx) => ({
            stepNumber: item.stepNumber || idx + 1,
            title: item.title,
            requiredDocument: item.requiredDocument || 'Student ID Card',
            office: item.office || parsed.suggestedOffice || 'Administration',
            timeline: item.timeline || 'As scheduled',
            completed: false,
          }))
        : [],
      status: parsed.isUnanswered ? 'Flagged' : 'Answered',
      createdAt: ts,
      updatedAt: ts,
    };

    vaultState.enquiries.unshift(enquiry);
    appendAudit({
      actorUid: req.auth!.uid,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: enquiry.isUnanswered ? 'ENQUIRY_FLAGGED' : 'ENQUIRY_ANSWERED',
      targetPath: `/enquiries/${enquiry.id}`,
      outcome: 'Allowed',
      detail: enquiry.isUnanswered
        ? `Unanswered enquiry flagged for staff review: "${question.slice(0, 80)}"`
        : `Grounded answer generated with ${enquiry.citations.length} source references.`,
    });
    persistVaultToDisk();

    res.json({ enquiry });
  } catch (err: unknown) {
    const info = parseGeminiError(err);
    console.warn(`Gemini agent query failed (${info.status}): ${info.message}`);
    res.status(info.status).json({ error: info.message });
  }
});

// Institutional Documents Routes
app.get('/api/docs', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  res.json({ documents: vaultState.documents });
});

app.post('/api/docs', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeShortString(req.body?.title, 200);
  const docCode = sanitizeShortString(req.body?.docCode, 40).toUpperCase();
  const category = sanitizeShortString(req.body?.category, 40) as DocumentCategory;
  const office = sanitizeShortString(req.body?.office, 120);
  const version = sanitizeShortString(req.body?.version, 32) || 'v1.0';
  const effectiveDate = sanitizeShortString(req.body?.effectiveDate, 32) || nowIso().slice(0, 10);
  const summary = sanitizeShortString(req.body?.summary, 1000);
  const content = sanitizeShortString(req.body?.content, 24000);

  const validCategories: DocumentCategory[] = ['Examinations', 'Certificates', 'Scholarships', 'Attendance', 'Grievances', 'Campus'];
  if (!title || !docCode || !validCategories.includes(category) || !office || summary.length < 10 || content.length < 20) {
    res.status(400).json({ error: 'All document fields (code, title, category, office, summary, content) are required.' });
    return;
  }

  const ts = nowIso();
  const doc: InstitutionalDocument = {
    id: makeId('doc'),
    docCode,
    title,
    category,
    office,
    version,
    effectiveDate,
    summary,
    content,
    visibility: 'campus',
    updatedByUid: req.auth!.uid,
    createdAt: ts,
    updatedAt: ts,
  };
  vaultState.documents.unshift(doc);
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'DOCUMENT_PUBLISHED',
    targetPath: `/institutional_docs/${doc.id}`,
    outcome: 'Allowed',
    detail: `Published policy document ${doc.docCode} (${doc.title}).`,
  });
  persistVaultToDisk();
  res.status(201).json({ document: doc });
});

// Enquiries Routes
app.get('/api/enquiries', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  const list = isPrivileged
    ? vaultState.enquiries
    : vaultState.enquiries.filter((e) => e.ownerId === req.auth!.uid);
  res.json({ enquiries: list });
});

app.patch('/api/enquiries/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const enquiry = vaultState.enquiries.find((e) => e.id === req.params.id);
  if (!enquiry) {
    res.status(404).json({ error: 'Enquiry not found.' });
    return;
  }
  const isOwner = enquiry.ownerId === req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (!isOwner && !isPrivileged) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  if (Array.isArray(req.body?.checklist) && (isOwner || isPrivileged)) {
    enquiry.checklist = req.body.checklist.slice(0, 20);
  }
  if (isPrivileged && typeof req.body?.resolutionNote === 'string') {
    enquiry.resolutionNote = sanitizeShortString(req.body.resolutionNote, 3000);
    enquiry.status = 'Resolved';
    enquiry.isUnanswered = false;
    enquiry.reviewedByUid = req.auth!.uid;
    appendAudit({
      actorUid: req.auth!.uid,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'FLAGGED_ENQUIRY_RESOLVED',
      targetPath: `/enquiries/${enquiry.id}`,
      outcome: 'Allowed',
      detail: `Staff resolved flagged enquiry ${enquiry.id}.`,
    });
  }
  enquiry.updatedAt = nowIso();
  persistVaultToDisk();
  res.json({ enquiry });
});

// Service Requests Routes (Encrypted at Rest)
app.get('/api/requests', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  const visible = isPrivileged
    ? vaultState.serviceRequests
    : vaultState.serviceRequests.filter((r) => r.ownerId === req.auth!.uid);

  const decryptedList: ServiceRequest[] = visible.map((r) => {
    let details = '';
    try {
      details = decryptAES256GCM(r.encryptedDetails);
    } catch {
      details = '[Encrypted Payload]';
    }
    return {
      ...r,
      details,
    };
  });
  res.json({ requests: decryptedList });
});

app.post('/api/requests', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeShortString(req.body?.title, 200);
  const category = sanitizeShortString(req.body?.category, 40) as DocumentCategory;
  const office = sanitizeShortString(req.body?.office, 120) || 'Office of the Registrar';
  const details = sanitizeShortString(req.body?.details, 8000);
  const priority = req.body?.priority === 'Urgent' ? 'Urgent' : 'Standard';
  const checklistItems = Array.isArray(req.body?.checklistItems) ? req.body.checklistItems.slice(0, 20) : [];

  const validCategories: DocumentCategory[] = ['Examinations', 'Certificates', 'Scholarships', 'Attendance', 'Grievances', 'Campus'];
  if (!title || !validCategories.includes(category) || !details) {
    res.status(400).json({ error: 'Title, category, and details are required.' });
    return;
  }

  const userRecord = vaultState.users.find((u) => u.uid === req.auth!.uid);
  const ts = nowIso();
  const id = makeId('req');
  const ticketNumber = `REQ-${crypto.randomInt(100000, 999999)}`;
  const encryptedDetails = encryptAES256GCM(details);

  const stored: StoredServiceRequestRecord = {
    id,
    ticketNumber,
    ownerId: req.auth!.uid,
    ownerName: userRecord?.displayName || req.auth!.email,
    category,
    office,
    title,
    encryptedDetails,
    status: 'Submitted',
    priority,
    checklistProgress: checklistItems.map(() => false),
    checklistItems,
    createdAt: ts,
    updatedAt: ts,
  };

  vaultState.serviceRequests.unshift(stored);
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'SERVICE_REQUEST_CREATED',
    targetPath: `/service_requests/${id}`,
    outcome: 'Encrypted',
    detail: `Ticket ${ticketNumber} created with AES-256-GCM encrypted details.`,
  });
  persistVaultToDisk();

  res.status(201).json({
    request: {
      ...stored,
      details,
    },
  });
});

app.patch('/api/requests/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const reqRecord = vaultState.serviceRequests.find((r) => r.id === req.params.id);
  if (!reqRecord) {
    res.status(404).json({ error: 'Service request not found.' });
    return;
  }
  const isOwner = reqRecord.ownerId === req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (!isOwner && !isPrivileged) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  if (reqRecord.status === 'Closed' && req.auth!.role !== 'admin') {
    res.status(403).json({ error: 'Closed service requests can only be modified by an Administrator.' });
    return;
  }

  if (Array.isArray(req.body?.checklistProgress) && (isOwner || isPrivileged)) {
    reqRecord.checklistProgress = req.body.checklistProgress.slice(0, 20).map(Boolean);
  }

  const validStatuses: RequestStatus[] = ['Submitted', 'Under Review', 'Action Required', 'Approved', 'Closed'];
  if (typeof req.body?.status === 'string' && validStatuses.includes(req.body.status as RequestStatus)) {
    if (isPrivileged) {
      reqRecord.status = req.body.status as RequestStatus;
      reqRecord.assignedStaffUid = req.auth!.uid;
    } else if (isOwner && reqRecord.status === 'Submitted' && req.body.status === 'Closed') {
      reqRecord.status = 'Closed';
    } else {
      res.status(403).json({ error: 'Only administrative staff can advance request statuses.' });
      return;
    }
  }

  if (isPrivileged && typeof req.body?.officialRemarks === 'string') {
    reqRecord.officialRemarks = sanitizeShortString(req.body.officialRemarks, 3000);
  }

  reqRecord.updatedAt = nowIso();
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'SERVICE_REQUEST_UPDATED',
    targetPath: `/service_requests/${reqRecord.id}`,
    outcome: 'Allowed',
    detail: `Ticket ${reqRecord.ticketNumber} updated to status '${reqRecord.status}'.`,
  });
  persistVaultToDisk();

  res.json({
    request: {
      ...reqRecord,
      details: safeDecryptAES256GCM(reqRecord.encryptedDetails, '[Encrypted Payload]'),
    },
  });
});

// RBAC User Management Routes (Staff can list; Admin can change tiers)
app.get('/api/users', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const isAdmin = req.auth!.role === 'admin';
  res.json({
    users: vaultState.users.map((u) => toPublicUserProfile(u, isAdmin)),
  });
});

// Helper to fetch or materialize a student's academic profile (preserving admin-verified marks overrides)
function getOrBuildAcademics(userRecord: StoredUserRecord): StudentAcademicProfile {
  if (vaultState.academicProfiles[userRecord.uid]) {
    return vaultState.academicProfiles[userRecord.uid];
  }
  const base =
    SEEDED_ACADEMICS_MAP[userRecord.uid] ||
    buildAcademicProfileForUser({
      uid: userRecord.uid,
      rollNumber: userRecord.studentOrStaffId,
      displayName: userRecord.displayName,
      email: userRecord.email,
      department: userRecord.department,
    });
  return JSON.parse(JSON.stringify(base)) as StudentAcademicProfile;
}

function getFailedSubjectsForAcademics(academics: StudentAcademicProfile): FailedSubjectDetail[] {
  const failed: FailedSubjectDetail[] = [];
  for (const sem of academics.semesters) {
    for (const sub of sem.subjects) {
      if (sub.resultStatus === 'Supplementary' || sub.grade === 'F' || sub.totalMarks < 40) {
        failed.push({
          year: sem.year,
          semester: sem.semester,
          subjectCode: sub.subjectCode,
          subjectName: sub.subjectName,
          credits: sub.credits,
          internalMarks: sub.internalMarks,
          externalMarks: sub.externalMarks,
          totalMarks: sub.totalMarks,
          grade: 'F',
        });
      }
    }
  }
  return failed;
}

function syncSupplementaryFeeForStudent(
  userRecord: StoredUserRecord,
  academics: StudentAcademicProfile
): StudentFeeRecord | null {
  const failed = getFailedSubjectsForAcademics(academics);
  const existingIdx = vaultState.feeRecords.findIndex(
    (f) => f.ownerId === userRecord.uid && f.feeType === 'Supplementary Exam Fee'
  );
  const supSubjects = failed.map((f) => ({
    year: f.year,
    semester: f.semester,
    subjectCode: f.subjectCode,
    subjectName: f.subjectName,
  }));
  const feePerSubjectInr = 750;

  if (failed.length === 0) {
    if (existingIdx !== -1 && vaultState.feeRecords[existingIdx].status === 'Pending') {
      vaultState.feeRecords.splice(existingIdx, 1);
    }
    return existingIdx !== -1 && vaultState.feeRecords[existingIdx] ? vaultState.feeRecords[existingIdx] : null;
  }

  const amountInr = failed.length * feePerSubjectInr;
  const ts = nowIso();
  if (existingIdx !== -1) {
    const existing = vaultState.feeRecords[existingIdx];
    if (existing.status === 'Pending') {
      existing.amountInr = amountInr;
      existing.supplementarySubjects = supSubjects;
      existing.semester = failed[failed.length - 1].semester;
      existing.encryptedPaymentNote = encryptAES256GCM(
        `Supplementary Exam Fee (${failed.map((f) => f.subjectCode).join(', ')}) | Roll ${userRecord.studentOrStaffId}`
      );
      existing.updatedAt = ts;
    }
    return existing;
  }

  const newSupFee: StudentFeeRecord = {
    id: `fee_${userRecord.uid}_sup`,
    ownerId: userRecord.uid,
    ownerName: userRecord.displayName,
    rollNumber: userRecord.studentOrStaffId,
    feeType: 'Supplementary Exam Fee',
    academicYear: '2026–27 (Backlog / Supplementary)',
    semester: failed[failed.length - 1].semester,
    amountInr,
    status: 'Pending',
    dueDate: '2026-12-21',
    supplementarySubjects: supSubjects,
    encryptedPaymentNote: encryptAES256GCM(
      `Supplementary Exam Fee (${failed.map((f) => f.subjectCode).join(', ')}) | Roll ${userRecord.studentOrStaffId}`
    ),
    createdAt: ts,
    updatedAt: ts,
  };
  vaultState.feeRecords.unshift(newSupFee);
  return newSupFee;
}

function ensurePortalRecordsForUser(userRecord: StoredUserRecord): void {
  if (!vaultState.assessments.some((a) => a.ownerId === userRecord.uid)) {
    vaultState.assessments.push(
      ...buildAssessmentsForStudent({
        uid: userRecord.uid,
        rollNumber: userRecord.studentOrStaffId,
        displayName: userRecord.displayName,
        indexOffset: 1,
      })
    );
  }
  if (!vaultState.feeRecords.some((f) => f.ownerId === userRecord.uid)) {
    vaultState.feeRecords.push(
      ...buildFeesForStudent({
        uid: userRecord.uid,
        rollNumber: userRecord.studentOrStaffId,
        displayName: userRecord.displayName,
        indexOffset: 1,
        encryptNote: encryptAES256GCM,
        hashReceipt: (input: string) => crypto.createHash('sha256').update(input).digest('hex'),
      })
    );
  }
  if (!vaultState.examRegistrations.some((r) => r.ownerId === userRecord.uid)) {
    const ts = nowIso();
    vaultState.examRegistrations.push({
      id: `exreg_${userRecord.uid}_s6`,
      ownerId: userRecord.uid,
      ownerName: userRecord.displayName,
      rollNumber: userRecord.studentOrStaffId,
      examType: 'Regular End-Semester',
      semester: 6,
      subjectCodes: ['DS3201', 'DS3202', 'DS3203', 'DS3204', 'DS3205', 'DS3206'],
      status: 'Registered',
      notes: 'Regular Semester 6 End-Semester Examination Form EX-01',
      createdAt: ts,
      updatedAt: ts,
    });
  }
  if (userRecord.role === 'student') {
    syncSupplementaryFeeForStudent(userRecord, getOrBuildAcademics(userRecord));
  }
}

function recalculateGradeAndCgpa(total: number): {
  grade: SubjectRecord['grade'];
  gradePoints: number;
  resultStatus: SubjectRecord['resultStatus'];
} {
  if (total >= 90) return { grade: 'O', gradePoints: 10, resultStatus: 'Pass' };
  if (total >= 80) return { grade: 'A+', gradePoints: 9, resultStatus: 'Pass' };
  if (total >= 70) return { grade: 'A', gradePoints: 8, resultStatus: 'Pass' };
  if (total >= 60) return { grade: 'B+', gradePoints: 7, resultStatus: 'Pass' };
  if (total >= 50) return { grade: 'B', gradePoints: 6, resultStatus: 'Pass' };
  if (total >= 40) return { grade: 'C', gradePoints: 5, resultStatus: 'Pass' };
  return { grade: 'F', gradePoints: 0, resultStatus: 'Supplementary' };
}

// Student Academic Profile, 3-Year Attendance, Subjects & Semester Results
app.get('/api/academics', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userRecord = vaultState.users.find((u) => u.uid === req.auth!.uid);
  if (!userRecord) {
    res.status(404).json({ error: 'Student profile not found.' });
    return;
  }
  res.json({ academics: getOrBuildAcademics(userRecord) });
});

app.get('/api/academics/:uid', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const targetUid = sanitizeShortString(req.params.uid, 128);
  const isOwner = targetUid === req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (!isOwner && !isPrivileged) {
    appendAudit({
      actorUid: req.auth!.uid,
      actorEmail: req.auth!.email,
      actorRole: req.auth!.role,
      action: 'ACADEMICS_ACCESS_DENIED',
      targetPath: `/academics/${targetUid}`,
      outcome: 'Denied',
      detail: `Blocked cross-student academic record access to ${targetUid}.`,
    });
    res.status(403).json({ error: 'Access denied to another student academic record.' });
    return;
  }
  const userRecord = vaultState.users.find(
    (u) => u.uid === targetUid || u.studentOrStaffId.toLowerCase() === targetUid.toLowerCase()
  );
  if (!userRecord) {
    res.status(404).json({ error: 'Academic record not found.' });
    return;
  }
  res.json({ academics: getOrBuildAcademics(userRecord) });
});

// Assignments & Quizzes Endpoints (Student submit + Admin/Staff verify & assign marks)
app.get('/api/assessments', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const caller = vaultState.users.find((u) => u.uid === req.auth!.uid);
  if (caller) ensurePortalRecordsForUser(caller);

  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  const filterUid = typeof req.query.uid === 'string' ? sanitizeShortString(req.query.uid, 128) : '';

  const list = isPrivileged
    ? filterUid
      ? vaultState.assessments.filter((a) => a.ownerId === filterUid)
      : vaultState.assessments
    : vaultState.assessments.filter((a) => a.ownerId === req.auth!.uid);

  res.json({ assessments: list });
});

app.post('/api/assessments', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const title = sanitizeShortString(req.body?.title, 200);
  const type = req.body?.type === 'Quiz' ? 'Quiz' : 'Assignment';
  const subjectCode = sanitizeShortString(req.body?.subjectCode, 20).toUpperCase();
  const subjectName = sanitizeShortString(req.body?.subjectName, 140);
  const instructions = sanitizeShortString(req.body?.instructions, 1500);
  const dueDate = sanitizeShortString(req.body?.dueDate, 32) || nowIso().slice(0, 10);
  const maxMarks = Math.min(100, Math.max(5, Number(req.body?.maxMarks) || 15));
  const targetUid = sanitizeShortString(req.body?.targetUid, 128);

  if (!title || !subjectCode || !subjectName) {
    res.status(400).json({ error: 'Title, subject code, and subject name are required.' });
    return;
  }

  const targets =
    targetUid && targetUid !== 'ALL'
      ? vaultState.users.filter((u) => u.uid === targetUid)
      : vaultState.users.filter((u) => u.role === 'student');

  if (targets.length === 0) {
    res.status(404).json({ error: 'No matching student accounts found.' });
    return;
  }

  const ts = nowIso();
  const created: StudentAssessment[] = targets.map((stu) => {
    const item: StudentAssessment = {
      id: makeId(type === 'Quiz' ? 'quiz' : 'asgn'),
      ownerId: stu.uid,
      ownerName: stu.displayName,
      rollNumber: stu.studentOrStaffId,
      type,
      subjectCode,
      subjectName,
      semester: 6,
      title,
      instructions: instructions || `Submit ${title} before ${dueDate}.`,
      dueDate,
      maxMarks,
      awardedMarks: null,
      status: 'Pending',
      updatedAt: ts,
    };
    vaultState.assessments.unshift(item);
    return item;
  });

  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'ASSESSMENT_ASSIGNED',
    targetPath: '/assessments',
    outcome: 'Allowed',
    detail: `Published ${type} "${title}" (${subjectCode}) to ${created.length} student(s).`,
  });
  persistVaultToDisk();
  res.status(201).json({ createdCount: created.length, sample: created[0] });
});

app.post('/api/assessments/:id/submit', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const item = vaultState.assessments.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Assignment or quiz not found.' });
    return;
  }
  if (item.ownerId !== req.auth!.uid && req.auth!.role === 'student') {
    res.status(403).json({ error: 'Cannot submit another student assessment.' });
    return;
  }
  if (item.status === 'Verified') {
    res.status(400).json({ error: 'This assessment is already verified and graded by faculty.' });
    return;
  }

  const ts = nowIso();
  if (item.type === 'Quiz' && Array.isArray(item.quizQuestions) && item.quizQuestions.length > 0) {
    const answers = Array.isArray(req.body?.selectedAnswers)
      ? item.quizQuestions.map((_, i) => Number(req.body.selectedAnswers[i] ?? -1))
      : [];
    const correctCount = item.quizQuestions.reduce(
      (sum, q, idx) => (answers[idx] === q.correctIndex ? sum + 1 : sum),
      0
    );
    const provisionalMarks = Math.round((correctCount / item.quizQuestions.length) * item.maxMarks);
    item.selectedAnswers = answers;
    item.awardedMarks = provisionalMarks;
    item.submissionText = `Quiz completed: ${correctCount}/${item.quizQuestions.length} correct answers.`;
  } else {
    const submissionText = sanitizeShortString(req.body?.submissionText, 4000);
    if (submissionText.length < 5) {
      res.status(400).json({ error: 'Please provide your assignment solution or notes.' });
      return;
    }
    item.submissionText = submissionText;
  }

  item.status = 'Submitted';
  item.submittedAt = ts;
  item.updatedAt = ts;

  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'ASSESSMENT_SUBMITTED',
    targetPath: `/assessments/${item.id}`,
    outcome: 'Allowed',
    detail: `Submitted ${item.type} "${item.title}" (${item.subjectCode}).`,
  });
  persistVaultToDisk();
  res.json({ assessment: item });
});

app.patch('/api/assessments/:id/grade', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const item = vaultState.assessments.find((a) => a.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Assessment not found.' });
    return;
  }
  const awardedMarks = Number(req.body?.awardedMarks);
  if (Number.isNaN(awardedMarks) || awardedMarks < 0 || awardedMarks > item.maxMarks) {
    res.status(400).json({ error: `Marks must be between 0 and ${item.maxMarks}.` });
    return;
  }
  item.awardedMarks = awardedMarks;
  item.graderRemarks = sanitizeShortString(req.body?.graderRemarks, 1000);
  item.verifiedByEmail = req.auth!.email;
  item.status = 'Verified';
  item.updatedAt = nowIso();

  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'ASSESSMENT_VERIFIED_GRADED',
    targetPath: `/assessments/${item.id}`,
    outcome: 'Allowed',
    detail: `Verified ${item.rollNumber} ${item.type} (${item.subjectCode}): ${awardedMarks}/${item.maxMarks}.`,
  });
  persistVaultToDisk();
  res.json({ assessment: item });
});

// Separate Examination Phase Endpoints
app.get('/api/exams', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const targetParam = typeof req.query.uid === 'string' ? sanitizeShortString(req.query.uid, 128) : req.auth!.uid;
  const isOwner = targetParam === req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (!isOwner && !isPrivileged) {
    res.status(403).json({ error: 'Access denied to another student examination record.' });
    return;
  }
  const userRecord = vaultState.users.find((u) => u.uid === targetParam);
  if (!userRecord) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  ensurePortalRecordsForUser(userRecord);
  const academics = getOrBuildAcademics(userRecord);
  const failedSubjects = getFailedSubjectsForAcademics(academics);
  const supplementaryFeeRaw = vaultState.feeRecords.find(
    (f) => f.ownerId === userRecord.uid && f.feeType === 'Supplementary Exam Fee'
  );
  const supplementaryFee = supplementaryFeeRaw
    ? {
        ...supplementaryFeeRaw,
        decryptedPaymentNote: safeDecryptAES256GCM(supplementaryFeeRaw.encryptedPaymentNote),
      }
    : null;
  const registrations = vaultState.examRegistrations.filter((r) => r.ownerId === userRecord.uid);
  const pendingFees = vaultState.feeRecords.filter(
    (f) => f.ownerId === userRecord.uid && f.status === 'Pending'
  );
  const sem6 = academics.semesters.find((s) => s.semester === 6) || academics.semesters[academics.semesters.length - 1];
  const attendanceEligible = sem6.attendancePercent >= 75;
  const duesCleared = pendingFees.length === 0;
  const adminIssued = registrations.some((r) => r.status === 'Hall Ticket Issued' || r.status === 'Verified');

  res.json({
    timetable: SEMESTER_6_EXAM_TIMETABLE,
    academics,
    failedSubjects,
    supplementaryFee,
    registrations,
    hallTicketEligibility: {
      attendancePercent: sem6.attendancePercent,
      attendanceEligible,
      pendingFeeCount: pendingFees.length,
      duesCleared,
      eligible: (attendanceEligible && duesCleared) || adminIssued,
      hallTicketNumber: `HT-247Y-${userRecord.studentOrStaffId.slice(-4)}-S6`,
    },
  });
});

app.post('/api/exams/register', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const targetUid = sanitizeShortString(req.body?.ownerId, 128) || req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (targetUid !== req.auth!.uid && !isPrivileged) {
    res.status(403).json({ error: 'Cannot submit exam registration for another student.' });
    return;
  }
  const userRecord = vaultState.users.find((u) => u.uid === targetUid);
  if (!userRecord) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }
  const validTypes = ['Regular End-Semester', 'Supplementary', 'Revaluation'] as const;
  const examType = validTypes.includes(req.body?.examType) ? req.body.examType : 'Regular End-Semester';
  const semester = Math.min(6, Math.max(1, Number(req.body?.semester) || 6));
  const subjectCodes = Array.isArray(req.body?.subjectCodes)
    ? req.body.subjectCodes.slice(0, 10).map((c: unknown) => sanitizeShortString(c, 20).toUpperCase())
    : [];
  const notes = sanitizeShortString(req.body?.notes, 500);

  if (subjectCodes.length === 0) {
    res.status(400).json({ error: 'Select at least one subject code.' });
    return;
  }

  const ts = nowIso();
  const registration: ExamRegistration = {
    id: makeId('exreg'),
    ownerId: userRecord.uid,
    ownerName: userRecord.displayName,
    rollNumber: userRecord.studentOrStaffId,
    examType,
    semester,
    subjectCodes,
    status: 'Registered',
    notes,
    createdAt: ts,
    updatedAt: ts,
  };
  vaultState.examRegistrations.unshift(registration);
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'EXAM_REGISTRATION_SUBMITTED',
    targetPath: `/exams/${registration.id}`,
    outcome: 'Allowed',
    detail: `${userRecord.studentOrStaffId} registered for ${examType} (Sem ${semester}: ${subjectCodes.join(', ')}).`,
  });
  persistVaultToDisk();
  res.status(201).json({ registration });
});

app.patch('/api/exams/registrations/:id/verify', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const reg = vaultState.examRegistrations.find((r) => r.id === req.params.id);
  if (!reg) {
    res.status(404).json({ error: 'Exam registration not found.' });
    return;
  }
  const nextStatus = req.body?.status;
  if (!['Registered', 'Hall Ticket Issued', 'Verified', 'Completed'].includes(nextStatus)) {
    res.status(400).json({ error: 'Invalid exam registration status.' });
    return;
  }
  reg.status = nextStatus;
  reg.updatedAt = nowIso();
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'EXAM_REGISTRATION_VERIFIED',
    targetPath: `/exams/${reg.id}`,
    outcome: 'Allowed',
    detail: `Updated ${reg.rollNumber} exam registration to '${nextStatus}'.`,
  });
  persistVaultToDisk();
  res.json({ registration: reg });
});

app.patch('/api/exams/marks', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const targetUid = sanitizeShortString(req.body?.uid, 128);
  const semesterNum = Number(req.body?.semester);
  const subjectCode = sanitizeShortString(req.body?.subjectCode, 20).toUpperCase();
  const internalMarks = Number(req.body?.internalMarks);
  const externalMarks = Number(req.body?.externalMarks);

  if (!targetUid || !subjectCode || Number.isNaN(semesterNum)) {
    res.status(400).json({ error: 'Student UID, semester, and subject code are required.' });
    return;
  }
  if (Number.isNaN(internalMarks) || internalMarks < 0 || internalMarks > 30) {
    res.status(400).json({ error: 'Internal marks must be between 0 and 30.' });
    return;
  }
  if (Number.isNaN(externalMarks) || externalMarks < 0 || externalMarks > 70) {
    res.status(400).json({ error: 'External marks must be between 0 and 70.' });
    return;
  }

  const userRecord = vaultState.users.find((u) => u.uid === targetUid);
  if (!userRecord) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const academics = getOrBuildAcademics(userRecord);
  const sem = academics.semesters.find((s) => s.semester === semesterNum);
  if (!sem) {
    res.status(404).json({ error: 'Semester not found.' });
    return;
  }
  const subject = sem.subjects.find((sub) => sub.subjectCode === subjectCode);
  if (!subject) {
    res.status(404).json({ error: 'Subject not found in semester.' });
    return;
  }

  subject.internalMarks = internalMarks;
  subject.externalMarks = externalMarks;
  subject.totalMarks = internalMarks + externalMarks;
  const computed = recalculateGradeAndCgpa(subject.totalMarks);
  subject.grade = computed.grade;
  subject.gradePoints = computed.gradePoints;
  subject.resultStatus = computed.resultStatus;
  subject.marksVerified = true;

  // Recompute semester SGPA & overall CGPA
  let semWeighted = 0;
  let semEarned = 0;
  for (const s of sem.subjects) {
    if (s.resultStatus === 'Pass') {
      semEarned += s.credits;
      semWeighted += s.credits * s.gradePoints;
    }
  }
  sem.creditsEarned = semEarned;
  sem.sgpa = Number((semWeighted / sem.totalCredits).toFixed(2));

  const totalCredits = academics.semesters.reduce((acc, s) => acc + s.totalCredits, 0);
  const weightedCgpa = academics.semesters.reduce((acc, s) => acc + s.sgpa * s.totalCredits, 0);
  academics.overallCgpa = Number((weightedCgpa / totalCredits).toFixed(2));
  academics.totalBacklogs = academics.semesters.reduce(
    (acc, s) => acc + s.subjects.filter((sub) => sub.resultStatus === 'Supplementary').length,
    0
  );

  vaultState.academicProfiles[userRecord.uid] = academics;
  syncSupplementaryFeeForStudent(userRecord, academics);
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'EXAM_MARKS_VERIFIED',
    targetPath: `/academics/${userRecord.uid}`,
    outcome: 'Allowed',
    detail: `Verified ${userRecord.studentOrStaffId} ${subjectCode} (Sem ${semesterNum}): ${subject.totalMarks}/100 (${subject.grade}).`,
  });
  persistVaultToDisk();
  res.json({ academics });
});

// Fee Receipts & Payments Database Endpoints
app.get('/api/fees', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const caller = vaultState.users.find((u) => u.uid === req.auth!.uid);
  if (caller) ensurePortalRecordsForUser(caller);

  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  const filterUid = typeof req.query.uid === 'string' ? sanitizeShortString(req.query.uid, 128) : '';
  if (isPrivileged && filterUid) {
    const targetUser = vaultState.users.find((u) => u.uid === filterUid);
    if (targetUser) ensurePortalRecordsForUser(targetUser);
  }

  const rawList = isPrivileged
    ? filterUid
      ? vaultState.feeRecords.filter((f) => f.ownerId === filterUid)
      : vaultState.feeRecords
    : vaultState.feeRecords.filter((f) => f.ownerId === req.auth!.uid);

  const decryptedList = rawList.map((f) => ({
    ...f,
    decryptedPaymentNote: safeDecryptAES256GCM(f.encryptedPaymentNote),
  }));
  res.json({ fees: decryptedList });
});

app.post('/api/fees', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const ownerId = sanitizeShortString(req.body?.ownerId, 128);
  const feeType = req.body?.feeType;
  const academicYear = sanitizeShortString(req.body?.academicYear, 40) || '2026–27 (Year 3)';
  const semester = Math.min(6, Math.max(1, Number(req.body?.semester) || 6));
  const amountInr = Number(req.body?.amountInr);
  const dueDate = sanitizeShortString(req.body?.dueDate, 32) || nowIso().slice(0, 10);

  const validFeeTypes = [
    'Tuition Fee',
    'Examination Fee',
    'Supplementary Exam Fee',
    'Hostel & Mess Fee',
    'Library / Lab Fee',
  ];
  if (!ownerId || !validFeeTypes.includes(feeType) || Number.isNaN(amountInr) || amountInr <= 0) {
    res.status(400).json({ error: 'Valid student, fee type, and positive amount are required.' });
    return;
  }

  const userRecord = vaultState.users.find((u) => u.uid === ownerId);
  if (!userRecord) {
    res.status(404).json({ error: 'Student account not found.' });
    return;
  }

  const ts = nowIso();
  const fee: StudentFeeRecord = {
    id: makeId('fee'),
    ownerId: userRecord.uid,
    ownerName: userRecord.displayName,
    rollNumber: userRecord.studentOrStaffId,
    feeType,
    academicYear,
    semester,
    amountInr,
    status: 'Pending',
    dueDate,
    encryptedPaymentNote: encryptAES256GCM(`Issued ${feeType} INR ${amountInr} for ${userRecord.studentOrStaffId}`),
    createdAt: ts,
    updatedAt: ts,
  };
  vaultState.feeRecords.unshift(fee);
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'FEE_INVOICE_CREATED',
    targetPath: `/fees/${fee.id}`,
    outcome: 'Encrypted',
    detail: `Issued ${feeType} invoice (INR ${amountInr}) to ${userRecord.studentOrStaffId}.`,
  });
  persistVaultToDisk();
  res.status(201).json({ fee });
});

app.post('/api/fees/:id/pay', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const fee = vaultState.feeRecords.find((f) => f.id === req.params.id);
  if (!fee) {
    res.status(404).json({ error: 'Fee record not found.' });
    return;
  }
  const isOwner = fee.ownerId === req.auth!.uid;
  const isPrivileged = req.auth!.role === 'staff' || req.auth!.role === 'admin';
  if (!isOwner && !isPrivileged) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  if (fee.status !== 'Pending') {
    res.status(400).json({ error: 'This fee invoice has already been paid.' });
    return;
  }

  const gatewayMethods = ['UPI QR', 'UPI', 'Net Banking', 'Debit/Credit Card'] as const;
  const allMethods = [...gatewayMethods, 'Campus Challan'] as const;
  const requestedMethod = req.body?.paymentMethod;

  if (!isPrivileged && requestedMethod === 'Campus Challan') {
    res.status(403).json({
      error: 'Students must pay through the online Transaction Phase. Bill or challan upload is restricted to Accounts Staff.',
    });
    return;
  }

  const paymentMethod = isPrivileged
    ? allMethods.includes(requestedMethod)
      ? requestedMethod
      : 'UPI QR'
    : gatewayMethods.includes(requestedMethod)
    ? requestedMethod
    : 'UPI QR';

  const note = sanitizeShortString(req.body?.note, 300) || `Online Transaction Phase (${paymentMethod})`;
  const ts = nowIso();
  const receiptNumber = `RCP-2026-${crypto.randomInt(100000, 999999)}`;
  // Students cannot upload external bill references; gateway transaction ID is always server-assigned
  const transactionRef =
    isPrivileged && typeof req.body?.transactionRef === 'string' && req.body.transactionRef.trim()
      ? sanitizeShortString(req.body.transactionRef, 64)
      : `TXN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const verificationHash = crypto
    .createHash('sha256')
    .update(`${receiptNumber}:${fee.rollNumber}:${fee.amountInr}:${transactionRef}`)
    .digest('hex');

  fee.status = isPrivileged ? 'Verified' : 'Paid';
  fee.receiptNumber = receiptNumber;
  fee.paymentMethod = paymentMethod;
  fee.transactionRef = transactionRef;
  fee.paidAt = ts;
  fee.verificationHash = verificationHash;
  if (isPrivileged) {
    fee.verifiedByEmail = req.auth!.email;
  } else {
    fee.verifiedByEmail = 'gateway@campuscore.edu';
  }
  fee.encryptedPaymentNote = encryptAES256GCM(
    `Receipt ${receiptNumber} | Method: ${paymentMethod} | Ref: ${transactionRef} | Note: ${note}`
  );
  fee.updatedAt = ts;

  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'FEE_PAYMENT_RECORDED',
    targetPath: `/fees/${fee.id}`,
    outcome: 'Encrypted',
    detail: `Recorded ${paymentMethod} payment of INR ${fee.amountInr} (${receiptNumber}) for ${fee.rollNumber}.`,
  });
  persistVaultToDisk();
  res.json({
    fee: {
      ...fee,
      decryptedPaymentNote: decryptAES256GCM(fee.encryptedPaymentNote),
    },
  });
});

app.patch('/api/fees/:id/verify', requireAuth, requireRole(['staff', 'admin']), (req: AuthenticatedRequest, res: Response) => {
  const fee = vaultState.feeRecords.find((f) => f.id === req.params.id);
  if (!fee) {
    res.status(404).json({ error: 'Fee record not found.' });
    return;
  }
  if (!fee.receiptNumber) {
    fee.receiptNumber = `RCP-2026-${crypto.randomInt(100000, 999999)}`;
    fee.paidAt = nowIso();
    fee.paymentMethod = fee.paymentMethod || 'Campus Challan';
    fee.transactionRef = fee.transactionRef || `ADM${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    fee.verificationHash = crypto
      .createHash('sha256')
      .update(`${fee.receiptNumber}:${fee.rollNumber}:${fee.amountInr}:${fee.transactionRef}`)
      .digest('hex');
  }
  fee.status = 'Verified';
  fee.verifiedByEmail = req.auth!.email;
  fee.updatedAt = nowIso();

  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'FEE_RECEIPT_VERIFIED',
    targetPath: `/fees/${fee.id}`,
    outcome: 'Allowed',
    detail: `Verified receipt ${fee.receiptNumber} (INR ${fee.amountInr}) for ${fee.rollNumber}.`,
  });
  persistVaultToDisk();
  res.json({ fee });
});

app.patch('/api/users/:uid/role', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res: Response) => {
  const target = vaultState.users.find((u) => u.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'User account not found.' });
    return;
  }
  const role = req.body?.role as UserRole;
  if (!['student', 'staff', 'admin'].includes(role)) {
    res.status(400).json({ error: 'Invalid role tier.' });
    return;
  }
  if (target.email.toLowerCase() === MAIN_ADMIN_EMAIL && role !== 'admin') {
    res.status(403).json({ error: 'Main administrator access cannot be revoked.' });
    return;
  }
  const prevRole = target.role;
  target.role = role;
  if (typeof req.body?.department === 'string' && req.body.department.trim()) {
    target.department = sanitizeShortString(req.body.department, 100);
  }
  target.updatedAt = nowIso();
  appendAudit({
    actorUid: req.auth!.uid,
    actorEmail: req.auth!.email,
    actorRole: req.auth!.role,
    action: 'RBAC_ROLE_CHANGED',
    targetPath: `/users/${target.uid}`,
    outcome: 'Allowed',
    detail: `Updated ${target.email} tier from '${prevRole}' to '${role}'.`,
  });
  persistVaultToDisk();
  res.json({ user: toPublicUserProfile(target, true) });
});

// Compliance & Audit Logs
app.get('/api/audit', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const logs =
    req.auth!.role === 'admin'
      ? vaultState.auditLogs
      : vaultState.auditLogs.filter((l) => l.actorUid === req.auth!.uid);
  res.json({ logs: logs.slice(0, 100) });
});

// Automated & Manual Encrypted Backups (Admin only)
app.get('/api/backups', requireAuth, requireRole(['admin']), (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    backups: vaultState.backups.map((b) => b.snapshot),
  });
});

app.post('/api/backups', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res: Response) => {
  const snapshot = createBackupBundle(req.auth!.uid, req.auth!.email, 'Manual', 'On-Demand Encrypted Vault Snapshot');
  res.status(201).json({ backup: snapshot });
});

app.get('/api/backups/:id/download', requireAuth, requireRole(['admin']), (req: AuthenticatedRequest, res: Response) => {
  const bundle = vaultState.backups.find((b) => b.snapshot.id === req.params.id);
  if (!bundle) {
    res.status(404).json({ error: 'Backup snapshot not found.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${bundle.snapshot.id}.campuscore-backup.json"`);
  res.send(JSON.stringify(bundle, null, 2));
});

// Global API Error Handler (always returns structured JSON for /api/* errors)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api/')) {
    const message = err instanceof Error ? err.message : 'Internal server error.';
    console.error(`API error on ${req.method} ${req.path}: ${message}`);
    res.status(500).json({ error: message });
    return;
  }
  next(err);
});

// Boot Vite Middleware in Dev or Serve Static Dist in Prod
async function startServer() {
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CampusCore server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CampusCore server:', err);
  process.exit(1);
});
