import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { extractTextFromFile } from '../services/extraction/index.js';
import {
  deleteStoredDocumentFile,
  persistUploadedDocument,
  streamStoredDocument,
  withStoredDocumentFile,
} from '../services/storage/storageService.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const docs = await db.all(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name,
              d.status, d.error_message, d.word_count, d.created_at,
              (SELECT COUNT(*) FROM summaries s WHERE s.document_id = d.id) AS summaries_count
       FROM documents d WHERE d.user_id = ? ORDER BY d.created_at DESC`,
      [req.user.id]
    );
    res.json({ documents: docs });
  } catch (err) {
    next(err);
  }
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
    const mimeType = req.file.mimetype || 'application/octet-stream';

    await db.run(
      `INSERT INTO documents
       (id, user_id, original_name, stored_name, file_path, file_type, mime_type, file_size, subject_name, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?)`,
      [
        docId,
        req.user.id,
        req.file.originalname,
        req.file.filename,
        req.file.path,
        ext,
        mimeType,
        req.file.size,
        subjectName,
        createdAt,
      ]
    );

    try {
      const { text, method } = await extractTextFromFile(req.file.path, ext);
      const wordCount = text.split(/\s+/).filter(Boolean).length;

      await db.run(
        `INSERT INTO extracted_texts (id, document_id, content, char_count, extraction_method, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), docId, text, text.length, method, createdAt]
      );

      await db.run(
        `UPDATE documents SET status = 'processed', word_count = ?, error_message = '' WHERE id = ?`,
        [wordCount, docId]
      );
    } catch (extractErr) {
      await db.run(
        `UPDATE documents SET status = 'failed', error_message = ? WHERE id = ?`,
        [extractErr.message || 'Text extraction failed.', docId]
      );
    }

    // Persist uploaded file to Cloudflare R2 if configured (otherwise keeps local path)
    try {
      const { storedPath } = await persistUploadedDocument({
        localFilePath: req.file.path,
        userId: req.user.id,
        storedName: req.file.filename,
        contentType: mimeType,
      });
      if (storedPath !== req.file.path) {
        await db.run('UPDATE documents SET file_path = ? WHERE id = ?', [storedPath, docId]);
      }
    } catch (storageErr) {
      console.error('[ExamAI R2 Upload Error]', storageErr.message);
    }

    const document = await db.get(
      `SELECT id, original_name, file_type, mime_type, file_size, subject_name, status, error_message, word_count, created_at
       FROM documents WHERE id = ?`,
      [docId]
    );

    res.status(201).json({ document });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const subjectName = String(req.body?.subjectName ?? '').trim();
    const result = await db.run(
      'UPDATE documents SET subject_name = ? WHERE id = ? AND user_id = ?',
      [subjectName, req.params.id, req.user.id]
    );

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const doc = await db.get(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name,
              d.status, d.error_message, d.word_count, d.created_at,
              (SELECT COUNT(*) FROM summaries s WHERE s.document_id = d.id) AS summaries_count
       FROM documents d WHERE d.id = ?`,
      [req.params.id]
    );
    res.json({ document: doc });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/file', async (req, res, next) => {
  try {
    const doc = await db.get(
      'SELECT * FROM documents WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    await streamStoredDocument(doc, res);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const doc = await db.get(
      `SELECT d.id, d.original_name, d.file_type, d.mime_type, d.file_size, d.subject_name, d.status, d.error_message, d.word_count, d.created_at,
              et.content AS extracted_text, et.extraction_method
       FROM documents d
       LEFT JOIN extracted_texts et ON et.document_id = d.id
       WHERE d.id = ? AND d.user_id = ?`,
      [req.params.id, req.user.id]
    );

    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const summaries = await db.all(
      'SELECT id, summary_type, content, created_at FROM summaries WHERE document_id = ? AND user_id = ? ORDER BY created_at DESC',
      [doc.id, req.user.id]
    );
    res.json({ document: { ...doc, summaries } });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/reprocess', async (req, res, next) => {
  try {
    const doc = await db.get(
      'SELECT * FROM documents WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    let extractedResult;
    try {
      extractedResult = await withStoredDocumentFile(doc, (localPath) =>
        extractTextFromFile(localPath, doc.file_type)
      );
    } catch (accessOrExtractErr) {
      if (accessOrExtractErr.statusCode === 404) {
        return res.status(404).json({ error: accessOrExtractErr.message });
      }
      await db.run(
        `UPDATE documents SET status = 'failed', error_message = ? WHERE id = ?`,
        [accessOrExtractErr.message || 'Text extraction failed.', doc.id]
      );
      extractedResult = null;
    }

    if (extractedResult) {
      const { text, method } = extractedResult;
      const wordCount = text.split(/\s+/).filter(Boolean).length;
      const now = new Date().toISOString();

      await db.run('DELETE FROM extracted_texts WHERE document_id = ?', [doc.id]);
      await db.run(
        `INSERT INTO extracted_texts (id, document_id, content, char_count, extraction_method, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), doc.id, text, text.length, method, now]
      );

      await db.run(
        `UPDATE documents SET status = 'processed', word_count = ?, error_message = '' WHERE id = ?`,
        [wordCount, doc.id]
      );
    }

    const updated = await db.get(
      `SELECT id, original_name, file_type, mime_type, file_size, subject_name, status, error_message, word_count, created_at
       FROM documents WHERE id = ?`,
      [doc.id]
    );

    res.json({ document: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const doc = await db.get(
      'SELECT id, file_path FROM documents WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );

    if (!doc) {
      return res.status(404).json({ error: 'Document not found.' });
    }

    await db.run('DELETE FROM documents WHERE id = ? AND user_id = ?', [doc.id, req.user.id]);
    await deleteStoredDocumentFile(doc);

    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
