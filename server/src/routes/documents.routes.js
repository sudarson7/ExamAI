import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { extractTextFromFile } from '../services/extraction/index.js';

const router = Router();
router.use(requireAuth);

router.get('/', (req, res) => {
  const docs = db
    .prepare(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name,
              d.status, d.error_message, d.word_count, d.created_at,
              (SELECT COUNT(*) FROM summaries s WHERE s.document_id = d.id) AS summaries_count
       FROM documents d WHERE d.user_id = ? ORDER BY d.created_at DESC`
    )
    .all(req.user.id);
  res.json({ documents: docs });
});

router.post('/upload', uploadSingle, async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const docId = crypto.randomUUID();
    const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
    const subjectName = String(req.body?.subjectName || '').trim();
    const createdAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO documents
       (id, user_id, original_name, stored_name, file_path, file_type, mime_type, file_size, subject_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?)`
    ).run(
      docId,
      req.user.id,
      req.file.originalname,
      req.file.filename,
      req.file.path,
      ext,
      req.file.mimetype || 'application/octet-stream',
      req.file.size,
      subjectName,
      createdAt
    );

    try {
      const { text, method } = await extractTextFromFile(req.file.path, ext);
      const wordCount = text.split(/\s+/).filter(Boolean).length;

      db.prepare(
        `INSERT INTO extracted_texts (id, document_id, content, char_count, extraction_method, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), docId, text, text.length, method, createdAt);

      db.prepare(
        `UPDATE documents SET status = 'processed', word_count = ?, error_message = '' WHERE id = ?`
      ).run(wordCount, docId);
    } catch (extractErr) {
      db.prepare(
        `UPDATE documents SET status = 'failed', error_message = ? WHERE id = ?`
      ).run(extractErr.message || 'Text extraction failed.', docId);
    }

    const document = db
      .prepare(
        `SELECT id, original_name, file_type, mime_type, file_size, subject_name, status, error_message, word_count, created_at
         FROM documents WHERE id = ?`
      )
      .get(docId);

    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', (req, res) => {
  const subjectName = String(req.body?.subjectName ?? '').trim();
  const result = db
    .prepare('UPDATE documents SET subject_name = ? WHERE id = ? AND user_id = ?')
    .run(subjectName, req.params.id, req.user.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: 'Document not found.' });
  }
  const doc = db
    .prepare(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name,
              d.status, d.error_message, d.word_count, d.created_at,
              (SELECT COUNT(*) FROM summaries s WHERE s.document_id = d.id) AS summaries_count
       FROM documents d WHERE d.id = ?`
    )
    .get(req.params.id);
  res.json({ document: doc });
});

router.get('/:id', (req, res) => {
  const doc = db
    .prepare(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name, d.status, d.error_message, d.word_count, d.created_at,
              et.content AS extracted_text, et.extraction_method
       FROM documents d
       LEFT JOIN extracted_texts et ON et.document_id = d.id
       WHERE d.id = ? AND d.user_id = ?`
    )
    .get(req.params.id, req.user.id);

  if (!doc) {
    return res.status(404).json({ error: 'Document not found.' });
  }
  const summaries = db
    .prepare(
      'SELECT id, summary_type, content, created_at FROM summaries WHERE document_id = ? AND user_id = ? ORDER BY created_at DESC'
    )
    .all(doc.id, req.user.id);
  res.json({ document: { ...doc, summaries } });
});

router.post('/:id/reprocess', async (req, res, next) => {
  try {
    const doc = db
      .prepare('SELECT * FROM documents WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);

    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    try {
      const { text, method } = await extractTextFromFile(doc.file_path, doc.file_type);
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const now = new Date().toISOString();

      db.prepare('DELETE FROM extracted_texts WHERE document_id = ?').run(doc.id);
      db.prepare(
        `INSERT INTO extracted_texts (id, document_id, content, char_count, extraction_method, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), doc.id, text, text.length, method, now);

      db.prepare(
        `UPDATE documents SET status = 'processed', word_count = ?, error_message = '' WHERE id = ?`
      ).run(wordCount, doc.id);
    } catch (extractErr) {
      db.prepare(
        `UPDATE documents SET status = 'failed', error_message = ? WHERE id = ?`
      ).run(extractErr.message || 'Text extraction failed.', doc.id);
    }

    const updated = db
      .prepare(
        `SELECT id, original_name, file_type, mime_type, file_size, status, error_message, word_count, created_at
         FROM documents WHERE id = ?`
      )
      .get(doc.id);

    res.json({ document: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const doc = db
      .prepare('SELECT id, file_path FROM documents WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);

    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    db.prepare('DELETE FROM documents WHERE id = ? AND user_id = ?').run(doc.id, req.user.id);

    if (doc.file_path) {
      await fs.unlink(doc.file_path).catch(() => {});
    }

    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
