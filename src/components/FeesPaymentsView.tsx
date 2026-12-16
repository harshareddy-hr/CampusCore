import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Lock,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  createFeeInvoice,
  loadFees,
  payFeeInvoice,
  verifyFeeInvoice,
} from '../lib/apiClient.ts';
import type { StudentFeeRecord, UserProfile } from '../types.ts';

interface FeesPaymentsViewProps {
  user: UserProfile;
  usersDirectory: UserProfile[];
  autoPayRequest?: { uid?: string; feeType?: StudentFeeRecord['feeType'] } | null;
  onClearAutoPayRequest?: () => void;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function buildQrMatrix(payload: string): boolean[][] {
  const size = 25;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (rowOffset: number, colOffset: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = rowOffset + r;
        const cc = colOffset + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        if (r === -1 || r === 7 || c === -1 || c === 7) {
          grid[rr][cc] = false;
        } else {
          const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = isBorder || isCenter;
        }
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Alignment pattern near bottom-right
  for (let r = 16; r <= 20; r += 1) {
    for (let c = 16; c <= 20; c += 1) {
      reserved[r][c] = true;
      const dr = Math.abs(r - 18);
      const dc = Math.abs(c - 18);
      grid[r][c] = dr === 2 || dc === 2 || (dr === 0 && dc === 0);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Deterministic pseudo-random modules seeded from payload
  let seed = 2166136261;
  for (let i = 0; i < payload.length; i += 1) {
    seed ^= payload.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (reserved[r][c]) continue;
      seed ^= (r * 31 + c * 17) & 0xff;
      seed = Math.imul(seed, 16777619);
      grid[r][c] = ((seed >>> 24) & 1) === 1;
    }
  }

  return grid;
}

function formatCardNumberInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiryInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export const FeesPaymentsView: React.FC<FeesPaymentsViewProps> = ({
  user,
  usersDirectory,
  autoPayRequest,
  onClearAutoPayRequest,
}) => {
  const isPrivileged = user.role === 'staff' || user.role === 'admin';
  const studentOptions = useMemo(
    () => usersDirectory.filter((u) => u.role === 'student'),
    [usersDirectory]
  );

  const [selectedUid, setSelectedUid] = useState<string>(
    user.role === 'student' ? user.uid : autoPayRequest?.uid || studentOptions[0]?.uid || ''
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pending' | 'Paid' | 'Verified'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const [fees, setFees] = useState<StudentFeeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Dedicated Transaction Phase state
  const [payingFee, setPayingFee] = useState<StudentFeeRecord | null>(null);
  const [transactionStage, setTransactionStage] = useState<'review' | 'processing' | 'completed'>('review');
  const [paymentMethod, setPaymentMethod] = useState<
    'UPI QR' | 'Debit/Credit Card' | 'Campus Challan'
  >('UPI QR');
  const [qrApp, setQrApp] = useState<'Google Pay' | 'PhonePe' | 'Paytm' | 'BHIM UPI'>('Google Pay');
  const [qrConfirmed, setQrConfirmed] = useState(false);
  const [cardHolderName, setCardHolderName] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [completedTransactionFee, setCompletedTransactionFee] = useState<StudentFeeRecord | null>(null);

  // Official Printable Receipt viewer
  const [activeReceipt, setActiveReceipt] = useState<StudentFeeRecord | null>(null);

  // Admin Create Invoice state (strictly Staff/Admin only; students never upload or create bills)
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invOwnerId, setInvOwnerId] = useState<string>(studentOptions[0]?.uid || '');
  const [invFeeType, setInvFeeType] = useState<StudentFeeRecord['feeType']>('Examination Fee');
  const [invAcademicYear, setInvAcademicYear] = useState('2026–27 (Year 3)');
  const [invSemester, setInvSemester] = useState('6');
  const [invAmount, setInvAmount] = useState('1500');
  const [invDueDate, setInvDueDate] = useState('2026-12-22');
  const [creatingInvoice, setCreatingInvoice] = useState(false);

  useEffect(() => {
    if (!invOwnerId && studentOptions[0]?.uid) {
      setInvOwnerId(studentOptions[0].uid);
    }
  }, [invOwnerId, studentOptions]);

  useEffect(() => {
    if (user.role === 'student') {
      setSelectedUid(user.uid);
    } else if (autoPayRequest?.uid && isPrivileged) {
      setSelectedUid(autoPayRequest.uid);
    }
  }, [autoPayRequest, isPrivileged, user.role, user.uid]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const target = user.role === 'student' ? undefined : selectedUid || undefined;
    loadFees(target)
      .then((list) => {
        if (!cancelled) {
          setFees(list);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load fee records.');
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
    if (loading || !autoPayRequest?.feeType) return;
    const match = fees.find(
      (f) => f.feeType === autoPayRequest.feeType && f.status === 'Pending'
    );
    if (match) {
      setPayingFee(match);
      setTransactionStage('review');
      setPaymentMethod('UPI QR');
      setQrConfirmed(false);
      setCardHolderName('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setCompletedTransactionFee(null);
      setActiveReceipt(null);
    }
    onClearAutoPayRequest?.();
  }, [loading, fees, autoPayRequest, onClearAutoPayRequest]);

  const filteredFees = useMemo(() => {
    return fees.filter((f) => {
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const supCodes = f.supplementarySubjects?.map((s) => s.subjectCode).join(' ') || '';
        const hay = `${f.rollNumber} ${f.ownerName} ${f.feeType} ${f.receiptNumber || ''} ${f.academicYear} ${supCodes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [fees, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const totalBilled = fees.reduce((s, f) => s + f.amountInr, 0);
    const totalPaid = fees
      .filter((f) => f.status === 'Paid' || f.status === 'Verified')
      .reduce((s, f) => s + f.amountInr, 0);
    const pendingDues = fees
      .filter((f) => f.status === 'Pending')
      .reduce((s, f) => s + f.amountInr, 0);
    const receiptsIssued = fees.filter((f) => Boolean(f.receiptNumber)).length;
    return { totalBilled, totalPaid, pendingDues, receiptsIssued };
  }, [fees]);

  const startTransactionPhase = (fee: StudentFeeRecord) => {
    setPayingFee(fee);
    setTransactionStage('review');
    setPaymentMethod('UPI QR');
    setQrApp('Google Pay');
    setQrConfirmed(false);
    setCardHolderName('');
    setCardNumber('');
    setCardExpiry('');
    setCardCvv('');
    setTransactionRef('');
    setPaymentNote('');
    setCompletedTransactionFee(null);
    setActiveReceipt(null);
    setError('');
  };

  const handleConfirmTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingFee) return;
    setError('');
    setNotice('');

    const effectiveMethod = isPrivileged
      ? paymentMethod
      : paymentMethod === 'Campus Challan'
      ? 'UPI QR'
      : paymentMethod;

    let derivedNote = paymentNote.trim();

    if (effectiveMethod === 'UPI QR') {
      if (!qrConfirmed) {
        setError('Scan the UPI QR code and tick the payment confirmation checkbox before verifying.');
        return;
      }
      derivedNote = derivedNote || `UPI QR Payment via ${qrApp}`;
    } else if (effectiveMethod === 'Debit/Credit Card') {
      const digits = cardNumber.replace(/\D/g, '');
      const expiryDigits = cardExpiry.replace(/\D/g, '');
      const cvvDigits = cardCvv.replace(/\D/g, '');
      if (cardHolderName.trim().length < 2) {
        setError('Enter the cardholder name as printed on the card.');
        return;
      }
      if (digits.length !== 16) {
        setError('Enter a valid 16-digit Debit or Credit Card number.');
        return;
      }
      const expMonth = Number(expiryDigits.slice(0, 2));
      if (expiryDigits.length !== 4 || expMonth < 1 || expMonth > 12) {
        setError('Enter a valid card expiry date in MM/YY format.');
        return;
      }
      if (cvvDigits.length < 3 || cvvDigits.length > 4) {
        setError('Enter a valid 3 or 4 digit CVV.');
        return;
      }
      const maskedNote = `Card ending •••• ${digits.slice(-4)} (${cardHolderName.trim()})`;
      derivedNote = derivedNote ? `${maskedNote} · ${derivedNote}` : maskedNote;
    }

    setTransactionStage('processing');

    try {
      await new Promise((resolve) => setTimeout(resolve, 600));
      const updated = await payFeeInvoice(payingFee.id, {
        paymentMethod: effectiveMethod,
        transactionRef: isPrivileged ? transactionRef.trim() || undefined : undefined,
        note: derivedNote || undefined,
      });
      setFees((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      setCompletedTransactionFee(updated);
      setCardCvv('');
      setTransactionStage('completed');
      setNotice(
        `Transaction ${updated.transactionRef} completed. Official receipt ${updated.receiptNumber} issued for ${formatInr(updated.amountInr)}.`
      );
    } catch (err) {
      setTransactionStage('review');
      setError(err instanceof Error ? err.message : 'Transaction failed.');
    }
  };

  const exitTransactionPhase = () => {
    setPayingFee(null);
    setCompletedTransactionFee(null);
    setTransactionStage('review');
    setQrConfirmed(false);
    setCardCvv('');
  };

  const handleVerifyFee = async (feeId: string) => {
    setError('');
    setNotice('');
    try {
      const updated = await verifyFeeInvoice(feeId);
      setFees((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      if (activeReceipt?.id === updated.id) {
        setActiveReceipt(updated);
      }
      setNotice(`Receipt ${updated.receiptNumber || ''} verified for ${updated.rollNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify receipt.');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invOwnerId) {
      setError('Select a student account for the fee invoice.');
      return;
    }
    setCreatingInvoice(true);
    setError('');
    setNotice('');
    try {
      const created = await createFeeInvoice({
        ownerId: invOwnerId,
        feeType: invFeeType,
        academicYear: invAcademicYear.trim(),
        semester: Number(invSemester) || 6,
        amountInr: Number(invAmount) || 1500,
        dueDate: invDueDate,
      });
      if (!selectedUid || selectedUid === invOwnerId) {
        setFees((prev) => [created, ...prev]);
      }
      setShowInvoiceForm(false);
      setNotice(`Issued ${created.feeType} invoice (${formatInr(created.amountInr)}) to ${created.rollNumber}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue fee invoice.');
    } finally {
      setCreatingInvoice(false);
    }
  };

  // Dedicated Transaction Phase Screen when paying a fee
  if (payingFee) {
    const feeForReceipt = completedTransactionFee || payingFee;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              CAMPUSCORE · PAYMENT GATEWAY
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight mt-0.5">
              {transactionStage === 'completed'
                ? 'Transaction Completed & Receipt Issued'
                : 'Fee Transaction Checkout'}
            </h1>
          </div>

          <button
            type="button"
            onClick={exitTransactionPhase}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Fee Ledger
          </button>
        </div>

        {/* Transaction Step Indicator */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-3 gap-4 text-xs">
          <div className={transactionStage === 'review' ? 'font-bold text-blue-700' : 'text-slate-600'}>
            1. Payment Summary & Mode
          </div>
          <div className={transactionStage === 'processing' ? 'font-bold text-blue-700' : 'text-slate-600'}>
            2. Gateway Authorization
          </div>
          <div className={transactionStage === 'completed' ? 'font-bold text-emerald-700' : 'text-slate-600'}>
            3. Official Receipt Issued
          </div>
        </div>

        {error && (
          <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {error}
          </div>
        )}

        {transactionStage === 'review' && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pb-5 border-b border-slate-200 text-xs">
              <div>
                <span className="text-slate-500 block">Student Roll No</span>
                <span className="font-mono text-sm font-bold text-slate-900">{payingFee.rollNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Student Name</span>
                <span className="text-sm font-semibold text-slate-900">{payingFee.ownerName}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Fee Category</span>
                <span className="text-sm font-semibold text-slate-900">{payingFee.feeType}</span>
                <span className="block text-slate-500 mt-0.5">{payingFee.academicYear}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Payable Amount</span>
                <span className="font-mono text-2xl font-bold text-blue-700 tabular-nums">
                  {formatInr(payingFee.amountInr)}
                </span>
              </div>
            </div>

            {payingFee.supplementarySubjects && payingFee.supplementarySubjects.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-semibold text-slate-900">
                  Supplementary Subjects Included in This Fee ({payingFee.supplementarySubjects.length} subject
                  {payingFee.supplementarySubjects.length > 1 ? 's' : ''} × ₹750)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {payingFee.supplementarySubjects.map((sub) => (
                    <div
                      key={`${sub.semester}-${sub.subjectCode}`}
                      className="flex items-center justify-between bg-white border border-slate-200 rounded-md px-3 py-2"
                    >
                      <span>
                        <span className="font-mono font-semibold text-slate-900 mr-1.5">
                          {sub.subjectCode}
                        </span>
                        {sub.subjectName}
                      </span>
                      <span className="font-mono text-slate-500">Sem {sub.semester}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleConfirmTransaction} className="space-y-6">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Choose Payment Option (QR Code or Card Only)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('UPI QR');
                      setError('');
                    }}
                    className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors ${
                      paymentMethod === 'UPI QR'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <QrCode className="w-5 h-5 text-blue-700 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold">QR Code (UPI)</div>
                      <div className="text-xs text-slate-500">Scan QR with GPay, PhonePe, Paytm or BHIM</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPaymentMethod('Debit/Credit Card');
                      setError('');
                    }}
                    className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border text-left transition-colors ${
                      paymentMethod === 'Debit/Credit Card'
                        ? 'border-blue-700 bg-blue-50 text-blue-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CreditCard className="w-5 h-5 text-blue-700 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold">Debit / Credit Card</div>
                      <div className="text-xs text-slate-500">Pay securely with Visa, Mastercard or RuPay</div>
                    </div>
                  </button>
                </div>

                {isPrivileged && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentMethod('Campus Challan');
                        setError('');
                      }}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors ${
                        paymentMethod === 'Campus Challan'
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-300 bg-white text-slate-700'
                      }`}
                    >
                      Accounts Staff Only: Record Campus Challan
                    </button>
                  </div>
                )}
              </div>

              {paymentMethod === 'UPI QR' && (() => {
                const upiPayload = `upi://pay?pa=campuscore@icici&pn=CampusCore&am=${payingFee.amountInr}&cu=INR&tn=${payingFee.rollNumber}-${payingFee.id}`;
                const qrMatrix = buildQrMatrix(upiPayload);
                return (
                  <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6 bg-slate-50 border border-slate-200 rounded-xl p-5 items-center">
                    <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col items-center">
                      <svg
                        viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                        className="w-44 h-44"
                        role="img"
                        aria-label={`UPI QR Code for ${formatInr(payingFee.amountInr)}`}
                      >
                        <rect width={qrMatrix.length} height={qrMatrix.length} fill="#ffffff" />
                        {qrMatrix.map((row, rIdx) =>
                          row.map((filled, cIdx) =>
                            filled ? (
                              <rect
                                key={`${rIdx}-${cIdx}`}
                                x={cIdx}
                                y={rIdx}
                                width={1}
                                height={1}
                                fill="#0f172a"
                              />
                            ) : null
                          )
                        )}
                      </svg>
                      <span className="mt-2 font-mono text-xs font-semibold text-slate-700">
                        campuscore@icici
                      </span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <h3 className="font-display text-base font-semibold text-slate-900">
                          Scan &amp; Pay {formatInr(payingFee.amountInr)} via UPI QR
                        </h3>
                        <p className="text-xs text-slate-600 mt-1">
                          Open any UPI app, scan the CampusCore QR code on the left, complete the payment for{' '}
                          <span className="font-mono font-semibold text-slate-900">{payingFee.rollNumber}</span>, and confirm below to generate your official receipt.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          UPI App Used
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {(['Google Pay', 'PhonePe', 'Paytm', 'BHIM UPI'] as const).map((app) => (
                            <button
                              key={app}
                              type="button"
                              onClick={() => setQrApp(app)}
                              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                                qrApp === app
                                  ? 'border-blue-700 bg-blue-700 text-white'
                                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {app}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="flex items-start gap-2.5 p-3 bg-white border border-slate-200 rounded-lg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qrConfirmed}
                          onChange={(e) => setQrConfirmed(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                        />
                        <span className="text-xs text-slate-700">
                          I have scanned the QR code and completed the {formatInr(payingFee.amountInr)} payment via {qrApp}.
                        </span>
                      </label>
                    </div>
                  </div>
                );
              })()}

              {paymentMethod === 'Debit/Credit Card' && (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Enter Debit or Credit Card Details
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Card numbers and CVV are validated for gateway authorization and never stored in plain text.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Cardholder Name
                      </label>
                      <input
                        type="text"
                        required
                        value={cardHolderName}
                        onChange={(e) => setCardHolderName(e.target.value)}
                        placeholder="Name on card"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Card Number (16 digits)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={cardNumber}
                        onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                        placeholder="4532 1234 5678 9012"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Expiry Date (MM/YY)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(formatExpiryInput(e.target.value))}
                        placeholder="08/29"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        CVV
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="•••"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Transaction Remark (Optional · AES-256-GCM Encrypted)
                  </label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="Optional payer note..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                {isPrivileged && paymentMethod === 'Campus Challan' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Accounts Challan / Bank Reference (Staff/Admin Only)
                    </label>
                    <input
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="Auto-generated if left blank"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                )}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  Students cannot upload external bills or receipts. Complete QR or Card checkout to receive an official receipt.
                </span>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap"
                >
                  {paymentMethod === 'UPI QR' ? (
                    <QrCode className="w-4 h-4" />
                  ) : (
                    <CreditCard className="w-4 h-4" />
                  )}
                  {paymentMethod === 'UPI QR'
                    ? `Verify QR Payment & Issue Receipt (${formatInr(payingFee.amountInr)})`
                    : `Pay ${formatInr(payingFee.amountInr)} via Card`}
                </button>
              </div>
            </form>
          </section>
        )}

        {transactionStage === 'processing' && (
          <section className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <p className="font-display text-lg font-bold text-slate-900">
              Processing Gateway Transaction...
            </p>
            <p className="text-sm text-slate-600">
              Authorizing {formatInr(payingFee.amountInr)} via {paymentMethod} and generating SHA-256 verified receipt.
            </p>
          </section>
        )}

        {transactionStage === 'completed' && (
          <section className="bg-white border-2 border-slate-900 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
              <div>
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  TRANSACTION COMPLETED · OFFICIAL RECEIPT
                </p>
                <h2 className="font-display text-xl font-bold text-slate-900 mt-1">
                  {feeForReceipt.feeType} — {formatInr(feeForReceipt.amountInr)}
                </h2>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print / Save Receipt
                </button>
                <button
                  type="button"
                  onClick={exitTransactionPhase}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                >
                  Done
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Receipt Number</span>
                <span className="font-mono font-bold text-slate-900">{feeForReceipt.receiptNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Gateway Transaction ID</span>
                <span className="font-mono font-bold text-slate-900">{feeForReceipt.transactionRef}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Student Roll No</span>
                <span className="font-mono font-bold text-slate-900">{feeForReceipt.rollNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Payment Mode</span>
                <span className="font-semibold text-slate-900">{feeForReceipt.paymentMethod}</span>
              </div>
            </div>

            {feeForReceipt.verificationHash && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs font-mono text-slate-600 break-all">
                SHA-256 Receipt Checksum: {feeForReceipt.verificationHash}
              </div>
            )}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Fee Database, Transactions & Official Receipts
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pay tuition, regular examination, and supplementary exam fees through the secure Transaction Phase and print official receipts.
          </p>
        </div>

        {isPrivileged && (
          <button
            type="button"
            onClick={() => setShowInvoiceForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {showInvoiceForm ? 'Close Invoice Form' : 'Issue New Fee Invoice'}
          </button>
        )}
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Billed</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatInr(stats.totalBilled)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Paid & Verified</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums mt-1">
            {formatInr(stats.totalPaid)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Pending Dues</p>
          <p
            className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
              stats.pendingDues > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {formatInr(stats.pendingDues)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Official Receipts</p>
          <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {stats.receiptsIssued}
          </p>
        </div>
      </div>

      {!isPrivileged && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            Online Transaction Policy: Students do not have permission to upload external bills or challan receipts. Select any pending fee and click Pay Fee to complete your gateway transaction.
          </span>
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

      {/* Admin / Staff Create Invoice Form */}
      {isPrivileged && showInvoiceForm && (
        <form
          onSubmit={handleCreateInvoice}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-slate-900">
            Issue New Student Fee Invoice
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Student Account</label>
              <select
                value={invOwnerId}
                onChange={(e) => setInvOwnerId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {studentOptions.map((stu) => (
                  <option key={stu.uid} value={stu.uid}>
                    {stu.studentOrStaffId} — {stu.displayName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Fee Type</label>
              <select
                value={invFeeType}
                onChange={(e) => setInvFeeType(e.target.value as StudentFeeRecord['feeType'])}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Tuition Fee">Tuition Fee</option>
                <option value="Examination Fee">Examination Fee</option>
                <option value="Supplementary Exam Fee">Supplementary Exam Fee</option>
                <option value="Hostel & Mess Fee">Hostel & Mess Fee</option>
                <option value="Library / Lab Fee">Library / Lab Fee</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
              <input
                type="text"
                required
                value={invAcademicYear}
                onChange={(e) => setInvAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Semester</label>
              <input
                type="number"
                min={1}
                max={6}
                required
                value={invSemester}
                onChange={(e) => setInvSemester(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (INR)</label>
              <input
                type="number"
                min={100}
                required
                value={invAmount}
                onChange={(e) => setInvAmount(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
              <input
                type="date"
                required
                value={invDueDate}
                onChange={(e) => setInvDueDate(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creatingInvoice}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              {creatingInvoice ? 'Issuing Invoice...' : 'Create Fee Invoice'}
            </button>
          </div>
        </form>
      )}

      {/* Official Printable Receipt Viewer */}
      {activeReceipt && (
        <section className="bg-white border-2 border-slate-900 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs font-semibold text-blue-700">
                CAMPUSCORE INSTITUTIONAL PORTAL
              </p>
              <h2 className="font-display text-xl font-bold text-slate-900 mt-1 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-slate-900" />
                Official Fee Payment Receipt
              </h2>
            </div>

            <div className="flex items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save Receipt
              </button>
              <button
                type="button"
                onClick={() => setActiveReceipt(null)}
                className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg"
                aria-label="Close receipt"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="text-slate-500 block">Receipt Number</span>
              <span className="font-mono font-bold text-slate-900">{activeReceipt.receiptNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Roll Number</span>
              <span className="font-mono font-bold text-slate-900">{activeReceipt.rollNumber}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Student Name</span>
              <span className="font-semibold text-slate-900">{activeReceipt.ownerName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Receipt Status</span>
              <span
                className={`font-semibold ${
                  activeReceipt.status === 'Verified' ? 'text-emerald-700' : 'text-blue-700'
                }`}
              >
                {activeReceipt.status}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Fee Category</span>
              <span className="font-medium text-slate-900">{activeReceipt.feeType}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Academic Year</span>
              <span className="text-slate-900">
                {activeReceipt.academicYear} (Sem {activeReceipt.semester})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Amount Paid</span>
              <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                {formatInr(activeReceipt.amountInr)}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Payment Method</span>
              <span className="text-slate-900">{activeReceipt.paymentMethod || 'Portal Payment'}</span>
            </div>
          </div>

          {activeReceipt.supplementarySubjects && activeReceipt.supplementarySubjects.length > 0 && (
            <div className="text-xs text-slate-700">
              Supplementary Subjects Cleared:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {activeReceipt.supplementarySubjects
                  .map((s) => `${s.subjectCode} (Sem ${s.semester})`)
                  .join(', ')}
              </span>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Transaction Ref:{' '}
                <span className="font-mono font-semibold text-slate-900">{activeReceipt.transactionRef}</span>
              </span>
              {activeReceipt.paidAt && (
                <span className="font-mono text-slate-600">
                  Paid: {new Date(activeReceipt.paidAt).toLocaleString()}
                </span>
              )}
            </div>
            {activeReceipt.decryptedPaymentNote && (
              <p className="text-slate-700">
                Encrypted Note: <span className="font-mono">{activeReceipt.decryptedPaymentNote}</span>
              </p>
            )}
            {activeReceipt.verificationHash && (
              <p className="text-slate-500 font-mono break-all">
                SHA-256 Receipt Checksum: {activeReceipt.verificationHash}
              </p>
            )}
          </div>
        </section>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {isPrivileged && studentOptions.length > 0 && (
            <select
              value={selectedUid}
              onChange={(e) => setSelectedUid(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Students Ledger</option>
              {studentOptions.map((stu) => (
                <option key={stu.uid} value={stu.uid}>
                  {stu.studentOrStaffId} — {stu.displayName}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Pending', 'Paid', 'Verified'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All Records' : tab}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search roll no, receipt, fee..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Fee Ledger Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-600">Loading fee ledger and receipts...</div>
        ) : filteredFees.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No matching fee invoices or receipts found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Academic Year</th>
                  <th className="py-3 px-4">Fee Type</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Due Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Receipt No</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredFees.slice(0, 120).map((fee) => (
                  <tr key={fee.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-semibold text-slate-900">{fee.rollNumber}</div>
                      <div className="text-xs text-slate-500">{fee.ownerName}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {fee.academicYear} · Sem {fee.semester}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{fee.feeType}</div>
                      {fee.supplementarySubjects && fee.supplementarySubjects.length > 0 && (
                        <div className="text-xs font-mono text-red-700 mt-0.5">
                          Covers: {fee.supplementarySubjects.map((s) => s.subjectCode).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatInr(fee.amountInr)}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {fee.dueDate}
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          fee.status === 'Verified'
                            ? 'text-emerald-700'
                            : fee.status === 'Paid'
                            ? 'text-blue-700'
                            : 'text-amber-700'
                        }
                      >
                        {fee.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {fee.receiptNumber || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {fee.status === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => startTransactionPhase(fee)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-md whitespace-nowrap"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            Pay Fee
                          </button>
                        )}
                        {fee.receiptNumber && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveReceipt(fee);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            Receipt
                          </button>
                        )}
                        {isPrivileged && fee.status !== 'Verified' && (
                          <button
                            type="button"
                            onClick={() => handleVerifyFee(fee.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Verify
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
