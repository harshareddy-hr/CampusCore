import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Printer,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  loadExamPortal,
  submitExamRegistration,
  updateVerifiedExamMarks,
  verifyExamRegistration,
} from '../lib/apiClient.ts';
import type {
  ExamRegistration,
  ExamScheduleItem,
  FailedSubjectDetail,
  HallTicketEligibility,
  StudentAcademicProfile,
  StudentFeeRecord,
  UserProfile,
} from '../types.ts';

interface ExaminationsViewProps {
  user: UserProfile;
  usersDirectory: UserProfile[];
  onGoToFees: () => void;
  onPaySupplementaryFee: (uid: string) => void;
}

export const ExaminationsView: React.FC<ExaminationsViewProps> = ({
  user,
  usersDirectory,
  onGoToFees,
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

  const [timetable, setTimetable] = useState<ExamScheduleItem[]>([]);
  const [academics, setAcademics] = useState<StudentAcademicProfile | null>(null);
  const [failedSubjects, setFailedSubjects] = useState<FailedSubjectDetail[]>([]);
  const [supplementaryFee, setSupplementaryFee] = useState<StudentFeeRecord | null>(null);
  const [registrations, setRegistrations] = useState<ExamRegistration[]>([]);
  const [eligibility, setEligibility] = useState<HallTicketEligibility | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showHallTicket, setShowHallTicket] = useState(false);

  // Registration Form
  const [examType, setExamType] = useState<'Regular End-Semester' | 'Supplementary' | 'Revaluation'>('Supplementary');
  const [regSemester, setRegSemester] = useState<number>(6);
  const [selectedCodes, setSelectedCodes] = useState<string[]>(['DS3201']);
  const [regNotes, setRegNotes] = useState('');
  const [submittingReg, setSubmittingReg] = useState(false);

  // Admin Marks Verification
  const [marksSemester, setMarksSemester] = useState<number>(6);
  const [marksDraft, setMarksDraft] = useState<Record<string, { internal: string; external: string }>>({});
  const [savingSubject, setSavingSubject] = useState<string | null>(null);

  const hydrateExamData = async (uidToLoad?: string) => {
    setLoading(true);
    setError('');
    try {
      const data = await loadExamPortal(uidToLoad);
      setTimetable(data.timetable);
      setAcademics(data.academics);
      setFailedSubjects(data.failedSubjects || []);
      setSupplementaryFee(data.supplementaryFee || null);
      setRegistrations(data.registrations);
      setEligibility(data.hallTicketEligibility);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examination portal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === 'student') {
      setSelectedUid(user.uid);
    } else if (!selectedUid && studentOptions[0]?.uid) {
      setSelectedUid(studentOptions[0].uid);
    }
  }, [user.role, user.uid, selectedUid, studentOptions]);

  useEffect(() => {
    const target = user.role === 'student' ? undefined : selectedUid;
    hydrateExamData(target);
  }, [selectedUid, user.role, user.uid]);

  useEffect(() => {
    if (!academics) return;
    const sem = academics.semesters.find((s) => s.semester === marksSemester);
    if (!sem) return;
    const draft: Record<string, { internal: string; external: string }> = {};
    for (const sub of sem.subjects) {
      draft[sub.subjectCode] = {
        internal: String(sub.internalMarks),
        external: String(sub.externalMarks),
      };
    }
    setMarksDraft(draft);
  }, [academics, marksSemester]);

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

  const toggleSubjectCode = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSubmitRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCodes.length === 0) {
      setError('Select at least one subject code for registration.');
      return;
    }
    setSubmittingReg(true);
    setError('');
    setNotice('');
    try {
      const created = await submitExamRegistration({
        ownerId: user.role === 'student' ? undefined : selectedUid,
        examType,
        semester: regSemester,
        subjectCodes: selectedCodes,
        notes: regNotes.trim() || `${examType} application for Semester ${regSemester}`,
      });
      setRegistrations((prev) => [created, ...prev]);
      setRegNotes('');
      setNotice(`Exam registration submitted for ${created.subjectCodes.join(', ')}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit exam registration.');
    } finally {
      setSubmittingReg(false);
    }
  };

  const handleUpdateRegStatus = async (regId: string, status: ExamRegistration['status']) => {
    setError('');
    setNotice('');
    try {
      const updated = await verifyExamRegistration(regId, status);
      setRegistrations((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      if (status === 'Hall Ticket Issued' || status === 'Verified') {
        await hydrateExamData(user.role === 'student' ? undefined : selectedUid);
      }
      setNotice(`Updated registration ${updated.rollNumber} to "${updated.status}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to verify exam registration.');
    }
  };

  const handleVerifyMarks = async (subjectCode: string) => {
    if (!academics) return;
    const entry = marksDraft[subjectCode];
    if (!entry) return;
    const internalMarks = Number(entry.internal);
    const externalMarks = Number(entry.external);
    if (Number.isNaN(internalMarks) || internalMarks < 0 || internalMarks > 30) {
      setError('Internal marks must be between 0 and 30.');
      return;
    }
    if (Number.isNaN(externalMarks) || externalMarks < 0 || externalMarks > 70) {
      setError('External marks must be between 0 and 70.');
      return;
    }
    setSavingSubject(subjectCode);
    setError('');
    setNotice('');
    try {
      const updatedAcademics = await updateVerifiedExamMarks({
        uid: academics.uid,
        semester: marksSemester,
        subjectCode,
        internalMarks,
        externalMarks,
      });
      setAcademics(updatedAcademics);
      await hydrateExamData(user.role === 'student' ? undefined : selectedUid);
      setNotice(
        `Verified marks for ${academics.rollNumber} · ${subjectCode}. Updated CGPA: ${updatedAcademics.overallCgpa.toFixed(2)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify exam marks.');
    } finally {
      setSavingSubject(null);
    }
  };

  if (loading && !academics) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
        <p className="text-sm text-slate-600">Loading Examination Phase records, timetable, and hall ticket...</p>
      </div>
    );
  }

  if (!academics || !eligibility) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8">
        <p className="text-sm text-red-700">{error || 'Unable to load examination portal.'}</p>
      </div>
    );
  }

  const activeRegSemesterObj =
    academics.semesters.find((s) => s.semester === regSemester) || academics.semesters[5];
  const activeMarksSemesterObj =
    academics.semesters.find((s) => s.semester === marksSemester) || academics.semesters[5];

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Examination Phase & Marks Verification
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Dedicated examination portal for timetables, hall ticket eligibility, exam registration, and verified marks.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowHallTicket((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FileCheck2 className="w-4 h-4" />
          {showHallTicket ? 'Hide Hall Ticket' : 'View Digital Hall Ticket'}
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
                placeholder="Jump to roll no (e.g. 247y1a6703)..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              Find Candidate
            </button>
          </form>

          <div className="flex items-center gap-2">
            <label htmlFor="exam-student-picker" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Candidate:
            </label>
            <select
              id="exam-student-picker"
              value={selectedUid}
              onChange={(e) => setSelectedUid(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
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
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Hall Ticket Eligibility Overview */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-blue-700">{academics.rollNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{academics.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>Semester 6 End-Semester Cycle (May 2026)</span>
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900 mt-1">
              Examination Eligibility & Hall Ticket Status
            </h2>
          </div>

          <div className="text-right">
            <div className="text-xs text-slate-500">Hall Ticket ID</div>
            <div className="font-mono text-sm font-bold text-slate-900">
              {eligibility.hallTicketNumber}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Sem 6 Attendance</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {eligibility.attendancePercent.toFixed(1)}%
            </p>
            <p
              className={`text-xs font-semibold mt-1 ${
                eligibility.attendanceEligible ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {eligibility.attendanceEligible ? 'Meets >=75% Rule' : 'Below 75% (Condonation)'}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Fee Dues Clearance</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {eligibility.pendingFeeCount} Pending
            </p>
            {eligibility.duesCleared ? (
              <p className="text-xs font-semibold text-emerald-700 mt-1">All Dues Cleared</p>
            ) : (
              <button
                type="button"
                onClick={onGoToFees}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Pay Pending Dues
              </button>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Current 3-Year CGPA</p>
            <p className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-1">
              {academics.overallCgpa.toFixed(2)}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Active Backlogs: <span className="font-mono font-semibold">{academics.totalBacklogs}</span>
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
            <p className="text-xs text-slate-500">Hall Ticket Release</p>
            <p
              className={`text-base font-bold mt-1.5 ${
                eligibility.eligible ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {eligibility.eligible ? 'Eligible & Active' : 'Pending Clearance'}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {eligibility.eligible
                ? 'Ready to print for exam hall entry'
                : 'Clear attendance or fee dues'}
            </p>
          </div>
        </div>
      </section>

      {/* Failed / Supplementary Subjects & Supplementary Exam Fee Payment */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Supplementary Subjects & Backlog Examination Fee
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Subjects marked Supplementary (total &lt; 40 / Grade F) require supplementary registration and exam fee payment (₹750 per subject).
            </p>
          </div>

          {failedSubjects.length > 0 && (
            <div className="flex flex-wrap items-center gap-3">
              {supplementaryFee && supplementaryFee.status !== 'Pending' ? (
                <span className="text-xs font-semibold text-emerald-700 font-mono">
                  Supplementary Fee {supplementaryFee.status} · Receipt {supplementaryFee.receiptNumber}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onPaySupplementaryFee(academics.uid)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  <CreditCard className="w-4 h-4" />
                  Pay Supplementary Exam Fee (₹{(supplementaryFee?.amountInr ?? failedSubjects.length * 750).toLocaleString('en-IN')})
                </button>
              )}
            </div>
          )}
        </div>

        {failedSubjects.length === 0 ? (
          <div className="p-6 text-sm text-emerald-800 bg-emerald-50/60">
            No failed or supplementary subjects across Years 1–3 (Semesters 1–6).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Year / Sem</th>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Failed Subject Name</th>
                  <th className="py-3 px-4 text-right">Internal</th>
                  <th className="py-3 px-4 text-right">External</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Grade</th>
                  <th className="py-3 px-4 text-right">Exam Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {failedSubjects.map((sub) => (
                  <tr key={`${sub.semester}-${sub.subjectCode}`} className="hover:bg-slate-50">
                    <td className="py-3 px-4 text-xs font-mono text-slate-700 whitespace-nowrap">
                      Year {sub.year} · Sem {sub.semester}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-red-700 whitespace-nowrap">
                      {sub.subjectCode}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{sub.subjectName}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.internalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {sub.externalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-red-700">
                      {sub.totalMarks}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-red-700">
                      {sub.grade}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      ₹750
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Printable Digital Hall Ticket */}
      {showHallTicket && (
        <section className="bg-white border-2 border-slate-900 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                CAMPUSCORE INSTITUTIONAL PORTAL
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                Digital Examination Hall Ticket — May 2026
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Program: {academics.program} · Semester 6 (Year 3)
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-xs text-slate-500">Hall Ticket No</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {eligibility.hallTicketNumber}
                </div>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg print:hidden whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Hall Ticket
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Roll Number</span>
              <span className="font-mono font-bold text-slate-900">{academics.rollNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Candidate Name</span>
              <span className="font-semibold text-slate-900">{academics.displayName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Batch</span>
              <span className="font-mono text-slate-900">{academics.batch}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Verification Status</span>
              <span className={`font-semibold ${eligibility.eligible ? 'text-emerald-700' : 'text-amber-700'}`}>
                {eligibility.eligible ? 'Authorized for Entry' : 'Provisional — Dues Pending'}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Exam Date</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 px-3">Examination Hall</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {timetable.map((slot) => (
                  <tr key={slot.subjectCode}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{slot.subjectCode}</td>
                    <td className="py-2.5 px-3 text-slate-800">{slot.subjectName}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">{slot.examDate}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{slot.sessionTime}</td>
                    <td className="py-2.5 px-3 text-slate-700">{slot.room}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Semester 6 Timetable */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-700" />
              Semester 6 End-Semester Examination Schedule (May 2026)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Report to the allotted hall 20 minutes prior with your College ID and Hall Ticket.
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                <th className="py-3 px-4">Code</th>
                <th className="py-3 px-4">Subject Name</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Session</th>
                <th className="py-3 px-4">Hall / Lab</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {timetable.map((item) => (
                <tr key={item.subjectCode} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {item.subjectCode}
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-900">{item.subjectName}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{item.examType}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                    {item.examDate}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                    {item.sessionTime}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{item.room}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Exam Registrations & Revaluation Applications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Apply for Exam / Supplementary / Revaluation
          </h2>
          <form onSubmit={handleSubmitRegistration} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Application Type</label>
                <select
                  value={examType}
                  onChange={(e) =>
                    setExamType(e.target.value as 'Regular End-Semester' | 'Supplementary' | 'Revaluation')
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Regular End-Semester">Regular End-Semester</option>
                  <option value="Supplementary">Supplementary</option>
                  <option value="Revaluation">Revaluation</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
                <select
                  value={regSemester}
                  onChange={(e) => {
                    const semNum = Number(e.target.value);
                    setRegSemester(semNum);
                    const found = academics.semesters.find((s) => s.semester === semNum);
                    if (found && found.subjects[0]) {
                      setSelectedCodes([found.subjects[0].subjectCode]);
                    }
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {academics.semesters.map((s) => (
                    <option key={s.semester} value={s.semester}>
                      Year {s.year} · Semester {s.semester}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Select Subjects ({selectedCodes.length} selected)
              </label>
              <div className="space-y-1.5 max-h-44 overflow-y-auto border border-slate-200 rounded-lg p-2.5">
                {activeRegSemesterObj.subjects.map((sub) => (
                  <label
                    key={sub.subjectCode}
                    className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer py-1"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCodes.includes(sub.subjectCode)}
                      onChange={() => toggleSubjectCode(sub.subjectCode)}
                    />
                    <span className="font-mono font-semibold">{sub.subjectCode}</span>
                    <span className="truncate">{sub.subjectName}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason / Notes</label>
              <input
                type="text"
                value={regNotes}
                onChange={(e) => setRegNotes(e.target.value)}
                placeholder="Optional note for Controller of Examinations..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReg}
              className="w-full py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
            >
              {submittingReg ? 'Submitting Application...' : 'Submit Exam Registration'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Examination Registrations & Verification Status
          </h2>
          {registrations.length === 0 ? (
            <p className="text-sm text-slate-600">No exam registrations recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200">
              {registrations.map((reg) => (
                <div key={reg.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {reg.examType} · Semester {reg.semester}
                      </div>
                      <div className="text-xs text-slate-600 font-mono mt-0.5">
                        Subjects: {reg.subjectCodes.join(', ')}
                      </div>
                      {reg.notes && <p className="text-xs text-slate-500 mt-1">{reg.notes}</p>}
                    </div>
                    <span
                      className={`text-xs font-semibold whitespace-nowrap ${
                        reg.status === 'Hall Ticket Issued' || reg.status === 'Verified'
                          ? 'text-emerald-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {reg.status}
                    </span>
                  </div>

                  {isPrivileged && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateRegStatus(reg.id, 'Hall Ticket Issued')}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                      >
                        Issue Hall Ticket
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateRegStatus(reg.id, 'Verified')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                      >
                        Verify Application
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateRegStatus(reg.id, 'Completed')}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                      >
                        Mark Completed
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Admin / Staff Examination Marks Entry & Verification Panel */}
      {isPrivileged && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                Admin Examination Marks Verification — {academics.rollNumber}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Adjust internal (0–30) or external (0–70) marks and verify to automatically recalculate SGPA and CGPA.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="marks-sem-select" className="text-xs font-medium text-slate-600">
                Semester:
              </label>
              <select
                id="marks-sem-select"
                value={marksSemester}
                onChange={(e) => setMarksSemester(Number(e.target.value))}
                className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                {academics.semesters.map((s) => (
                  <option key={s.semester} value={s.semester}>
                    Year {s.year} · Sem {s.semester} (SGPA {s.sgpa.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Internal (0–30)</th>
                  <th className="py-3 px-4">External (0–70)</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Grade</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {activeMarksSemesterObj.subjects.map((sub) => {
                  const draft = marksDraft[sub.subjectCode] || {
                    internal: String(sub.internalMarks),
                    external: String(sub.externalMarks),
                  };
                  const liveTotal = (Number(draft.internal) || 0) + (Number(draft.external) || 0);
                  const isSaving = savingSubject === sub.subjectCode;
                  return (
                    <tr key={sub.subjectCode} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900">
                        {sub.subjectCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{sub.subjectName}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={draft.internal}
                          onChange={(e) =>
                            setMarksDraft((prev) => ({
                              ...prev,
                              [sub.subjectCode]: { ...draft, internal: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          min={0}
                          max={70}
                          value={draft.external}
                          onChange={(e) =>
                            setMarksDraft((prev) => ({
                              ...prev,
                              [sub.subjectCode]: { ...draft, external: e.target.value },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded-md"
                        />
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {liveTotal}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {sub.grade}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className={sub.marksVerified ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {sub.marksVerified ? 'Admin Verified' : 'Provisioned'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleVerifyMarks(sub.subjectCode)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md whitespace-nowrap"
                        >
                          {isSaving ? 'Saving...' : 'Verify & Save'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
