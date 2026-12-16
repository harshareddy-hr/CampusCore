import type {
  ExamRegistration,
  ExamScheduleItem,
  QuizQuestion,
  StudentAssessment,
  StudentFeeRecord,
} from '../types.ts';
import { SEED_STUDENT_ROSTER } from './studentRosterSeed.ts';

export const SEMESTER_6_EXAM_TIMETABLE: ExamScheduleItem[] = [
  {
    subjectCode: 'DS3201',
    subjectName: 'Deep Learning & Neural Networks',
    examDate: '2026-12-22',
    sessionTime: '09:30 AM – 12:30 PM',
    room: 'Block A · Hall 201',
    examType: 'Theory',
  },
  {
    subjectCode: 'DS3202',
    subjectName: 'Natural Language Processing',
    examDate: '2026-12-24',
    sessionTime: '09:30 AM – 12:30 PM',
    room: 'Block A · Hall 204',
    examType: 'Theory',
  },
  {
    subjectCode: 'DS3203',
    subjectName: 'Cloud Computing & Security',
    examDate: '2026-12-26',
    sessionTime: '09:30 AM – 12:30 PM',
    room: 'Block B · Hall 102',
    examType: 'Theory',
  },
  {
    subjectCode: 'DS3204',
    subjectName: 'Data Mining & Warehousing',
    examDate: '2026-12-28',
    sessionTime: '09:30 AM – 12:30 PM',
    room: 'Block B · Hall 105',
    examType: 'Theory',
  },
  {
    subjectCode: 'DS3205',
    subjectName: 'Distributed Systems',
    examDate: '2026-12-30',
    sessionTime: '09:30 AM – 12:30 PM',
    room: 'Block C · Hall 301',
    examType: 'Theory',
  },
  {
    subjectCode: 'DS3206',
    subjectName: 'Deep Learning & Cloud Lab',
    examDate: '2027-01-03',
    sessionTime: '01:30 PM – 04:30 PM',
    room: 'Data Science Lab 2',
    examType: 'Laboratory',
  },
];

const NLP_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'nlp-q1',
    prompt: 'Which mechanism allows Transformer models to weigh token dependencies regardless of distance in a sequence?',
    options: [
      'Recurrent hidden state decay',
      'Scaled dot-product self-attention',
      'Fixed n-gram sliding window',
      'Tf-idf term weighting',
    ],
    correctIndex: 1,
  },
  {
    id: 'nlp-q2',
    prompt: 'What is the purpose of positional encoding in Transformer architectures?',
    options: [
      'Inject token order information since self-attention is permutation-invariant',
      'Reduce vocabulary size during tokenization',
      'Normalize output logits before softmax',
      'Compress embeddings into binary vectors',
    ],
    correctIndex: 0,
  },
  {
    id: 'nlp-q3',
    prompt: 'Which subword tokenization algorithm merges the most frequent character pairs iteratively?',
    options: [
      'Porter Stemming',
      'Byte-Pair Encoding (BPE)',
      'One-Hot Indexing',
      'Stopword Pruning',
    ],
    correctIndex: 1,
  },
];

const DM_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'dm-q1',
    prompt: 'In the Apriori algorithm, if an itemset is infrequent, what happens to all of its supersets?',
    options: [
      'They must also be infrequent (anti-monotonicity)',
      'They require a second pass with higher confidence',
      'They become frequent automatically',
      'They are promoted to association rules',
    ],
    correctIndex: 0,
  },
  {
    id: 'dm-q2',
    prompt: 'Which metric measures how much more often two items occur together than expected if statistically independent?',
    options: ['Support', 'Confidence', 'Lift', 'Entropy'],
    correctIndex: 2,
  },
  {
    id: 'dm-q3',
    prompt: 'Which clustering algorithm can discover arbitrarily shaped clusters and identify noise points?',
    options: ['K-Means', 'DBSCAN', 'K-Medoids', 'Bisecting K-Means'],
    correctIndex: 1,
  },
];

export function buildAssessmentsForStudent(params: {
  uid: string;
  rollNumber: string;
  displayName: string;
  indexOffset?: number;
}): StudentAssessment[] {
  const ts = new Date().toISOString();
  const idx = params.indexOffset ?? 1;
  const isOdd = idx % 2 === 1;

  return [
    {
      id: `asgn_${params.uid}_1`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      type: 'Assignment',
      subjectCode: 'DS3201',
      subjectName: 'Deep Learning & Neural Networks',
      semester: 6,
      title: 'Assignment 1: CNN Residual Blocks & Vanishing Gradient Analysis',
      instructions:
        'Summarize your residual skip-connection experiment, training loss curve observations, and validation accuracy comparison.',
      dueDate: '2026-12-19',
      maxMarks: 15,
      awardedMarks: isOdd ? 14 : null,
      status: isOdd ? 'Verified' : 'Submitted',
      submissionText:
        'Implemented 18-layer ResNet baseline on CIFAR-10 subset; skip connections reduced validation loss from 0.64 to 0.31 in 25 epochs.',
      submittedAt: '2026-12-14T10:20:00.000Z',
      verifiedByEmail: isOdd ? 'faculty.ds@campuscore.edu' : undefined,
      graderRemarks: isOdd ? 'Clear ablation metrics and clean gradient analysis.' : undefined,
      updatedAt: ts,
    },
    {
      id: `asgn_${params.uid}_2`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      type: 'Assignment',
      subjectCode: 'DS3203',
      subjectName: 'Cloud Computing & Security',
      semester: 6,
      title: 'Assignment 2: Envelope Encryption (AES-256-GCM) & RBAC Design',
      instructions:
        'Document how authentication tags protect ciphertext integrity and how RBAC rules isolate tenant records.',
      dueDate: '2026-12-21',
      maxMarks: 15,
      awardedMarks: null,
      status: 'Pending',
      updatedAt: ts,
    },
    {
      id: `quiz_${params.uid}_1`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      type: 'Quiz',
      subjectCode: 'DS3202',
      subjectName: 'Natural Language Processing',
      semester: 6,
      title: 'Quiz 1: Transformers, Self-Attention & Tokenization',
      instructions: 'Answer all 3 conceptual questions. Auto-scored upon submission and open for faculty verification.',
      dueDate: '2026-12-20',
      maxMarks: 15,
      awardedMarks: null,
      status: 'Pending',
      quizQuestions: NLP_QUIZ_QUESTIONS,
      updatedAt: ts,
    },
    {
      id: `quiz_${params.uid}_2`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      type: 'Quiz',
      subjectCode: 'DS3204',
      subjectName: 'Data Mining & Warehousing',
      semester: 6,
      title: 'Quiz 2: Association Rule Mining & Density Clustering',
      instructions: 'Answer all 3 questions covering Apriori, Lift, and DBSCAN.',
      dueDate: '2026-12-18',
      maxMarks: 15,
      awardedMarks: isOdd ? 15 : 10,
      status: isOdd ? 'Verified' : 'Submitted',
      selectedAnswers: isOdd ? [0, 2, 1] : [0, 1, 1],
      submittedAt: '2026-12-13T15:40:00.000Z',
      verifiedByEmail: isOdd ? 'faculty.ds@campuscore.edu' : undefined,
      graderRemarks: isOdd ? 'All 3 answers verified.' : 'Pending faculty verification.',
      quizQuestions: DM_QUIZ_QUESTIONS,
      updatedAt: ts,
    },
  ];
}

export function buildFeesForStudent(params: {
  uid: string;
  rollNumber: string;
  displayName: string;
  indexOffset?: number;
  encryptNote: (plain: string) => string;
  hashReceipt: (input: string) => string;
}): StudentFeeRecord[] {
  const ts = new Date().toISOString();
  const idx = params.indexOffset ?? 1;
  const examPaid = idx % 3 !== 0; // Give mix of paid & pending exam fees for testing
  const year3Paid = idx % 5 !== 0;

  const records: StudentFeeRecord[] = [
    {
      id: `fee_${params.uid}_y1`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      feeType: 'Tuition Fee',
      academicYear: '2024–25 (Year 1)',
      semester: 1,
      amountInr: 95000,
      status: 'Verified',
      dueDate: '2024-08-15',
      receiptNumber: `RCP-2024-${1000 + idx}`,
      paymentMethod: 'Net Banking',
      transactionRef: `NB24${params.rollNumber}01`,
      paidAt: '2024-08-10T09:15:00.000Z',
      verifiedByEmail: 'accounts@campuscore.edu',
      verificationHash: params.hashReceipt(`RCP-2024-${1000 + idx}:${params.rollNumber}:95000`),
      encryptedPaymentNote: params.encryptNote(
        `Year 1 Annual Tuition Cleared | Roll ${params.rollNumber} | Ref NB24${params.rollNumber}01`
      ),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `fee_${params.uid}_y2`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      feeType: 'Tuition Fee',
      academicYear: '2025–26 (Year 2)',
      semester: 3,
      amountInr: 95000,
      status: 'Verified',
      dueDate: '2025-08-15',
      receiptNumber: `RCP-2025-${2000 + idx}`,
      paymentMethod: 'UPI',
      transactionRef: `UPI25${params.rollNumber}02`,
      paidAt: '2025-08-12T11:30:00.000Z',
      verifiedByEmail: 'accounts@campuscore.edu',
      verificationHash: params.hashReceipt(`RCP-2025-${2000 + idx}:${params.rollNumber}:95000`),
      encryptedPaymentNote: params.encryptNote(
        `Year 2 Annual Tuition Cleared | Roll ${params.rollNumber} | Ref UPI25${params.rollNumber}02`
      ),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `fee_${params.uid}_y3`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      feeType: 'Tuition Fee',
      academicYear: '2026–27 (Year 3)',
      semester: 5,
      amountInr: 95000,
      status: year3Paid ? 'Verified' : 'Pending',
      dueDate: '2026-12-20',
      receiptNumber: year3Paid ? `RCP-2026-${3000 + idx}` : undefined,
      paymentMethod: year3Paid ? 'Net Banking' : undefined,
      transactionRef: year3Paid ? `NB26${params.rollNumber}03` : undefined,
      paidAt: year3Paid ? '2026-08-14T14:00:00.000Z' : undefined,
      verifiedByEmail: year3Paid ? 'accounts@campuscore.edu' : undefined,
      verificationHash: year3Paid
        ? params.hashReceipt(`RCP-2026-${3000 + idx}:${params.rollNumber}:95000`)
        : undefined,
      encryptedPaymentNote: params.encryptNote(
        year3Paid
          ? `Year 3 Tuition Cleared | Roll ${params.rollNumber}`
          : `Year 3 Tuition Invoice Pending | Roll ${params.rollNumber}`
      ),
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: `fee_${params.uid}_ex6`,
      ownerId: params.uid,
      ownerName: params.displayName,
      rollNumber: params.rollNumber,
      feeType: 'Examination Fee',
      academicYear: '2026–27 (Year 3 · Sem 6)',
      semester: 6,
      amountInr: 1500,
      status: examPaid ? 'Verified' : 'Pending',
      dueDate: '2026-12-18',
      receiptNumber: examPaid ? `RCP-EX6-${4000 + idx}` : undefined,
      paymentMethod: examPaid ? 'UPI' : undefined,
      transactionRef: examPaid ? `UPIEX6${params.rollNumber}` : undefined,
      paidAt: examPaid ? '2026-12-02T16:10:00.000Z' : undefined,
      verifiedByEmail: examPaid ? 'accounts@campuscore.edu' : undefined,
      verificationHash: examPaid
        ? params.hashReceipt(`RCP-EX6-${4000 + idx}:${params.rollNumber}:1500`)
        : undefined,
      encryptedPaymentNote: params.encryptNote(
        examPaid
          ? `Semester 6 End-Exam Fee Paid | Roll ${params.rollNumber}`
          : `Semester 6 End-Exam Fee Pending (Form EX-01) | Roll ${params.rollNumber}`
      ),
      createdAt: ts,
      updatedAt: ts,
    },
  ];

  return records;
}

export function buildSeededPortalCollections(params: {
  encryptNote: (plain: string) => string;
  hashReceipt: (input: string) => string;
}): {
  assessments: StudentAssessment[];
  examRegistrations: ExamRegistration[];
  feeRecords: StudentFeeRecord[];
} {
  const ts = new Date().toISOString();
  const assessments: StudentAssessment[] = [];
  const examRegistrations: ExamRegistration[] = [];
  const feeRecords: StudentFeeRecord[] = [];

  SEED_STUDENT_ROSTER.forEach((student, idx) => {
    const uid = `stu_${student.rollNumber.toLowerCase()}`;
    const num = idx + 1;
    assessments.push(
      ...buildAssessmentsForStudent({
        uid,
        rollNumber: student.rollNumber,
        displayName: student.displayName,
        indexOffset: num,
      })
    );
    feeRecords.push(
      ...buildFeesForStudent({
        uid,
        rollNumber: student.rollNumber,
        displayName: student.displayName,
        indexOffset: num,
        encryptNote: params.encryptNote,
        hashReceipt: params.hashReceipt,
      })
    );
    examRegistrations.push({
      id: `exreg_${uid}_s6`,
      ownerId: uid,
      ownerName: student.displayName,
      rollNumber: student.rollNumber,
      examType: 'Regular End-Semester',
      semester: 6,
      subjectCodes: ['DS3201', 'DS3202', 'DS3203', 'DS3204', 'DS3205', 'DS3206'],
      status: num % 3 !== 0 && num % 5 !== 0 ? 'Hall Ticket Issued' : 'Registered',
      notes: 'Regular Semester 6 End-Semester Examination Form EX-01',
      createdAt: ts,
      updatedAt: ts,
    });
  });

  return { assessments, examRegistrations, feeRecords };
}
