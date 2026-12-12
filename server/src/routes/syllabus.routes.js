import { Router } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
import { db, getAllProcessedDocsForUser } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadSingle } from '../middleware/upload.js';
import { extractTextFromFile } from '../services/extraction/index.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';
import {
  buildSyllabusCoveragePrompt,
  buildSyllabusParsePrompt,
} from '../services/ai/prompts.js';

const router = Router();
router.use(requireAuth);

function computeSyllabusStats(units = []) {
  let totalTopics = 0;
  let completedTopics = 0;
  let coveredTopics = 0;
  let partialTopics = 0;
  let missingTopics = 0;

  for (const unit of units) {
    for (const topic of unit.topics || []) {
      totalTopics += 1;
      if (topic.completed) completedTopics += 1;
      if (topic.status === 'covered') coveredTopics += 1;
      else if (topic.status === 'partial') partialTopics += 1;
      else missingTopics += 1;
    }
  }

  const materialCoveragePercent =
    totalTopics > 0
      ? Math.round(((coveredTopics + partialTopics * 0.5) / totalTopics) * 100)
      : 0;
  const preparationPercent =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    coveredTopics,
    partialTopics,
    missingTopics,
    materialCoveragePercent,
    preparationPercent,
  };
}

function hydrateSyllabus(row) {
  const units = JSON.parse(row.units_json || '[]');
  return {
    id: row.id,
    title: row.title,
    subject_name: row.subject_name,
    document_id: row.document_id,
    units,
    stats: computeSyllabusStats(units),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function runCoverageComparison(user, units) {
  const docs = await getAllProcessedDocsForUser(user.id);
  if (docs.length === 0) {
    return units.map((u) => ({
      ...u,
      topics: (u.topics || []).map((t) => ({
        ...t,
        status: t.status || 'missing',
        matchedDocuments: t.matchedDocuments || [],
        coverageNote: 'Upload study materials to check coverage for this topic.',
      })),
    }));
  }

  const prompt = buildSyllabusCoveragePrompt(units, docs);
  const raw = await generateAI({ user, prompt });
  const parsed = parseJsonResponse(raw, 'AI returned an invalid syllabus coverage format.');
  const resultMap = new Map();
  for (const r of parsed.results || []) {
    if (r?.topicId) resultMap.set(r.topicId, r);
  }

  return units.map((u) => ({
    ...u,
    topics: (u.topics || []).map((t) => {
      const match = resultMap.get(t.id);
      if (!match) return t;
      const status = ['covered', 'partial', 'missing'].includes(match.status)
        ? match.status
        : 'missing';
      return {
        ...t,
        status,
        matchedDocuments: Array.isArray(match.matchedDocuments) ? match.matchedDocuments : [],
        coverageNote: String(match.coverageNote || '').trim(),
      };
    }),
  }));
}

router.get('/', async (req, res, next) => {
  try {
    const rows = await db.all(
      'SELECT * FROM syllabi WHERE user_id = ? ORDER BY updated_at DESC',
      [req.user.id]
    );
    res.json({ syllabi: rows.map(hydrateSyllabus) });
  } catch (err) {
    next(err);
  }
});

router.post('/', uploadSingle, async (req, res, next) => {
  let tempFilePath = req.file?.path;
  try {
    let rawText = (req.body?.rawText || '').trim();
    let title = (req.body?.title || '').trim();

    if (req.file) {
      const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
      const extracted = await extractTextFromFile(req.file.path, ext);
      rawText = extracted.text;
      if (!title) title = req.file.originalname.replace(/\.[^.]+$/, '');
    }

    if (!rawText || rawText.length < 20) {
      return res.status(400).json({
        error: 'Please provide syllabus text (or upload a readable PDF, PPTX, or image syllabus).',
      });
    }

    const parsePrompt = buildSyllabusParsePrompt(rawText);
    const rawParsed = await generateAI({ user: req.user, prompt: parsePrompt });
    const structured = parseJsonResponse(
      rawParsed,
      'Could not structure the syllabus into units and topics. Please try clearer syllabus text.'
    );

    if (!Array.isArray(structured.units) || structured.units.length === 0) {
      return res.status(400).json({
        error: 'No units or topics could be identified in the syllabus.',
      });
    }

    let units = structured.units.map((u, uIdx) => ({
      id: `unit-${uIdx + 1}`,
      unitNumber: String(u.unitNumber || `Unit ${uIdx + 1}`),
      unitTitle: String(u.unitTitle || `Module ${uIdx + 1}`),
      topics: (u.topics || []).map((t, tIdx) => ({
        id: `u${uIdx + 1}-t${tIdx + 1}-${crypto.randomUUID().slice(0, 6)}`,
        title: String(t.title || t).trim(),
        keywords: Array.isArray(t.keywords) ? t.keywords : [],
        status: 'missing',
        matchedDocuments: [],
        coverageNote: '',
        completed: false,
      })),
    }));

    // Automatically compare against existing uploaded materials if available
    units = await runCoverageComparison(req.user, units);

    const subjectName = String(structured.subjectName || title || 'Course Syllabus').trim();
    const finalTitle = title || subjectName;
    const id = crypto.randomUUID();
    const now = new Date().toISOString();

    await db.run(
      `INSERT INTO syllabi (id, user_id, title, subject_name, document_id, raw_text, units_json, coverage_summary_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user.id,
        finalTitle,
        subjectName,
        rawText,
        JSON.stringify(units),
        JSON.stringify(computeSyllabusStats(units)),
        now,
        now,
      ]
    );

    const row = await db.get('SELECT * FROM syllabi WHERE id = ?', [id]);
    res.status(201).json({ syllabus: hydrateSyllabus(row) });
  } catch (err) {
    next(err);
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {});
    }
  }
});

router.post('/:id/analyze', async (req, res, next) => {
  try {
    const row = await db.get(
      'SELECT * FROM syllabi WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!row) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const currentUnits = JSON.parse(row.units_json || '[]');
    const updatedUnits = await runCoverageComparison(req.user, currentUnits);
    const now = new Date().toISOString();

    await db.run(
      `UPDATE syllabi SET units_json = ?, coverage_summary_json = ?, updated_at = ? WHERE id = ?`,
      [
        JSON.stringify(updatedUnits),
        JSON.stringify(computeSyllabusStats(updatedUnits)),
        now,
        row.id,
      ]
    );

    const updated = await db.get('SELECT * FROM syllabi WHERE id = ?', [row.id]);
    res.json({ syllabus: hydrateSyllabus(updated) });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/topics/:topicId', async (req, res, next) => {
  try {
    const row = await db.get(
      'SELECT * FROM syllabi WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (!row) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }

    const units = JSON.parse(row.units_json || '[]');
    let found = false;
    const completedOverride =
      typeof req.body?.completed === 'boolean' ? req.body.completed : null;

    for (const unit of units) {
      for (const topic of unit.topics || []) {
        if (topic.id === req.params.topicId) {
          topic.completed = completedOverride !== null ? completedOverride : !topic.completed;
          found = true;
        }
      }
    }

    if (!found) {
      return res.status(404).json({ error: 'Topic not found in syllabus.' });
    }

    const now = new Date().toISOString();
    await db.run(
      `UPDATE syllabi SET units_json = ?, coverage_summary_json = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(units), JSON.stringify(computeSyllabusStats(units)), now, row.id]
    );

    const updated = await db.get('SELECT * FROM syllabi WHERE id = ?', [row.id]);
    res.json({ syllabus: hydrateSyllabus(updated) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db.run(
      'DELETE FROM syllabi WHERE id = ? AND user_id = ?',
      [req.params.id, req.user.id]
    );
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Syllabus not found.' });
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
