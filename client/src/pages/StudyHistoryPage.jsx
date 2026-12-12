import { useEffect, useState } from 'react';
import {
  History,
  MessageSquareText,
  FileText,
  FileSpreadsheet,
  Award,
  HelpCircle,
  CheckSquare,
  Loader2,
  ArrowUpRight,
  BookOpen,
  FileCheck2,
  CalendarDays,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

const TYPE_META = {
  conversation: { label: 'AI Chat', icon: MessageSquareText, target: 'assistant' },
  document: { label: 'Upload', icon: FileText, target: 'documents' },
  syllabus: { label: 'Syllabus', icon: BookOpen, target: 'syllabus' },
  summary: { label: 'Summary', icon: FileSpreadsheet, target: 'summaries' },
  exam_answer: { label: 'Exam Answer', icon: Award, target: 'exam-answers' },
  evaluation: { label: 'Evaluation', icon: FileCheck2, target: 'evaluator' },
  question_set: { label: 'Questions', icon: HelpCircle, target: 'questions' },
  quiz_attempt: { label: 'Quiz Attempt', icon: CheckSquare, target: 'quiz' },
  planner: { label: 'Revision Plan', icon: CalendarDays, target: 'planner' },
};

export default function StudyHistoryPage({
  onNavigate,
  onSelectConversation,
  dashboardData,
}) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const stats = dashboardData?.stats || null;

  useEffect(() => {
    setLoading(true);
    api
      .get('/history')
      .then((data) => setItems(data.history || []))
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered =
    filter === 'all' ? items : items.filter((item) => item.type === filter);

  const handleOpenItem = (item) => {
    if (item.type === 'conversation' && item.refId) {
      onSelectConversation(item.refId);
      return;
    }
    const meta = TYPE_META[item.type];
    onNavigate(meta?.target || 'dashboard', meta?.studioMode);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Exam Readiness
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              {stats.examReadiness !== null ? `${stats.examReadiness}%` : '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Arena Avg Score
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              {stats.averageQuizScore !== null ? `${stats.averageQuizScore}%` : '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Graded Scripts
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              {stats.evaluationsCount || 0}
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4">
            <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
              Mock Attempts
            </span>
            <p className="mt-1 font-display text-2xl font-bold text-[var(--text-primary)]">
              {stats.quizAttemptsCount || 0}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
            Activity History &amp; Progress Report
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Chronological log of your chats, uploaded notes, summaries, exam answers, evaluations, and quizzes.
          </p>
        </div>

        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
        >
          <option value="all">All Activities</option>
          <option value="conversation">AI Chats</option>
          <option value="document">Documents</option>
          <option value="syllabus">Syllabi</option>
          <option value="summary">Summaries</option>
          <option value="exam_answer">Exam Answers</option>
          <option value="evaluation">Answer Evaluations</option>
          <option value="question_set">Important Questions</option>
          <option value="quiz_attempt">Quiz Attempts</option>
          <option value="planner">Revision Plans</option>
        </select>
      </div>

      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading study history...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-12 text-center">
          <History className="w-9 h-9 text-[var(--text-muted)] mx-auto mb-2.5" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No study activity recorded yet
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Upload a document or start a conversation with ExamAI to build your timeline.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] overflow-hidden">
          {filtered.map((item, idx) => {
            const meta = TYPE_META[item.type] || TYPE_META.conversation;
            const Icon = meta.icon;
            return (
              <div
                key={`${item.type}-${item.refId}-${idx}`}
                className="flex items-center justify-between gap-4 px-4 sm:px-5 py-3.5 hover:bg-[var(--bg-hover)] transition"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[var(--bg-subtle)] text-[var(--accent)] flex items-center justify-center shrink-0">
                    <Icon className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {meta.label}
                      {item.subtitle ? ` • ${item.subtitle}` : ''} •{' '}
                      {new Date(item.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-primary)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)] transition cursor-pointer shrink-0"
                >
                  <span>Open</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
