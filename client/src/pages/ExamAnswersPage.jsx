import { useEffect, useState } from 'react';
import {
  Award,
  Copy,
  Check,
  Download,
  Loader2,
  Sparkles,
  Trash2,
  FileSearch,
  AlertTriangle,
  BookOpenCheck,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import DocumentSelector from '../components/common/DocumentSelector';
import MarkdownRenderer from '../components/common/MarkdownRenderer';
import { ListenButton } from '../components/voice/ListenControls';

const MARK_OPTIONS = [
  { marks: 2, title: '2-Mark Answer', desc: 'Crisp definition + 2–3 key points (~45–75 words)' },
  { marks: 5, title: '5-Mark Answer', desc: 'Structured headings, key points & example (~160–240 words)' },
  { marks: 13, title: '13-Mark Answer', desc: 'University Part-B structure with architecture & flow (~350–450 words)' },
  { marks: 16, title: '16-Mark Answer', desc: 'Full university essay with headings, tables & conclusion' },
];

export default function ExamAnswersPage({
  documents = [],
  preselectedDocId,
  preselectedMarks,
  preselectedQuestion,
}) {
  const [selectedDocIds, setSelectedDocIds] = useState(
    preselectedDocId ? [preselectedDocId] : []
  );
  const [marks, setMarks] = useState(preselectedMarks || 5);
  const [question, setQuestion] = useState(preselectedQuestion || '');
  const [generating, setGenerating] = useState(false);
  const [answers, setAnswers] = useState([]);
  const [activeAnswer, setActiveAnswer] = useState(null);
  const [copied, setCopied] = useState(false);

  const [verifyModal, setVerifyModal] = useState(null);
  const [verifyLoading, setVerifyLoading] = useState(false);

  const { toast } = useToast();
  const { language } = useVoice();

  useEffect(() => {
    if (preselectedDocId) setSelectedDocIds([preselectedDocId]);
  }, [preselectedDocId]);

  useEffect(() => {
    if (preselectedMarks) setMarks(preselectedMarks);
  }, [preselectedMarks]);

  useEffect(() => {
    if (preselectedQuestion) setQuestion(preselectedQuestion);
  }, [preselectedQuestion]);

  useEffect(() => {
    api
      .get('/exam-answers')
      .then((data) => {
        setAnswers(data.answers || []);
        if (data.answers?.length > 0) setActiveAnswer(data.answers[0]);
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (selectedDocIds.length === 0) {
      toast.warning('Select a processed study document first.');
      return;
    }
    if (!question.trim()) {
      toast.warning('Enter the exam question or topic.');
      return;
    }
    setGenerating(true);
    try {
      const data = await api.post('/exam-answers/generate', {
        documentId: selectedDocIds[0],
        question: question.trim(),
        marks,
        language,
      });
      setActiveAnswer(data.answer);
      setAnswers((prev) => [data.answer, ...prev]);
      toast.success(`${marks}-mark source-grounded answer generated`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/exam-answers/${id}`);
      const next = answers.filter((a) => a.id !== id);
      setAnswers(next);
      if (activeAnswer?.id === id) setActiveAnswer(next[0] || null);
      toast.success('Deleted saved answer');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleVerifySource = async (citation) => {
    if (!activeAnswer?.document_id) return;
    setVerifyLoading(true);
    setVerifyModal({
      documentName: citation.documentName || activeAnswer.document_name,
      location: citation.location,
      excerpt: citation.excerpt,
      sectionText: '',
    });

    try {
      const data = await api.get(`/documents/${activeAnswer.document_id}`);
      const fullText = data.document?.extracted_text || '';
      let sectionText = fullText;

      // Try to extract the matching Page N or Slide N section if present
      const locMatch = String(citation.location || '').match(/(Page|Slide)\s+(\d+)/i);
      if (locMatch) {
        const markerRegex = new RegExp(
          `---\\s*${locMatch[1]}\\s+${locMatch[2]}\\s*---([\\s\\S]*?)(?=---\\s*(?:Page|Slide)\\s+\\d+\\s*---|$)`,
          'i'
        );
        const found = fullText.match(markerRegex);
        if (found) {
          sectionText = `--- ${locMatch[1]} ${locMatch[2]} ---\n${found[1].trim()}`;
        }
      }

      setVerifyModal((prev) => ({
        ...prev,
        sectionText: sectionText || 'Full text not available.',
      }));
    } catch (err) {
      toast.error(err.message);
      setVerifyModal(null);
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!activeAnswer?.content) return;
    await navigator.clipboard.writeText(activeAnswer.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!activeAnswer?.content) return;
    const blob = new Blob([activeAnswer.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `examai-${activeAnswer.marks}mark-answer.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-5"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            Source-Based Exam Answer Generator
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Generate structured 2, 5, or 16-mark answers with verified PDF page / PPT slide citations and explicit gap detection.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MARK_OPTIONS.map((opt) => (
            <button
              key={opt.marks}
              type="button"
              onClick={() => setMarks(opt.marks)}
              className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                marks === opt.marks
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[var(--text-primary)]">
                  {opt.title}
                </span>
                <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-primary)]">
                  {opt.marks}M
                </span>
              </div>
              <p className="text-xs text-[var(--text-secondary)] mt-1">{opt.desc}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Study Material
            </label>
            <DocumentSelector
              documents={documents}
              selectedIds={selectedDocIds}
              onChange={setSelectedDocIds}
              placeholder="Select document..."
            />
          </div>

          <div className="md:col-span-8">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Exam Question or Topic
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="e.g. Explain MongoDB User Accounts and Access Control..."
                className="flex-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-medium transition cursor-pointer shrink-0"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{generating ? 'Writing...' : 'Generate'}</span>
              </button>
            </div>
          </div>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit max-h-[640px] overflow-y-auto">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] px-1">
            Generated Answers ({answers.length})
          </h3>
          {answers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Your exam answers will be saved here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {answers.map((ans) => (
                <div
                  key={ans.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeAnswer?.id === ans.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveAnswer(ans)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{ans.question}</p>
                    <p className="text-[11px] opacity-75">
                      {ans.marks} Marks • {ans.document_name || 'Notes'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ans.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete answer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 min-h-[380px]">
          {activeAnswer ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="inline-block text-xs font-mono font-semibold px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent-text)] mb-1">
                    {activeAnswer.marks}-Mark Format
                  </span>
                  <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {activeAnswer.question}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ListenButton
                    text={activeAnswer.content}
                    id={`answer-${activeAnswer.id}`}
                    className="border border-[var(--border-primary)] px-3 py-1.5 rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>

              {activeAnswer.missing_info && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                  <div>
                    <p className="font-semibold">Not found in uploaded material:</p>
                    <p className="mt-0.5 opacity-90">{activeAnswer.missing_info}</p>
                  </div>
                </div>
              )}

              <MarkdownRenderer content={activeAnswer.content} />

              {/* Supporting Sources & Page/Slide Verification */}
              {activeAnswer.citations?.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                    <BookOpenCheck className="w-4 h-4 text-[var(--accent)]" />
                    <span>Supporting Sources &amp; Verification</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeAnswer.citations.map((cit, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-[var(--accent-text)] bg-[var(--accent-soft)] px-2 py-0.5 rounded-md">
                            {cit.location}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleVerifySource(cit)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                          >
                            <FileSearch className="w-3.5 h-3.5" />
                            <span>Verify Source</span>
                          </button>
                        </div>
                        {cit.excerpt && (
                          <p className="text-xs text-[var(--text-secondary)] line-clamp-2 italic">
                            “{cit.excerpt}”
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <Award className="w-9 h-9 text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Choose a mark weightage and ask a question
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                Answers cite exact PDF pages or PPT slides so you can verify every claim against your notes.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Original Source Verification Modal */}
      {verifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-2xl max-h-[82vh] flex flex-col rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-primary)]">
              <div className="min-w-0">
                <span className="text-xs font-mono font-semibold text-[var(--accent)]">
                  {verifyModal.location}
                </span>
                <h3 className="font-semibold text-base text-[var(--text-primary)] truncate">
                  Source Verification — {verifyModal.documentName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModal(null)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {verifyModal.excerpt && (
                <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3.5 text-xs sm:text-sm text-[var(--text-primary)]">
                  <span className="font-semibold block text-xs text-[var(--accent-text)] mb-1">
                    Cited Excerpt:
                  </span>
                  “{verifyModal.excerpt}”
                </div>
              )}

              {verifyLoading ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading original source section...</span>
                </div>
              ) : (
                <MarkdownRenderer content={verifyModal.sectionText} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
