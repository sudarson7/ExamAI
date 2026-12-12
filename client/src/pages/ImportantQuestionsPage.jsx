import { useEffect, useState } from 'react';
import { HelpCircle, Sparkles, Loader2, Copy, Check, Info, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import DocumentSelector from '../components/common/DocumentSelector';
import MarkdownRenderer from '../components/common/MarkdownRenderer';

export default function ImportantQuestionsPage({ documents = [] }) {
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [questionSets, setQuestionSets] = useState([]);
  const [activeSet, setActiveSet] = useState(null);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { language } = useVoice();

  useEffect(() => {
    api
      .get('/questions')
      .then((data) => {
        setQuestionSets(data.questionSets || []);
        if (data.questionSets?.length > 0) setActiveSet(data.questionSets[0]);
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const handleGenerate = async () => {
    if (selectedDocIds.length === 0) {
      toast.warning('Please select a processed document first.');
      return;
    }
    setGenerating(true);
    try {
      const data = await api.post('/questions/generate', {
        documentId: selectedDocIds[0],
        language,
      });
      setActiveSet(data.questionSet);
      setQuestionSets((prev) => [data.questionSet, ...prev]);
      toast.success('Important study questions generated');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/questions/${id}`);
      const next = questionSets.filter((q) => q.id !== id);
      setQuestionSets(next);
      if (activeSet?.id === id) setActiveSet(next[0] || null);
      toast.success('Deleted question set');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCopy = async () => {
    if (!activeSet?.content) return;
    await navigator.clipboard.writeText(activeSet.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <div className="relative rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
          <div
            className="w-full h-full bg-cover bg-center opacity-15"
            style={{ backgroundImage: "url('/assets/shinigami-spirit.jpg')" }}
          />
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/shinigami-spirit.jpg"
              alt="ExamNote Shadow Archivist"
              className="w-12 h-12 rounded-xl object-cover border border-[var(--accent)]/40 shrink-0 shadow-md"
            />
            <div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--accent-text)]">
                ExamNote • Oracle
              </span>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                Important Questions &amp; Revision Priorities
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                Extract short questions, long-answer questions, topic-wise breakdowns, and key study priorities from your notes.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={generating || selectedDocIds.length === 0}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-medium transition cursor-pointer shrink-0"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? 'Analyzing...' : 'Generate Questions'}</span>
          </button>
        </div>

        <div className="relative z-20 max-w-md">
          <DocumentSelector
            documents={documents}
            selectedIds={selectedDocIds}
            onChange={setSelectedDocIds}
            placeholder="Select study document..."
          />
        </div>

        <div className="relative z-10 flex items-start gap-2 rounded-xl bg-[var(--bg-subtle)]/95 px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
          <Info className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
          <span>
            Questions are identified based on concept density and emphasis inside your uploaded material to guide revision — they are not predictions of actual exam papers.
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit max-h-[600px] overflow-y-auto">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] px-1">
            Saved Question Banks ({questionSets.length})
          </h3>
          {questionSets.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Generated question sets appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {questionSets.map((item) => (
                <div
                  key={item.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeSet?.id === item.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSet(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{item.document_name || 'Study Notes'}</p>
                    <p className="text-[11px] opacity-75">
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete question set"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 min-h-[380px]">
          {activeSet ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {activeSet.document_name || 'Important Study Questions'}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Generated {new Date(activeSet.created_at).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <MarkdownRenderer content={activeSet.content} />
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <HelpCircle className="w-9 h-9 text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Select a document to extract high-priority study questions
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
