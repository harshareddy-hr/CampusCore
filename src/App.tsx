import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { LogOut, Menu, X } from 'lucide-react';
import { auth, testFirestoreConnection } from './lib/firebase.ts';
import {
  establishGoogleSession,
  loadAuditLogs,
  loadBackups,
  loadDocuments,
  loadEnquiries,
  loadServiceRequests,
  loadUsersDirectory,
  setSessionToken,
} from './lib/apiClient.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { ServiceAgentView } from './components/ServiceAgentView.tsx';
import { ServiceRequestsView } from './components/ServiceRequestsView.tsx';
import { DocumentsView } from './components/DocumentsView.tsx';
import { AdminComplianceView } from './components/AdminComplianceView.tsx';
import { StudentAcademicsView } from './components/StudentAcademicsView.tsx';
import { ExaminationsView } from './components/ExaminationsView.tsx';
import { FeesPaymentsView } from './components/FeesPaymentsView.tsx';
import type {
  AuditLogEntry,
  BackupSnapshot,
  ChecklistItem,
  DocumentCategory,
  InstitutionalDocument,
  ServiceRequest,
  StudentEnquiry,
  StudentFeeRecord,
  UserProfile,
} from './types.ts';

type WorkspaceTab = 'academics' | 'examinations' | 'fees' | 'service' | 'compliance';
type ServiceSubTab = 'agent' | 'requests' | 'documents';

function WorkspaceApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('academics');
  const [serviceSubTab, setServiceSubTab] = useState<ServiceSubTab>('agent');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState<InstitutionalDocument[]>([]);
  const [enquiries, setEnquiries] = useState<StudentEnquiry[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [usersDirectory, setUsersDirectory] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState('');

  const [focusedDocCode, setFocusedDocCode] = useState<string | null>(null);
  const [requestPrefill, setRequestPrefill] = useState<{
    title: string;
    category: DocumentCategory;
    office: string;
    details: string;
    checklistItems: ChecklistItem[];
  } | null>(null);
  const [autoPayRequest, setAutoPayRequest] = useState<{
    uid?: string;
    feeType?: StudentFeeRecord['feeType'];
  } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          testFirestoreConnection().catch(() => {});
          const synced = await establishGoogleSession(fbUser);
          setUser((prev) => (prev && prev.uid === synced.uid && prev.role === synced.role ? prev : synced));
        } catch (err) {
          console.error('Session restore failed:', err);
        }
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const handleClearAutoPayRequest = useCallback(() => setAutoPayRequest(null), []);
  const handleClearPrefill = useCallback(() => setRequestPrefill(null), []);
  const handleClearFocusedDoc = useCallback(() => setFocusedDocCode(null), []);
  const handleGoToFees = useCallback(() => setActiveTab('fees'), []);
  const handleAskAgentAboutTopic = useCallback(() => {
    setServiceSubTab('agent');
    setActiveTab('service');
  }, []);
  const handlePaySupplementaryFee = useCallback((targetUid: string) => {
    setAutoPayRequest({ uid: targetUid, feeType: 'Supplementary Exam Fee' });
    setActiveTab('fees');
  }, []);

  const hydrateWorkspace = useCallback(async (activeUser: UserProfile) => {
    setLoadingData(true);
    setDataError('');
    try {
      const [docs, enqs, reqs, logs] = await Promise.all([
        loadDocuments(activeUser),
        loadEnquiries(activeUser),
        loadServiceRequests(activeUser),
        loadAuditLogs().catch(() => []),
      ]);
      setDocuments(docs);
      setEnquiries(enqs);
      setRequests(reqs);
      setAuditLogs(logs);

      if (activeUser.role === 'staff' || activeUser.role === 'admin') {
        const roster = await loadUsersDirectory(activeUser).catch(() => []);
        setUsersDirectory(roster);
      } else {
        setUsersDirectory([]);
      }

      if (activeUser.role === 'admin') {
        const baks = await loadBackups().catch(() => []);
        setBackups(baks);
      } else {
        setBackups([]);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      hydrateWorkspace(user);
    }
  }, [user, hydrateWorkspace]);

  const handleSignOut = async () => {
    setSessionToken(null);
    if (auth.currentUser) {
      await signOut(auth).catch(() => {});
    }
    setUser(null);
    setDocuments([]);
    setEnquiries([]);
    setRequests([]);
    setUsersDirectory([]);
    setAuditLogs([]);
    setBackups([]);
    setActiveTab('academics');
    setServiceSubTab('agent');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Initializing secure workspace...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        onAuthenticated={(authenticatedUser) => {
          setUser(authenticatedUser);
          setActiveTab(authenticatedUser.role === 'student' ? 'academics' : 'academics');
        }}
      />
    );
  }

  const flaggedCount = enquiries.filter((e) => e.isUnanswered || e.status === 'Flagged').length;

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'academics', label: 'Academics' },
    { id: 'examinations', label: 'Examinations' },
    { id: 'fees', label: 'Fees & Receipts' },
    { id: 'service', label: 'Service Desk' },
    { id: 'compliance', label: user.role === 'student' ? 'My Profile' : 'Administration' },
  ];

  const roleDisplay =
    user.role === 'admin'
      ? 'Main Administrator'
      : user.role === 'staff'
      ? 'Faculty & Staff'
      : 'Student';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('academics');
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-md bg-blue-700 text-white flex items-center justify-center text-xs font-bold tracking-tight">
              CC
            </span>
            <span>CampusCore</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  activeTab === item.id
                    ? 'text-blue-700 border-blue-700'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="hidden md:inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation"
              className="md:hidden p-2 text-slate-700 border border-slate-200 rounded-lg"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-3 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`block w-full text-left py-2 text-sm font-medium ${
                  activeTab === item.id ? 'text-blue-700' : 'text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-8 space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <h1 className="font-display text-lg font-bold text-slate-900 tracking-tight">
              CampusCore
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">{user.displayName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-blue-700">{roleDisplay}</span>
              <span aria-hidden="true">·</span>
              <span>{user.department}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{user.studentOrStaffId}</span>
            </div>
          </div>
          <span className="text-xs font-medium text-slate-500">
            {user.role === 'student' ? 'Student Academic & Service Portal' : 'Main Administrator Workspace'}
          </span>
        </div>

        {dataError && (
          <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {dataError}
          </div>
        )}

        {loadingData && documents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm text-slate-600">Loading encrypted workspace records...</p>
          </div>
        ) : (
          <>
            {activeTab === 'academics' && (
              <StudentAcademicsView
                user={user}
                usersDirectory={usersDirectory}
                onAskAgentAboutTopic={handleAskAgentAboutTopic}
                onPaySupplementaryFee={handlePaySupplementaryFee}
              />
            )}

            {activeTab === 'examinations' && (
              <ExaminationsView
                user={user}
                usersDirectory={usersDirectory}
                onGoToFees={handleGoToFees}
                onPaySupplementaryFee={handlePaySupplementaryFee}
              />
            )}

            {activeTab === 'fees' && (
              <FeesPaymentsView
                user={user}
                usersDirectory={usersDirectory}
                autoPayRequest={autoPayRequest}
                onClearAutoPayRequest={handleClearAutoPayRequest}
              />
            )}

            {activeTab === 'service' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setServiceSubTab('agent')}
                      className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        serviceSubTab === 'agent'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      AI Service Agent
                    </button>
                    <button
                      type="button"
                      onClick={() => setServiceSubTab('requests')}
                      className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        serviceSubTab === 'requests'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Service Requests ({requests.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setServiceSubTab('documents')}
                      className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        serviceSubTab === 'documents'
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {user.role !== 'student' && flaggedCount > 0
                        ? `Documents & Flagged (${flaggedCount})`
                        : 'Policy Documents'}
                    </button>
                  </div>
                </div>

                {serviceSubTab === 'agent' && (
                  <ServiceAgentView
                    user={user}
                    documents={documents}
                    enquiries={enquiries}
                    onEnquiryCreated={(created) => {
                      setEnquiries((prev) => [created, ...prev]);
                      loadAuditLogs().then(setAuditLogs).catch(() => {});
                    }}
                    onEnquiryUpdated={(updated) => {
                      setEnquiries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
                    }}
                    onOpenDocument={(docCode) => {
                      setFocusedDocCode(docCode);
                      setServiceSubTab('documents');
                    }}
                    onConvertToRequest={(prefill) => {
                      setRequestPrefill(prefill);
                      setServiceSubTab('requests');
                    }}
                  />
                )}

                {serviceSubTab === 'requests' && (
                  <ServiceRequestsView
                    user={user}
                    requests={requests}
                    prefill={requestPrefill}
                    onClearPrefill={handleClearPrefill}
                    onRequestCreated={(created) => {
                      setRequests((prev) => [created, ...prev]);
                      loadAuditLogs().then(setAuditLogs).catch(() => {});
                    }}
                    onRequestUpdated={(updated) => {
                      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                      loadAuditLogs().then(setAuditLogs).catch(() => {});
                    }}
                  />
                )}

                {serviceSubTab === 'documents' && (
                  <DocumentsView
                    user={user}
                    documents={documents}
                    enquiries={enquiries}
                    focusedDocCode={focusedDocCode}
                    onClearFocusedDoc={handleClearFocusedDoc}
                    onDocumentPublished={(docItem) => {
                      setDocuments((prev) => [docItem, ...prev]);
                      loadAuditLogs().then(setAuditLogs).catch(() => {});
                    }}
                    onEnquiryResolved={(updated) => {
                      setEnquiries((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
                      loadAuditLogs().then(setAuditLogs).catch(() => {});
                    }}
                  />
                )}
              </div>
            )}

            {activeTab === 'compliance' && (
              <AdminComplianceView
                user={user}
                usersDirectory={usersDirectory}
                auditLogs={auditLogs}
                backups={backups}
                onProfileUpdated={(updated) => {
                  setUser(updated);
                  loadAuditLogs().then(setAuditLogs).catch(() => {});
                }}
                onUserTierUpdated={(updated) => {
                  setUsersDirectory((prev) => prev.map((u) => (u.uid === updated.uid ? updated : u)));
                  loadAuditLogs().then(setAuditLogs).catch(() => {});
                }}
                onBackupCreated={(snapshot) => {
                  setBackups((prev) => [snapshot, ...prev]);
                  loadAuditLogs().then(setAuditLogs).catch(() => {});
                }}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span className="font-semibold text-slate-700">CampusCore</span>
          <span>
            {user.role === 'student' ? 'Student Academic & Service Portal' : 'Main Administrator & Student Portal'}
          </span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
