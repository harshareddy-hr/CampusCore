import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  Building2,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  KeyRound,
  Lock,
  UserPlus,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';
import {
  establishGoogleSession,
  loginWithPassword,
  registerWithPassword,
  setSessionToken,
} from '../lib/apiClient.ts';
import type { UserProfile } from '../types.ts';

interface AuthGateProps {
  onAuthenticated: (user: UserProfile) => void;
}

type AuthTab = 'login' | 'register';

export const AuthGate: React.FC<AuthGateProps> = ({ onAuthenticated }) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [studentOrStaffId, setStudentOrStaffId] = useState('');
  const [phone, setPhone] = useState('');

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { token, user } = await loginWithPassword(email, password);
      setSessionToken(token);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { token, user } = await registerWithPassword({
        email,
        displayName,
        department,
        studentOrStaffId,
        phone,
        password,
      });
      setSessionToken(token);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const synced = await establishGoogleSession(cred.user);
      onAuthenticated(synced);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoading(false);
    }
  };

  const studentHighlights = [
    {
      icon: BookOpen,
      title: '3-Year Academics',
      detail: 'Semester-wise subjects, attendance & SGPA records',
    },
    {
      icon: ClipboardCheck,
      title: 'Assignments & Quizzes',
      detail: 'Submit coursework & track verified faculty marks',
    },
    {
      icon: GraduationCap,
      title: 'Examinations',
      detail: 'Exam timetables, digital hall tickets & supplementary registration',
    },
    {
      icon: CreditCard,
      title: 'Fee Payments',
      detail: 'UPI QR & debit/credit card checkout with instant receipts',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-6 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-md bg-blue-600 text-white flex items-center justify-center font-display text-xs font-bold tracking-tight">
              CC
            </span>
            <span className="font-display text-base font-bold tracking-tight">
              CampusCore
            </span>
          </div>
          <span className="text-xs text-slate-300 font-medium">
            Student Portal
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <section className="lg:col-span-6 space-y-6">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center font-display text-base font-bold tracking-tight">
                  CC
                </div>
                <div>
                  <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight">
                    CampusCore
                  </h1>
                  <p className="text-xs font-semibold text-blue-700 uppercase tracking-wide">
                    Student Academic &amp; Service Portal
                  </p>
                </div>
              </div>

              <p className="text-sm text-slate-600 leading-relaxed max-w-md">
                Sign in with your university roll number or institutional email to access semester attendance, results, assignments, hall tickets, and online fee payments.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {studentHighlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-slate-900 font-display text-sm font-semibold">
                      <Icon className="w-4 h-4 text-blue-700 shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {item.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-6">
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 max-w-md mx-auto w-full">
              <div className="flex items-center justify-between gap-4 mb-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Student Portal Sign In
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Access your CampusCore account
                  </p>
                </div>
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-5">
                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError('');
                  }}
                  className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    tab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('register');
                    setError('');
                  }}
                  className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    tab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Register
                </button>
              </div>

              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {tab === 'login' && (
                <form onSubmit={handlePasswordLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Roll Number or Email
                    </label>
                    <input
                      type="text"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="247y1a6701 or 247y1a6701@campuscore.edu"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    {loading ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>
              )}

              {tab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Student Name"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number</label>
                      <input
                        type="text"
                        value={studentOrStaffId}
                        onChange={(e) => setStudentOrStaffId(e.target.value)}
                        placeholder="247y1a6701"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@campuscore.edu"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Department</label>
                      <input
                        type="text"
                        required
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Password (min 8 characters)</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors disabled:opacity-60"
                  >
                    <UserPlus className="w-4 h-4" />
                    {loading ? 'Registering...' : 'Create Student Account'}
                  </button>
                </form>
              )}

              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>or</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors disabled:opacity-60"
              >
                <Building2 className="w-4 h-4 text-blue-700" />
                Continue with Google
              </button>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-3.5 text-center text-xs text-slate-500">
          CampusCore · Student Academic &amp; Service Portal
        </div>
      </footer>
    </div>
  );
};
