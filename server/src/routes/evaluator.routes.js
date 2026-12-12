import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { extractImageOcrText } from '../services/extraction/ocrExtractor.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';
import { buildAnswerEvaluationPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

function hydrateEvaluation(row) {
  return {
    id: row.id,
    document_id: row.document_id,
    document_name: row.document_name || null,
    question: row.question,
    max_marks: row.max_marks,
    submission_type: row.submission_type,
    extracted_answer: row.extracted_answer,
    estimated_marks: row.estimated_marks,
    rubric: JSON.parse(row.rubric_json || '[]'),
    missing_keywords: JSON.parse(row.missing_keywords_json || '[]'),
    missing_concepts: JSON.parse(row.missing_concepts_json || '[]'),
    improvements: JSON.parse(row.improvements_json || '[]'),
    model_answer: row.model_answer || '',
    feedback_summary: row.feedback_summary,
    created_at: row.created_at,
  };
}

router.get('/', async (req, res, next) => {
  try {
    const rows = await db.all(
      `SELECT ae.*, d.original_name AS document_name
       FROM answer_evaluations ae
       LEFT JOIN documents d ON d.id = ae.document_id
       WHERE ae.user_id = ?
       ORDER BY ae.created_at DESC`,
      [req.user.id]
    );
    res.json({ evaluations: rows.map(hydrateEvaluation) });
  } catch (err) {
    next(err);
  }
});

router.post('/evaluate', uploadSingle, async (req, res, next) => {
  const tempFilePath = req.file?.path;
  try {
    const question = String(req.body?.question || '').trim();
    const maxMarks = Number(req.body?.maxMarks || 5);
    const documentId = req.body?.documentId ? String(req.body.documentId).trim() : null;
    let studentAnswer = String(req.body?.answerText || '').trim();
    let submissionType = 'typed';

    if (!question) {
      return res.status(400).json({ error: 'Please enter the exam question being evaluated.' });
    }
    if (!Number.isFinite(maxMarks) || maxMarks < 1 || maxMarks > 100) {
      return res.status(400).json({ error: 'Maximum marks must be between 1 and 100.' });
    }

    if (req.file) {
      const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
      if (!['jpg', 'jpeg', 'png'].includes(ext)) {
        return res.status(400).json({
          error: 'Handwritten answer evaluation accepts JPG or PNG images.',
        });
      }
      const ocrResult = await extractImageOcrText(req.file.path);
      studentAnswer = ocrResult.text;
      submissionType = 'handwritten_image';
    }

    if (!studentAnswer || studentAnswer.length < 10) {
      return res.status(400).json({
        error: 'Please type your answer or upload a clear photo of your handwritten answer.',
      });
    }

    let sourceDoc = null;
    if (documentId) {
      const docs = await getDocumentTextsForUser(req.user.id, [documentId]);
      if (docs.length === 0) {
        return res.status(404).json({ error: 'Selected reference document not found.' });
      }
      sourceDoc = docs[0];
    }

    const prompt = buildAnswerEvaluationPrompt({
      question,
      maxMarks,
      studentAnswer,
      sourceDoc,
    });

    const raw = await generateAI({ user: req.user, prompt });
    const parsed = parseJsonResponse(raw, 'AI evaluator returned an invalid response format.');

    const estimatedMarks = Math.min(
      Math.max(Number(parsed.estimatedMarks) || 0, 0),
      maxMarks
    );
    const rubric = Array.isArray(parsed.rubric) ? parsed.rubric : [];
    const missingKeywords = Array.isArray(parsed.missingKeywords) ? parsed.missingKeywords : [];
    const missingConcepts = Array.isArray(parsed.missingConcepts) ? parsed.missingConcepts : [];
    const improvements = Array.isArray(parsed.improvements) ? parsed.improvements : [];
    const modelAnswer = String(parsed.modelAnswer || '').trim();
    const feedbackSummary = String(parsed.feedbackSummary || '').trim();

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await db.run(
      `INSERT INTO answer_evaluations
       (id, user_id, document_id, question, max_marks, submission_type, extracted_answer, estimated_marks,
        rubric_json, missing_keywords_json, missing_concepts_json, improvements_json, model_answer, feedback_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        sourceDoc ? sourceDoc.id : null,
        question,
        maxMarks,
        submissionType,
        studentAnswer,
        estimatedMarks,
        JSON.stringify(rubric),
        JSON.stringify(missingKeywords),
        JSON.stringify(missingConcepts),
        JSON.stringify(improvements),
        modelAnswer,
        feedbackSummary,
        createdAt,
      ]
    );

    const row = await db.get(
      `SELECT ae.*, d.original_name AS document_name
       FROM answer_evaluations ae
       LEFT JOIN documents d ON d.id = ae.document_id
       WHERE ae.id = ?`,
      [id]
    );

    res.status(201).json({ evaluation: hydrateEvaluation(row) });
  } catch (err) {
    next(err);
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {});
    }
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM answer_evaluations WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Evaluation not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
