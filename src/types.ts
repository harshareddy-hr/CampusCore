export type UserRole = 'student' | 'staff' | 'admin';

export type DocumentCategory =
  | 'Examinations'
  | 'Certificates'
  | 'Scholarships'
  | 'Attendance'
  | 'Grievances'
  | 'Campus';

export type RequestStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Action Required'
  | 'Approved'
  | 'Closed';

export type EnquiryStatus = 'Answered' | 'Flagged' | 'Resolved';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department: string;
  studentOrStaffId: string;
  authProvider: 'google' | 'password';
  phone?: string;
  emergencyContact?: string;
  encryptedAtRest: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SubjectRecord {
  subjectCode: string;
  subjectName: string;
  credits: number;
  classesHeld: number;
  classesAttended: number;
  attendancePercent: number;
  internalMarks: number;
  externalMarks: number;
  totalMarks: number;
  grade: 'O' | 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
  gradePoints: number;
  resultStatus: 'Pass' | 'Supplementary';
  marksVerified?: boolean;
}

export interface SemesterAcademicRecord {
  year: 1 | 2 | 3;
  semester: 1 | 2 | 3 | 4 | 5 | 6;
  academicTerm: string;
  sgpa: number;
  attendancePercent: number;
  creditsEarned: number;
  totalCredits: number;
  subjects: SubjectRecord[];
}

export interface StudentAcademicProfile {
  uid: string;
  rollNumber: string;
  displayName: string;
  email: string;
  program: string;
  batch: string;
  currentYear: number;
  currentSemester: number;
  facultyAdvisor: string;
  overallCgpa: number;
  overallAttendancePercent: number;
  totalBacklogs: number;
  academicStanding: 'Good Standing' | 'Condonation Advisory' | 'Attendance Shortage';
  semesters: SemesterAcademicRecord[];
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export interface StudentAssessment {
  id: string;
  ownerId: string;
  ownerName: string;
  rollNumber: string;
  type: 'Assignment' | 'Quiz';
  subjectCode: string;
  subjectName: string;
  semester: number;
  title: string;
  instructions: string;
  dueDate: string;
  maxMarks: number;
  awardedMarks: number | null;
  status: 'Pending' | 'Submitted' | 'Verified';
  submissionText?: string;
  submittedAt?: string;
  verifiedByEmail?: string;
  graderRemarks?: string;
  quizQuestions?: QuizQuestion[];
  selectedAnswers?: number[];
  updatedAt: string;
}

export interface ExamScheduleItem {
  subjectCode: string;
  subjectName: string;
  examDate: string;
  sessionTime: string;
  room: string;
  examType: 'Theory' | 'Laboratory';
}

export interface ExamRegistration {
  id: string;
  ownerId: string;
  ownerName: string;
  rollNumber: string;
  examType: 'Regular End-Semester' | 'Supplementary' | 'Revaluation';
  semester: number;
  subjectCodes: string[];
  status: 'Registered' | 'Hall Ticket Issued' | 'Verified' | 'Completed';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudentFeeRecord {
  id: string;
  ownerId: string;
  ownerName: string;
  rollNumber: string;
  feeType:
    | 'Tuition Fee'
    | 'Examination Fee'
    | 'Supplementary Exam Fee'
    | 'Hostel & Mess Fee'
    | 'Library / Lab Fee';
  academicYear: string;
  semester: number;
  amountInr: number;
  status: 'Pending' | 'Paid' | 'Verified';
  dueDate: string;
  supplementarySubjects?: Array<{
    year: number;
    semester: number;
    subjectCode: string;
    subjectName: string;
  }>;
  receiptNumber?: string;
  paymentMethod?: 'UPI QR' | 'UPI' | 'Net Banking' | 'Debit/Credit Card' | 'Campus Challan';
  transactionRef?: string;
  paidAt?: string;
  verifiedByEmail?: string;
  verificationHash?: string;
  encryptedPaymentNote?: string;
  decryptedPaymentNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FailedSubjectDetail {
  year: number;
  semester: number;
  subjectCode: string;
  subjectName: string;
  credits: number;
  internalMarks: number;
  externalMarks: number;
  totalMarks: number;
  grade: 'F';
}

export interface HallTicketEligibility {
  attendancePercent: number;
  attendanceEligible: boolean;
  pendingFeeCount: number;
  duesCleared: boolean;
  eligible: boolean;
  hallTicketNumber: string;
}

export interface InstitutionalDocument {
  id: string;
  docCode: string;
  title: string;
  category: DocumentCategory;
  office: string;
  version: string;
  effectiveDate: string;
  summary: string;
  content: string;
  visibility: 'campus';
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourceCitation {
  docCode: string;
  title: string;
  office: string;
  section: string;
  quote: string;
}

export interface ChecklistItem {
  stepNumber: number;
  title: string;
  requiredDocument: string;
  office: string;
  timeline: string;
  completed: boolean;
}

export interface StudentEnquiry {
  id: string;
  ownerId: string;
  ownerName: string;
  question: string;
  language: string;
  answer: string;
  isUnanswered: boolean;
  missingInfoNote: string;
  suggestedOffice?: string;
  citations: SourceCitation[];
  checklist: ChecklistItem[];
  status: EnquiryStatus;
  reviewedByUid?: string;
  resolutionNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceRequest {
  id: string;
  ticketNumber: string;
  ownerId: string;
  ownerName: string;
  category: DocumentCategory;
  office: string;
  title: string;
  details: string;
  encryptedDetails?: string;
  status: RequestStatus;
  priority: 'Standard' | 'Urgent';
  assignedStaffUid?: string;
  officialRemarks?: string;
  checklistProgress: boolean[];
  checklistItems?: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  targetPath: string;
  outcome: 'Allowed' | 'Denied' | 'Encrypted' | 'Backup';
  detail: string;
  createdAt: string;
}

export interface BackupSnapshot {
  id: string;
  createdByUid: string;
  createdByEmail: string;
  scope: string;
  recordCount: number;
  sha256Checksum: string;
  encryptionAlg: 'AES-256-GCM';
  status: 'Verified';
  trigger: 'Automated' | 'Manual';
  createdAt: string;
}
