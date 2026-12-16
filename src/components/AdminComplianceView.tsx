import React, { useState } from 'react';
import {
  ShieldCheck,
  DatabaseBackup,
  Download,
  Lock,
  Users,
  FileCheck2,
  Save,
  Search,
} from 'lucide-react';
import {
  downloadBackupBundle,
  triggerManualBackup,
  updateMyProfile,
  updateUserRoleTier,
} from '../lib/apiClient.ts';
import type {
  AuditLogEntry,
  BackupSnapshot,
  UserProfile,
  UserRole,
} from '../types.ts';

interface AdminComplianceViewProps {
  user: UserProfile;
  usersDirectory: UserProfile[];
  auditLogs: AuditLogEntry[];
  backups: BackupSnapshot[];
  onProfileUpdated: (updated: UserProfile) => void;
  onUserTierUpdated: (updated: UserProfile) => void;
  onBackupCreated: (snapshot: BackupSnapshot) => void;
}

export const AdminComplianceView: React.FC<AdminComplianceViewProps> = ({
  user,
  usersDirectory,
  auditLogs,
  backups,
  onProfileUpdated,
  onUserTierUpdated,
  onBackupCreated,
}) => {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [department, setDepartment] = useState(user.department);
  const [phone, setPhone] = useState(user.phone || '');
  const [emergencyContact, setEmergencyContact] = useState(user.emergencyContact || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const filteredDirectory = usersDirectory.filter((member) => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      member.displayName.toLowerCase().includes(q) ||
      member.studentOrStaffId.toLowerCase().includes(q) ||
      member.email.toLowerCase().includes(q) ||
      member.department.toLowerCase().includes(q)
    );
  });

  const handleExportRosterCsv = () => {
    const header = ['Roll_Or_ID', 'Full_Name', 'Email', 'Department', 'Role', 'Phone', 'Emergency_Contact'];
    const rows = filteredDirectory.map((m) => [
      m.studentOrStaffId,
      m.displayName,
      m.email,
      m.department,
      m.role,
      m.phone || '',
      m.emergencyContact || '',
    ]);
    const csv = [header, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'campuscore-student-roster.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const isAdmin = user.role === 'admin';
  const isStaffOrAdmin = user.role === 'staff' || user.role === 'admin';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    setSavingProfile(true);
    try {
      const updated = await updateMyProfile(user, {
        displayName,
        department,
        phone,
        emergencyContact,
      });
      onProfileUpdated(updated);
      setFeedback('Profile saved and PII re-encrypted with AES-256-GCM at rest.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save encrypted profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRoleChange = async (target: UserProfile, newRole: UserRole) => {
    setError('');
    setFeedback('');
    try {
      await updateUserRoleTier(user, target, newRole);
      onUserTierUpdated({ ...target, role: newRole, updatedAt: new Date().toISOString() });
      setFeedback(`Updated ${target.displayName} access tier to ${newRole}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user tier.');
    }
  };

  const handleRunBackup = async () => {
    setError('');
    setFeedback('');
    setRunningBackup(true);
    try {
      const snapshot = await triggerManualBackup();
      onBackupCreated(snapshot);
      setFeedback(`Verified AES-256-GCM backup snapshot ${snapshot.id} created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create backup snapshot.');
    } finally {
      setRunningBackup(false);
    }
  };

  const handleDownloadBackup = async (id: string) => {
    setError('');
    try {
      await downloadBackupBundle(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not download backup archive.');
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
          {user.role === 'student'
            ? 'My Student Profile & Account Security'
            : 'Main Administrator · Access Control & Compliance'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {user.role === 'student'
            ? 'View and update your encrypted personal details and review your account activity.'
            : 'Full administrative control over student and staff accounts, multi-tier permissions, encrypted backups, and security audit logs.'}
        </p>
      </div>

      {feedback && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-700" />
              My Encrypted Account Profile
            </h2>
            <span className="text-xs font-mono text-slate-500 uppercase">{user.role}</span>
          </div>

          <div className="text-xs text-slate-600 space-y-1 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div>Email: <span className="font-mono text-slate-900">{user.email}</span></div>
            <div>ID: <span className="font-mono text-slate-900">{user.studentOrStaffId}</span></div>
            <div>Storage Cipher: <span className="font-mono text-slate-900">AES-256-GCM + TLS In-Transit</span></div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Department / Office</label>
            <input
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number (Encrypted at Rest)</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Emergency Contact (Encrypted at Rest)</label>
            <input
              type="text"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              placeholder="Guardian name & contact"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {savingProfile ? 'Encrypting & Saving...' : 'Save Encrypted Profile'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-6">
          {isStaffOrAdmin ? (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-blue-700" />
                  RBAC & Student Roster Directory
                </h2>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      placeholder="Filter roll no or name..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleExportRosterCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV ({filteredDirectory.length})
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="sticky top-0 z-10">
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-4">Roll No / ID</th>
                      <th className="py-3 px-4">Student / User</th>
                      <th className="py-3 px-4">Department</th>
                      <th className="py-3 px-4">Access Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {filteredDirectory.map((member) => (
                      <tr key={member.uid} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-800 whitespace-nowrap">
                          {member.studentOrStaffId}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{member.displayName}</div>
                          <div className="text-xs font-mono text-slate-500">{member.email || member.authProvider}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{member.department}</td>
                        <td className="py-3 px-4">
                          {isAdmin && member.uid !== user.uid ? (
                            <select
                              value={member.role}
                              onChange={(e) => handleRoleChange(member, e.target.value as UserRole)}
                              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-700"
                            >
                              <option value="student">Student</option>
                              <option value="staff">Administrative Staff</option>
                              <option value="admin">Institutional Admin</option>
                            </select>
                          ) : (
                            <span className="text-xs font-semibold text-slate-800 capitalize">
                              {member.role}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm mb-2">
                <ShieldCheck className="w-4 h-4 text-blue-700" />
                Tiered Access Isolation Active
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                You are signed in on the Student tier. Your personal profile, enquiries, and service requests are isolated to your account and encrypted at rest. Staff and Administrator consoles are enforced server-side and in Firestore security rules.
              </p>
            </div>
          )}

          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <DatabaseBackup className="w-4 h-4 text-blue-700" />
                    Automated Encrypted Backups
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Automated snapshots run every 15 minutes with AES-256-GCM encryption and SHA-256 verification.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunBackup}
                  disabled={runningBackup}
                  className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  {runningBackup ? 'Creating Snapshot...' : 'Run Encrypted Backup'}
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                      <th className="py-3 px-4">Snapshot</th>
                      <th className="py-3 px-4">Trigger</th>
                      <th className="py-3 px-4">Records</th>
                      <th className="py-3 px-4">SHA-256</th>
                      <th className="py-3 px-4 text-right">Archive</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {backups.map((bak) => (
                      <tr key={bak.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-mono font-medium text-slate-900">{bak.id}</div>
                          <div className="text-slate-500 font-mono tabular-nums">
                            {new Date(bak.createdAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{bak.trigger}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-700">{bak.recordCount}</td>
                        <td className="py-3 px-4 font-mono text-slate-500">
                          {bak.sha256Checksum.slice(0, 12)}...
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => handleDownloadBackup(bak.id)}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-blue-700" />
            Compliance & Security Audit Trail
          </h2>
          <span className="text-xs font-mono text-slate-500 tabular-nums">{auditLogs.length} events</span>
        </div>
        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Actor</th>
                <th className="py-3 px-4">Action</th>
                <th className="py-3 px-4">Outcome</th>
                <th className="py-3 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="font-medium text-slate-900">{log.actorEmail}</span>
                    <span className="text-slate-400"> · {log.actorRole}</span>
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">{log.action}</td>
                  <td
                    className={`py-2.5 px-4 font-semibold whitespace-nowrap ${
                      log.outcome === 'Denied'
                        ? 'text-red-700'
                        : log.outcome === 'Backup' || log.outcome === 'Encrypted'
                        ? 'text-emerald-700'
                        : 'text-blue-700'
                    }`}
                  >
                    {log.outcome}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600">{log.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
