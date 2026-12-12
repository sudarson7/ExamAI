import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const userId = req.user.id;

  const documentsCount = db
    .prepare('SELECT COUNT(*) AS count FROM documents WHERE user_id = ?')
    .get(userId).count;

  const conversationsCount = db
    .prepare('SELECT COUNT(*) AS count FROM conversations WHERE user_id = ?')
    .get(userId).count;

  const summariesCount = db
    .prepare('SELECT COUNT(*) AS count FROM summaries WHERE user_id = ?')
    .get(userId).count;

  const quizStats = db
    .prepare(
      'SELECT COUNT(*) AS count, AVG(percentage) AS avgScore FROM quiz_attempts WHERE user_id = ?'
    )
    .get(userId);

  const evalStats = db
    .prepare(
      'SELECT COUNT(*) AS count, AVG(CASE WHEN max_marks > 0 THEN (estimated_marks * 100.0 / max_marks) ELSE 0 END) AS avgPct FROM answer_evaluations WHERE user_id = ?'
    )
    .get(userId);

  const recentDocuments = db
    .prepare(
      `SELECT id, original_name, file_type, file_size, subject_name, status, error_message, word_count, created_at
       FROM documents WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`
    )
    .all(userId);

  const recentConversations = db
    .prepare(
      `SELECT id, title, updated_at FROM conversations
       WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5`
    )
    .all(userId);

  const recentSummaries = db
    .prepare(
      `SELECT s.id, s.summary_type, s.created_at, d.original_name AS document_name
       FROM summaries s
       LEFT JOIN documents d ON d.id = s.document_id
       WHERE s.user_id = ?
       ORDER BY s.created_at DESC LIMIT 5`
    )
    .all(userId);

  // Upcoming exams & countdowns
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingExams = db
    .prepare(
      `SELECT id, subject_name, exam_date, hours_per_day FROM exam_schedules
       WHERE user_id = ? AND exam_date >= ? ORDER BY exam_date ASC LIMIT 5`
    )
    .all(userId, todayIso)
    .map((ex) => {
      const diffMs = new Date(`${ex.exam_date}T00:00:00Z`) - new Date(`${todayIso}T00:00:00Z`);
      const daysLeft = Math.max(0, Math.ceil(diffMs / 86400000));
      const counts = db
        .prepare(
          'SELECT COUNT(*) AS total, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done FROM revision_tasks WHERE schedule_id = ?'
        )
        .get(ex.id);
      return {
        ...ex,
        daysLeft,
        totalMissions: counts.total || 0,
        completedMissions: counts.done || 0,
      };
    });

  // Active study missions
  const activeMissions = db
    .prepare(
      `SELECT rt.*, es.subject_name
       FROM revision_tasks rt
       JOIN exam_schedules es ON es.id = rt.schedule_id
       WHERE rt.user_id = ? AND rt.completed = 0
       ORDER BY rt.plan_date ASC, CASE rt.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END
       LIMIT 6`
    )
    .all(userId)
    .map((m) => ({ ...m, completed: Boolean(m.completed) }));

  // Subject progress from syllabi
  const syllabusRows = db
    .prepare('SELECT id, subject_name, units_json FROM syllabi WHERE user_id = ? ORDER BY updated_at DESC')
    .all(userId);

  const subjectProgress = [];
  const missingTopics = [];
  for (const row of syllabusRows) {
    const units = JSON.parse(row.units_json || '[]');
    let total = 0;
    let done = 0;
    let covered = 0;
    for (const u of units) {
      for (const t of u.topics || []) {
        total += 1;
        if (t.completed) done += 1;
        if (t.status === 'covered') covered += 1;
        if (t.status === 'missing') {
          missingTopics.push({ subject: row.subject_name, topic: t.title });
        }
      }
    }
    subjectProgress.push({
      id: row.id,
      subjectName: row.subject_name,
      totalTopics: total,
      completedTopics: done,
      coveredTopics: covered,
      preparationPercent: total > 0 ? Math.round((done / total) * 100) : 0,
      coveragePercent: total > 0 ? Math.round((covered / total) * 100) : 0,
    });
  }

  // Compute genuine Exam Readiness from real recorded metrics
  const readinessSignals = [];
  if (subjectProgress.length > 0) {
    const avgPrep =
      subjectProgress.reduce((s, p) => s + p.preparationPercent, 0) / subjectProgress.length;
    readinessSignals.push(avgPrep);
  }
  if (quizStats.count > 0) readinessSignals.push(quizStats.avgScore);
  if (evalStats.count > 0) readinessSignals.push(evalStats.avgPct);

  const examReadiness =
    readinessSignals.length > 0
      ? Math.round(readinessSignals.reduce((a, b) => a + b, 0) / readinessSignals.length)
      : null;

  // Data-driven Tactical Recommendations
  const recommendations = [];
  if (documentsCount === 0) {
    recommendations.push({
      title: 'Upload your first study material',
      detail: 'Add PDFs, slides, or handwritten notes to unlock grounded answers & tests.',
      actionTab: 'documents',
      actionLabel: 'Upload Notes',
    });
  }
  if (syllabusRows.length === 0 && documentsCount > 0) {
    recommendations.push({
      title: 'Map your university syllabus',
      detail: 'Upload your syllabus to identify uncovered units and missing study materials.',
      actionTab: 'syllabus',
      actionLabel: 'Open Syllabus',
    });
  }
  if (missingTopics.length > 0) {
    recommendations.push({
      title: `${missingTopics.length} syllabus topic(s) lack study notes`,
      detail: `Top gap: "${missingTopics[0].topic}" in ${missingTopics[0].subject}.`,
      actionTab: 'syllabus',
      actionLabel: 'Inspect Gaps',
    });
  }
  if (upcomingExams.length === 0) {
    recommendations.push({
      title: 'Set an examination countdown',
      detail: 'Add your exam date to generate daily tactical study missions.',
      actionTab: 'planner',
      actionLabel: 'Plan Missions',
    });
  }
  if (quizStats.count === 0 && documentsCount > 0) {
    recommendations.push({
      title: 'Enter the Exam Arena',
      detail: 'Take a timed MCQ or short-answer drill to benchmark weak topics.',
      actionTab: 'quiz',
      actionLabel: 'Start Drill',
    });
  }

  res.json({
    stats: {
      documentsCount,
      conversationsCount,
      summariesCount,
      quizAttemptsCount: quizStats.count || 0,
      averageQuizScore: quizStats.count > 0 ? quizStats.avgScore : null,
      evaluationsCount: evalStats.count || 0,
      examReadiness,
    },
    upcomingExams,
    activeMissions,
    subjectProgress,
    recommendations: recommendations.slice(0, 4),
    recentDocuments,
    recentConversations,
    recentSummaries,
  });
});

export default router;
