import { Router } from 'express';
import crypto from 'node:crypto';
import { db, getDocumentTextsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { buildSummaryPrompt } from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

const VALID_TYPES = new Set([
  'short',
  'detailed',
  'revision',
  'last_minute',
  'important_topics',
  'simplify',
  'concepts',
  'definitions',
  'bullets',
]);

router.get('/', async (req, res, next) => {
  try {
    const summaries = await db.all(
      `SELECT s.*, d.original_name AS document_name
       FROM summaries s
       LEFT JOIN documents d ON d.id = s.document_id
       WHERE s.user_id = ?
       ORDER BY s.created_at DESC`,
      [req.user.id]
    );
    res.json({ summaries });
  } catch (err) {
    next(err);
  }
});

router.post('/generate', async (req, res, next) => {
  try {
    const { documentId, summaryType = 'short', customFocus = '', language = 'en' } = req.body || {};
    if (!documentId) {
      return res.status(400).json({ error: 'documentId is required.' });
    }
    if (!VALID_TYPES.has(summaryType)) {
      return res.status(400).json({ error: 'Invalid summary type.' });
    }

    const docs = await getDocumentTextsForUser(req.user.id, [documentId]);
    if (docs.length === 0) {
      return res.status(404).json({ error: 'Processed study document not found.' });
    }

    const doc = docs[0];
    const prompt = buildSummaryPrompt(doc, summaryType, customFocus, language);
    const content = await generateAI({ user: req.user, prompt });

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    await db.run(
      `INSERT INTO summaries (id, user_id, document_id, summary_type, custom_focus, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user.id, doc.id, summaryType, String(customFocus), content, createdAt]
    );

    const summary = await db.get(
      `SELECT s.*, d.original_name AS document_name
       FROM summaries s
       LEFT JOIN documents d ON d.id = s.document_id
       WHERE s.id = ?`,
      [id]
    );

    res.status(201).json({ summary });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM summaries WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Summary not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
