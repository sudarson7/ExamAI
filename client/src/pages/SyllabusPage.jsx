import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  Circle,
  Loader2,
  RefreshCw,
  Trash2,
  Sparkles,
  FileText,
  CalendarDays,
  Award,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import ConfirmModal from '../components/common/ConfirmModal';

const STATUS_BADGES = {
  covered: {
    label: 'Covered',
    cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  },
  partial: {
    label: 'Partial',
    cls: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  },
  missing: {
    label: 'Missing Material',
    cls: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
  },
};

export default function SyllabusPage({ onPrepareExamTopic, onPlanFromSyllabus }) {
  const [syllabi, setSyllabi] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loading, setLoading] = useState(true);

  const [inputMode, setInputMode] = useState('file'); // 'file' | 'text'
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef(null);
  const { toast } = useToast();

  const fetchSyllabi = async () => {
    setLoading(true);
    try {
      const data = await api.get('/syllabus');
      const list = data.syllabi || [];
      setSyllabi(list);
      if (list.length > 0 && !list.some((s) => s.id === activeId)) {
        setActiveId(list[0].id);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSyllabi();
  }, []);

  const activeSyllabus = syllabi.find((s) => s.id === activeId) || null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inputMode === 'file' && !selectedFile) {
      toast.warning('Please select a syllabus PDF, PPTX, or image.');
      return;
    }
    if (inputMode === 'text' && rawText.trim().length < 20) {
      toast.warning('Please paste at least a few lines of syllabus content.');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      if (title.trim()) formData.append('title', title.trim());
      if (inputMode === 'file') {
        formData.append('file', selectedFile);
      } else {
        formData.append('rawText', rawText.trim());
      }

      const data = await api.postForm('/syllabus', formData);
      const created = data.syllabus;
      setSyllabi((prev) => [created, ...prev]);
      setActiveId(created.id);
      setTitle('');
      setRawText('');
      setSelectedFile(null);
      toast.success(`Parsed "${created.subject_name}" (${created.stats.totalTopics} topics)`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnalyze = async () => {
    if (!activeSyllabus) return;
    setAnalyzing(true);
    try {
      const data = await api.post(`/syllabus/${activeSyllabus.id}/analyze`, {});
      setSyllabi((prev) => prev.map((s) => (s.id === data.syllabus.id ? data.syllabus : s)));
      toast.success('Updated topic coverage against your study materials');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleToggleTopic = async (topic) => {
    if (!activeSyllabus) return;
    try {
      const data = await api.patch(`/syllabus/${activeSyllabus.id}/topics/${topic.id}`, {
        completed: !topic.completed,
      });
      setSyllabi((prev) => prev.map((s) => (s.id === data.syllabus.id ? data.syllabus : s)));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/syllabus/${deleteTarget.id}`);
      const remaining = syllabi.filter((s) => s.id !== deleteTarget.id);
      setSyllabi(remaining);
      if (activeId === deleteTarget.id) {
        setActiveId(remaining[0]?.id || null);
      }
      setDeleteTarget(null);
      toast.success('Syllabus deleted');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      {/* Add / Upload Syllabus Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              Syllabus Intelligence
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Upload or paste your university syllabus to map units, detect missing study materials, and track preparation.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-1 bg-[var(--bg-canvas)] text-xs shrink-0 self-start">
            <button
              type="button"
              onClick={() => setInputMode('file')}
              className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                inputMode === 'file'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Upload File
            </button>
            <button
              type="button"
              onClick={() => setInputMode('text')}
              className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                inputMode === 'text'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              Paste Text
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Subject / Title (Optional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Full Stack Web Development"
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="md:col-span-8">
            {inputMode === 'file' ? (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Syllabus File (PDF, PPTX, JPG, PNG)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.ppt,.pptx,.jpg,.jpeg,.png"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 min-w-[200px] flex items-center gap-2.5 rounded-xl border border-dashed border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:border-[var(--accent)] px-4 py-2.5 text-sm text-[var(--text-secondary)] cursor-pointer transition"
                  >
                    <UploadCloud className="w-4 h-4 text-[var(--accent)] shrink-0" />
                    <span className="truncate">
                      {selectedFile ? selectedFile.name : 'Choose syllabus document...'}
                    </span>
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-medium transition cursor-pointer shrink-0"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>{submitting ? 'Analyzing Syllabus...' : 'Parse & Compare'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Syllabus Units &amp; Topics
                </label>
                <textarea
                  rows={3}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Paste your university syllabus here (Unit 1..., Unit 2..., etc.)"
                  className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2 text-sm font-medium transition cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>{submitting ? 'Analyzing...' : 'Parse & Compare'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </form>

      {/* Main Layout: Saved Syllabi + Active Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] px-1">
            Your Syllabi ({syllabi.length})
          </h3>
          {loading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
            </div>
          ) : syllabi.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              Upload or paste your syllabus above to begin tracking topic coverage.
            </p>
          ) : (
            <div className="space-y-1.5">
              {syllabi.map((syl) => (
                <div
                  key={syl.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeId === syl.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(syl.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{syl.subject_name || syl.title}</p>
                    <p className="text-[11px] opacity-75">
                      {syl.stats.materialCoveragePercent}% covered • {syl.stats.preparationPercent}% prepared
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(syl)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                    aria-label="Delete syllabus"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-4">
          {!activeSyllabus ? (
            <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-12 text-center">
              <BookOpen className="w-9 h-9 text-[var(--text-muted)] mx-auto mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No syllabus selected
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm mx-auto">
                ExamAI maps every unit and topic in your syllabus against your uploaded notes to show exactly what is missing.
              </p>
            </div>
          ) : (
            <>
              {/* Coverage & Progress Summary Header */}
              <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {activeSyllabus.subject_name}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {activeSyllabus.units.length} Units • {activeSyllabus.stats.totalTopics} Topics
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={handleAnalyze}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${analyzing ? 'animate-spin' : ''}`} />
                      <span>{analyzing ? 'Comparing...' : 'Re-check Coverage'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onPlanFromSyllabus(activeSyllabus)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-3 py-1.5 text-xs font-medium transition cursor-pointer"
                    >
                      <CalendarDays className="w-3.5 h-3.5" />
                      <span>Plan Revision</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Material Coverage</p>
                    <p className="font-display text-xl font-bold text-[var(--text-primary)] mt-0.5">
                      {activeSyllabus.stats.materialCoveragePercent}%
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Prepared Topics</p>
                    <p className="font-display text-xl font-bold text-[var(--accent-text)] mt-0.5">
                      {activeSyllabus.stats.completedTopics}/{activeSyllabus.stats.totalTopics}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Covered / Partial</p>
                    <p className="font-display text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {activeSyllabus.stats.coveredTopics} / {activeSyllabus.stats.partialTopics}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-subtle)] p-3">
                    <p className="text-[11px] text-[var(--text-muted)]">Missing Materials</p>
                    <p className="font-display text-xl font-bold text-rose-500 mt-0.5">
                      {activeSyllabus.stats.missingTopics}
                    </p>
                  </div>
                </div>
              </div>

              {/* Units & Topics */}
              <div className="space-y-3.5">
                {activeSyllabus.units.map((unit) => (
                  <div
                    key={unit.id}
                    className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] overflow-hidden"
                  >
                    <div className="px-5 py-3.5 bg-[var(--bg-subtle)]/50 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <div>
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)] font-semibold">
                          {unit.unitNumber}
                        </span>
                        <h4 className="font-semibold text-sm text-[var(--text-primary)]">
                          {unit.unitTitle}
                        </h4>
                      </div>
                      <span className="text-xs text-[var(--text-muted)]">
                        {(unit.topics || []).filter((t) => t.completed).length}/
                        {(unit.topics || []).length} prepared
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--border-subtle)]">
                      {(unit.topics || []).map((topic) => {
                        const badge = STATUS_BADGES[topic.status] || STATUS_BADGES.missing;
                        return (
                          <div
                            key={topic.id}
                            className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--bg-hover)]/40 transition"
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleTopic(topic)}
                                className="mt-0.5 text-[var(--accent)] cursor-pointer shrink-0"
                                title={topic.completed ? 'Mark unprepared' : 'Mark prepared'}
                              >
                                {topic.completed ? (
                                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                                ) : (
                                  <Circle className="w-4.5 h-4.5 text-[var(--text-muted)] hover:text-[var(--accent)]" />
                                )}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p
                                    className={`text-sm font-medium ${
                                      topic.completed
                                        ? 'line-through text-[var(--text-muted)]'
                                        : 'text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {topic.title}
                                  </p>
                                  <span
                                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${badge.cls}`}
                                  >
                                    {badge.label}
                                  </span>
                                </div>

                                {topic.coverageNote && (
                                  <p className="text-xs text-[var(--text-secondary)] mt-1">
                                    {topic.coverageNote}
                                  </p>
                                )}

                                {topic.matchedDocuments?.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                                    {topic.matchedDocuments.map((docName, idx) => (
                                      <span
                                        key={idx}
                                        className="inline-flex items-center gap-1 text-[11px] rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]"
                                      >
                                        <FileText className="w-3 h-3 text-[var(--accent)]" />
                                        {docName}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => onPrepareExamTopic(topic.title)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer shrink-0 self-start sm:self-center"
                            >
                              <Award className="w-3.5 h-3.5 text-[var(--accent)]" />
                              <span>Exam Answer</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete syllabus?"
        message={`"${deleteTarget?.subject_name || deleteTarget?.title}" will be permanently removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
