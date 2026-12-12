import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getAllProcessedDocsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';
import { buildRevisionPlanPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

function hydrateSchedule(row) {
  const tasks = db
    .prepare(
      'SELECT * FROM revision_tasks WHERE schedule_id = ? ORDER BY plan_date ASC, priority DESC'
    )
    .all(row.id)
    .map((t) => ({ ...t, completed: Boolean(t.completed) }));

  const total = tasks.length;
  const done = tasks.filter((t) => t.completed).length;

  return {
    ...row,
    tasks,
    progress: {
      total,
      completed: done,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
    },
  };
}

router.get('/', (req, res) => {
  const schedules = db
    .prepare('SELECT * FROM exam_schedules WHERE user_id = ? ORDER BY exam_date ASC')
    .all(req.user.id)
    .map(hydrateSchedule);
  res.json({ schedules });
});

router.post('/generate', async (req, res, next) => {
  try {
    const subjectName = String(req.body?.subjectName || '').trim();
    const examDate = String(req.body?.examDate || '').trim();
    const hoursPerDay = Math.min(Math.max(Number(req.body?.hoursPerDay || 3), 0.5), 14);
    const syllabusId = req.body?.syllabusId ? String(req.body.syllabusId) : null;
    const customTopics = String(req.body?.customTopics || '').trim();

    if (!subjectName) {
      return res.status(400).json({ error: 'Subject name is required.' });
    }
    if (!examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
      return res.status(400).json({ error: 'Please select a valid exam date (YYYY-MM-DD).' });
    }

    const today = new Date();
    const todayIso = today.toISOString().slice(0, 10);
    const targetDate = new Date(`${examDate}T00:00:00Z`);
    const todayUtc = new Date(`${todayIso}T00:00:00Z`);
    const diffDays = Math.ceil((targetDate - todayUtc) / (1000 * 60 * 60 * 24));

    if (diffDays < 1) {
      return res.status(400).json({ error: 'Exam date must be at least 1 day in the future.' });
    }

    const scheduledDays = Math.min(diffDays, 30);

    // Gather real study intelligence from syllabus, quiz performance, answer evaluations, and uploaded docs
    const incompleteTopics = [];
    if (syllabusId) {
      const syl = db
        .prepare('SELECT * FROM syllabi WHERE id = ? AND user_id = ?')
        .get(syllabusId, req.user.id);
      if (syl) {
        const units = JSON.parse(syl.units_json || '[]');
        for (const u of units) {
          for (const t of u.topics || []) {
            if (!t.completed) {
              incompleteTopics.push({
                unit: `${u.unitNumber}: ${u.unitTitle}`,
                topic: t.title,
                coverageStatus: t.status || 'missing',
              });
            }
          }
        }
      }
    }

    const weakEvaluations = db
      .prepare(
        `SELECT question, estimated_marks, max_marks, missing_concepts_json
         FROM answer_evaluations WHERE user_id = ? ORDER BY created_at DESC LIMIT 6`
      )
      .all(req.user.id)
      .filter((e) => e.max_marks > 0 && e.estimated_marks / e.max_marks < 0.7)
      .map((e) => ({
        question: e.question,
        score: `${e.estimated_marks}/${e.max_marks}`,
        missingConcepts: JSON.parse(e.missing_concepts_json || '[]'),
      }));

    const lowQuizzes = db
      .prepare(
        `SELECT q.title, qa.percentage FROM quiz_attempts qa
         JOIN quizzes q ON q.id = qa.quiz_id
         WHERE qa.user_id = ? AND qa.percentage < 75
         ORDER BY qa.created_at DESC LIMIT 5`
      )
      .all(req.user.id);

    const processedDocs = getAllProcessedDocsForUser(req.user.id).map((d) => d.original_name);

    const topicsContext = {
      incompleteSyllabusTopics: incompleteTopics,
      weakEvaluatedAnswers: weakEvaluations,
      lowScoringQuizzes: lowQuizzes,
      uploadedStudyDocuments: processedDocs,
      studentFocusNotes: customTopics,
    };

    const prompt = buildRevisionPlanPrompt({
      subjectName,
      examDate,
      todayDate: todayIso,
      daysCount: scheduledDays,
      hoursPerDay,
      topicsContext,
    });

    const raw = await generateAI({ user: req.user, prompt });
    const parsed = parseJsonResponse(raw, 'AI returned an invalid revision schedule format.');
    if (!Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
      throw new Error('No revision tasks could be generated.');
    }

    const scheduleId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO exam_schedules (id, user_id, syllabus_id, subject_name, exam_date, hours_per_day, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(scheduleId, req.user.id, syllabusId, subjectName, examDate, hoursPerDay, now);

    const insertTask = db.prepare(
      `INSERT INTO revision_tasks
       (id, user_id, schedule_id, plan_date, mission_code, unit_title, topic_title, priority, reason, estimated_minutes, completed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    );

    parsed.tasks.forEach((task, idx) => {
      const priority = ['high', 'medium', 'low'].includes(task.priority)
        ? task.priority
        : 'medium';
      const minutes = Math.min(Math.max(Number(task.estimatedMinutes) || 45, 15), 240);
      const missionCode = String(
        task.missionCode || `MISSION ${String(idx + 1).padStart(2, '0')}`
      ).trim();
      insertTask.run(
        crypto.randomUUID(),
        req.user.id,
        scheduleId,
        String(task.planDate || todayIso).slice(0, 10),
        missionCode,
        String(task.unitTitle || '').trim(),
        String(task.topicTitle || 'Study Topic').trim(),
        priority,
        String(task.reason || 'Exam preparation').trim(),
        minutes,
        now
      );
    });

    const created = db.prepare('SELECT * FROM exam_schedules WHERE id = ?').get(scheduleId);
    res.status(201).json({ schedule: hydrateSchedule(created) });
  } catch (err) {
    next(err);
  }
});

router.patch('/tasks/:taskId', (req, res) => {
  const existing = db
    .prepare('SELECT * FROM revision_tasks WHERE id = ? AND user_id = ?')
    .get(req.params.taskId, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: 'Revision task not found.' });
  }

  const nextCompleted =
    typeof req.body?.completed === 'boolean'
      ? req.body.completed
        ? 1
        : 0
      : existing.completed
      ? 0
      : 1;

  db.prepare('UPDATE revision_tasks SET completed = ? WHERE id = ?').run(
    nextCompleted,
    existing.id
  );

  const schedule = db
    .prepare('SELECT * FROM exam_schedules WHERE id = ?')
    .get(existing.schedule_id);
  res.json({ schedule: hydrateSchedule(schedule) });
});

router.delete('/schedules/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM exam_schedules WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Exam schedule not found.' });
  }
  res.json({ deleted: true });
});

export default router;
