import { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Copy,
  Check,
  Download,
  Loader2,
  Sparkles,
  Trash2,
  Layers,
  ChevronLeft,
  ChevronRight,
  RotateCw,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import DocumentSelector from '../components/common/DocumentSelector';
import MarkdownRenderer from '../components/common/MarkdownRenderer';
import { ListenButton } from '../components/voice/ListenControls';

function extractFlashcards(markdown = '') {
  const cards = [];
  const lines = String(markdown).split(/\r?\n/);
  let currentHeading = '';
  let headingBuffer = [];

  const flushHeading = () => {
    const body = headingBuffer.join(' ').replace(/\s+/g, ' ').trim();
    if (currentHeading && body && body.length > 10) {
      cards.push({ front: currentHeading, back: body });
    }
    headingBuffer = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    // Pattern 1: **Term**: explanation or - **Term**: explanation
    const boldMatch = line.match(/^[-*•]?\s*\*\*([^*]{2,80})\*\*\s*[:-–—]\s*(.+)$/);
    if (boldMatch) {
      cards.push({ front: boldMatch[1].trim(), back: boldMatch[2].trim() });
      continue;
    }

    // Pattern 2: Heading sections
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      flushHeading();
      currentHeading = headingMatch[1].replace(/\*\*/g, '').trim();
      continue;
    }

    if (currentHeading) {
      headingBuffer.push(line.replace(/^[-*•]\s*/, '').replace(/\*\*/g, ''));
    }
  }
  flushHeading();

  if (cards.length > 0) return cards;

  // Fallback: non-empty bullet items or paragraphs split cleanly
  const bullets = lines
    .map((l) => l.trim().replace(/^[-*•\d.)]+\s*/, '').replace(/\*\*/g, ''))
    .filter((l) => l.length > 20);
  return bullets.slice(0, 12).map((text, idx) => ({
    front: `Key Point ${idx + 1}`,
    back: text,
  }));
}

const SUMMARY_MODES = [
  { id: 'revision', label: 'Quick Revision', desc: 'High-yield memory hooks & key points' },
  { id: 'detailed', label: 'Detailed Learning', desc: 'Comprehensive section-by-section guide' },
  { id: 'last_minute', label: 'Last-Minute Prep', desc: 'Ultra-condensed 30-min cram sheet' },
  { id: 'important_topics', label: 'Important Topics', desc: 'Core themes ranked by coverage' },
  { id: 'short', label: 'Short Summary', desc: 'Concise high-level overview' },
  { id: 'definitions', label: 'Key Definitions', desc: 'Glossary of technical terms' },
  { id: 'concepts', label: 'Key Concepts', desc: 'Core principles & relationships' },
  { id: 'bullets', label: 'Bullet Notes', desc: 'Structured scannable study bullets' },
  { id: 'simplify', label: 'Simplify Text', desc: 'Plain-English explanation' },
];

export default function SummariesPage({
  documents = [],
  preselectedDocId,
  initialMode = 'short',
  defaultFlashcards = false,
  headingLabel = 'AI Summarization & Study Notes',
  subheadingLabel = 'Transform dense slides, PDFs, or handwritten notes into crisp, exam-ready study material.',
}) {
  const [selectedDocIds, setSelectedDocIds] = useState(
    preselectedDocId ? [preselectedDocId] : []
  );
  const [mode, setMode] = useState(initialMode);
  const [viewMode, setViewMode] = useState(defaultFlashcards ? 'flashcards' : 'notes');
  const [cardIndex, setCardIndex] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [customFocus, setCustomFocus] = useState('');
  const [generating, setGenerating] = useState(false);
  const [summaries, setSummaries] = useState([]);
  const [activeSummary, setActiveSummary] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { language } = useVoice();

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setViewMode(defaultFlashcards ? 'flashcards' : 'notes');
    setCardIndex(0);
    setCardFlipped(false);
  }, [defaultFlashcards]);

  useEffect(() => {
    setCardIndex(0);
    setCardFlipped(false);
  }, [activeSummary?.id]);

  const flashcards = useMemo(
    () => extractFlashcards(activeSummary?.content || ''),
    [activeSummary?.content]
  );

  useEffect(() => {
    if (preselectedDocId) setSelectedDocIds([preselectedDocId]);
  }, [preselectedDocId]);

  const fetchSummaries = async () => {
    setLoadingList(true);
    try {
      const data = await api.get('/summaries');
      setSummaries(data.summaries || []);
      if (!activeSummary && data.summaries?.length > 0) {
        setActiveSummary(data.summaries[0]);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchSummaries();
  }, []);

  const handleGenerate = async () => {
    if (selectedDocIds.length === 0) {
      toast.warning('Please select a processed document first.');
      return;
    }
    setGenerating(true);
    try {
      const data = await api.post('/summaries/generate', {
        documentId: selectedDocIds[0],
        summaryType: mode,
        customFocus: customFocus.trim(),
        language,
      });
      setActiveSummary(data.summary);
      setSummaries((prev) => [data.summary, ...prev]);
      toast.success('Summary generated and saved');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/summaries/${id}`);
      const next = summaries.filter((s) => s.id !== id);
      setSummaries(next);
      if (activeSummary?.id === id) {
        setActiveSummary(next[0] || null);
      }
      toast.success('Summary deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCopy = async () => {
    if (!activeSummary?.content) return;
    await navigator.clipboard.writeText(activeSummary.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!activeSummary?.content) return;
    const blob = new Blob([activeSummary.content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `examai-${activeSummary.summary_type}-summary.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-5">
        <div className="flex items-center gap-3">
          <img
            src="/assets/examnote-book.jpg"
            alt="ExamNote Archive"
            className="w-10 h-10 rounded-xl object-cover border border-[var(--accent)]/40 shrink-0"
          />
          <div>
            <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--accent-text)]">
              ExamNote • Archive
            </span>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {headingLabel}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              {subheadingLabel}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Source Document
            </label>
            <DocumentSelector
              documents={documents}
              selectedIds={selectedDocIds}
              onChange={setSelectedDocIds}
              placeholder="Choose a processed document..."
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Optional Topic / Paragraph Focus
            </label>
            <input
              type="text"
              value={customFocus}
              onChange={(e) => setCustomFocus(e.target.value)}
              placeholder="e.g. Normalization, TCP congestion control, Unit 3..."
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
            Output Format
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {SUMMARY_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                title={m.desc}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                  mode === m.id
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                    : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="block truncate">{m.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={generating || selectedDocIds.length === 0}
            onClick={handleGenerate}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-medium transition cursor-pointer"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? 'Generating...' : 'Generate Notes'}</span>
          </button>
        </div>
      </div>

      {/* Results & Saved Summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Saved List */}
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit max-h-[600px] overflow-y-auto">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] px-1">
            Saved Summaries ({summaries.length})
          </h3>
          {loadingList ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
            </div>
          ) : summaries.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Generated summaries will appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {summaries.map((item) => (
                <div
                  key={item.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeSummary?.id === item.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveSummary(item)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{item.document_name || 'Document'}</p>
                    <p className="text-[11px] opacity-75 capitalize">
                      {item.summary_type.replace(/_/g, ' ')} •{' '}
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete summary"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Viewer */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 min-h-[380px]">
          {activeSummary ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="text-xs font-medium uppercase tracking-wider text-[var(--accent)]">
                    {activeSummary.summary_type.replace(/_/g, ' ')}
                  </span>
                  <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {activeSummary.document_name || 'Study Summary'}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-0.5 bg-[var(--bg-canvas)] text-xs">
                    <button
                      type="button"
                      onClick={() => setViewMode('notes')}
                      className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                        viewMode === 'notes'
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Notes
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('flashcards');
                        setCardFlipped(false);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                        viewMode === 'flashcards'
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Layers className="w-3 h-3" />
                      <span>Flashcards ({flashcards.length})</span>
                    </button>
                  </div>
                  <ListenButton
                    text={activeSummary.content}
                    id={`summary-${activeSummary.id}`}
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

              {viewMode === 'flashcards' ? (
                flashcards.length === 0 ? (
                  <div className="py-12 text-center text-sm text-[var(--text-muted)] space-y-2">
                    <p>No structured headings or term-definition pairs found in this summary.</p>
                    <button
                      type="button"
                      onClick={() => setViewMode('notes')}
                      className="text-xs text-[var(--accent-text)] hover:underline cursor-pointer"
                    >
                      Switch back to Notes view
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 py-2">
                    <button
                      type="button"
                      onClick={() => setCardFlipped((f) => !f)}
                      className="w-full min-h-[210px] rounded-2xl border border-[var(--accent)]/35 bg-[var(--bg-canvas)] p-6 text-left flex flex-col justify-between hover:border-[var(--accent)] transition cursor-pointer shadow-inner"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                        <span>{cardFlipped ? 'Revision Answer / Explanation' : 'Prompt / Concept'}</span>
                        <span>
                          Card {Math.min(cardIndex + 1, flashcards.length)} of {flashcards.length}
                        </span>
                      </div>
                      <p className="text-base sm:text-lg font-medium text-[var(--text-primary)] leading-relaxed my-4">
                        {cardFlipped
                          ? flashcards[Math.min(cardIndex, flashcards.length - 1)].back
                          : flashcards[Math.min(cardIndex, flashcards.length - 1)].front}
                      </p>
                      <div className="flex items-center gap-1.5 text-xs text-[var(--accent-text)] font-medium">
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Click card to flip</span>
                      </div>
                    </button>

                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex((i) => (i - 1 + flashcards.length) % flashcards.length);
                          setCardFlipped(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-primary)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Previous</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex((i) => (i + 1) % flashcards.length);
                          setCardFlipped(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-primary)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
                      >
                        <span>Next Card</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <MarkdownRenderer content={activeSummary.content} />
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <FileSpreadsheet className="w-9 h-9 text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Select a document &amp; format to generate notes
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                All generated summaries are grounded in your uploaded study materials and saved automatically.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
