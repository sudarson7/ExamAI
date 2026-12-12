import { useEffect, useRef, useState } from 'react';
import {
  FileCheck2,
  UploadCloud,
  Sparkles,
  Loader2,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Lightbulb,
  Tag,
  BookOpenCheck,
  Info,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import DocumentSelector from '../components/common/DocumentSelector';
import MarkdownRenderer from '../components/common/MarkdownRenderer';

export default function EvaluatorPage({ documents = [] }) {
  const [evaluations, setEvaluations] = useState([]);
  const [activeEval, setActiveEval] = useState(null);
  const [loading, setLoading] = useState(true);

  const [mode, setMode] = useState('typed'); // 'typed' | 'image'
  const [question, setQuestion] = useState('');
  const [maxMarks, setMaxMarks] = useState(5);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [answerText, setAnswerText] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [evaluating, setEvaluating] = useState(false);

  const fileRef = useRef(null);
  const { toast } = useToast();

  useEffect(() => {
    setLoading(true);
    api
      .get('/evaluator')
      .then((data) => {
        const list = data.evaluations || [];
        setEvaluations(list);
        if (list.length > 0) setActiveEval(list[0]);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleImagePick = (file) => {
    if (!file) return;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!question.trim()) {
      toast.warning('Enter the exam question first.');
      return;
    }
    if (mode === 'typed' && answerText.trim().length < 10) {
      toast.warning('Write at least a sentence or two for evaluation.');
      return;
    }
    if (mode === 'image' && !imageFile) {
      toast.warning('Upload a JPG or PNG image of your handwritten answer.');
      return;
    }

    setEvaluating(true);
    try {
      const formData = new FormData();
      formData.append('question', question.trim());
      formData.append('maxMarks', String(maxMarks));
      if (selectedDocIds[0]) formData.append('documentId', selectedDocIds[0]);

      if (mode === 'image') {
        formData.append('file', imageFile);
      } else {
        formData.append('answerText', answerText.trim());
      }

      const data = await api.postForm('/evaluator/evaluate', formData);
      setActiveEval(data.evaluation);
      setEvaluations((prev) => [data.evaluation, ...prev]);
      toast.success(
        `Evaluated: ${data.evaluation.estimated_marks}/${data.evaluation.max_marks} marks`
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setEvaluating(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/evaluator/${id}`);
      const next = evaluations.filter((ev) => ev.id !== id);
      setEvaluations(next);
      if (activeEval?.id === id) setActiveEval(next[0] || null);
      toast.success('Evaluation deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              AI Answer Evaluator
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Submit a typed or handwritten answer to grade against your notes and a marking rubric.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-1 bg-[var(--bg-canvas)] text-xs self-start">
            <button
              type="button"
              onClick={() => setMode('typed')}
              className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                mode === 'typed'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Typed Answer
            </button>
            <button
              type="button"
              onClick={() => setMode('image')}
              className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                mode === 'image'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Handwritten Image
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Exam Question
            </label>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g. Explain how to create and assign roles to users in MongoDB."
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Reference Material (Recommended)
            </label>
            <DocumentSelector
              documents={documents}
              selectedIds={selectedDocIds}
              onChange={setSelectedDocIds}
              allowNone
              noneLabel="General University Rubric"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Max Marks
            </label>
            <select
              value={maxMarks}
              onChange={(e) => setMaxMarks(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            >
              <option value={2}>2 Marks</option>
              <option value={5}>5 Marks</option>
              <option value={10}>10 Marks</option>
              <option value={13}>13 Marks</option>
              <option value={15}>15 Marks</option>
              <option value={16}>16 Marks</option>
            </select>
          </div>
        </div>

        {mode === 'typed' ? (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Your Practice Answer
            </label>
            <textarea
              rows={5}
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
              placeholder="Write your answer here as you would in the exam..."
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Handwritten Answer Sheet Photo (JPG / PNG)
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".jpg,.jpeg,.png"
              onChange={(e) => handleImagePick(e.target.files?.[0])}
              className="hidden"
            />
            <div
              onClick={() => fileRef.current?.click()}
              className="rounded-xl border-2 border-dashed border-[var(--border-primary)] hover:border-[var(--accent)] bg-[var(--bg-canvas)] p-5 flex items-center gap-4 cursor-pointer transition"
            >
              {imagePreview ? (
                <img
                  src={imagePreview}
                  alt="Handwritten answer preview"
                  className="w-16 h-16 rounded-lg object-cover border border-[var(--border-primary)] shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <UploadCloud className="w-5 h-5" />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {imageFile ? imageFile.name : 'Click to upload photo of handwritten answer'}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  ExamAI will extract your handwriting via OCR and grade it against the rubric.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={evaluating}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-medium transition cursor-pointer"
          >
            {evaluating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{evaluating ? 'Evaluating Answer...' : 'Evaluate Answer'}</span>
          </button>
        </div>
      </form>

      {/* History & Evaluation Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit max-h-[640px] overflow-y-auto">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] px-1">
            Evaluated Answers ({evaluations.length})
          </h3>
          {loading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
            </div>
          ) : evaluations.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Evaluated submissions appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {evaluations.map((ev) => (
                <div
                  key={ev.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeEval?.id === ev.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveEval(ev)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{ev.question}</p>
                    <p className="text-[11px] opacity-75">
                      {ev.estimated_marks}/{ev.max_marks} Marks •{' '}
                      {ev.submission_type === 'handwritten_image' ? 'OCR Handwritten' : 'Typed'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ev.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete evaluation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 min-h-[400px]">
          {!activeEval ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <FileCheck2 className="w-9 h-9 text-[var(--text-muted)] mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Submit an answer to see your rubric grade
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                ExamAI estimates marks, spots missing keywords, and gives concrete suggestions to reach full credit.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Score Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-mono uppercase tracking-wider text-[var(--accent)] font-semibold">
                    {activeEval.submission_type === 'handwritten_image'
                      ? 'Handwritten OCR Evaluation'
                      : 'Typed Answer Evaluation'}
                    {activeEval.document_name ? ` • vs ${activeEval.document_name}` : ''}
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)] mt-0.5">
                    {activeEval.question}
                  </h3>
                </div>
                <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-2.5 text-center shrink-0">
                  <span className="block text-[10px] uppercase tracking-wider text-[var(--accent-text)] font-semibold">
                    Estimated Score
                  </span>
                  <span className="font-display text-2xl font-bold text-[var(--accent-text)]">
                    {activeEval.estimated_marks} / {activeEval.max_marks}
                  </span>
                </div>
              </div>

              {activeEval.feedback_summary && (
                <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                  {activeEval.feedback_summary}
                </p>
              )}

              <div className="rounded-xl border border-[var(--bronze)]/30 bg-[var(--bronze-soft)] px-3.5 py-2.5 text-xs text-[var(--bronze-text)] flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  This score is an <strong>AI practice estimate</strong> against a generated marking rubric—not an official university examiner&apos;s grade.
                </span>
              </div>

              {/* Rubric Table */}
              {activeEval.rubric?.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Marking Rubric Breakdown
                  </h4>
                  <div className="rounded-xl border border-[var(--border-primary)] overflow-hidden">
                    <table className="w-full text-xs sm:text-sm text-left">
                      <thead className="bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Criterion</th>
                          <th className="px-3.5 py-2.5 font-semibold text-right">Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)]">
                        {activeEval.rubric.map((row, idx) => (
                          <tr key={idx}>
                            <td className="px-3.5 py-2.5">
                              <p className="font-medium text-[var(--text-primary)]">
                                {row.criterion}
                              </p>
                              {row.comment && (
                                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                                  {row.comment}
                                </p>
                              )}
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-semibold whitespace-nowrap">
                              {row.awardedMarks} / {row.maxMarks}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Missing Keywords & Concepts */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Tag className="w-3.5 h-3.5 text-amber-500" />
                    <span>Missing Keywords</span>
                  </div>
                  {activeEval.missing_keywords?.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {activeEval.missing_keywords.map((kw, i) => (
                        <span
                          key={i}
                          className="text-xs px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20"
                        >
                          {kw}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      All key terms covered.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                    <span>Missing Concepts</span>
                  </div>
                  {activeEval.missing_concepts?.length > 0 ? (
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)] list-disc pl-4">
                      {activeEval.missing_concepts.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      No major concept gaps detected.
                    </p>
                  )}
                </div>
              </div>

              {/* Improvements */}
              {activeEval.improvements?.length > 0 && (
                <div className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Lightbulb className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>How to Improve Your Score</span>
                  </div>
                  <ul className="space-y-1.5 text-xs sm:text-sm text-[var(--text-secondary)] list-disc pl-4">
                    {activeEval.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Model Answer */}
              {activeEval.model_answer && (
                <div className="rounded-xl border border-[var(--tactical)]/35 bg-[var(--bg-canvas)] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--tactical-text)]">
                    <BookOpenCheck className="w-4 h-4" />
                    <span>Model Answer ({activeEval.max_marks} Marks)</span>
                  </div>
                  <MarkdownRenderer content={activeEval.model_answer} />
                </div>
              )}

              {/* OCR / Submitted Text Preview */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {activeEval.submission_type === 'handwritten_image'
                    ? 'OCR Extracted Handwritten Answer'
                    : 'Your Submitted Answer'}
                </span>
                <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed">
                  {activeEval.extracted_answer}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
