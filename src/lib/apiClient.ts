import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import type {
  AuditLogEntry,
  BackupSnapshot,
  ChecklistItem,
  DocumentCategory,
  ExamRegistration,
  ExamScheduleItem,
  FailedSubjectDetail,
  HallTicketEligibility,
  InstitutionalDocument,
  RequestStatus,
  ServiceRequest,
  StudentAcademicProfile,
  StudentAssessment,
  StudentEnquiry,
  StudentFeeRecord,
  UserProfile,
  UserRole,
} from '../types.ts';
import { SEED_INSTITUTIONAL_DOCUMENTS } from '../data/institutionalSeed.ts';

let memoryBearerToken: string | null = null;

export function setSessionToken(token: string | null): void {
  memoryBearerToken = token;
}

export function getSessionToken(): string | null {
  return memoryBearerToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }
  const resp = await fetch(url, { ...options, headers });
  const data = (await resp.json().catch(() => ({}))) as { error?: string } & T;
  if (!resp.ok) {
    throw new Error(data.error || `Request failed with status ${resp.status}`);
  }
  return data;
}

export async function fetchBootstrapStatus(): Promise<{
  adminClaimed: boolean;
  hasEnvAdminPasscode: boolean;
}> {
  return apiFetch('/api/auth/bootstrap-status');
}

export async function loginWithPassword(identifier: string, password: string): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
}

export async function registerWithPassword(payload: {
  email: string;
  displayName: string;
  department: string;
  studentOrStaffId: string;
  phone: string;
  password: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function claimInitialAdmin(payload: {
  email: string;
  displayName: string;
  department: string;
  password: string;
  passcode?: string;
}): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function exchangeFirebaseToken(idToken: string): Promise<{ token: string; user: UserProfile }> {
  return apiFetch('/api/auth/firebase-exchange', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  });
}

export async function encryptSensitiveText(plaintext: string): Promise<string> {
  const res = await apiFetch<{ ciphertext: string }>('/api/crypto/encrypt', {
    method: 'POST',
    body: JSON.stringify({ plaintext }),
  });
  return res.ciphertext;
}

export async function decryptSensitiveText(ciphertext: string): Promise<string> {
  const res = await apiFetch<{ plaintext: string }>('/api/crypto/decrypt', {
    method: 'POST',
    body: JSON.stringify({ ciphertext }),
  });
  return res.plaintext;
}

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

// Sync / Provision Firebase User Profile in Cloud Firestore
export async function syncFirebaseUserProfile(
  uid: string,
  email: string,
  displayName: string,
  fallbackProfile: UserProfile
): Promise<UserProfile> {
  const userDocRef = doc(db, 'users', uid);
  const privateDocRef = doc(db, 'users', uid, 'private', 'profile');

  try {
    const snap = await getDoc(userDocRef);
    const isBootstrap = email.toLowerCase() === 'harshachhr@gmail.com';
    let role: UserRole = isBootstrap ? 'admin' : fallbackProfile.role;
    let dept = fallbackProfile.department;
    let name = displayName || fallbackProfile.displayName;
    let createdAtIso = fallbackProfile.createdAt;

    if (!snap.exists()) {
      await setDoc(userDocRef, {
        uid,
        displayName: name,
        role,
        department: dept,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      role = isBootstrap ? 'admin' : (data.role as UserRole) || role;
      dept = (data.department as string) || dept;
      name = (data.displayName as string) || name;
      createdAtIso = tsToIso(data.createdAt);
      if (isBootstrap && data.role !== 'admin') {
        await updateDoc(userDocRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Ensure private PII doc exists with AES-256-GCM encrypted payload
    let phone = '';
    let emergencyContact = '';
    let studentOrStaffId = fallbackProfile.studentOrStaffId;
    const privSnap = await getDoc(privateDocRef);
    if (!privSnap.exists()) {
      const encryptedPayload = await encryptSensitiveText(JSON.stringify({ phone: '', emergencyContact: '' }));
      await setDoc(privateDocRef, {
        uid,
        email,
        studentOrStaffId,
        encryptedPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      const privData = privSnap.data();
      studentOrStaffId = (privData.studentOrStaffId as string) || studentOrStaffId;
      if (typeof privData.encryptedPayload === 'string') {
        try {
          const decrypted = await decryptSensitiveText(privData.encryptedPayload);
          const parsed = JSON.parse(decrypted) as { phone?: string; emergencyContact?: string };
          phone = parsed.phone || '';
          emergencyContact = parsed.emergencyContact || '';
        } catch {
          // Payload encrypted under previous key; keep blank safely
        }
      }
    }

    // Bootstrap admin grant doc if bootstrapped admin
    if (role === 'admin') {
      const adminGrantRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminGrantRef);
      if (!adminSnap.exists()) {
        await setDoc(adminGrantRef, {
          uid,
          email,
          office: 'Campus Administration',
          grantedBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    return {
      uid,
      email,
      displayName: name,
      role,
      department: dept,
      studentOrStaffId,
      authProvider: 'google',
      phone,
      emergencyContact,
      encryptedAtRest: true,
      createdAt: createdAtIso,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

const googleSessionInFlight = new Map<string, Promise<UserProfile>>();

export function establishGoogleSession(fbUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  getIdToken: () => Promise<string>;
}): Promise<UserProfile> {
  const existing = googleSessionInFlight.get(fbUser.uid);
  if (existing) {
    return existing;
  }
  const promise = (async () => {
    const idToken = await fbUser.getIdToken();
    const { token, user: serverUser } = await exchangeFirebaseToken(idToken);
    setSessionToken(token);
    return syncFirebaseUserProfile(
      fbUser.uid,
      fbUser.email || serverUser.email,
      fbUser.displayName || serverUser.displayName,
      serverUser
    );
  })().finally(() => {
    googleSessionInFlight.delete(fbUser.uid);
  });
  googleSessionInFlight.set(fbUser.uid, promise);
  return promise;
}

export async function updateMyProfile(
  profile: UserProfile,
  updates: { displayName: string; department: string; phone: string; emergencyContact: string }
): Promise<UserProfile> {
  if (profile.authProvider === 'google') {
    const userDocRef = doc(db, 'users', profile.uid);
    const privateDocRef = doc(db, 'users', profile.uid, 'private', 'profile');
    try {
      await updateDoc(userDocRef, {
        displayName: updates.displayName,
        department: updates.department,
        updatedAt: serverTimestamp(),
      });
      const encryptedPayload = await encryptSensitiveText(
        JSON.stringify({ phone: updates.phone, emergencyContact: updates.emergencyContact })
      );
      await updateDoc(privateDocRef, {
        email: profile.email,
        studentOrStaffId: profile.studentOrStaffId,
        encryptedPayload,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  }
  const res = await apiFetch<{ user: UserProfile }>('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return res.user;
}

// Institutional Documents
export async function loadDocuments(user: UserProfile): Promise<InstitutionalDocument[]> {
  if (user.authProvider === 'google') {
    try {
      const q = query(
        collection(db, 'institutional_docs'),
        where('visibility', '==', 'campus'),
        limit(50)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            docCode: data.docCode,
            title: data.title,
            category: data.category,
            office: data.office,
            version: data.version,
            effectiveDate: data.effectiveDate,
            summary: data.summary,
            content: data.content,
            visibility: 'campus',
            updatedByUid: data.updatedByUid,
            createdAt: tsToIso(data.createdAt),
            updatedAt: tsToIso(data.updatedAt),
          } as InstitutionalDocument;
        });
      }
      // If empty and user is staff/admin, seed the 6 authoritative documents once
      if (user.role === 'admin' || user.role === 'staff') {
        for (const seed of SEED_INSTITUTIONAL_DOCUMENTS) {
          await setDoc(doc(db, 'institutional_docs', seed.id), {
            ...seed,
            updatedByUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        return SEED_INSTITUTIONAL_DOCUMENTS.map((seed) => ({
          ...seed,
          updatedByUid: user.uid,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'institutional_docs');
    }
  }
  const res = await apiFetch<{ documents: InstitutionalDocument[] }>('/api/docs');
  return res.documents;
}

export async function publishDocument(
  user: UserProfile,
  payload: {
    docCode: string;
    title: string;
    category: DocumentCategory;
    office: string;
    version: string;
    effectiveDate: string;
    summary: string;
    content: string;
  }
): Promise<InstitutionalDocument> {
  const res = await apiFetch<{ document: InstitutionalDocument }>('/api/docs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (user.authProvider === 'google') {
    try {
      await setDoc(doc(db, 'institutional_docs', res.document.id), {
        ...res.document,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `institutional_docs/${res.document.id}`);
    }
  }
  return res.document;
}

// Enquiries & AI Service Agent
export async function queryServiceAgent(
  user: UserProfile,
  question: string,
  language: string,
  documents: InstitutionalDocument[]
): Promise<StudentEnquiry> {
  const res = await apiFetch<{ enquiry: StudentEnquiry }>('/api/agent/query', {
    method: 'POST',
    body: JSON.stringify({ question, language, documents }),
  });

  if (user.authProvider === 'google') {
    try {
      await setDoc(doc(db, 'enquiries', res.enquiry.id), {
        id: res.enquiry.id,
        ownerId: user.uid,
        ownerName: user.displayName,
        question: res.enquiry.question,
        language: res.enquiry.language,
        answer: res.enquiry.answer,
        isUnanswered: res.enquiry.isUnanswered,
        missingInfoNote: res.enquiry.missingInfoNote,
        citations: res.enquiry.citations,
        checklist: res.enquiry.checklist,
        status: res.enquiry.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `enquiries/${res.enquiry.id}`);
    }
  }
  return res.enquiry;
}

export async function loadEnquiries(user: UserProfile): Promise<StudentEnquiry[]> {
  if (user.authProvider === 'google') {
    try {
      const col = collection(db, 'enquiries');
      const q =
        user.role === 'staff' || user.role === 'admin'
          ? query(col, orderBy('createdAt', 'desc'), limit(50))
          : query(col, where('ownerId', '==', user.uid), limit(50));
      const snap = await getDocs(q);
      const list = snap.docs.map((d) => {
        const data = d.data();
        return {
          ...(data as StudentEnquiry),
          id: d.id,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        };
      });
      return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'enquiries');
    }
  }
  const res = await apiFetch<{ enquiries: StudentEnquiry[] }>('/api/enquiries');
  return res.enquiries;
}

export async function updateEnquiryChecklist(
  user: UserProfile,
  enquiryId: string,
  checklist: ChecklistItem[]
): Promise<void> {
  if (user.authProvider === 'google') {
    try {
      await updateDoc(doc(db, 'enquiries', enquiryId), {
        checklist,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `enquiries/${enquiryId}`);
    }
  }
  await apiFetch(`/api/enquiries/${encodeURIComponent(enquiryId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ checklist }),
  }).catch(() => {});
}

export async function resolveFlaggedEnquiry(
  user: UserProfile,
  enquiryId: string,
  resolutionNote: string
): Promise<void> {
  if (user.authProvider === 'google') {
    try {
      await updateDoc(doc(db, 'enquiries', enquiryId), {
        status: 'Resolved',
        isUnanswered: false,
        reviewedByUid: user.uid,
        resolutionNote,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `enquiries/${enquiryId}`);
    }
  }
  await apiFetch(`/api/enquiries/${encodeURIComponent(enquiryId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ resolutionNote }),
  }).catch(() => {});
}

// Service Requests
export async function loadServiceRequests(user: UserProfile): Promise<ServiceRequest[]> {
  if (user.authProvider === 'google') {
    try {
      const col = collection(db, 'service_requests');
      const q =
        user.role === 'staff' || user.role === 'admin'
          ? query(col, orderBy('createdAt', 'desc'), limit(50))
          : query(col, where('ownerId', '==', user.uid), limit(50));
      const snap = await getDocs(q);
      const items: ServiceRequest[] = [];
      for (const d of snap.docs) {
        const data = d.data();
        let details = '';
        if (typeof data.encryptedDetails === 'string') {
          try {
            details = await decryptSensitiveText(data.encryptedDetails);
          } catch {
            details = '[Encrypted Payload]';
          }
        }
        items.push({
          id: d.id,
          ticketNumber: data.ticketNumber,
          ownerId: data.ownerId,
          ownerName: data.ownerName,
          category: data.category,
          office: data.office,
          title: data.title,
          details,
          encryptedDetails: data.encryptedDetails,
          status: data.status,
          priority: data.priority,
          assignedStaffUid: data.assignedStaffUid,
          officialRemarks: data.officialRemarks,
          checklistProgress: data.checklistProgress || [],
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        });
      }
      return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'service_requests');
    }
  }
  const res = await apiFetch<{ requests: ServiceRequest[] }>('/api/requests');
  return res.requests;
}

export async function createServiceRequest(
  user: UserProfile,
  payload: {
    title: string;
    category: DocumentCategory;
    office: string;
    details: string;
    priority: 'Standard' | 'Urgent';
    checklistItems?: ChecklistItem[];
  }
): Promise<ServiceRequest> {
  const res = await apiFetch<{ request: ServiceRequest }>('/api/requests', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  if (user.authProvider === 'google') {
    try {
      const encryptedDetails = await encryptSensitiveText(payload.details);
      await setDoc(doc(db, 'service_requests', res.request.id), {
        id: res.request.id,
        ticketNumber: res.request.ticketNumber,
        ownerId: user.uid,
        ownerName: user.displayName,
        category: payload.category,
        office: payload.office,
        title: payload.title,
        encryptedDetails,
        status: 'Submitted',
        priority: payload.priority,
        checklistProgress: res.request.checklistProgress,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `service_requests/${res.request.id}`);
    }
  }
  return res.request;
}

export async function updateServiceRequest(
  user: UserProfile,
  requestId: string,
  updates: {
    status?: RequestStatus;
    officialRemarks?: string;
    checklistProgress?: boolean[];
  }
): Promise<void> {
  if (user.authProvider === 'google') {
    try {
      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (updates.checklistProgress) patch.checklistProgress = updates.checklistProgress;
      if (updates.status) {
        patch.status = updates.status;
        if (user.role === 'staff' || user.role === 'admin') {
          patch.assignedStaffUid = user.uid;
        }
      }
      if (typeof updates.officialRemarks === 'string') {
        patch.officialRemarks = updates.officialRemarks;
      }
      await updateDoc(doc(db, 'service_requests', requestId), patch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `service_requests/${requestId}`);
    }
  }
  await apiFetch(`/api/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  }).catch(() => {});
}

// RBAC Users, Audit Logs & Backups
export async function loadUsersDirectory(user: UserProfile): Promise<UserProfile[]> {
  if (user.authProvider === 'google' && (user.role === 'staff' || user.role === 'admin')) {
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(50)));
      const firestoreUsers: UserProfile[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          email: '',
          displayName: data.displayName,
          role: data.role,
          department: data.department,
          studentOrStaffId: d.id.slice(0, 8).toUpperCase(),
          authProvider: 'google',
          encryptedAtRest: true,
          createdAt: tsToIso(data.createdAt),
          updatedAt: tsToIso(data.updatedAt),
        };
      });
      const serverRes = await apiFetch<{ users: UserProfile[] }>('/api/users').catch(() => ({ users: [] }));
      const byUid = new Map<string, UserProfile>();
      for (const u of serverRes.users) byUid.set(u.uid, u);
      for (const u of firestoreUsers) {
        const existing = byUid.get(u.uid);
        byUid.set(u.uid, existing ? { ...u, email: existing.email, studentOrStaffId: existing.studentOrStaffId } : u);
      }
      return Array.from(byUid.values());
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }
  }
  const res = await apiFetch<{ users: UserProfile[] }>('/api/users');
  return res.users;
}

export async function updateUserRoleTier(
  actor: UserProfile,
  targetUser: UserProfile,
  newRole: UserRole
): Promise<void> {
  if (actor.authProvider === 'google' && targetUser.authProvider === 'google') {
    try {
      await updateDoc(doc(db, 'users', targetUser.uid), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });
      if (newRole === 'admin') {
        await setDoc(doc(db, 'admins', targetUser.uid), {
          uid: targetUser.uid,
          email: targetUser.email || `${targetUser.uid}@campuscore.edu`,
          office: targetUser.department,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      } else if (newRole === 'staff') {
        await setDoc(doc(db, 'staff', targetUser.uid), {
          uid: targetUser.uid,
          email: targetUser.email || `${targetUser.uid}@campuscore.edu`,
          office: targetUser.department,
          grantedBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetUser.uid}`);
    }
  }
  await apiFetch(`/api/users/${encodeURIComponent(targetUser.uid)}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role: newRole }),
  }).catch(() => {});
}

export async function loadAuditLogs(): Promise<AuditLogEntry[]> {
  const res = await apiFetch<{ logs: AuditLogEntry[] }>('/api/audit');
  return res.logs;
}

export async function loadBackups(): Promise<BackupSnapshot[]> {
  const res = await apiFetch<{ backups: BackupSnapshot[] }>('/api/backups');
  return res.backups;
}

export async function triggerManualBackup(): Promise<BackupSnapshot> {
  const res = await apiFetch<{ backup: BackupSnapshot }>('/api/backups', {
    method: 'POST',
  });
  return res.backup;
}

export async function downloadBackupBundle(backupId: string): Promise<void> {
  const headers = new Headers();
  if (memoryBearerToken) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }
  const resp = await fetch(`/api/backups/${encodeURIComponent(backupId)}/download`, { headers });
  if (!resp.ok) {
    throw new Error('Could not download backup archive.');
  }
  const blob = await resp.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${backupId}.campuscore-backup.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function loadStudentAcademics(uid?: string): Promise<StudentAcademicProfile> {
  const path = uid ? `/api/academics/${encodeURIComponent(uid)}` : '/api/academics';
  const res = await apiFetch<{ academics: StudentAcademicProfile }>(path);
  return res.academics;
}

// Assignments & Quizzes API
export async function loadAssessments(uid?: string): Promise<StudentAssessment[]> {
  const path = uid ? `/api/assessments?uid=${encodeURIComponent(uid)}` : '/api/assessments';
  const res = await apiFetch<{ assessments: StudentAssessment[] }>(path);
  return res.assessments;
}

export async function createAssessment(payload: {
  title: string;
  type: 'Assignment' | 'Quiz';
  subjectCode: string;
  subjectName: string;
  instructions: string;
  dueDate: string;
  maxMarks: number;
  targetUid?: string;
}): Promise<{ createdCount: number; sample: StudentAssessment }> {
  return apiFetch('/api/assessments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function submitAssessment(
  assessmentId: string,
  payload: { submissionText?: string; selectedAnswers?: number[] }
): Promise<StudentAssessment> {
  const res = await apiFetch<{ assessment: StudentAssessment }>(
    `/api/assessments/${encodeURIComponent(assessmentId)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return res.assessment;
}

export async function gradeAssessment(
  assessmentId: string,
  payload: { awardedMarks: number; graderRemarks: string }
): Promise<StudentAssessment> {
  const res = await apiFetch<{ assessment: StudentAssessment }>(
    `/api/assessments/${encodeURIComponent(assessmentId)}/grade`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return res.assessment;
}

// Separate Examination Phase API
export async function loadExamPortal(uid?: string): Promise<{
  timetable: ExamScheduleItem[];
  academics: StudentAcademicProfile;
  failedSubjects: FailedSubjectDetail[];
  supplementaryFee: StudentFeeRecord | null;
  registrations: ExamRegistration[];
  hallTicketEligibility: HallTicketEligibility;
}> {
  const path = uid ? `/api/exams?uid=${encodeURIComponent(uid)}` : '/api/exams';
  return apiFetch(path);
}

export async function submitExamRegistration(payload: {
  ownerId?: string;
  examType: 'Regular End-Semester' | 'Supplementary' | 'Revaluation';
  semester: number;
  subjectCodes: string[];
  notes: string;
}): Promise<ExamRegistration> {
  const res = await apiFetch<{ registration: ExamRegistration }>('/api/exams/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.registration;
}

export async function verifyExamRegistration(
  registrationId: string,
  status: ExamRegistration['status']
): Promise<ExamRegistration> {
  const res = await apiFetch<{ registration: ExamRegistration }>(
    `/api/exams/registrations/${encodeURIComponent(registrationId)}/verify`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
  return res.registration;
}

export async function updateVerifiedExamMarks(payload: {
  uid: string;
  semester: number;
  subjectCode: string;
  internalMarks: number;
  externalMarks: number;
}): Promise<StudentAcademicProfile> {
  const res = await apiFetch<{ academics: StudentAcademicProfile }>('/api/exams/marks', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.academics;
}

// Fee Receipts & Payments Database API
export async function loadFees(uid?: string): Promise<StudentFeeRecord[]> {
  const path = uid ? `/api/fees?uid=${encodeURIComponent(uid)}` : '/api/fees';
  const res = await apiFetch<{ fees: StudentFeeRecord[] }>(path);
  return res.fees;
}

export async function createFeeInvoice(payload: {
  ownerId: string;
  feeType: StudentFeeRecord['feeType'];
  academicYear: string;
  semester: number;
  amountInr: number;
  dueDate: string;
}): Promise<StudentFeeRecord> {
  const res = await apiFetch<{ fee: StudentFeeRecord }>('/api/fees', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.fee;
}

export async function payFeeInvoice(
  feeId: string,
  payload: {
    paymentMethod: 'UPI QR' | 'UPI' | 'Net Banking' | 'Debit/Credit Card' | 'Campus Challan';
    transactionRef?: string;
    note?: string;
  }
): Promise<StudentFeeRecord> {
  const res = await apiFetch<{ fee: StudentFeeRecord }>(`/api/fees/${encodeURIComponent(feeId)}/pay`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.fee;
}

export async function verifyFeeInvoice(feeId: string): Promise<StudentFeeRecord> {
  const res = await apiFetch<{ fee: StudentFeeRecord }>(`/api/fees/${encodeURIComponent(feeId)}/verify`, {
    method: 'PATCH',
  });
  return res.fee;
}
