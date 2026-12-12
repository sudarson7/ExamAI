import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;
    const todayIso = new Date().toISOString().slice(0, 10);

    const [
      docCountRow,
      convCountRow,
      sumCountRow,
      quizStats,
      evalStats,
      recentDocuments,
      recentConversations,
      recentSummaries,
      upcomingExamsRaw,
      activeMissionsRaw,
      syllabusRows,
    ] = await Promise.all([
      db.get('SELECT COUNT(*) AS count FROM documents WHERE user_id = ?', [userId]),
      db.get('SELECT COUNT(*) AS count FROM conversations WHERE user_id = ?', [userId]),
      db.get('SELECT COUNT(*) AS count FROM summaries WHERE user_id = ?', [userId]),
      db.get(
        'SELECT COUNT(*) AS count, AVG(percentage) AS avgScore FROM quiz_attempts WHERE user_id = ?',
        [userId]
      ),
      db.get(
        'SELECT COUNT(*) AS count, AVG(CASE WHEN max_marks > 0 THEN (estimated_marks * 100.0 / max_marks) ELSE 0 END) AS avgPct FROM answer_evaluations WHERE user_id = ?',
        [userId]
      ),
      db.all(
        `SELECT id, original_name, file_type, file_size, subject_name, status, error_message, word_count, created_at
         FROM documents WHERE user_id = ? ORDER BY created_at DESC LIMIT 5`,
        [userId]
      ),
      db.all(
        `SELECT id, title, updated_at FROM conversations
         WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5`,
        [userId]
      ),
      db.all(
        `SELECT s.id, s.summary_type, s.created_at, d.original_name AS document_name
         FROM summaries s
         LEFT JOIN documents d ON d.id = s.document_id
         WHERE s.user_id = ?
         ORDER BY s.created_at DESC LIMIT 5`,
        [userId]
      ),
      db.all(
        `SELECT id, subject_name, exam_date, hours_per_day FROM exam_schedules
         WHERE user_id = ? AND exam_date >= ? ORDER BY exam_date ASC LIMIT 5`,
        [userId, todayIso]
      ),
      db.all(
        `SELECT rt.*, es.subject_name
         FROM revision_tasks rt
         JOIN exam_schedules es ON es.id = rt.schedule_id
         WHERE rt.user_id = ? AND rt.completed = 0
         ORDER BY rt.plan_date ASC, CASE rt.priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END
         LIMIT 6`,
        [userId]
      ),
      db.all(
        'SELECT id, subject_name, units_json FROM syllabi WHERE user_id = ? ORDER BY updated_at DESC',
        [userId]
      ),
    ]);

    const documentsCount = Number(docCountRow?.count || 0);
    const conversationsCount = Number(convCountRow?.count || 0);
    const summariesCount = Number(sumCountRow?.count || 0);

    const upcomingExams = await Promise.all(
      upcomingExamsRaw.map(async (ex) => {
        const diffMs =
          new Date(`${ex.exam_date}T00:00:00Z`) - new Date(`${todayIso}T00:00:00Z`);
        const daysLeft = Math.max(0, Math.ceil(diffMs / 86400000));
        const counts = await db.get(
          'SELECT COUNT(*) AS total, SUM(CASE WHEN completed = 1 THEN 1 ELSE 0 END) AS done FROM revision_tasks WHERE schedule_id = ?',
          [ex.id]
        );
        return {
          ...ex,
          daysLeft,
          totalMissions: Number(counts?.total || 0),
          completedMissions: Number(counts?.done || 0),
        };
      })
    );

    const activeMissions = activeMissionsRaw.map((m) => ({
      ...m,
      completed: Boolean(m.completed),
    }));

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

    const quizCount = Number(quizStats?.count || 0);
    const evalCount = Number(evalStats?.count || 0);

    const readinessSignals = [];
    if (subjectProgress.length > 0) {
      const avgPrep =
        subjectProgress.reduce((s, p) => s + p.preparationPercent, 0) / subjectProgress.length;
      readinessSignals.push(avgPrep);
    }
    if (quizCount > 0) readinessSignals.push(Number(quizStats.avgScore));
    if (evalCount > 0) readinessSignals.push(Number(evalStats.avgPct));

    const examReadiness =
      readinessSignals.length > 0
        ? Math.round(readinessSignals.reduce((a, b) => a + b, 0) / readinessSignals.length)
        : null;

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
    if (quizCount === 0 && documentsCount > 0) {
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
        quizAttemptsCount: quizCount,
        averageQuizScore: quizCount > 0 ? Number(quizStats.avgScore) : null,
        evaluationsCount: evalCount,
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
  } catch (err) {
    next(err);
  }
});

export default router;
