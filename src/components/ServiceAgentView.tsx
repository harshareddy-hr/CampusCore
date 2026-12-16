import React, { useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  BookOpen,
  CheckSquare,
  Square,
  AlertTriangle,
  ArrowUpRight,
  Globe,
} from 'lucide-react';
import { queryServiceAgent, updateEnquiryChecklist } from '../lib/apiClient.ts';
import type {
  ChecklistItem,
  DocumentCategory,
  InstitutionalDocument,
  StudentEnquiry,
  UserProfile,
} from '../types.ts';

interface ServiceAgentViewProps {
  user: UserProfile;
  documents: InstitutionalDocument[];
  enquiries: StudentEnquiry[];
  onEnquiryCreated: (enquiry: StudentEnquiry) => void;
  onEnquiryUpdated: (enquiry: StudentEnquiry) => void;
  onOpenDocument: (docCode: string) => void;
  onConvertToRequest: (prefill: {
    title: string;
    category: DocumentCategory;
    office: string;
    details: string;
    checklistItems: ChecklistItem[];
  }) => void;
}

const LANGUAGES = ['English', 'Hindi', 'Spanish', 'French', 'Tamil', 'Mandarin'];

const SAMPLE_PROMPTS = [
  'How do I apply for a Bonafide certificate and what documents are needed?',
  'My attendance is 68% due to hospitalization. How do I apply for medical condonation?',
  'What are the eligibility rules for a 100% Merit-Cum-Means tuition fee waiver?',
  'Can I transfer my hostel mess deposit directly to the campus bookstore?',
];

export const ServiceAgentView: React.FC<ServiceAgentViewProps> = ({
  user,
  documents,
  enquiries,
  onEnquiryCreated,
  onEnquiryUpdated,
  onOpenDocument,
  onConvertToRequest,
}) => {
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState('English');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [activeEnquiry, setActiveEnquiry] = useState<StudentEnquiry | null>(enquiries[0] || null);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const currentEnquiry = activeEnquiry || enquiries[0] || null;

  const handleSubmit = async (e?: React.FormEvent, overridePrompt?: string) => {
    if (e) e.preventDefault();
    const text = (overridePrompt ?? question).trim();
    if (text.length < 3 || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const created = await queryServiceAgent(user, text, language, documents);
      onEnquiryCreated(created);
      setActiveEnquiry(created);
      if (!overridePrompt) setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process your enquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleVoiceInput = () => {
    const SpeechRecognitionCtor =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => any }).webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setError('Voice input is not supported in this browser. Please type your enquiry below.');
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    setError('');
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = language === 'Hindi' ? 'hi-IN' : language === 'Spanish' ? 'es-ES' : language === 'French' ? 'fr-FR' : language === 'Tamil' ? 'ta-IN' : language === 'Mandarin' ? 'zh-CN' : 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    setListening(true);
    recognition.onresult = (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
      setListening(false);
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Could not capture voice audio. Check microphone permissions and try again.');
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  const handleSpeakAnswer = (text: string) => {
    if (!('speechSynthesis' in window)) {
      setError('Audio playback is unavailable in this browser.');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleToggleChecklistStep = async (enquiry: StudentEnquiry, index: number) => {
    const updatedChecklist = enquiry.checklist.map((step, idx) =>
      idx === index ? { ...step, completed: !step.completed } : step
    );
    const updated: StudentEnquiry = {
      ...enquiry,
      checklist: updatedChecklist,
      updatedAt: new Date().toISOString(),
    };
    setActiveEnquiry(updated);
    onEnquiryUpdated(updated);
    try {
      await updateEnquiryChecklist(user, enquiry.id, updatedChecklist);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save checklist progress.');
    }
  };

  const inferCategory = (enq: StudentEnquiry): DocumentCategory => {
    const text = `${enq.question} ${enq.citations.map((c) => c.docCode).join(' ')}`.toLowerCase();
    if (text.includes('exam') || text.includes('hall ticket') || text.includes('reval')) return 'Examinations';
    if (text.includes('bonafide') || text.includes('transcript') || text.includes('cert')) return 'Certificates';
    if (text.includes('scholar') || text.includes('waiver') || text.includes('fee')) return 'Scholarships';
    if (text.includes('attend') || text.includes('medical') || text.includes('condon')) return 'Attendance';
    if (text.includes('griev') || text.includes('appeal')) return 'Grievances';
    return 'Campus';
  };

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              Student Service & Administration Desk
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Ask about examinations, certificates, scholarships, attendance, or campus procedures. Answers are strictly grounded in {documents.length} verified institutional documents.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Globe className="w-4 h-4 text-slate-500" />
            <label htmlFor="agent-lang" className="sr-only">Response Language</label>
            <select
              id="agent-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="px-3 py-2 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <textarea
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask in natural language (e.g., How do I apply for official sealed transcripts and what is the fee?)"
              className="w-full px-4 py-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700 resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleVoiceInput}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                  listening
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {listening ? 'Stop Listening' : 'Voice Enquiry'}
              </button>
              <span className="text-xs text-slate-500 hidden sm:inline">
                Zero rule invention · Missing policies automatically flag to Staff
              </span>
            </div>

            <button
              type="submit"
              disabled={submitting || question.trim().length < 3}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Searching Documents...' : 'Ask Service Agent'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="mt-5 pt-4 border-t border-slate-200">
          <p className="text-xs font-medium text-slate-500 mb-2.5">Common enquiries</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {SAMPLE_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleSubmit(undefined, prompt)}
                disabled={submitting}
                className="text-left px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors truncate"
                title={prompt}
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {currentEnquiry ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span
                      className={`font-semibold ${
                        currentEnquiry.isUnanswered
                          ? 'text-amber-700'
                          : currentEnquiry.status === 'Resolved'
                          ? 'text-emerald-700'
                          : 'text-blue-700'
                      }`}
                    >
                      {currentEnquiry.isUnanswered ? 'Flagged for Staff Review' : currentEnquiry.status}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{currentEnquiry.language}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(currentEnquiry.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    {currentEnquiry.question}
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleSpeakAnswer(currentEnquiry.answer)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {speaking ? 'Stop Audio' : 'Listen'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onConvertToRequest({
                        title: currentEnquiry.question.slice(0, 120),
                        category: inferCategory(currentEnquiry),
                        office: currentEnquiry.suggestedOffice || 'Office of the Registrar',
                        details: `Enquiry Reference (${currentEnquiry.id}):\n${currentEnquiry.question}\n\nAgent Summary:\n${currentEnquiry.answer}`,
                        checklistItems: currentEnquiry.checklist,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    Create Service Request
                  </button>
                </div>
              </div>

              {currentEnquiry.isUnanswered && (
                <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-3">
                  <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                  <div className="text-sm text-amber-900 space-y-1">
                    <p className="font-semibold">
                      Missing Institutional Policy Acknowledged & Flagged
                    </p>
                    <p className="text-amber-800 leading-relaxed">
                      {currentEnquiry.missingInfoNote ||
                        'Current institutional documents do not contain an explicit rule for this enquiry. It has been queued for Administrative Staff resolution.'}
                    </p>
                  </div>
                </div>
              )}

              {currentEnquiry.resolutionNote && (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-900 space-y-1">
                  <p className="font-semibold">Official Staff Resolution Note</p>
                  <p className="leading-relaxed">{currentEnquiry.resolutionNote}</p>
                </div>
              )}

              <div className="prose prose-slate max-w-none">
                <p className="text-sm sm:text-base text-slate-800 leading-relaxed whitespace-pre-line">
                  {currentEnquiry.answer}
                </p>
              </div>

              {currentEnquiry.citations.length > 0 && (
                <div className="pt-5 border-t border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-blue-700" />
                    Source References ({currentEnquiry.citations.length})
                  </h3>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {currentEnquiry.citations.map((cit, idx) => (
                      <div key={`${cit.docCode}-${idx}`} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-slate-900">{cit.docCode}</span>
                            <span aria-hidden="true">·</span>
                            <span>{cit.section}</span>
                            <span aria-hidden="true">·</span>
                            <span>{cit.office}</span>
                          </div>
                          <p className="text-sm font-medium text-slate-900">{cit.title}</p>
                          <p className="text-xs text-slate-600 italic leading-relaxed">"{cit.quote}"</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDocument(cit.docCode)}
                          className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          Open Document
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentEnquiry.checklist.length > 0 && (
                <div className="pt-5 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-4 mb-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Procedural Checklist
                    </h3>
                    <span className="text-xs font-mono text-slate-600 tabular-nums">
                      {currentEnquiry.checklist.filter((c) => c.completed).length} / {currentEnquiry.checklist.length} completed
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {currentEnquiry.checklist.map((step, idx) => (
                      <button
                        key={`${step.stepNumber}-${idx}`}
                        type="button"
                        onClick={() => handleToggleChecklistStep(currentEnquiry, idx)}
                        className="w-full text-left p-4 flex items-start gap-3 hover:bg-slate-50 transition-colors"
                      >
                        {step.completed ? (
                          <CheckSquare className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-sm font-medium ${
                              step.completed ? 'line-through text-slate-400' : 'text-slate-900'
                            }`}
                          >
                            {step.stepNumber}. {step.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
                            <span>Required: {step.requiredDocument}</span>
                            <span aria-hidden="true">·</span>
                            <span>Office: {step.office}</span>
                            <span aria-hidden="true">·</span>
                            <span>Timeline: {step.timeline}</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
              <h2 className="font-display text-lg font-semibold text-slate-900 mb-2">
                Ready for Student & Campus Enquiries
              </h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Submit a question above or select a common enquiry to receive a source-cited policy answer and procedural checklist.
              </p>
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Enquiry History</h2>
            <span className="text-xs font-mono text-slate-500 tabular-nums">{enquiries.length}</span>
          </div>

          {enquiries.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Your enquiries will appear here once submitted.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[540px] overflow-y-auto">
              {enquiries.map((item) => {
                const isSelected = currentEnquiry?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveEnquiry(item)}
                    className={`w-full text-left py-3 px-2 rounded-lg transition-colors ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
                      <span
                        className={`font-medium ${
                          item.isUnanswered
                            ? 'text-amber-700'
                            : item.status === 'Resolved'
                            ? 'text-emerald-700'
                            : 'text-blue-700'
                        }`}
                      >
                        {item.isUnanswered ? 'Flagged' : item.status}
                      </span>
                      <span className="font-mono tabular-nums">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 line-clamp-2">
                      {item.question}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
