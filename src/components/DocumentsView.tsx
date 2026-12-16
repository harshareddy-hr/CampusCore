import React, { useEffect, useState } from 'react';
import { Search, Plus, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { publishDocument, resolveFlaggedEnquiry } from '../lib/apiClient.ts';
import type {
  DocumentCategory,
  InstitutionalDocument,
  StudentEnquiry,
  UserProfile,
} from '../types.ts';

interface DocumentsViewProps {
  user: UserProfile;
  documents: InstitutionalDocument[];
  enquiries: StudentEnquiry[];
  focusedDocCode: string | null;
  onClearFocusedDoc: () => void;
  onDocumentPublished: (doc: InstitutionalDocument) => void;
  onEnquiryResolved: (enquiry: StudentEnquiry) => void;
}

const CATEGORIES: Array<'All' | DocumentCategory> = [
  'All',
  'Examinations',
  'Certificates',
  'Scholarships',
  'Attendance',
  'Grievances',
  'Campus',
];

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  user,
  documents,
  enquiries,
  focusedDocCode,
  onClearFocusedDoc,
  onDocumentPublished,
  onEnquiryResolved,
}) => {
  const isPrivileged = user.role === 'staff' || user.role === 'admin';
  const [subTab, setSubTab] = useState<'docs' | 'flagged'>('docs');
  const [categoryFilter, setCategoryFilter] = useState<'All' | DocumentCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDoc, setSelectedDoc] = useState<InstitutionalDocument | null>(documents[0] || null);
  const [showPublish, setShowPublish] = useState(false);

  // New document form
  const [docCode, setDocCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Examinations');
  const [office, setOffice] = useState('');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Flagged resolution state
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (focusedDocCode) {
      const match = documents.find(
        (d) => d.docCode.toLowerCase() === focusedDocCode.toLowerCase()
      );
      if (match) {
        setSubTab('docs');
        setSelectedDoc(match);
      }
      onClearFocusedDoc();
    }
  }, [focusedDocCode, documents, onClearFocusedDoc]);

  const filteredDocs = documents.filter((d) => {
    const matchesCat = categoryFilter === 'All' || d.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.docCode.toLowerCase().includes(q) ||
      d.summary.toLowerCase().includes(q) ||
      d.content.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const activeDoc =
    selectedDoc && filteredDocs.some((d) => d.id === selectedDoc.id)
      ? selectedDoc
      : filteredDocs[0] || null;

  const flaggedEnquiries = enquiries.filter((e) => e.isUnanswered || e.status === 'Flagged');

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await publishDocument(user, {
        docCode,
        title,
        category,
        office,
        version: 'v1.0',
        effectiveDate: new Date().toISOString().slice(0, 10),
        summary,
        content,
      });
      onDocumentPublished(created);
      setSelectedDoc(created);
      setShowPublish(false);
      setDocCode('');
      setTitle('');
      setOffice('');
      setSummary('');
      setContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish policy document.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveFlagged = async (enquiry: StudentEnquiry) => {
    const note = (resolutionDrafts[enquiry.id] || '').trim();
    if (note.length < 5) {
      setError('Please enter a clear official resolution note (at least 5 characters).');
      return;
    }
    setError('');
    try {
      await resolveFlaggedEnquiry(user, enquiry.id, note);
      onEnquiryResolved({
        ...enquiry,
        status: 'Resolved',
        isUnanswered: false,
        reviewedByUid: user.uid,
        resolutionNote: note,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve flagged enquiry.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            Institutional Documents & Escalation Queue
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Authoritative college regulations referenced by the Student Service Agent.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {isPrivileged && (
            <>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setSubTab('docs')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    subTab === 'docs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Policy Library ({documents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('flagged')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    subTab === 'flagged' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Flagged Queue ({flaggedEnquiries.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowPublish((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
              >
                {showPublish ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                {showPublish ? 'Close Editor' : 'Publish Policy'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
          {error}
        </div>
      )}

      {showPublish && isPrivileged && (
        <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 border-b border-slate-200 pb-3">
            Publish Institutional Policy Document
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Document Code</label>
              <input
                type="text"
                required
                value={docCode}
                onChange={(e) => setDocCode(e.target.value)}
                placeholder="DOC-LAB-2026"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              >
                {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Issuing Office</label>
              <input
                type="text"
                required
                value={office}
                onChange={(e) => setOffice(e.target.value)}
                placeholder="Office of Academic Affairs"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Document Title</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Laboratory Safety & Equipment Clearance Policy"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Summary</label>
            <input
              type="text"
              required
              minLength={10}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Short overview of scope and applicability..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Policy Clauses & Procedures</label>
            <textarea
              rows={5}
              required
              minLength={20}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Section 1.1 ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowPublish(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-60"
            >
              {submitting ? 'Publishing...' : 'Publish to Knowledge Base'}
            </button>
          </div>
        </form>
      )}

      {subTab === 'docs' ? (
        <>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    categoryFilter === cat ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search policies, forms, clauses..."
                className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {filteredDocs.length === 0 ? (
                <p className="p-6 text-sm text-slate-500 text-center">No matching documents.</p>
              ) : (
                filteredDocs.map((docItem) => {
                  const isSelected = activeDoc?.id === docItem.id;
                  return (
                    <button
                      key={docItem.id}
                      type="button"
                      onClick={() => setSelectedDoc(docItem)}
                      className={`w-full text-left p-4 transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                        <span className="font-mono font-semibold text-slate-800">{docItem.docCode}</span>
                        <span aria-hidden="true">·</span>
                        <span>{docItem.category}</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {docItem.title}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{docItem.summary}</p>
                    </button>
                  );
                })
              )}
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              {activeDoc ? (
                <article className="space-y-5">
                  <header className="pb-5 border-b border-slate-200">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                      <span className="font-mono font-semibold text-slate-900">{activeDoc.docCode}</span>
                      <span aria-hidden="true">·</span>
                      <span>{activeDoc.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{activeDoc.version}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Effective {activeDoc.effectiveDate}</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-slate-900">
                      {activeDoc.title}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1.5">
                      Issuing Authority: {activeDoc.office}
                    </p>
                  </header>

                  <p className="text-sm text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-4 leading-relaxed">
                    {activeDoc.summary}
                  </p>

                  <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {activeDoc.content}
                  </div>
                </article>
              ) : (
                <p className="text-sm text-slate-500 text-center py-10">
                  Select an institutional document to read its verified policy clauses.
                </p>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {flaggedEnquiries.length === 0 ? (
            <div className="p-10 text-center">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-900">No flagged unanswered enquiries</p>
              <p className="text-xs text-slate-500 mt-1">
                All student enquiries outside the current policy corpus have been addressed.
              </p>
            </div>
          ) : (
            flaggedEnquiries.map((enq) => (
              <div key={enq.id} className="p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    <span className="font-semibold text-amber-800">Unanswered Policy Gap</span>
                    <span aria-hidden="true">·</span>
                    <span>Asked by {enq.ownerName}</span>
                    <span aria-hidden="true">·</span>
                    <span>Suggested Office: {enq.suggestedOffice || 'Administration'}</span>
                  </div>
                  <span className="font-mono tabular-nums">{new Date(enq.createdAt).toLocaleString()}</span>
                </div>

                <h3 className="text-base font-semibold text-slate-900">{enq.question}</h3>
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                  Missing Policy Note: {enq.missingInfoNote || 'Not covered in existing institutional documents.'}
                </p>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <input
                    type="text"
                    value={resolutionDrafts[enq.id] || ''}
                    onChange={(e) =>
                      setResolutionDrafts((prev) => ({ ...prev, [enq.id]: e.target.value }))
                    }
                    placeholder="Enter official administrative ruling or next steps for this student..."
                    className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                  <button
                    type="button"
                    onClick={() => handleResolveFlagged(enq)}
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0"
                  >
                    Mark Resolved & Notify
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
