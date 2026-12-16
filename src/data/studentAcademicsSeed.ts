import type {
  SemesterAcademicRecord,
  StudentAcademicProfile,
  SubjectRecord,
} from '../types.ts';
import { SEED_STUDENT_ROSTER } from './studentRosterSeed.ts';

interface SubjectTemplate {
  code: string;
  name: string;
  credits: number;
  totalClasses: number;
}

interface SemesterTemplate {
  year: 1 | 2 | 3;
  semester: 1 | 2 | 3 | 4 | 5 | 6;
  term: string;
  subjects: SubjectTemplate[];
}

const CURRICULUM_3_YEARS: SemesterTemplate[] = [
  {
    year: 1,
    semester: 1,
    term: '2024–25 Odd Semester',
    subjects: [
      { code: 'CS1101', name: 'Engineering Mathematics I', credits: 4, totalClasses: 60 },
      { code: 'CS1102', name: 'Applied Physics', credits: 4, totalClasses: 56 },
      { code: 'CS1103', name: 'Problem Solving & C Programming', credits: 4, totalClasses: 60 },
      { code: 'CS1104', name: 'Basic Electrical Engineering', credits: 3, totalClasses: 48 },
      { code: 'CS1105', name: 'Engineering Graphics & Design', credits: 2, totalClasses: 40 },
      { code: 'CS1106', name: 'C Programming Laboratory', credits: 2, totalClasses: 36 },
    ],
  },
  {
    year: 1,
    semester: 2,
    term: '2024–25 Even Semester',
    subjects: [
      { code: 'CS1201', name: 'Engineering Mathematics II', credits: 4, totalClasses: 60 },
      { code: 'CS1202', name: 'Engineering Chemistry', credits: 3, totalClasses: 48 },
      { code: 'CS1203', name: 'Data Structures', credits: 4, totalClasses: 60 },
      { code: 'CS1204', name: 'Digital Logic Design', credits: 3, totalClasses: 48 },
      { code: 'CS1205', name: 'Technical English Communication', credits: 3, totalClasses: 44 },
      { code: 'CS1206', name: 'Data Structures Laboratory', credits: 2, totalClasses: 36 },
    ],
  },
  {
    year: 2,
    semester: 3,
    term: '2025–26 Odd Semester',
    subjects: [
      { code: 'DS2101', name: 'Discrete Mathematics', credits: 4, totalClasses: 58 },
      { code: 'DS2102', name: 'Computer Organization & Architecture', credits: 3, totalClasses: 48 },
      { code: 'DS2103', name: 'Object-Oriented Programming (Java)', credits: 4, totalClasses: 56 },
      { code: 'DS2104', name: 'Database Management Systems', credits: 4, totalClasses: 60 },
      { code: 'DS2105', name: 'Probability & Statistics for Data Science', credits: 4, totalClasses: 56 },
      { code: 'DS2106', name: 'DBMS & Java Programming Lab', credits: 2, totalClasses: 36 },
    ],
  },
  {
    year: 2,
    semester: 4,
    term: '2025–26 Even Semester',
    subjects: [
      { code: 'DS2201', name: 'Design & Analysis of Algorithms', credits: 4, totalClasses: 60 },
      { code: 'DS2202', name: 'Operating Systems', credits: 4, totalClasses: 56 },
      { code: 'DS2203', name: 'Software Engineering', credits: 3, totalClasses: 48 },
      { code: 'DS2204', name: 'Python for Data Science', credits: 4, totalClasses: 56 },
      { code: 'DS2205', name: 'Computer Networks', credits: 3, totalClasses: 48 },
      { code: 'DS2206', name: 'Algorithms & Data Science Lab', credits: 2, totalClasses: 36 },
    ],
  },
  {
    year: 3,
    semester: 5,
    term: '2026–27 Odd Semester',
    subjects: [
      { code: 'DS3101', name: 'Machine Learning', credits: 4, totalClasses: 60 },
      { code: 'DS3102', name: 'Big Data Analytics', credits: 4, totalClasses: 56 },
      { code: 'DS3103', name: 'Web Technologies & APIs', credits: 3, totalClasses: 48 },
      { code: 'DS3104', name: 'Formal Languages & Automata Theory', credits: 3, totalClasses: 48 },
      { code: 'DS3105', name: 'Data Visualization & Storytelling', credits: 3, totalClasses: 44 },
      { code: 'DS3106', name: 'Machine Learning & Web Lab', credits: 2, totalClasses: 36 },
    ],
  },
  {
    year: 3,
    semester: 6,
    term: '2026–27 Even Semester',
    subjects: [
      { code: 'DS3201', name: 'Deep Learning & Neural Networks', credits: 4, totalClasses: 58 },
      { code: 'DS3202', name: 'Natural Language Processing', credits: 4, totalClasses: 54 },
      { code: 'DS3203', name: 'Cloud Computing & Security', credits: 3, totalClasses: 46 },
      { code: 'DS3204', name: 'Data Mining & Warehousing', credits: 3, totalClasses: 46 },
      { code: 'DS3205', name: 'Distributed Systems', credits: 3, totalClasses: 44 },
      { code: 'DS3206', name: 'Deep Learning & Cloud Lab', credits: 2, totalClasses: 34 },
    ],
  },
];

const FACULTY_ADVISORS = [
  'Dr. R. Subramanian (Associate Professor, CSE-DS)',
  'Prof. K. Anitha Devi (Assistant Professor, CSE-DS)',
  'Dr. S. Venkatesh (Professor, Data Science)',
  'Prof. M. Priya Darshini (Assistant Professor, CSE-DS)',
];

function computeGrade(total: number): {
  grade: SubjectRecord['grade'];
  points: number;
  status: SubjectRecord['resultStatus'];
} {
  if (total >= 90) return { grade: 'O', points: 10, status: 'Pass' };
  if (total >= 80) return { grade: 'A+', points: 9, status: 'Pass' };
  if (total >= 70) return { grade: 'A', points: 8, status: 'Pass' };
  if (total >= 60) return { grade: 'B+', points: 7, status: 'Pass' };
  if (total >= 50) return { grade: 'B', points: 6, status: 'Pass' };
  if (total >= 40) return { grade: 'C', points: 5, status: 'Pass' };
  return { grade: 'F', points: 0, status: 'Supplementary' };
}

function deterministicHash(seed: number, step: number): number {
  const x = Math.sin(seed * 9301 + step * 49297 + 233280) * 10000;
  return x - Math.floor(x);
}

export function buildAcademicProfileForUser(params: {
  uid: string;
  rollNumber: string;
  displayName: string;
  email: string;
  department?: string;
}): StudentAcademicProfile {
  const numericMatch = params.rollNumber.match(/(\d{2})$/);
  const studentIndex = numericMatch ? parseInt(numericMatch[1], 10) : 1;

  // Determine baseline tier for realistic variety across 99 students
  const isHighPerformer = studentIndex % 4 === 1 || studentIndex % 5 === 0;
  const hasCondonationCase = studentIndex % 11 === 4;

  const semesters: SemesterAcademicRecord[] = CURRICULUM_3_YEARS.map((semTpl, semIdx) => {
    let semHeld = 0;
    let semAttended = 0;
    let semWeightedPoints = 0;
    let semCredits = 0;
    let semCreditsEarned = 0;

    const subjects: SubjectRecord[] = semTpl.subjects.map((subTpl, subIdx) => {
      const randA = deterministicHash(studentIndex + 10, semIdx * 10 + subIdx);
      const randB = deterministicHash(studentIndex + 40, semIdx * 13 + subIdx);

      // Attendance percentage
      let targetAttendance = isHighPerformer
        ? 0.84 + randA * 0.14
        : 0.76 + randA * 0.18;

      // Give realistic medical condonation example on latest semester for select students
      if (hasCondonationCase && semTpl.semester === 6 && subIdx < 2) {
        targetAttendance = 0.69 + randA * 0.04;
      }

      const classesAttended = Math.min(
        subTpl.totalClasses,
        Math.max(1, Math.round(subTpl.totalClasses * targetAttendance))
      );
      const attendancePercent = Number(((classesAttended / subTpl.totalClasses) * 100).toFixed(1));

      // Marks: Internal (max 30), External (max 70)
      const hasSem4Supplementary =
        (studentIndex % 5 === 2 || studentIndex % 7 === 0) &&
        semTpl.semester === 4 &&
        subIdx === 0;
      const hasSem5Supplementary =
        studentIndex % 10 === 2 && semTpl.semester === 5 && subIdx === 3;

      const internalBase = isHighPerformer ? 24 : 20;
      let internalMarks = Math.min(30, Math.round(internalBase + randA * (30 - internalBase)));

      const externalBase = isHighPerformer ? 53 : 42;
      let externalMarks = Math.min(70, Math.round(externalBase + randB * (70 - externalBase)));

      if (hasSem4Supplementary) {
        internalMarks = 13;
        externalMarks = 19; // Total 32 (< 40 -> Grade F / Supplementary)
      } else if (hasSem5Supplementary) {
        internalMarks = 12;
        externalMarks = 21; // Total 33 (< 40 -> Grade F / Supplementary)
      }

      const totalMarks = internalMarks + externalMarks;

      const { grade, points, status } = computeGrade(totalMarks);

      semHeld += subTpl.totalClasses;
      semAttended += classesAttended;
      semCredits += subTpl.credits;
      if (status === 'Pass') {
        semCreditsEarned += subTpl.credits;
        semWeightedPoints += subTpl.credits * points;
      }

      return {
        subjectCode: subTpl.code,
        subjectName: subTpl.name,
        credits: subTpl.credits,
        classesHeld: subTpl.totalClasses,
        classesAttended,
        attendancePercent,
        internalMarks,
        externalMarks,
        totalMarks,
        grade,
        gradePoints: points,
        resultStatus: status,
      };
    });

    const sgpa = Number((semWeightedPoints / semCredits).toFixed(2));
    const attendancePercent = Number(((semAttended / semHeld) * 100).toFixed(1));

    return {
      year: semTpl.year,
      semester: semTpl.semester,
      academicTerm: semTpl.term,
      sgpa,
      attendancePercent,
      creditsEarned: semCreditsEarned,
      totalCredits: semCredits,
      subjects,
    };
  });

  const totalCredits = semesters.reduce((acc, s) => acc + s.totalCredits, 0);
  const weightedCgpa = semesters.reduce((acc, s) => acc + s.sgpa * s.totalCredits, 0);
  const overallCgpa = Number((weightedCgpa / totalCredits).toFixed(2));

  const totalHeld = semesters.reduce(
    (acc, s) => acc + s.subjects.reduce((subAcc, sub) => subAcc + sub.classesHeld, 0),
    0
  );
  const totalAttended = semesters.reduce(
    (acc, s) => acc + s.subjects.reduce((subAcc, sub) => subAcc + sub.classesAttended, 0),
    0
  );
  const overallAttendancePercent = Number(((totalAttended / totalHeld) * 100).toFixed(1));

  const totalBacklogs = semesters.reduce(
    (acc, s) => acc + s.subjects.filter((sub) => sub.resultStatus === 'Supplementary').length,
    0
  );

  const latestAttendance = semesters[semesters.length - 1].attendancePercent;
  const academicStanding: StudentAcademicProfile['academicStanding'] =
    latestAttendance < 65
      ? 'Attendance Shortage'
      : latestAttendance < 75
      ? 'Condonation Advisory'
      : 'Good Standing';

  return {
    uid: params.uid,
    rollNumber: params.rollNumber,
    displayName: params.displayName,
    email: params.email,
    program: 'B.Tech in Computer Science & Engineering (Data Science)',
    batch: '2024–2028',
    currentYear: 3,
    currentSemester: 6,
    facultyAdvisor: FACULTY_ADVISORS[studentIndex % FACULTY_ADVISORS.length],
    overallCgpa,
    overallAttendancePercent,
    totalBacklogs,
    academicStanding,
    semesters,
  };
}

export const SEEDED_ACADEMICS_MAP: Record<string, StudentAcademicProfile> = Object.fromEntries(
  SEED_STUDENT_ROSTER.map((s) => {
    const uid = `stu_${s.rollNumber.toLowerCase()}`;
    return [
      uid,
      buildAcademicProfileForUser({
        uid,
        rollNumber: s.rollNumber,
        displayName: s.displayName,
        email: s.email,
        department: s.department,
      }),
    ];
  })
);
