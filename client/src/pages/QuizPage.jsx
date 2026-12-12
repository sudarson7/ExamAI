import { useEffect, useRef, useState } from 'react';
import {
  Swords,
  Sparkles,
  Loader2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trophy,
  Clock,
  ChevronRight,
  Timer,
  AlertTriangle,
  Target,
  Trash2,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import DocumentSelector from '../components/common/DocumentSelector';

const TEST_MODES = [
  { id: 'mcq', label: 'MCQ Drill', desc: '4-option tactical recall' },
  { id: 'short_answer', label: 'Short-Answer Drill', desc: 'AI-graded written responses' },
  { id: 'unit_test', label: 'Unit-Wise Test', desc: 'Focused MCQ + short-answer' },
  { id: 'mock_exam', label: 'Full Mock Exam', desc: 'Timed mixed simulation' },
];

function formatTimer(secs) {
  const s = Math.max(0, Math.floor(secs));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function QuizPage({ documents = [] }) {
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [testMode, setTestMode] = useState('mcq');
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState('medium');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(0);
  const [unitFocus, setUnitFocus] = useState('');
  const [generating, setGenerating] = useState(false);

  const [quizzes, setQuizzes] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const [secondsElapsed, setSecondsElapsed] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const timerRef = useRef(null);

  const { toast } = useToast();

  const loadQuizData = async () => {
    try {
      const data = await api.get('/quizzes');
      setQuizzes(data.quizzes || []);
      setAttempts(data.attempts || []);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useEffect(() => {
    loadQuizData();
  }, []);

  // Live timer while test is active and not yet submitted
  useEffect(() => {
    if (!activeQuiz || result) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    timerRef.current = setInterval(() => {
      setSecondsElapsed((prev) => prev + 1);
      setSecondsLeft((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(timerRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [activeQuiz, result]);

  // Auto-submit when countdown hits 0
  useEffect(() => {
    if (secondsLeft === 0 && activeQuiz && !result && !submitting) {
      toast.warning('Time expired! Submitting your Exam Arena answers automatically.');
      submitAttempt(true);
    }
  }, [secondsLeft]);

  const startQuiz = (quiz) => {
    setActiveQuiz(quiz);
    setAnswers({});
    setResult(null);
    setSecondsElapsed(0);
    setSecondsLeft(quiz.time_limit_minutes > 0 ? quiz.time_limit_minutes * 60 : null);
  };

  const handleGenerate = async () => {
    if (selectedDocIds.length === 0) {
      toast.warning('Select a processed study document first.');
      return;
    }
    setGenerating(true);
    try {
      const data = await api.post('/quizzes/generate', {
        documentId: selectedDocIds[0],
        count: questionCount,
        difficulty,
        testMode,
        timeLimitMinutes,
        unitFocus: unitFocus.trim(),
      });
      setQuizzes((prev) => [data.quiz, ...prev]);
      startQuiz(data.quiz);
      toast.success(`Combat drill ready (${data.quiz.questions.length} questions)`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const submitAttempt = async (isAuto = false) => {
    if (!activeQuiz) return;
    const total = activeQuiz.questions.length;
    const answeredCount = Object.keys(answers).filter(
      (k) => answers[k] !== '' && answers[k] !== undefined
    ).length;

    if (!isAuto && answeredCount < total) {
      toast.warning(`Please answer all ${total} questions before submitting.`);
      return;
    }

    setSubmitting(true);
    try {
      const data = await api.post(`/quizzes/${activeQuiz.id}/attempt`, {
        answers,
        durationSeconds: secondsElapsed,
      });
      setResult(data.attempt);
      setAttempts((prev) => [data.attempt, ...prev]);
      toast.success(
        `Drill Complete: ${data.attempt.score}/${data.attempt.total_questions} (${data.attempt.percentage}%)`
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteQuiz = async (id) => {
    try {
      await api.delete(`/quizzes/${id}`);
      setQuizzes((prev) => prev.filter((q) => q.id !== id));
      if (activeQuiz?.id === id) {
        setActiveQuiz(null);
        setResult(null);
      }
      toast.success('Test deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      {/* Military Training Generator Card */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div
          className="absolute inset-0 bg-cover bg-right opacity-20 dark:opacity-30 pointer-events-none"
          style={{ backgroundImage: "url('/assets/tactical-commander.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[var(--bg-surface)] via-[var(--bg-surface)]/92 to-[var(--bg-surface)]/65 pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/assets/tactical-commander.jpg"
              alt="Tactical Arena Commander"
              className="hidden sm:block w-16 h-16 rounded-xl object-cover border border-[var(--tactical)]/40 shadow-md shrink-0"
            />
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[var(--tactical-text)] bg-[var(--tactical-soft)] px-2.5 py-0.5 rounded-full mb-1.5">
                <Swords className="w-3 h-3" />
                <span>Tactical Training Grounds</span>
              </div>
              <h2 className="font-dossier text-lg font-bold text-[var(--text-primary)]">
                Exam Arena
              </h2>
              <p className="text-sm text-[var(--text-secondary)] mt-0.5">
                Deploy timed MCQs, AI-graded short-answer drills, unit-wise tests, or full mock exams with weak-topic diagnostics.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={generating || selectedDocIds.length === 0}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer shrink-0"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? 'Deploying Drill...' : 'Launch Test'}</span>
          </button>
        </div>

        {/* Mode Selector */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {TEST_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setTestMode(m.id);
                if (m.id === 'mock_exam') {
                  setQuestionCount(12);
                  setTimeLimitMinutes(20);
                } else if (m.id === 'short_answer') {
                  setQuestionCount(5);
                  setTimeLimitMinutes(10);
                } else {
                  setQuestionCount(5);
                  setTimeLimitMinutes(0);
                }
              }}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                testMode === m.id
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                {m.label}
              </p>
              <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">{m.desc}</p>
            </button>
          ))}
        </div>

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-3.5">
          <div className="md:col-span-5">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Source Material
            </label>
            <DocumentSelector
              documents={documents}
              selectedIds={selectedDocIds}
              onChange={setSelectedDocIds}
              placeholder="Choose a processed document..."
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Unit / Topic Focus
            </label>
            <input
              type="text"
              value={unitFocus}
              onChange={(e) => setUnitFocus(e.target.value)}
              placeholder="Optional (e.g. Unit 3)"
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Questions
            </label>
            <select
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={12}>12</option>
              <option value={15}>15</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Timer
            </label>
            <select
              value={timeLimitMinutes}
              onChange={(e) => setTimeLimitMinutes(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
            >
              <option value={0}>Untimed</option>
              <option value={10}>10 min</option>
              <option value={20}>20 min</option>
              <option value={30}>30 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sidebar: Drills & Combat History */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-2.5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] px-1">
              Available Drills ({quizzes.length})
            </h3>
            {quizzes.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                No Arena tests generated yet.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {quizzes.map((q) => (
                  <div
                    key={q.id}
                    className={`group flex items-center justify-between gap-1.5 rounded-xl px-3 py-2 text-sm transition ${
                      activeQuiz?.id === q.id
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => startQuiz(q)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <p className="font-medium truncate text-xs sm:text-sm">{q.title}</p>
                      <p className="text-[11px] opacity-75 capitalize">
                        {q.test_mode?.replace(/_/g, ' ') || 'MCQ'} • {q.questions?.length || 0} Qs
                        {q.time_limit_minutes > 0 ? ` • ${q.time_limit_minutes}m` : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteQuiz(q.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                      aria-label="Delete drill"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-2.5">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] px-1">
              Performance Reports ({attempts.length})
            </h3>
            {attempts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                Complete a drill to view your score &amp; weak topics.
              </p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {attempts.map((att) => (
                  <div
                    key={att.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium text-[var(--text-primary)] truncate">
                        {att.quiz_title || 'Arena Test'}
                      </p>
                      <span
                        className={`font-mono font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                          att.percentage >= 70
                            ? 'bg-[var(--tactical-soft)] text-[var(--tactical-text)]'
                            : att.percentage >= 40
                            ? 'bg-[var(--bronze-soft)] text-[var(--bronze-text)]'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        }`}
                      >
                        {att.score}/{att.total_questions} ({att.percentage}%)
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1.5">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(att.created_at).toLocaleDateString()}</span>
                      {att.duration_seconds > 0 && (
                        <span>• {formatTimer(att.duration_seconds)}</span>
                      )}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Active Arena Runner */}
        <div className="lg:col-span-8 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6">
          {!activeQuiz ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <Swords className="w-10 h-10 text-[var(--text-muted)] mb-3" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Select or launch a training drill
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1 max-w-sm">
                Supports MCQs, AI-graded short answers, timed mock examinations, and automatic weak-topic detection.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--bronze-text)]">
                    {activeQuiz.test_mode?.replace(/_/g, ' ') || 'MCQ Drill'} • {activeQuiz.difficulty}
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {activeQuiz.title}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  {!result && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-xs font-semibold ${
                        secondsLeft !== null && secondsLeft < 60
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] animate-pulse'
                          : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                      }`}
                    >
                      <Timer className="w-3.5 h-3.5 text-[var(--accent)]" />
                      {secondsLeft !== null
                        ? `Left ${formatTimer(secondsLeft)}`
                        : formatTimer(secondsElapsed)}
                    </span>
                  )}

                  {result && (
                    <button
                      type="button"
                      onClick={() => startQuiz(activeQuiz)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Retake Test</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Performance Report Banner */}
              {result && (
                <div className="space-y-3 animate-fade-in">
                  <div className="rounded-2xl border border-[var(--tactical)]/35 bg-[var(--tactical-soft)] p-4 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-[var(--tactical)] text-white flex items-center justify-center">
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[var(--text-primary)]">
                          Mission Debrief — {result.score} / {result.total_questions} Points
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Time: {formatTimer(result.duration_seconds)} •{' '}
                          {result.percentage >= 80
                            ? 'Superior operational readiness!'
                            : result.percentage >= 50
                            ? 'Solid foundation. Reinforce weak topics below.'
                            : 'Critical gaps detected. Focus on recommended revision tasks.'}
                        </p>
                      </div>
                    </div>
                    <div className="font-display text-2xl font-bold text-[var(--tactical-text)]">
                      {result.percentage}%
                    </div>
                  </div>

                  {result.weak_topics?.length > 0 && (
                    <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)]">
                        <AlertTriangle className="w-4 h-4" />
                        <span>Weak Topics Identified</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {result.weak_topics.map((wt, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-canvas)] border border-[var(--accent)]/25 text-[var(--text-primary)]"
                          >
                            {wt}
                          </span>
                        ))}
                      </div>
                      {result.recommendations?.length > 0 && (
                        <ul className="text-xs text-[var(--text-secondary)] list-disc pl-4 pt-1 space-y-0.5">
                          {result.recommendations.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Question Cards */}
              <div className="space-y-5">
                {activeQuiz.questions.map((q, qIdx) => {
                  const chosen = answers[qIdx];
                  const graded = result?.results?.[qIdx];
                  const isShort = q.type === 'short_answer';

                  return (
                    <div
                      key={qIdx}
                      className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium text-[var(--text-primary)] leading-snug">
                          <span className="font-mono text-xs text-[var(--accent)] mr-2">
                            Q{qIdx + 1}.
                          </span>
                          {q.question}
                        </p>
                        {q.topic && (
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-primary)] text-[var(--text-muted)] shrink-0">
                            {q.topic}
                          </span>
                        )}
                      </div>

                      {isShort ? (
                        <div className="space-y-2">
                          <textarea
                            rows={3}
                            disabled={Boolean(result)}
                            value={chosen || ''}
                            onChange={(e) =>
                              setAnswers((prev) => ({ ...prev, [qIdx]: e.target.value }))
                            }
                            placeholder={`Write your short answer (${q.maxMarks || 2} marks)...`}
                            className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)] disabled:opacity-75"
                          />
                          {graded && (
                            <div
                              className={`rounded-xl p-3 text-xs space-y-1 ${
                                graded.isCorrect
                                  ? 'bg-[var(--tactical-soft)] text-[var(--tactical-text)]'
                                  : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              }`}
                            >
                              <p className="font-semibold">
                                Score: {graded.awardedMarks} / {graded.maxMarks} — {graded.feedback}
                              </p>
                              {q.modelAnswer && (
                                <p className="opacity-90">
                                  <strong>Model Answer:</strong> {q.modelAnswer}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {q.options.map((opt, optIdx) => {
                              const isSelected = chosen === optIdx;
                              const isCorrectOption = graded && q.correctIndex === optIdx;
                              const isWrongSelection = graded && isSelected && !isCorrectOption;

                              let btnStyle =
                                'border-[var(--border-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)]';
                              if (graded) {
                                if (isCorrectOption) {
                                  btnStyle =
                                    'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 font-medium';
                                } else if (isWrongSelection) {
                                  btnStyle =
                                    'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]';
                                } else {
                                  btnStyle =
                                    'border-[var(--border-subtle)] bg-[var(--bg-surface)] opacity-60';
                                }
                              } else if (isSelected) {
                                btnStyle =
                                  'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium';
                              }

                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={Boolean(result)}
                                  onClick={() =>
                                    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                                  }
                                  className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition ${
                                    result ? 'cursor-default' : 'cursor-pointer'
                                  } ${btnStyle}`}
                                >
                                  <span>
                                    <span className="font-mono text-xs opacity-60 mr-2">
                                      {String.fromCharCode(65 + optIdx)}.
                                    </span>
                                    {opt}
                                  </span>
                                  {graded && isCorrectOption && (
                                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                  )}
                                  {graded && isWrongSelection && (
                                    <XCircle className="w-4 h-4 text-[var(--accent)] shrink-0" />
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {graded && (
                            <div
                              className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                                graded.isCorrect
                                  ? 'bg-[var(--tactical-soft)] text-[var(--tactical-text)]'
                                  : 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                              }`}
                            >
                              <span className="font-semibold">
                                {graded.isCorrect ? 'Correct: ' : 'Explanation: '}
                              </span>
                              {q.explanation}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {!result && (
                <div className="flex items-center justify-between pt-2">
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    Answered {Object.keys(answers).filter((k) => answers[k] !== '' && answers[k] !== undefined).length} of {activeQuiz.questions.length}
                  </span>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => submitAttempt(false)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-6 py-2.5 text-sm font-semibold transition cursor-pointer"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{submitting ? 'Grading Test...' : 'Submit & Evaluate'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
