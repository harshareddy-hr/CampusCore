import type { InstitutionalDocument } from '../types.ts';

export const SEED_INSTITUTIONAL_DOCUMENTS: Omit<InstitutionalDocument, 'createdAt' | 'updatedAt' | 'updatedByUid'>[] = [
  {
    id: 'doc-exam-2026',
    docCode: 'DOC-EXAM-2026',
    title: 'End-Semester Examinations, Hall Tickets & Revaluation Policy',
    category: 'Examinations',
    office: 'Office of the Controller of Examinations (Block A, Room 104)',
    version: 'v4.2',
    effectiveDate: '2026-08-01',
    summary: 'Governs exam registration deadlines, hall ticket issuance, medical scribe requests, grade revaluation, and supplementary examinations.',
    visibility: 'campus',
    content: `Section 1.1 Examination Registration & Deadlines
All regular students must submit Form EX-01 via the Campus Examination Portal at least 21 calendar days prior to the published commencement date of end-semester examinations. Late registrations up to 10 days before examinations incur a late processing fee of INR 750. No registrations are accepted within 9 days of the first examination.

Section 1.2 Hall Ticket Eligibility & Issuance
Digital hall tickets are released 7 days before the first examination. Issuance requires: (a) minimum 75% course attendance verified by the Academic Registry, (b) zero pending tuition or hostel dues, and (c) completion of mandatory semester course feedback. Duplicate physical hall tickets for lost prints are issued at Counter 2 (Block A, Room 104) upon presenting a valid Student ID Card and paying a INR 100 duplicate fee.

Section 1.3 Answer Script Inspection & Revaluation
Students may apply for photocopy inspection and revaluation within 10 working days of official result publication using Form EX-04. The fee is INR 500 per course for photocopy inspection and INR 1,200 per course for full revaluation by an external examiner. If the revalued score differs by 5% or more of maximum marks, the revaluation fee is refunded in full within 30 working days.

Section 1.4 Supplementary & Backlog Examinations
Students with an F or AB grade may register for supplementary examinations held within 45 days of regular result declaration. A maximum of 4 backlog courses may be attempted in a single supplementary cycle. Form EX-02 must be endorsed by the Faculty Advisor before submission.`,
  },
  {
    id: 'doc-cert-2026',
    docCode: 'DOC-CERT-2026',
    title: 'Certificates, Bonafide & Official Transcripts Manual',
    category: 'Certificates',
    office: 'Registrar & Academic Records Office (Admin Building, Ground Floor)',
    version: 'v3.1',
    effectiveDate: '2026-07-15',
    summary: 'Procedures, required documents, turnaround timelines, and fees for Bonafide certificates, official transcripts, provisional degree, and migration certificates.',
    visibility: 'campus',
    content: `Section 2.1 Bonafide Student Certificate
A Bonafide Certificate (for passport, visa, bank loan, or internship verification) is requested via Form REG-11. Required documents: (a) copy of valid College ID Card, (b) current semester fee receipt, and (c) purpose statement or employer/embassy letter if applicable. Standard processing time is 3 working days with zero fee for regular enrolled students. Urgent same-day issuance (before 12:00 PM submission) carries a INR 250 expedite fee.

Section 2.2 Official Sealed Academic Transcripts
Official transcripts bearing the Registrar hologram and sealed envelope are requested using Form REG-15. Applicants must provide: (a) copies of all semester grade sheets, (b) valid government photo ID, and (c) recipient university or employer mailing details if direct dispatch is required. Fee: INR 600 for the first set of 2 sealed copies, and INR 200 per additional copy. Turnaround time is 5 working days.

Section 2.3 Provisional Degree & Migration Certificates
Provisional Degree Certificates are issued free of charge within 15 working days after final-semester Senate approval, upon submitting a No-Dues Clearance Certificate (Form CL-01) signed by Library, Hostel, Laboratory, and Accounts. Migration Certificates require Form REG-18, Provisional Degree copy, and a INR 500 processing fee (7 working days).`,
  },
  {
    id: 'doc-schol-2026',
    docCode: 'DOC-SCHOL-2026',
    title: 'Scholarships, Merit-Cum-Means & Tuition Fee Waiver Guidelines',
    category: 'Scholarships',
    office: 'Financial Aid & Scholarships Cell (Student Services Center, Room 208)',
    version: 'v5.0',
    effectiveDate: '2026-06-01',
    summary: 'Eligibility thresholds, income documentation, renewal CGPA rules, and disbursement schedule for institutional scholarships.',
    visibility: 'campus',
    content: `Section 3.1 Merit-Cum-Means (MCM) Tuition Scholarship
Full-time undergraduate and postgraduate students whose annual gross family income does not exceed INR 6,00,000 and who maintain a minimum CGPA of 8.0 with zero active backlogs are eligible for a 50% tuition fee waiver. Applicants with family income under INR 3,00,000 and CGPA >= 8.5 qualify for a 100% tuition fee waiver.

Section 3.2 Required Verification Documents
Applications must be submitted via Form FA-01 by September 30 each academic year along with: (a) Tehsildar/Revenue Authority family income certificate issued within the past 6 months, (b) previous two semester grade cards, (c) Aadhaar or National ID copy, and (d) student bank passbook front page showing IFSC and account number.

Section 3.3 Renewal & Disbursement Timeline
Scholarships are renewed annually subject to maintaining >= 7.5 CGPA and >= 80% attendance in both semesters, with no disciplinary sanctions. Approved awards are credited directly toward semester tuition invoices or disbursed via DBT by November 15 (Odd Semester) and March 20 (Even Semester).`,
  },
  {
    id: 'doc-att-2026',
    docCode: 'DOC-ATT-2026',
    title: 'Attendance Compliance & Medical Condonation Regulations',
    category: 'Attendance',
    office: 'Office of Academic Affairs (Block B, Room 201)',
    version: 'v2.4',
    effectiveDate: '2026-07-01',
    summary: 'Defines the 75% mandatory attendance threshold, medical condonation window (65%-74%), and approved academic/sports duty leave.',
    visibility: 'campus',
    content: `Section 4.1 Mandatory Attendance Threshold
Students must maintain a minimum of 75% attendance in each registered course (lectures, tutorials, and laboratory sessions combined) to qualify for end-semester examinations. Attendance is calculated up to the final instructional day of the semester.

Section 4.2 Medical Condonation (65% to 74% Range)
Students whose attendance falls between 65.0% and 74.9% strictly due to hospitalization or documented severe medical illness may apply for Medical Condonation using Form AA-07. The application must be submitted within 7 calendar days of resuming classes (and no later than 14 days before exams begin), accompanied by: (a) original hospital discharge summary or registered medical practitioner certificate, (b) diagnostic/prescription records, and (c) Head of Department endorsement. A condonation administrative fee of INR 1,000 applies upon approval by the Dean of Academic Affairs. Attendance below 65% cannot be condoned under any circumstances.

Section 4.3 Institutional Duty Leave (Sports, NCC, Academic Conferences)
Students representing the college in sanctioned inter-university sports, NCC camps, or peer-reviewed technical conferences receive Duty Leave credit for missed sessions if Form AA-03 is pre-approved by the Dean of Student Welfare at least 3 working days prior to departure.`,
  },
  {
    id: 'doc-griev-2026',
    docCode: 'DOC-GRIEV-2026',
    title: 'Student Grievance Redressal & Academic Appeals Charter',
    category: 'Grievances',
    office: 'Student Grievance Redressal Committee (SGRC, Admin Annex Room 12)',
    version: 'v2.0',
    effectiveDate: '2026-05-10',
    summary: 'Formal escalation path, response SLAs, confidentiality guarantees, and ombudsman review for academic or administrative grievances.',
    visibility: 'campus',
    content: `Section 5.1 Filing a Formal Grievance
Any student experiencing unresolved administrative delays, grading discrepancies after revaluation, or facility grievances may submit Form SGRC-01 online or at Admin Annex Room 12. All submissions are assigned an encrypted tracking ticket and acknowledged within 24 working hours.

Section 5.2 Resolution SLA & Escalation
Department-level grievances are reviewed and answered within 7 working days. If the student is dissatisfied with the committee decision, an appeal may be escalated to the University Ombudsman within 15 days of receiving the written order. The Ombudsman conducts a hearing and issues a binding resolution within 21 working days.

Section 5.3 Non-Retaliation & Confidentiality
Grievance records are access-controlled and encrypted. Retaliation against any complainant or witness is a violation of the Campus Code of Conduct.`,
  },
  {
    id: 'doc-campus-2026',
    docCode: 'DOC-CAMPUS-2026',
    title: 'Hostel Allotment, Mess Rebate & Library Facilities Handbook',
    category: 'Campus',
    office: 'Chief Warden & Central Library Desk (Campus Center)',
    version: 'v3.5',
    effectiveDate: '2026-07-01',
    summary: 'Covers hostel room allotment, mess fee rebates for extended leave, library borrowing limits, and replacement of lost Student ID cards.',
    visibility: 'campus',
    content: `Section 6.1 Hostel Allotment & Mess Rebate
Hostel rooms are allotted annually based on academic year and distance from campus via Form HS-01. Students absent from campus for 7 or more consecutive days with prior Warden approval (Form HS-05 submitted 48 hours in advance) are entitled to a mess rebate of 80% of the daily mess charge for the approved leave duration.

Section 6.2 Central Library Borrowing & Overdue Policy
Undergraduate students may borrow up to 5 books for 14 days; postgraduate students up to 8 books for 21 days. Overdue books incur a fine of INR 5 per book per day after a 2-day grace period. Lost books must be replaced with the latest edition plus a INR 150 cataloging fee.

Section 6.3 Lost Student ID Card Replacement
Report a lost Smart ID Card immediately at the Campus Security Desk to deactivate RFID building access. Apply for a replacement card via Form ID-02 with a signed security acknowledgement and a INR 300 replacement fee. New cards are printed within 2 working days.`,
  },
];
