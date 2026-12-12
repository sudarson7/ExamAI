import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { buildImportantQuestionsPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const questionSets = db
    .prepare(
      `SELECT gq.*, d.original_name AS document_name
       FROM generated_questions gq
       LEFT JOIN documents d ON d.id = gq.document_id
       WHERE gq.user_id = ?
       ORDER BY gq.created_at DESC`
    )
    .all(req.user.id);
  res.json({ questionSets });
});

router.post('/generate', async (req, res, next) => {
  try {
    const { documentId, language = 'en' } = req.body || {};
    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required.' });
    }

    const docs = getDocumentTextsForUser(req.user.id, [documentId]);
    if (docs.length === 0) {
      return res.status(404).json({ error: 'Processed study document not found.' });
    }

    const doc = docs[0];
    const prompt = buildImportantQuestionsPrompt(doc, language);
    const content = await generateAI({ user: req.user, prompt });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO generated_questions (id, user_id, document_id, content, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(id, req.user.id, doc.id, content, createdAt);

    const questionSet = db
      .prepare(
        `SELECT gq.*, d.original_name AS document_name
         FROM generated_questions gq
         LEFT JOIN documents d ON d.id = gq.document_id
         WHERE gq.id = ?`
      )
      .get(id);

    res.status(201).json({ questionSet });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', (req, res) => {
  const result = db
    .prepare('DELETE FROM generated_questions WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Question set not found.' });
  }
  res.json({ deleted: true });
});

export default router;
