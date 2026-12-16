import React, { useState } from 'react';
import { Plus, Lock, CheckSquare, Square, X } from 'lucide-react';
import { createServiceRequest, updateServiceRequest } from '../lib/apiClient.ts';
import type {
  ChecklistItem,
  DocumentCategory,
  RequestStatus,
  ServiceRequest,
  UserProfile,
} from '../types.ts';

interface ServiceRequestsViewProps {
  user: UserProfile;
  requests: ServiceRequest[];
  prefill: {
    title: string;
    category: DocumentCategory;
    office: string;
    details: string;
    checklistItems: ChecklistItem[];
  } | null;
  onClearPrefill: () => void;
  onRequestCreated: (req: ServiceRequest) => void;
  onRequestUpdated: (req: ServiceRequest) => void;
}

const CATEGORIES: DocumentCategory[] = [
  'Examinations',
  'Certificates',
  'Scholarships',
  'Attendance',
  'Grievances',
  'Campus',
];

const STATUSES: RequestStatus[] = [
  'Submitted',
  'Under Review',
  'Action Required',
  'Approved',
  'Closed',
];

export const ServiceRequestsView: React.FC<ServiceRequestsViewProps> = ({
  user,
  requests,
  prefill,
  onClearPrefill,
  onRequestCreated,
  onRequestUpdated,
}) => {
  const [showCreate, setShowCreate] = useState(Boolean(prefill));
  const [title, setTitle] = useState(prefill?.title || '');
  const [category, setCategory] = useState<DocumentCategory>(prefill?.category || 'Certificates');
  const [office, setOffice] = useState(prefill?.office || 'Registrar & Academic Records Office');
  const [priority, setPriority] = useState<'Standard' | 'Urgent'>('Standard');
  const [details, setDetails] = useState(prefill?.details || '');
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>(prefill?.checklistItems || []);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selected, setSelected] = useState<ServiceRequest | null>(requests[0] || null);
  const [remarksInput, setRemarksInput] = useState('');
  const [nextStatus, setNextStatus] = useState<RequestStatus>('Under Review');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (prefill) {
      setShowCreate(true);
      setTitle(prefill.title);
      setCategory(prefill.category);
      setOffice(prefill.office);
      setDetails(prefill.details);
      setChecklistItems(prefill.checklistItems);
      onClearPrefill();
    }
  }, [prefill, onClearPrefill]);

  const isPrivileged = user.role === 'staff' || user.role === 'admin';

  const filteredRequests = requests.filter((r) =>
    statusFilter === 'All' ? true : r.status === statusFilter
  );

  const activeRequest = selected
    ? requests.find((r) => r.id === selected.id) || filteredRequests[0] || null
    : filteredRequests[0] || null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await createServiceRequest(user, {
        title,
        category,
        office,
        details,
        priority,
        checklistItems,
      });
      onRequestCreated(created);
      setSelected(created);
      setShowCreate(false);
      setTitle('');
      setDetails('');
      setChecklistItems([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit service request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleChecklist = async (reqItem: ServiceRequest, idx: number) => {
    const progress = [...(reqItem.checklistProgress || [])];
    progress[idx] = !progress[idx];
    const updated: ServiceRequest = {
      ...reqItem,
      checklistProgress: progress,
      updatedAt: new Date().toISOString(),
    };
    onRequestUpdated(updated);
    setSelected(updated);
    try {
      await updateServiceRequest(user, reqItem.id, { checklistProgress: progress });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update checklist progress.');
    }
  };

  const handleStaffUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequest) return;
    setError('');
    setSubmitting(true);
    try {
      await updateServiceRequest(user, activeRequest.id, {
        status: nextStatus,
        officialRemarks: remarksInput.trim() || activeRequest.officialRemarks,
      });
      const updated: ServiceRequest = {
        ...activeRequest,
        status: nextStatus,
        officialRemarks: remarksInput.trim() || activeRequest.officialRemarks,
        updatedAt: new Date().toISOString(),
      };
      onRequestUpdated(updated);
      setSelected(updated);
      setRemarksInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setSubmitting(false);
    }
  };

  const statusColor = (st: RequestStatus) => {
    if (st === 'Approved') return 'text-emerald-700';
    if (st === 'Action Required') return 'text-amber-700';
    if (st === 'Closed') return 'text-slate-500';
    return 'text-blue-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Service Request Tracking
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isPrivileged
              ? 'Manage campus-wide student service requests across administrative offices. Request payloads are encrypted with AES-256-GCM.'
              : 'Track your submitted administrative requests and encrypted document workflows in real time.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showCreate ? 'Close Form' : 'New Service Request'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Submit Encrypted Service Request
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="w-3.5 h-3.5" />
              AES-256-GCM Encrypted at Rest
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Request Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Request for Sealed Official Transcripts (2 Copies)"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Administrative Office</label>
              <input
                type="text"
                required
                value={office}
                onChange={(e) => setOffice(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as 'Standard' | 'Urgent')}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                <option value="Standard">Standard Processing</option>
                <option value="Urgent">Urgent / Time-Sensitive</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Details, Roll Number & Justification (Encrypted before storage)
            </label>
            <textarea
              rows={4}
              required
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Include relevant dates, course codes, or purpose..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {submitting ? 'Encrypting & Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {['All', ...STATUSES].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filteredRequests.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900 mb-1">No service requests found</p>
              <p className="text-xs text-slate-500 mb-4">
                Create a new service request above or convert an AI Service Agent checklist into a tracked ticket.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-3 px-4">Ticket</th>
                    <th className="py-3 px-4">Request</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredRequests.map((reqItem) => {
                    const isActive = activeRequest?.id === reqItem.id;
                    return (
                      <tr
                        key={reqItem.id}
                        onClick={() => {
                          setSelected(reqItem);
                          setNextStatus(reqItem.status);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {reqItem.ticketNumber}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 truncate max-w-[260px]">
                            {reqItem.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[260px]">
                            {reqItem.category} · {reqItem.ownerName}
                          </div>
                        </td>
                        <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${statusColor(reqItem.status)}`}>
                          {reqItem.status}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                          {new Date(reqItem.updatedAt).toLocaleDateString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          {activeRequest ? (
            <div className="space-y-5">
              <div className="pb-4 border-b border-slate-200">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1.5">
                  <span className="font-mono font-semibold text-slate-800">{activeRequest.ticketNumber}</span>
                  <span className={`font-semibold ${statusColor(activeRequest.status)}`}>{activeRequest.status}</span>
                </div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {activeRequest.title}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {activeRequest.office} · {activeRequest.priority} Priority · AES-256-GCM Encrypted
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-1.5">Decrypted Submission Details</h3>
                <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3.5 whitespace-pre-line leading-relaxed">
                  {activeRequest.details}
                </p>
              </div>

              {activeRequest.checklistItems && activeRequest.checklistItems.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-2">Attached Checklist</h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {activeRequest.checklistItems.map((item, idx) => {
                      const done = Boolean(activeRequest.checklistProgress?.[idx]);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleToggleChecklist(activeRequest, idx)}
                          className="w-full text-left p-3 flex items-start gap-2.5 hover:bg-slate-50 text-xs"
                        >
                          {done ? (
                            <CheckSquare className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <span className={done ? 'line-through text-slate-400' : 'text-slate-800'}>
                            {item.stepNumber}. {item.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeRequest.officialRemarks && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
                  <p className="text-xs font-semibold text-slate-700 mb-1">Official Office Remarks</p>
                  <p className="text-sm text-slate-800">{activeRequest.officialRemarks}</p>
                </div>
              )}

              {isPrivileged && (activeRequest.status !== 'Closed' || user.role === 'admin') && (
                <form onSubmit={handleStaffUpdate} className="pt-4 border-t border-slate-200 space-y-3">
                  <h3 className="text-xs font-semibold text-slate-900">Administrative Action</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-600 mb-1">Update Status</label>
                      <select
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as RequestStatus)}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                      >
                        {STATUSES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
                      >
                        Apply Update
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={remarksInput}
                    onChange={(e) => setRemarksInput(e.target.value)}
                    placeholder="Add official office remarks or instructions for the student..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </form>
              )}
            </div>
          ) : (
            <p className="text-sm text-slate-500 text-center py-8">
              Select a service request from the table to inspect details and progress.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
