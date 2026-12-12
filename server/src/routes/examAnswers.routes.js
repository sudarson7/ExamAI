import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';
import { buildExamAnswerPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

function hydrateAnswer(row) {
  let sources = [];
  try {
    sources = JSON.parse(row.sources_json || '[]');
  } catch {
    sources = [];
  }
  return {
    ...row,
    citations: Array.isArray(sources) ? sources : [],
  };
}

router.get('/', async (req, res, next) => {
  try {
    const rows = await db.all(
      `SELECT ea.*, d.original_name AS document_name
       FROM exam_answers ea
       LEFT JOIN documents d ON d.id = ea.document_id
       WHERE ea.user_id = ?
       ORDER BY ea.created_at DESC`,
      [req.user.id]
    );
    res.json({ answers: rows.map(hydrateAnswer) });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const { documentId, question, marks, language = 'en' } = req.body || {};
    const markNum = Number(marks);
    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required.' });
    }
    if (!question || typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ error: 'Exam question or topic is required.' });
    }
    if (![2, 5, 13, 16].includes(markNum)) {
      return res.status(400).json({ error: 'Marks must be 2, 5, 13, or 16.' });
    }

    const docs = await getDocumentTextsForUser(req.user.id, [documentId]);
    if (docs.length === 0) {
      return res.status(404).json({ error: 'Processed study document not found.' });
    }

    const doc = docs[0];
    const prompt = buildExamAnswerPrompt(doc, question.trim(), markNum, language);
    const raw = await generateAI({ user: req.user, prompt });

    let content = raw.trim();
    let citations = [];
    let missingInfo = '';

    const ansMatch = raw.match(
      /(?:===|---)\s*ANSWER\s*(?:===|---)\s*([\s\S]*?)(?=(?:===|---)\s*(?:CITATIONS|MISSING)\s*(?:===|---)|$)/i
    );
    const citMatch = raw.match(
      /(?:===|---)\s*CITATIONS\s*(?:===|---)\s*([\s\S]*?)(?=(?:===|---)\s*MISSING\s*(?:===|---)|$)/i
    );
    const missMatch = raw.match(/(?:===|---)\s*MISSING\s*(?:===|---)\s*([\s\S]*?)$/i);

    if (ansMatch) {
      content = ansMatch[1].trim();
      if (citMatch) {
        let citRaw = citMatch[1].trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
        const firstBracket = citRaw.indexOf('[');
        const lastBracket = citRaw.lastIndexOf(']');
        if (firstBracket !== -1 && lastBracket !== -1) {
          try {
            const arr = JSON.parse(citRaw.slice(firstBracket, lastBracket + 1));
            if (Array.isArray(arr)) {
              citations = arr
                .filter((c) => c && (c.location || c.excerpt))
                .map((c) => ({
                  location: String(c.location || 'Source').trim(),
                  documentName: String(c.documentName || doc.original_name).trim(),
                  excerpt: String(c.excerpt || '').trim(),
                }));
            }
          } catch {
            citations = [];
          }
        }
      }
      if (missMatch) {
        const cleanedMiss = missMatch[1].trim();
        if (cleanedMiss && !/^none\.?$/i.test(cleanedMiss)) {
          missingInfo = cleanedMiss;
        }
      }
    } else {
      try {
        const parsed = parseJsonResponse(raw);
        if (parsed && typeof parsed.answerMarkdown === 'string') {
          content = parsed.answerMarkdown.trim();
          citations = Array.isArray(parsed.citations) ? parsed.citations : [];
          missingInfo = String(parsed.missingInfo || '').trim();
        }
      } catch {
        content = raw.trim();
      }
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await db.run(
      `INSERT INTO exam_answers (id, user_id, document_id, marks, question, content, sources_json, missing_info, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        doc.id,
        markNum,
        question.trim(),
        content,
        JSON.stringify(citations),
        missingInfo,
        createdAt,
      ]
    );

    const row = await db.get(
      `SELECT ea.*, d.original_name AS document_name
       FROM exam_answers ea
       LEFT JOIN documents d ON d.id = ea.document_id
       WHERE ea.id = ?`,
      [id]
    );

    res.status(201).json({ answer: hydrateAnswer(row) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM exam_answers WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Exam answer not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
