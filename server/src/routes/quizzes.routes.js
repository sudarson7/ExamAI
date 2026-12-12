import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';
import {
  buildArenaShortAnswerEvalPrompt,
  buildQuizPrompt,
} from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

const VALID_TEST_MODES = new Set(['mcq', 'short_answer', 'unit_test', 'mock_exam']);

function parseQuizPayload(rawText) {
  const parsed = parseJsonResponse(rawText, 'AI returned an invalid quiz format.');
  if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
    throw new Error('AI returned an invalid quiz format.');
  }

  const validQuestions = parsed.questions
    .filter((q) => q && typeof q.question === 'string')
    .map((q) => {
      const isShort =
        q.type === 'short_answer' || (!Array.isArray(q.options) && typeof q.modelAnswer === 'string');

      if (isShort) {
        return {
          type: 'short_answer',
          topic: String(q.topic || 'General').trim(),
          question: q.question.trim(),
          maxMarks: Number(q.maxMarks) > 0 ? Number(q.maxMarks) : 2,
          expectedKeyPoints: Array.isArray(q.expectedKeyPoints)
            ? q.expectedKeyPoints.map((k) => String(k).trim())
            : [],
          modelAnswer: String(q.modelAnswer || '').trim(),
          explanation: String(
            q.explanation || q.modelAnswer || 'Refer to your uploaded study material.'
          ).trim(),
        };
      }

      if (
        !Array.isArray(q.options) ||
        q.options.length !== 4 ||
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex > 3
      ) {
        return null;
      }

      return {
        type: 'mcq',
        topic: String(q.topic || 'General').trim(),
        question: q.question.trim(),
        options: q.options.map((o) => String(o).trim()),
        correctIndex: q.correctIndex,
        explanation: String(
          q.explanation || 'Refer to your uploaded study notes for details.'
        ).trim(),
      };
    })
    .filter(Boolean);

  if (validQuestions.length === 0) {
    throw new Error('No valid questions could be parsed from AI output.');
  }

  return {
    title: String(parsed.title || 'Practice Test').trim(),
    questions: validQuestions,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const [quizRows, attemptRows] = await Promise.all([
      db.all(
        `SELECT q.*, d.original_name AS document_name
         FROM quizzes q
         LEFT JOIN documents d ON d.id = q.document_id
         WHERE q.user_id = ?
         ORDER BY q.created_at DESC`,
        [req.user.id]
      ),
      db.all(
        `SELECT qa.*, q.title AS quiz_title, q.test_mode
         FROM quiz_attempts qa
         LEFT JOIN quizzes q ON q.id = qa.quiz_id
         WHERE qa.user_id = ?
         ORDER BY qa.created_at DESC`,
        [req.user.id]
      ),
    ]);

    const quizzes = quizRows.map((row) => ({
      id: row.id,
      document_id: row.document_id,
      document_name: row.document_name,
      title: row.title,
      difficulty: row.difficulty,
      test_mode: row.test_mode || 'mcq',
      time_limit_minutes: row.time_limit_minutes || 0,
      unit_focus: row.unit_focus || '',
      questions: JSON.parse(row.questions_json),
      created_at: row.created_at,
    }));

    const attempts = attemptRows.map((a) => ({
      id: a.id,
      quiz_id: a.quiz_id,
      quiz_title: a.quiz_title,
      test_mode: a.test_mode || 'mcq',
      score: a.score,
      total_questions: a.total_questions,
      percentage: a.percentage,
      duration_seconds: a.duration_seconds || 0,
      weak_topics: JSON.parse(a.weak_topics_json || '[]'),
      recommendations: JSON.parse(a.recommendations_json || '[]'),
      results: JSON.parse(a.results_json),
      created_at: a.created_at,
    }));

    res.json({ quizzes, attempts });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const {
      documentId,
      count = 5,
      difficulty = 'medium',
      testMode = 'mcq',
      timeLimitMinutes = 0,
      unitFocus = '',
    } = req.body || {};

    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required.' });
    }

    const cleanMode = VALID_TEST_MODES.has(testMode) ? testMode : 'mcq';
    const maxAllowed = cleanMode === 'mock_exam' ? 20 : 15;
    const defaultCount = cleanMode === 'mock_exam' ? 12 : 5;
    const qCount = Math.min(Math.max(Number(count) || defaultCount, 3), maxAllowed);
    const diff = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
    const timerMins = Math.min(Math.max(Number(timeLimitMinutes) || 0, 0), 180);

    const docs = await getDocumentTextsForUser(req.user.id, [documentId]);
    if (docs.length === 0) {
      return res.status(404).json({ error: 'Processed study document not found.' });
    }

    const doc = docs[0];
    const prompt = buildQuizPrompt(doc, qCount, diff, cleanMode, String(unitFocus || '').trim());
    const raw = await generateAI({ user: req.user, prompt });
    const parsed = parseQuizPayload(raw);

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const quizTitle = `${parsed.title} (${doc.original_name})`;

    await db.run(
      `INSERT INTO quizzes (id, user_id, document_id, title, difficulty, test_mode, time_limit_minutes, unit_focus, questions_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        doc.id,
        quizTitle,
        diff,
        cleanMode,
        timerMins,
        String(unitFocus || '').trim(),
        JSON.stringify(parsed.questions),
        createdAt,
      ]
    );

    res.status(201).json({
      quiz: {
        id,
        document_id: doc.id,
        document_name: doc.original_name,
        title: quizTitle,
        difficulty: diff,
        test_mode: cleanMode,
        time_limit_minutes: timerMins,
        unit_focus: String(unitFocus || '').trim(),
        questions: parsed.questions,
        created_at: createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/attempt', async (req, res, next) => {
  try {
    const { answers, durationSeconds = 0 } = req.body || {};
    const quizRow = await db.get(
      'SELECT * FROM quizzes WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (!quizRow) {
      return res.status(404).json({ error: 'Quiz not found.' });
    }

    const questions = JSON.parse(quizRow.questions_json);
    const userAnswers = answers && typeof answers === 'object' ? answers : {};

    // Grade short-answer questions via AI if any exist
    const shortItems = [];
    questions.forEach((q, idx) => {
      if (q.type === 'short_answer') {
        shortItems.push({
          questionIndex: idx,
          question: q.question,
          maxMarks: q.maxMarks || 2,
          expectedKeyPoints: q.expectedKeyPoints || [],
          modelAnswer: q.modelAnswer || '',
          studentAnswer: String(userAnswers[idx] || '').trim(),
        });
      }
    });

    const shortGradeMap = new Map();
    if (shortItems.length > 0) {
      const nonEmpty = shortItems.filter((s) => s.studentAnswer.length > 0);
      if (nonEmpty.length > 0) {
        const docs = await getDocumentTextsForUser(req.user.id, [quizRow.document_id]);
        const prompt = buildArenaShortAnswerEvalPrompt(nonEmpty, docs[0] || null);
        const rawEval = await generateAI({ user: req.user, prompt });
        const parsedEval = parseJsonResponse(rawEval, 'Failed to grade short answers.');
        for (const g of parsedEval.grades || []) {
          shortGradeMap.set(Number(g.questionIndex), g);
        }
      }
    }

    let score = 0;
    let totalPossible = 0;
    const weakTopicsSet = new Set();

    const results = questions.map((q, idx) => {
      if (q.type === 'short_answer') {
        const maxM = Number(q.maxMarks) || 2;
        totalPossible += maxM;
        const studentText = String(userAnswers[idx] || '').trim();
        const grade = shortGradeMap.get(idx);
        const awarded = studentText
          ? Math.min(Math.max(Number(grade?.awardedMarks) || 0, 0), maxM)
          : 0;
        const isCorrect = awarded >= maxM * 0.6;
        score += awarded;
        if (!isCorrect && q.topic) weakTopicsSet.add(q.topic);
        return {
          questionIndex: idx,
          type: 'short_answer',
          topic: q.topic || 'General',
          studentAnswer: studentText,
          awardedMarks: awarded,
          maxMarks: maxM,
          isCorrect,
          feedback:
            grade?.feedback ||
            (studentText ? q.explanation : 'No answer submitted for this question.'),
        };
      }

      totalPossible += 1;
      const selectedIndex = Number.isInteger(userAnswers[idx]) ? userAnswers[idx] : -1;
      const isCorrect = selectedIndex === q.correctIndex;
      if (isCorrect) score += 1;
      else if (q.topic) weakTopicsSet.add(q.topic);
      return {
        questionIndex: idx,
        type: 'mcq',
        topic: q.topic || 'General',
        selectedIndex,
        correctIndex: q.correctIndex,
        isCorrect,
      };
    });

    const totalQuestions = questions.length;
    const percentage = totalPossible > 0 ? Math.round((score / totalPossible) * 100) : 0;
    const weakTopics = [...weakTopicsSet];
    const recommendations =
      weakTopics.length > 0
        ? weakTopics.map((t) => `Revise "${t}" in Study Studio and practice 5-mark answers.`)
        : ['Strong performance! Proceed to timed Full-Length Mock Examination or next unit.'];

    const attemptId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await db.run(
      `INSERT INTO quiz_attempts
       (id, user_id, quiz_id, answers_json, results_json, score, total_questions, percentage, duration_seconds, weak_topics_json, recommendations_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attemptId,
        req.user.id,
        quizRow.id,
        JSON.stringify(userAnswers),
        JSON.stringify(results),
        score,
        totalPossible,
        percentage,
        Math.max(0, Number(durationSeconds) || 0),
        JSON.stringify(weakTopics),
        JSON.stringify(recommendations),
        createdAt,
      ]
    );

    res.status(201).json({
      attempt: {
        id: attemptId,
        quiz_id: quizRow.id,
        quiz_title: quizRow.title,
        test_mode: quizRow.test_mode || 'mcq',
        score,
        total_questions: totalPossible,
        question_count: totalQuestions,
        percentage,
        duration_seconds: Math.max(0, Number(durationSeconds) || 0),
        weak_topics: weakTopics,
        recommendations,
        results,
        created_at: createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM quizzes WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Test not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
