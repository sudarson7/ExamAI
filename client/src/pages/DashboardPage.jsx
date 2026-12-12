import { useState } from 'react';
import {
  Send,
  UploadCloud,
  FileText,
  MessageSquareText,
  FileSpreadsheet,
  Award,
  ArrowUpRight,
  Swords,
  Clock,
  Target,
  CheckCircle2,
  Circle,
  ShieldCheck,
  Compass,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CardSkeleton } from '../components/common/Skeleton';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { EXAMNOTE_GALLERY } from '../constants/examnoteArtwork';

export default function DashboardPage({
  dashboardData,
  loading,
  onNavigate,
  onStartChatWithPrompt,
  onSelectConversation,
  onOpenExamMark,
  onOpenSummaries,
  onRefreshDashboard,
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [quickPrompt, setQuickPrompt] = useState('');
  const [activeCardIdx, setActiveCardIdx] = useState(1);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = (user?.name || 'Operative').split(' ')[0];

  const handleQuickSubmit = (e) => {
    e.preventDefault();
    if (!quickPrompt.trim()) return;
    onStartChatWithPrompt(quickPrompt.trim());
    setQuickPrompt('');
  };

  const handleToggleMission = async (mission) => {
    try {
      await api.patch(`/planner/tasks/${mission.id}`, {
        completed: !mission.completed,
      });
      toast.success(`Mission ${mission.mission_code || ''} updated`);
      onRefreshDashboard?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const stats = dashboardData?.stats || {
    documentsCount: 0,
    conversationsCount: 0,
    summariesCount: 0,
    quizAttemptsCount: 0,
    averageQuizScore: null,
    evaluationsCount: 0,
    examReadiness: null,
  };

  const upcomingExams = dashboardData?.upcomingExams || [];
  const activeMissions = dashboardData?.activeMissions || [];
  const subjectProgress = dashboardData?.subjectProgress || [];
  const recommendations = dashboardData?.recommendations || [];
  const recentDocs = dashboardData?.recentDocuments || [];
  const recentChats = dashboardData?.recentConversations || [];
  const recentSummaries = dashboardData?.recentSummaries || [];

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      {/* Cinematic Command Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-6 sm:p-8 shadow-xl">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20 dark:opacity-35 pointer-events-none"
          style={{ backgroundImage: "url('/assets/command-bg.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-surface)] via-[var(--bg-surface)]/90 to-[var(--bg-surface)]/55 pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex-1 max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-[var(--accent-text)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
              <span>Tactical Exam Command Centre</span>
            </div>

            <div>
              <h2 className="font-dossier text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-wide">
                {greeting}, {firstName}. Plan Your Next Objective.
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                Interrogate uploaded notes with verified page citations, drill in the Exam Arena, and execute daily revision missions.
              </p>
            </div>

            <form
              onSubmit={handleQuickSubmit}
              className="flex items-center rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-canvas)]/90 backdrop-blur-md focus-within:border-[var(--accent)] transition p-2 shadow-sm"
            >
              <input
                type="text"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Interrogate syllabus, ask a concept, or request a 13-mark outline..."
                className="flex-1 bg-transparent px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!quickPrompt.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-40 text-white px-4 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer"
              >
                <span>Investigate</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>

            {/* Tactical Quick Launchers */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)]/80 hover:border-[var(--accent)]/50 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition cursor-pointer"
              >
                <UploadCloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Upload Intel</span>
              </button>
              {[2, 5, 13, 16].map((marks) => (
                <button
                  key={marks}
                  type="button"
                  onClick={() => onOpenExamMark(marks)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)]/80 hover:border-[var(--accent)]/50 px-3 py-1.5 font-mono text-xs font-medium text-[var(--text-primary)] transition cursor-pointer"
                >
                  <Award className="w-3 h-3 text-[var(--bronze)]" />
                  <span>{marks}M Answer</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => onNavigate('quiz')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--tactical)]/40 bg-[var(--tactical-soft)] hover:opacity-90 px-3 py-1.5 text-xs font-medium text-[var(--tactical-text)] transition cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>Enter Exam Arena</span>
              </button>
            </div>
          </div>

          {/* ExamNote Character & Dossier Portrait Card */}
          <div className="hidden md:block w-56 lg:w-64 shrink-0 rounded-2xl border border-[var(--border-primary)] overflow-hidden shadow-xl relative bg-black">
            <img
              src={EXAMNOTE_GALLERY[activeCardIdx].src}
              alt={EXAMNOTE_GALLERY[activeCardIdx].alt}
              className="w-full h-56 object-cover object-top"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />
            <div className="absolute bottom-2.5 left-3 right-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-200">
                  EXAMNOTE • {EXAMNOTE_GALLERY[activeCardIdx].label.toUpperCase()}
                </span>
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
              </div>
              <div className="grid grid-cols-4 gap-1">
                {EXAMNOTE_GALLERY.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveCardIdx(idx)}
                    title={item.label}
                    className={`rounded overflow-hidden border transition cursor-pointer ${
                      activeCardIdx === idx
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                        : 'border-white/25 opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={item.src}
                      alt={item.label}
                      className="w-full h-6 object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Strategic Telemetry Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--tactical)]/50 transition p-4">
          <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <span>Exam Readiness</span>
            <ShieldCheck className="w-4 h-4 text-[var(--tactical)]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
            {stats.examReadiness !== null ? `${stats.examReadiness}%` : '—'}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {stats.examReadiness !== null
              ? 'Based on syllabus, tests & evaluations'
              : 'Complete a test or syllabus to compute'}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/40 transition p-4">
          <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <span>Vault Documents</span>
            <FileText className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
            {stats.documentsCount}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {stats.summariesCount} summaries generated
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--bronze)]/50 transition p-4">
          <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <span>Arena Accuracy</span>
            <Swords className="w-4 h-4 text-[var(--bronze)]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
            {stats.averageQuizScore !== null ? `${Math.round(stats.averageQuizScore)}%` : '—'}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {stats.quizAttemptsCount} completed drill(s)
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/40 transition p-4">
          <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
            <span>Next Exam</span>
            <Clock className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <p className="mt-2 font-display text-2xl font-bold text-[var(--text-primary)]">
            {upcomingExams.length > 0 ? `${upcomingExams[0].daysLeft}d` : '—'}
          </p>
          <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
            {upcomingExams.length > 0 ? upcomingExams[0].subject_name : 'No exam date scheduled'}
          </p>
        </div>
      </section>

      {/* Missions + Subject Progress + AI Recommendations */}
      {!loading && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Active Study Missions */}
          <div className="lg:col-span-5 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                  Active Study Missions
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('planner')}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Command</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {activeMissions.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--text-muted)]">No pending missions.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('planner')}
                  className="mt-2 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Schedule an exam date to generate missions
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {activeMissions.map((m, idx) => (
                  <div
                    key={m.id}
                    className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleMission(m)}
                      className="mt-0.5 cursor-pointer text-[var(--text-muted)] hover:text-[var(--tactical-text)] shrink-0"
                      title="Mark mission complete"
                    >
                      {m.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Circle className="w-4 h-4" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--tactical-soft)] text-[var(--tactical-text)]">
                          {m.mission_code || `MISSION ${String(idx + 1).padStart(2, '0')}`}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">
                          {m.plan_date}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[var(--text-primary)] mt-1 truncate">
                        {m.topic_title}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Subject Progress */}
          <div className="lg:col-span-3 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Subject Progress
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('syllabus')}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Syllabus</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {subjectProgress.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--text-muted)]">No syllabi mapped yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('syllabus')}
                  className="mt-2 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Upload syllabus
                </button>
              </div>
            ) : (
              <div className="space-y-3.5">
                {subjectProgress.slice(0, 4).map((sub) => (
                  <div key={sub.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)] truncate">
                        {sub.subjectName}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--tactical-text)]">
                        {sub.preparationPercent}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--tactical)] transition-all"
                        style={{ width: `${sub.preparationPercent}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)]">
                      {sub.completedTopics}/{sub.totalTopics} topics prepared • {sub.coveragePercent}% notes covered
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AI Tactical Recommendations */}
          <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center gap-2 mb-3.5">
              <Compass className="w-4 h-4 text-[var(--bronze)]" />
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                AI Recommendations
              </h3>
            </div>

            {recommendations.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--tactical-text)] font-medium">
                  All systems nominal. Continue practicing timed drills in the Exam Arena.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {recommendations.map((rec, i) => (
                  <div
                    key={i}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        {rec.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                        {rec.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(rec.actionTab)}
                      className="shrink-0 rounded-lg border border-[var(--border-primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition cursor-pointer"
                    >
                      {rec.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Recent Intel Row */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
          <CardSkeleton lines={4} />
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Recent Documents */}
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Recent Documents
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('documents')}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Vault</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {recentDocs.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--text-muted)]">No documents uploaded yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('documents')}
                  className="mt-2.5 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Upload your first PDF or note
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {recentDocs.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onNavigate('documents')}
                    className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
                        {doc.original_name}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {doc.file_type.toUpperCase()} • {doc.word_count || 0} words
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        doc.status === 'processed'
                          ? 'bg-[var(--tactical-soft)] text-[var(--tactical-text)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      }`}
                    >
                      {doc.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Case Logs */}
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Recent Case Logs
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Workspace</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {recentChats.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--text-muted)]">No conversations yet.</p>
                <button
                  type="button"
                  onClick={() => onNavigate('assistant')}
                  className="mt-2.5 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Start a study session
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {recentChats.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="w-full flex items-start justify-between gap-2 rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
                        {conv.title || 'New Study Session'}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3" />
                        <span>{new Date(conv.updated_at).toLocaleDateString()}</span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Summaries */}
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)]">
                Recent Summaries
              </h3>
              <button
                type="button"
                onClick={() => (onOpenSummaries ? onOpenSummaries() : onNavigate('study-studio'))}
                className="text-xs font-medium text-[var(--accent-text)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                <span>Studio</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {recentSummaries.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <p className="text-xs text-[var(--text-muted)]">No summaries generated yet.</p>
                <button
                  type="button"
                  onClick={() => (onOpenSummaries ? onOpenSummaries() : onNavigate('study-studio'))}
                  className="mt-2.5 text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  Summarize a document
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {recentSummaries.map((sum) => (
                  <button
                    key={sum.id}
                    type="button"
                    onClick={() => (onOpenSummaries ? onOpenSummaries() : onNavigate('study-studio'))}
                    className="w-full rounded-xl px-3 py-2 text-left hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  >
                    <p className="text-xs sm:text-sm font-medium text-[var(--text-primary)] truncate">
                      {sum.document_name || 'Study Summary'}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] capitalize mt-0.5">
                      {sum.summary_type.replace(/_/g, ' ')} •{' '}
                      {new Date(sum.created_at).toLocaleDateString()}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
