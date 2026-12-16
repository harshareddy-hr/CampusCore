import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  GraduationCap,
  HelpCircle,
  Lock,
  Plus,
  Search,
} from 'lucide-react';
import {
  createAssessment,
  gradeAssessment,
  loadAssessments,
  loadStudentAcademics,
  submitAssessment,
} from '../lib/apiClient.ts';
import type { StudentAcademicProfile, StudentAssessment, UserProfile } from '../types.ts';

interface StudentAcademicsViewProps {
  user: UserProfile;
  usersDirectory: UserProfile[];
  onAskAgentAboutTopic: () => void;
  onPaySupplementaryFee?: (uid: string) => void;
}

export const StudentAcademicsView: React.FC<StudentAcademicsViewProps> = ({
  user,
  usersDirectory,
  onAskAgentAboutTopic,
  onPaySupplementaryFee,
}) => {
  const isPrivileged = user.role === 'staff' || user.role === 'admin';
  const studentOptions = useMemo(
    () => usersDirectory.filter((u) => u.role === 'student'),
    [usersDirectory]
  );

  const [selectedUid, setSelectedUid] = useState<string>(
    user.role === 'student' ? user.uid : studentOptions[0]?.uid || user.uid
  );
  const [lookupQuery, setLookupQuery] = useState('');
  const [academics, setAcademics] = useState<StudentAcademicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedYear, setSelectedYear] = useState<1 | 2 | 3>(1);
  const [selectedSemester, setSelectedSemester] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [detailMode, setDetailMode] = useState<'both' | 'attendance' | 'results'>('both');
  const [sectionTab, setSectionTab] = useState<'records' | 'assessments'>('records');

  const [assessments, setAssessments] = useState<StudentAssessment[]>([]);
  const [loadingAssessments, setLoadingAssessments] = useState(false);
  const [assessmentNotice, setAssessmentNotice] = useState('');
  const [assignmentDrafts, setAssignmentDrafts] = useState<Record<string, string>>({});
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number[]>>({});
  const [gradeInputs, setGradeInputs] = useState<Record<string, { marks: string; remarks: string }>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<'Assignment' | 'Quiz'>('Assignment');
  const [newSubjectCode, setNewSubjectCode] = useState('DS3201');
  const [newSubjectName, setNewSubjectName] = useState('Deep Learning & Neural Networks');
  const [newDueDate, setNewDueDate] = useState('2026-04-28');
  const [newMaxMarks, setNewMaxMarks] = useState('15');
  const [newInstructions, setNewInstructions] = useState('');
  const [newTargetScope, setNewTargetScope] = useState<'selected' | 'ALL'>('selected');

  useEffect(() => {
    if (user.role === 'student') {
      setSelectedUid(user.uid);
    } else if (!selectedUid && studentOptions[0]?.uid) {
      setSelectedUid(studentOptions[0].uid);
    }
  }, [user.role, user.uid, selectedUid, studentOptions]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const target = user.role === 'student' ? undefined : selectedUid;
    loadStudentAcademics(target)
      .then((data) => {
        if (!cancelled) {
          setAcademics(data);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load academic records.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUid, user.role, user.uid]);

  useEffect(() => {
    let cancelled = false;
    setLoadingAssessments(true);
    const target = user.role === 'student' ? undefined : selectedUid;
    loadAssessments(target)
      .then((list) => {
        if (!cancelled) {
          setAssessments(list);
          const nextGrades: Record<string, { marks: string; remarks: string }> = {};
          for (const item of list) {
            nextGrades[item.id] = {
              marks: item.awardedMarks !== null && item.awardedMarks !== undefined ? String(item.awardedMarks) : String(item.maxMarks),
              remarks: item.graderRemarks || '',
            };
          }
          setGradeInputs(nextGrades);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load assignments and quizzes.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAssessments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUid, user.role, user.uid]);

  const handleYearSelect = (yr: 1 | 2 | 3) => {
    setSelectedYear(yr);
    const firstSem = (yr === 1 ? 1 : yr === 2 ? 3 : 5) as 1 | 2 | 3 | 4 | 5 | 6;
    setSelectedSemester(firstSem);
  };

  const handleQuickLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return;
    const match = usersDirectory.find(
      (u) =>
        u.studentOrStaffId.toLowerCase() === q ||
        u.email.toLowerCase() === q ||
        u.displayName.toLowerCase().includes(q)
    );
    if (match) {
      setSelectedUid(match.uid);
    } else {
      setError(`No student record found matching "${lookupQuery}".`);
    }
  };

  const handleSelectQuizOption = (assessmentId: string, qIndex: number, optIndex: number, totalQ: number) => {
    setQuizAnswers((prev) => {
      const current = prev[assessmentId] ? [...prev[assessmentId]] : Array(totalQ).fill(-1);
      current[qIndex] = optIndex;
      return { ...prev, [assessmentId]: current };
    });
  };

  const handleSubmitAssessment = async (item: StudentAssessment) => {
    setBusyId(item.id);
    setError('');
    setAssessmentNotice('');
    try {
      let updated: StudentAssessment;
      if (item.type === 'Quiz' && item.quizQuestions && item.quizQuestions.length > 0) {
        const answers = quizAnswers[item.id] || [];
        if (answers.length < item.quizQuestions.length || answers.some((a) => a < 0)) {
          throw new Error('Please answer every quiz question before submitting.');
        }
        updated = await submitAssessment(item.id, { selectedAnswers: answers });
      } else {
        const text = (assignmentDrafts[item.id] || '').trim();
        if (text.length < 5) {
          throw new Error('Please enter your assignment answer or submission summary (at least 5 characters).');
        }
        updated = await submitAssessment(item.id, { submissionText: text });
      }
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setGradeInputs((prev) => ({
        ...prev,
        [updated.id]: {
          marks: updated.awardedMarks !== null ? String(updated.awardedMarks) : String(updated.maxMarks),
          remarks: updated.graderRemarks || '',
        },
      }));
      setAssessmentNotice(`${updated.type} "${updated.title}" submitted for faculty verification.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit assessment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyAndGrade = async (item: StudentAssessment) => {
    const entry = gradeInputs[item.id] || { marks: String(item.awardedMarks ?? item.maxMarks), remarks: '' };
    const numericMarks = Number(entry.marks);
    if (Number.isNaN(numericMarks) || numericMarks < 0 || numericMarks > item.maxMarks) {
      setError(`Marks for "${item.title}" must be between 0 and ${item.maxMarks}.`);
      return;
    }
    setBusyId(item.id);
    setError('');
    setAssessmentNotice('');
    try {
      const updated = await gradeAssessment(item.id, {
        awardedMarks: numericMarks,
        graderRemarks: entry.remarks.trim() || 'Verified and graded by faculty.',
      });
      setAssessments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setAssessmentNotice(
        `Verified ${updated.rollNumber} · ${updated.title}: ${updated.awardedMarks}/${updated.maxMarks} marks assigned.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify and grade assessment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAssessmentNotice('');
    try {
      const res = await createAssessment({
        title: newTitle.trim(),
        type: newType,
        subjectCode: newSubjectCode.trim(),
        subjectName: newSubjectName.trim(),
        instructions: newInstructions.trim(),
        dueDate: newDueDate,
        maxMarks: Number(newMaxMarks) || 15,
        targetUid: newTargetScope === 'ALL' ? 'ALL' : selectedUid,
      });
      setAssessmentNotice(`Assigned "${newTitle.trim()}" to ${res.createdCount} student profile(s).`);
      setNewTitle('');
      setNewInstructions('');
      setShowCreateForm(false);
      const refreshed = await loadAssessments(user.role === 'student' ? undefined : selectedUid);
      setAssessments(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish assignment or quiz.');
    }
  };

  if (loading && !academics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-600">Loading 3-year academic profile, attendance, and semester results...</p>
      </div>
    );
  }

  if (!academics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8">
        <p className="text-sm text-red-700">{error || 'Unable to load academic profile.'}</p>
      </div>
    );
  }

  const currentSemRecord =
    academics.semesters.find((s) => s.semester === selectedSemester) || academics.semesters[0];
  const yearSemesters = academics.semesters.filter((s) => s.year === selectedYear);

  const attendanceLabel = (pct: number) => {
    if (pct >= 75) return { text: 'Eligible (>=75%)', cls: 'text-emerald-700' };
    if (pct >= 65) return { text: 'Condonation Needed (65–74%)', cls: 'text-amber-700' };
    return { text: 'Shortage (<65%)', cls: 'text-red-700' };
  };

  const selectedProfileMeta =
    usersDirectory.find((u) => u.uid === academics.uid) || (user.uid === academics.uid ? user : null);

  const failedSubjectsList = academics.semesters.flatMap((sem) =>
    sem.subjects
      .filter((sub) => sub.resultStatus === 'Supplementary' || sub.grade === 'F' || sub.totalMarks < 40)
      .map((sub) => ({ year: sem.year, semester: sem.semester, ...sub }))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Student Academic Profile & 3-Year Records
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Easy-to-read attendance percentages, subject lists, and semester results across Years 1, 2, and 3.
          </p>
        </div>

        <button
          type="button"
          onClick={onAskAgentAboutTopic}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <HelpCircle className="w-4 h-4" />
          Ask Service Agent
        </button>
      </div>

      {isPrivileged && studentOptions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <form onSubmit={handleQuickLookup} className="flex items-center gap-2 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                placeholder="Jump to roll no (e.g. 247y1a6701) or name..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              Find Student
            </button>
          </form>

          <div className="flex items-center gap-2">
            <label htmlFor="student-picker" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Student Roster:
            </label>
            <select
              id="student-picker"
              value={selectedUid}
              onChange={(e) => setSelectedUid(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              {studentOptions.map((stu) => (
                <option key={stu.uid} value={stu.uid}>
                  {stu.studentOrStaffId} — {stu.displayName}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Student Profile & 3-Year Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6 pb-6 border-b border-slate-200">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-blue-700">{academics.rollNumber}</span>
              <span aria-hidden="true">·</span>
              <span>Batch {academics.batch}</span>
              <span aria-hidden="true">·</span>
              <span>Year {academics.currentYear} · Semester {academics.currentSemester}</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              {academics.displayName}
            </h2>
            <p className="text-sm text-slate-600">{academics.program}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 pt-1">
              <span>Email: <span className="font-mono text-slate-800">{academics.email}</span></span>
              <span>Advisor: <span className="text-slate-800">{academics.facultyAdvisor}</span></span>
              {selectedProfileMeta?.phone && (
                <span className="inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-slate-400" />
                  Phone: <span className="font-mono text-slate-800">{selectedProfileMeta.phone}</span>
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 lg:w-auto shrink-0">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 min-w-[125px]">
              <p className="text-xs text-slate-500">3-Year CGPA</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {academics.overallCgpa.toFixed(2)}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 min-w-[125px]">
              <p className="text-xs text-slate-500">Avg Attendance</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {academics.overallAttendancePercent.toFixed(1)}%
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 min-w-[125px]">
              <p className="text-xs text-slate-500">Backlogs</p>
              <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
                {academics.totalBacklogs}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 min-w-[140px]">
              <p className="text-xs text-slate-500">Standing</p>
              <p
                className={`text-sm font-semibold mt-1.5 ${
                  academics.academicStanding === 'Good Standing'
                    ? 'text-emerald-700'
                    : academics.academicStanding === 'Condonation Advisory'
                    ? 'text-amber-700'
                    : 'text-red-700'
                }`}
              >
                {academics.academicStanding}
              </p>
            </div>
          </div>
        </div>

        {/* 3-Year Overview Cards (Click any semester to inspect) */}
        <div>
          <h3 className="text-xs font-semibold text-slate-500 mb-3">
            3-Year Semester Snapshot (Click any semester to view subjects, attendance & marks)
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {academics.semesters.map((sem) => {
              const active = sem.semester === selectedSemester;
              return (
                <button
                  key={sem.semester}
                  type="button"
                  onClick={() => {
                    setSelectedYear(sem.year);
                    setSelectedSemester(sem.semester);
                  }}
                  className={`text-left p-3.5 rounded-lg border transition-colors ${
                    active
                      ? 'bg-blue-50 border-blue-700'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">
                    Year {sem.year} · Sem {sem.semester}
                  </div>
                  <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-slate-500">SGPA</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {sem.sgpa.toFixed(2)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2 text-xs">
                    <span className="text-slate-500">Attend.</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        sem.attendancePercent >= 75 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {sem.attendancePercent.toFixed(1)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {failedSubjectsList.length > 0 && (
        <section className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-red-800">
                Supplementary Subjects (Failed Courses: {failedSubjectsList.length})
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                These subjects scored below 40/100 (Grade F) and require Supplementary Examination fee payment (₹750 per subject).
              </p>
            </div>
            {onPaySupplementaryFee && (
              <button
                type="button"
                onClick={() => onPaySupplementaryFee(academics.uid)}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
              >
                Pay Supplementary Exam Fee (₹{(failedSubjectsList.length * 750).toLocaleString('en-IN')})
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {failedSubjectsList.map((sub) => (
              <div
                key={`${sub.semester}-${sub.subjectCode}`}
                className="border border-red-200 bg-red-50/40 rounded-lg p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-red-800">{sub.subjectCode}</span>
                  <span className="font-mono text-slate-600">
                    Year {sub.year} · Sem {sub.semester}
                  </span>
                </div>
                <div className="font-medium text-slate-900">{sub.subjectName}</div>
                <div className="font-mono text-slate-700 tabular-nums">
                  Total: {sub.totalMarks}/100 · Grade {sub.grade} (Supplementary)
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-navigation between 3-Year Records and Assignments & Quizzes */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSectionTab('records')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'records' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            3-Year Attendance & Results
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('assessments')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              sectionTab === 'assessments' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Assignments & Quizzes ({assessments.length})
          </button>
        </div>

        {sectionTab === 'assessments' && (
          <div className="flex items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
            <span>Pending: {assessments.filter((a) => a.status === 'Pending').length}</span>
            <span aria-hidden="true">·</span>
            <span>Submitted: {assessments.filter((a) => a.status === 'Submitted').length}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 font-semibold">
              Verified: {assessments.filter((a) => a.status === 'Verified').length}
            </span>
          </div>
        )}
      </div>

      {sectionTab === 'records' && (
      <>
      {/* Year & Semester Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {([1, 2, 3] as const).map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => handleYearSelect(yr)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedYear === yr ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Year {yr}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {yearSemesters.map((sem) => (
              <button
                key={sem.semester}
                type="button"
                onClick={() => setSelectedSemester(sem.semester)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  selectedSemester === sem.semester
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semester {sem.semester}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setDetailMode('both')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              detailMode === 'both' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Details
          </button>
          <button
            type="button"
            onClick={() => setDetailMode('attendance')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              detailMode === 'attendance' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Attendance Only
          </button>
          <button
            type="button"
            onClick={() => setDetailMode('results')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              detailMode === 'results' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Results & Subjects
          </button>
        </div>
      </div>

      {/* Semester Attendance Table */}
      {(detailMode === 'both' || detailMode === 'attendance') && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-blue-700" />
                Year {currentSemRecord.year} · Semester {currentSemRecord.semester} Subject-Wise Attendance
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {currentSemRecord.academicTerm} · Minimum 75% required per course (65%–74.9% eligible for medical condonation)
              </p>
            </div>
            <div className="text-xs font-mono text-slate-700 tabular-nums">
              Semester Avg: <span className="font-bold">{currentSemRecord.attendancePercent.toFixed(1)}%</span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject Name</th>
                  <th className="py-3 px-4 text-right">Held</th>
                  <th className="py-3 px-4 text-right">Attended</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                  <th className="py-3 px-4">Eligibility Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {currentSemRecord.subjects.map((sub) => {
                  const status = attendanceLabel(sub.attendancePercent);
                  return (
                    <tr key={sub.subjectCode} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                        {sub.subjectCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{sub.subjectName}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {sub.classesHeld}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {sub.classesAttended}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {sub.attendancePercent.toFixed(1)}%
                      </td>
                      <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${status.cls}`}>
                        {status.text}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Semester Results & Subjects Table */}
      {(detailMode === 'both' || detailMode === 'results') && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-700" />
                Year {currentSemRecord.year} · Semester {currentSemRecord.semester} Subjects & Exam Results
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {currentSemRecord.academicTerm} · Credits Earned: {currentSemRecord.creditsEarned}/{currentSemRecord.totalCredits}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono text-slate-700 tabular-nums">
              <span>SGPA: <span className="font-bold text-slate-900">{currentSemRecord.sgpa.toFixed(2)}</span></span>
              <span>CGPA: <span className="font-bold text-blue-700">{academics.overallCgpa.toFixed(2)}</span></span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4 text-right">Credits</th>
                  <th className="py-3 px-4 text-right">Internal (30)</th>
                  <th className="py-3 px-4 text-right">External (70)</th>
                  <th className="py-3 px-4 text-right">Total (100)</th>
                  <th className="py-3 px-4 text-right">Grade</th>
                  <th className="py-3 px-4">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {currentSemRecord.subjects.map((sub) => (
                  <tr key={sub.subjectCode} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                      {sub.subjectCode}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{sub.subjectName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.credits}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.internalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.externalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {sub.totalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                      {sub.grade}
                    </td>
                    <td
                      className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${
                        sub.resultStatus === 'Pass' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {sub.resultStatus}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Quick Subject Curriculum Summary across all 3 Years */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2 mb-4">
          <BookOpen className="w-4 h-4 text-blue-700" />
          Complete 3-Year Subject Map (Years 1–3 · Semesters 1–6)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {academics.semesters.map((sem) => (
            <div key={sem.semester} className="border border-slate-200 rounded-lg p-4">
              <div className="flex items-center justify-between gap-2 pb-2 mb-2.5 border-b border-slate-200">
                <span className="text-xs font-semibold text-slate-900">
                  Year {sem.year} · Semester {sem.semester}
                </span>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {sem.totalCredits} Credits
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-700">
                {sem.subjects.map((sub) => (
                  <li key={sub.subjectCode} className="flex items-baseline justify-between gap-2">
                    <span className="truncate">
                      <span className="font-mono text-slate-500 mr-1.5">{sub.subjectCode}</span>
                      {sub.subjectName}
                    </span>
                    <span className="font-mono text-slate-500 shrink-0">{sub.grade}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
      </>
      )}

      {sectionTab === 'assessments' && (
        <section className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-blue-700" />
                Assignments & Quizzes — {academics.rollNumber}
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                {isPrivileged
                  ? 'Review student submissions, verify interactive quiz attempts, assign marks, or publish new tasks.'
                  : 'Complete pending assignments and MCQ quizzes below. Faculty verify submissions and assign official marks.'}
              </p>
            </div>

            {isPrivileged && (
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                {showCreateForm ? 'Close Form' : 'Assign New Task'}
              </button>
            )}
          </div>

          {assessmentNotice && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{assessmentNotice}</span>
            </div>
          )}

          {isPrivileged && showCreateForm && (
            <form
              onSubmit={handleCreateAssessment}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-slate-900">
                Publish New Assignment or Quiz
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Task Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as 'Assignment' | 'Quiz')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Assignment">Assignment</option>
                    <option value="Quiz">Quiz</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject Code</label>
                  <input
                    type="text"
                    required
                    value={newSubjectCode}
                    onChange={(e) => setNewSubjectCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    placeholder="DS3201"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject Name</label>
                  <input
                    type="text"
                    required
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Title</label>
                  <input
                    type="text"
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="e.g., Assignment 3: Transformer Attention Lab"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Max Marks</label>
                    <input
                      type="number"
                      min={5}
                      max={100}
                      required
                      value={newMaxMarks}
                      onChange={(e) => setNewMaxMarks(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                    <input
                      type="date"
                      required
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Instructions</label>
                <textarea
                  rows={2}
                  value={newInstructions}
                  onChange={(e) => setNewInstructions(e.target.value)}
                  placeholder="Describe submission expectations and evaluation rubric..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="flex items-center gap-4 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="assign-scope"
                      checked={newTargetScope === 'selected'}
                      onChange={() => setNewTargetScope('selected')}
                    />
                    Selected student ({academics.rollNumber})
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="assign-scope"
                      checked={newTargetScope === 'ALL'}
                      onChange={() => setNewTargetScope('ALL')}
                    />
                    All enrolled students (247y1a6701–247y1a6799)
                  </label>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  Publish Task
                </button>
              </div>
            </form>
          )}

          {loadingAssessments ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              Loading assignments and quizzes...
            </div>
          ) : assessments.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
              No assignments or quizzes found for this profile.
            </div>
          ) : (
            <div className="space-y-4">
              {assessments.map((item) => {
                const isBusy = busyId === item.id;
                const statusColor =
                  item.status === 'Verified'
                    ? 'text-emerald-700'
                    : item.status === 'Submitted'
                    ? 'text-blue-700'
                    : 'text-amber-700';

                const gradeState = gradeInputs[item.id] || {
                  marks: item.awardedMarks !== null ? String(item.awardedMarks) : String(item.maxMarks),
                  remarks: item.graderRemarks || '',
                };

                return (
                  <article
                    key={item.id}
                    className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-slate-200">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-semibold text-slate-800">{item.type}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.subjectCode}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.subjectName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Due {item.dueDate}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-slate-900">{item.title}</h3>
                        <p className="text-sm text-slate-600">{item.instructions}</p>
                      </div>

                      <div className="text-left md:text-right shrink-0 space-y-1">
                        <div className={`text-xs font-semibold ${statusColor}`}>
                          Status: {item.status}
                        </div>
                        <div className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {item.awardedMarks !== null && item.awardedMarks !== undefined
                            ? `${item.awardedMarks} / ${item.maxMarks} Marks`
                            : `Max ${item.maxMarks} Marks`}
                        </div>
                      </div>
                    </div>

                    {/* Student Submission / Interactive Quiz Section */}
                    {item.status === 'Pending' && item.type === 'Quiz' && item.quizQuestions && (
                      <div className="space-y-4">
                        {item.quizQuestions.map((q, qIdx) => {
                          const chosen = quizAnswers[item.id]?.[qIdx] ?? -1;
                          return (
                            <div key={q.id} className="space-y-2">
                              <p className="text-sm font-medium text-slate-900">
                                Q{qIdx + 1}. {q.prompt}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {q.options.map((opt, optIdx) => (
                                  <label
                                    key={optIdx}
                                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                      chosen === optIdx
                                        ? 'border-blue-700 bg-blue-50 text-slate-900 font-medium'
                                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`quiz_${item.id}_${qIdx}`}
                                      checked={chosen === optIdx}
                                      onChange={() =>
                                        handleSelectQuizOption(
                                          item.id,
                                          qIdx,
                                          optIdx,
                                          item.quizQuestions!.length
                                        )
                                      }
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          );
                        })}

                        <div className="pt-2">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSubmitAssessment(item)}
                            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                          >
                            {isBusy ? 'Submitting Quiz...' : 'Submit Quiz Answers'}
                          </button>
                        </div>
                      </div>
                    )}

                    {item.status === 'Pending' && item.type === 'Assignment' && (
                      <div className="space-y-3">
                        <label className="block text-xs font-medium text-slate-700">
                          Your Submission / Solution Link or Notes
                        </label>
                        <textarea
                          rows={3}
                          value={assignmentDrafts[item.id] || ''}
                          onChange={(e) =>
                            setAssignmentDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          placeholder="Enter your assignment summary, code findings, or repository reference..."
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSubmitAssessment(item)}
                          className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
                        >
                          {isBusy ? 'Submitting...' : 'Submit Assignment'}
                        </button>
                      </div>
                    )}

                    {item.status !== 'Pending' && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                          <span className="font-semibold text-slate-800">Student Submission</span>
                          {item.submittedAt && (
                            <span className="font-mono">
                              Submitted {new Date(item.submittedAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <p className="text-sm text-slate-800">{item.submissionText || 'Submitted online'}</p>
                        {item.graderRemarks && (
                          <p className="text-xs text-slate-600 pt-1">
                            Faculty Remarks: <span className="font-medium text-slate-900">{item.graderRemarks}</span>
                            {item.verifiedByEmail && (
                              <span className="text-slate-500"> · Verified by {item.verifiedByEmail}</span>
                            )}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Admin / Staff Verification & Marks Assignment Controls */}
                    {isPrivileged && (
                      <div className="pt-3 border-t border-slate-200 flex flex-col lg:flex-row lg:items-end gap-3">
                        <div className="w-full sm:w-36">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Assign Marks (0–{item.maxMarks})
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={item.maxMarks}
                            value={gradeState.marks}
                            onChange={(e) =>
                              setGradeInputs((prev) => ({
                                ...prev,
                                [item.id]: { ...gradeState, marks: e.target.value },
                              }))
                            }
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Verification Remarks
                          </label>
                          <input
                            type="text"
                            value={gradeState.remarks}
                            onChange={(e) =>
                              setGradeInputs((prev) => ({
                                ...prev,
                                [item.id]: { ...gradeState, remarks: e.target.value },
                              }))
                            }
                            placeholder="Enter verification comment for the student..."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleVerifyAndGrade(item)}
                          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
                        >
                          {isBusy ? 'Saving...' : item.status === 'Verified' ? 'Update Marks' : 'Verify & Assign Marks'}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
