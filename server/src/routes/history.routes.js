import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const userId = req.user.id;

    const [
      chats,
      docs,
      summaries,
      examAnswers,
      questionSets,
      quizAttempts,
      evaluations,
      syllabi,
      schedules,
    ] = await Promise.all([
      db.all(
        `SELECT id AS refId, title, updated_at AS created_at, 'conversation' AS type, '' AS subtitle
         FROM conversations WHERE user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT id AS refId, original_name AS title, created_at, 'document' AS type,
                UPPER(file_type) || ' (' || status || ')' AS subtitle
         FROM documents WHERE user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT s.id AS refId, COALESCE(d.original_name, 'Summary') AS title, s.created_at,
                'summary' AS type, s.summary_type AS subtitle
         FROM summaries s LEFT JOIN documents d ON d.id = s.document_id
         WHERE s.user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT id AS refId, question AS title, created_at, 'exam_answer' AS type,
                marks || ' Marks' AS subtitle
         FROM exam_answers WHERE user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT gq.id AS refId, COALESCE(d.original_name, 'Question Bank') AS title, gq.created_at,
                'question_set' AS type, 'Study Questions' AS subtitle
         FROM generated_questions gq LEFT JOIN documents d ON d.id = gq.document_id
         WHERE gq.user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT qa.id AS refId, COALESCE(q.title, 'Practice Quiz') AS title, qa.created_at,
                'quiz_attempt' AS type, qa.score || '/' || qa.total_questions || ' (' || qa.percentage || '%)' AS subtitle
         FROM quiz_attempts qa LEFT JOIN quizzes q ON q.id = qa.quiz_id
         WHERE qa.user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT id AS refId, question AS title, created_at, 'evaluation' AS type,
                estimated_marks || '/' || max_marks || ' Marks (' || submission_type || ')' AS subtitle
         FROM answer_evaluations WHERE user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT id AS refId, title, updated_at AS created_at, 'syllabus' AS type,
                subject_name AS subtitle
         FROM syllabi WHERE user_id = ?`,
        [userId]
      ),
      db.all(
        `SELECT id AS refId, subject_name || ' Revision Plan' AS title, created_at,
                'planner' AS type, 'Exam: ' || exam_date AS subtitle
         FROM exam_schedules WHERE user_id = ?`,
        [userId]
      ),
    ]);

    const history = [
      ...chats,
      ...docs,
      ...summaries,
      ...examAnswers,
      ...questionSets,
      ...quizAttempts,
      ...evaluations,
      ...syllabi,
      ...schedules,
    ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    res.json({ history });
  } catch (err) {
    next(err);
  }
});

export default router;
