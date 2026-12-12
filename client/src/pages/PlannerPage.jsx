import { useEffect, useState } from 'react';
import {
  Target,
  Sparkles,
  Loader2,
  CheckCircle2,
  Circle,
  Trash2,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

const PRIORITY_STYLES = {
  high: 'bg-[var(--accent-soft)] text-[var(--accent-text)] border-[var(--accent)]/30',
  medium: 'bg-[var(--bronze-soft)] text-[var(--bronze-text)] border-[var(--bronze)]/30',
  low: 'bg-[var(--tactical-soft)] text-[var(--tactical-text)] border-[var(--tactical)]/30',
};

function getMinTomorrowDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

function getDaysRemaining(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.max(0, Math.ceil((target - today) / (1000 * 60 * 60 * 24)));
}

export default function PlannerPage({ preselectedSyllabus }) {
  const [schedules, setSchedules] = useState([]);
  const [syllabi, setSyllabi] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loading, setLoading] = useState(true);

  const [subjectName, setSubjectName] = useState(preselectedSyllabus?.subject_name || '');
  const [syllabusId, setSyllabusId] = useState(preselectedSyllabus?.id || '');
  const [examDate, setExamDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [hoursPerDay, setHoursPerDay] = useState(3);
  const [customTopics, setCustomTopics] = useState('');
  const [generating, setGenerating] = useState(false);

  const { toast } = useToast();

  useEffect(() => {
    if (preselectedSyllabus) {
      setSubjectName(preselectedSyllabus.subject_name || preselectedSyllabus.title);
      setSyllabusId(preselectedSyllabus.id);
    }
  }, [preselectedSyllabus]);

  useEffect(() => {
    setLoading(true);
    Promise.all([api.get('/planner'), api.get('/syllabus')])
      .then(([planRes, sylRes]) => {
        const list = planRes.schedules || [];
        setSchedules(list);
        if (list.length > 0) setActiveId(list[0].id);
        setSyllabi(sylRes.syllabi || []);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const activeSchedule = schedules.find((s) => s.id === activeId) || null;

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!subjectName.trim()) {
      toast.warning('Enter the subject name.');
      return;
    }
    setGenerating(true);
    try {
      const data = await api.post('/planner/generate', {
        subjectName: subjectName.trim(),
        examDate,
        hoursPerDay,
        syllabusId: syllabusId || null,
        customTopics: customTopics.trim(),
      });
      setSchedules((prev) => [data.schedule, ...prev]);
      setActiveId(data.schedule.id);
      setCustomTopics('');
      toast.success(`Missions deployed for ${data.schedule.subject_name}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleTask = async (task) => {
    try {
      const data = await api.patch(`/planner/tasks/${task.id}`, {
        completed: !task.completed,
      });
      setSchedules((prev) =>
        prev.map((s) => (s.id === data.schedule.id ? data.schedule : s))
      );
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDeleteSchedule = async (id) => {
    try {
      await api.delete(`/planner/schedules/${id}`);
      const next = schedules.filter((s) => s.id !== id);
      setSchedules(next);
      if (activeId === id) setActiveId(next[0]?.id || null);
      toast.success('Operation removed');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const tasksByDate = (activeSchedule?.tasks || []).reduce((acc, task) => {
    if (!acc[task.plan_date]) acc[task.plan_date] = [];
    acc[task.plan_date].push(task);
    return acc;
  }, {});

  let missionCounter = 0;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4"
      >
        <div>
          <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[var(--tactical-text)] bg-[var(--tactical-soft)] px-2.5 py-0.5 rounded-full mb-1.5">
            <Target className="w-3 h-3" />
            <span>Personal Revision Command Centre</span>
          </div>
          <h2 className="font-dossier text-lg font-bold text-[var(--text-primary)]">
            Tactical Revision Missions
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Converts incomplete syllabus units, missing materials, and weak Arena topics into numbered daily exam missions.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
          <div className="lg:col-span-4">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Subject Name
            </label>
            <input
              type="text"
              required
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              placeholder="e.g. Full Stack Web Development"
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Link Syllabus (Optional)
            </label>
            <select
              value={syllabusId}
              onChange={(e) => {
                setSyllabusId(e.target.value);
                const syl = syllabi.find((s) => s.id === e.target.value);
                if (syl && !subjectName) setSubjectName(syl.subject_name);
              }}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="">No linked syllabus</option>
              {syllabi.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Exam Date
            </label>
            <input
              type="date"
              required
              min={getMinTomorrowDate()}
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Hours / Day
            </label>
            <input
              type="number"
              min="0.5"
              max="12"
              step="0.5"
              value={hoursPerDay}
              onChange={(e) => setHoursPerDay(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
          <div className="flex-1">
            <label className="block font-mono text-[11px] uppercase text-[var(--text-secondary)] mb-1.5">
              Priority Units / Weak Topics (Optional)
            </label>
            <input
              type="text"
              value={customTopics}
              onChange={(e) => setCustomTopics(e.target.value)}
              placeholder="e.g. Unit 1 Normalization, Practice 5-Mark Questions, Mock Test..."
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>

          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer shrink-0"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>{generating ? 'Deploying Missions...' : 'Generate Missions'}</span>
          </button>
        </div>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3 h-fit">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] px-1">
            Exam Operations ({schedules.length})
          </h3>
          {loading ? (
            <div className="py-8 flex justify-center">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
            </div>
          ) : schedules.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              No exam schedules created yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {schedules.map((sch) => (
                <div
                  key={sch.id}
                  className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm transition ${
                    activeId === sch.id
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'hover:bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(sch.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="font-medium truncate">{sch.subject_name}</p>
                    <p className="text-[11px] opacity-75 font-mono">
                      {sch.exam_date} • {sch.progress.percent}% READY
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSchedule(sch.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer"
                    aria-label="Delete schedule"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 space-y-4">
          {!activeSchedule ? (
            <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-12 text-center">
              <Target className="w-9 h-9 text-[var(--text-muted)] mx-auto mb-2.5" />
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Enter an exam date to deploy numbered revision missions
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-dossier text-lg font-bold text-[var(--text-primary)]">
                      {activeSchedule.subject_name}
                    </h3>
                    <p className="text-xs font-mono text-[var(--text-secondary)]">
                      T-MINUS {getDaysRemaining(activeSchedule.exam_date)} DAYS ({activeSchedule.exam_date}) • {activeSchedule.hours_per_day}H/DAY
                    </p>
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-xl bg-[var(--tactical-soft)] text-[var(--tactical-text)] px-3 py-1.5 font-mono text-xs font-semibold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      READINESS: {activeSchedule.progress.completed}/{activeSchedule.progress.total} ({activeSchedule.progress.percent}%)
                    </span>
                  </div>
                </div>

                <div className="h-2 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--tactical)] transition-all duration-300"
                    style={{ width: `${activeSchedule.progress.percent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-3.5">
                {Object.entries(tasksByDate).map(([dateKey, dayTasks]) => (
                  <div
                    key={dateKey}
                    className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] overflow-hidden"
                  >
                    <div className="px-5 py-3 bg-[var(--bg-subtle)]/50 border-b border-[var(--border-subtle)] flex items-center justify-between">
                      <span className="text-xs font-mono font-semibold text-[var(--text-primary)]">
                        {new Date(`${dateKey}T00:00:00`).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </span>
                      <span className="text-xs font-mono text-[var(--text-muted)]">
                        {dayTasks.reduce((sum, t) => sum + (t.estimated_minutes || 0), 0)} MINS
                      </span>
                    </div>

                    <div className="divide-y divide-[var(--border-subtle)]">
                      {dayTasks.map((task) => {
                        missionCounter += 1;
                        const code =
                          task.mission_code ||
                          `MISSION ${String(missionCounter).padStart(2, '0')}`;
                        return (
                          <div
                            key={task.id}
                            className="px-5 py-3.5 flex items-start gap-3 hover:bg-[var(--bg-hover)]/40 transition"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleTask(task)}
                              className="mt-0.5 cursor-pointer shrink-0"
                              aria-label="Toggle revision mission"
                            >
                              {task.completed ? (
                                <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                              ) : (
                                <Circle className="w-4.5 h-4.5 text-[var(--text-muted)] hover:text-[var(--accent)]" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-primary)] text-[var(--bronze-text)]">
                                  {code}
                                </span>
                                <p
                                  className={`text-sm font-medium ${
                                    task.completed
                                      ? 'line-through text-[var(--text-muted)]'
                                      : 'text-[var(--text-primary)]'
                                  }`}
                                >
                                  {task.topic_title}
                                </p>
                                <span
                                  className={`text-[10px] font-mono font-medium uppercase px-2 py-0.5 rounded-full border ${
                                    PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.medium
                                  }`}
                                >
                                  {task.priority}
                                </span>
                              </div>

                              <p className="text-xs text-[var(--text-secondary)] mt-1">
                                {task.unit_title ? `${task.unit_title} • ` : ''}
                                {task.reason}
                              </p>
                            </div>

                            <span className="inline-flex items-center gap-1 text-xs font-mono text-[var(--text-muted)] shrink-0">
                              <Clock className="w-3.5 h-3.5" />
                              {task.estimated_minutes}m
                            </span>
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
    </div>
  );
}
