import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

fs.mkdirSync(env.paths.uploadsDir, { recursive: true });

function normalizeArgs(params = []) {
  return params.map((value) => (value === undefined ? null : value));
}

function toPlainRow(row) {
  if (!row || typeof row !== 'object') return undefined;
  return { ...row };
}

function createDatabaseAdapter() {
  if (env.tursoDatabaseUrl) {
    const client = createClient({
      url: env.tursoDatabaseUrl,
      authToken: env.tursoAuthToken || undefined,
    });

    return {
      mode: 'turso-libsql',
      async get(sql, params = []) {
        const res = await client.execute({ sql, args: normalizeArgs(params) });
        return toPlainRow(res.rows?.[0]);
      },
      async all(sql, params = []) {
        const res = await client.execute({ sql, args: normalizeArgs(params) });
        return (res.rows || []).map(toPlainRow);
      },
      async run(sql, params = []) {
        const res = await client.execute({ sql, args: normalizeArgs(params) });
        return {
          changes: Number(res.rowsAffected || 0),
          lastInsertRowid: res.lastInsertRowid ?? null,
        };
      },
      async execMany(sql) {
        await client.executeMultiple(sql);
      },
      async batch(statements = []) {
        if (!Array.isArray(statements) || statements.length === 0) return [];
        const formatted = statements.map((stmt) =>
          typeof stmt === 'string'
            ? { sql: stmt, args: [] }
            : { sql: stmt.sql, args: normalizeArgs(stmt.args || []) }
        );
        return client.batch(formatted, 'write');
      },
    };
  }

  fs.mkdirSync(env.paths.dataDir, { recursive: true });
  const dbPath = path.join(env.paths.dataDir, 'examai.sqlite');
  const localDb = new DatabaseSync(dbPath);
  localDb.exec('PRAGMA foreign_keys = ON;');
  localDb.exec('PRAGMA journal_mode = WAL;');

  return {
    mode: 'sqlite-local',
    async get(sql, params = []) {
      const row = localDb.prepare(sql).get(...normalizeArgs(params));
      return toPlainRow(row);
    },
    async all(sql, params = []) {
      const rows = localDb.prepare(sql).all(...normalizeArgs(params));
      return rows.map(toPlainRow);
    },
    async run(sql, params = []) {
      const res = localDb.prepare(sql).run(...normalizeArgs(params));
      return {
        changes: Number(res.changes || 0),
        lastInsertRowid: res.lastInsertRowid ?? null,
      };
    },
    async execMany(sql) {
      localDb.exec(sql);
    },
    async batch(statements = []) {
      if (!Array.isArray(statements) || statements.length === 0) return [];
      localDb.exec('BEGIN TRANSACTION;');
      try {
        const results = [];
        for (const stmt of statements) {
          const sql = typeof stmt === 'string' ? stmt : stmt.sql;
          const args = typeof stmt === 'string' ? [] : normalizeArgs(stmt.args || []);
          const r = localDb.prepare(sql).run(...args);
          results.push({
            changes: Number(r.changes || 0),
            lastInsertRowid: r.lastInsertRowid ?? null,
          });
        }
        localDb.exec('COMMIT;');
        return results;
      } catch (err) {
        localDb.exec('ROLLBACK;');
        throw err;
      }
    },
  };
}

export const db = createDatabaseAdapter();

export function isTursoMode() {
  return db.mode === 'turso-libsql';
}

async function ensureColumn(tableName, columnName, definition) {
  const cols = await db.all(`PRAGMA table_info(${tableName})`);
  if (!cols.some((c) => c.name === columnName)) {
    await db.execMany(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
  }
}

async function migrateExamAnswersFor13Marks() {
  const row = await db.get(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'exam_answers'"
  );
  if (!row || !row.sql || row.sql.includes('13')) return;

  await db.execMany(`
    PRAGMA foreign_keys = OFF;
    BEGIN TRANSACTION;
    CREATE TABLE exam_answers_new (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      document_id TEXT NOT NULL,
      marks INTEGER NOT NULL CHECK(marks IN (2, 5, 13, 16)),
      question TEXT NOT NULL,
      content TEXT NOT NULL,
      sources_json TEXT DEFAULT '[]',
      missing_info TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
    );
    INSERT INTO exam_answers_new (id, user_id, document_id, marks, question, content, sources_json, missing_info, created_at)
    SELECT id, user_id, document_id, marks, question, content,
           COALESCE(sources_json, '[]'), COALESCE(missing_info, ''), created_at
    FROM exam_answers;
    DROP TABLE exam_answers;
    ALTER TABLE exam_answers_new RENAME TO exam_answers;
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
}

let initPromise = null;

export async function initDatabase() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    await db.execMany(`
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        department TEXT DEFAULT '',
        ai_provider TEXT DEFAULT '',
        ai_model TEXT DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        original_name TEXT NOT NULL,
        stored_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_type TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        file_size INTEGER NOT NULL,
        subject_name TEXT DEFAULT '',
        status TEXT NOT NULL DEFAULT 'processing',
        error_message TEXT DEFAULT '',
        word_count INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS extracted_texts (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL UNIQUE,
        content TEXT NOT NULL,
        char_count INTEGER NOT NULL DEFAULT 0,
        extraction_method TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        document_ids TEXT DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS summaries (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        document_id TEXT NOT NULL,
        summary_type TEXT NOT NULL,
        custom_focus TEXT DEFAULT '',
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS exam_answers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        document_id TEXT NOT NULL,
        marks INTEGER NOT NULL CHECK(marks IN (2, 5, 13, 16)),
        question TEXT NOT NULL,
        content TEXT NOT NULL,
        sources_json TEXT DEFAULT '[]',
        missing_info TEXT DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS generated_questions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        document_id TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS quizzes (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        document_id TEXT NOT NULL,
        title TEXT NOT NULL,
        difficulty TEXT NOT NULL DEFAULT 'medium',
        test_mode TEXT NOT NULL DEFAULT 'mcq',
        time_limit_minutes INTEGER NOT NULL DEFAULT 0,
        unit_focus TEXT DEFAULT '',
        questions_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS quiz_attempts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        quiz_id TEXT NOT NULL,
        answers_json TEXT NOT NULL,
        results_json TEXT NOT NULL,
        score REAL NOT NULL,
        total_questions INTEGER NOT NULL,
        percentage REAL NOT NULL,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        weak_topics_json TEXT DEFAULT '[]',
        recommendations_json TEXT DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS syllabi (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        subject_name TEXT NOT NULL DEFAULT '',
        document_id TEXT,
        raw_text TEXT NOT NULL,
        units_json TEXT NOT NULL DEFAULT '[]',
        coverage_summary_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS answer_evaluations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        document_id TEXT,
        question TEXT NOT NULL,
        max_marks INTEGER NOT NULL,
        submission_type TEXT NOT NULL CHECK(submission_type IN ('typed', 'handwritten_image')),
        extracted_answer TEXT NOT NULL,
        estimated_marks REAL NOT NULL,
        rubric_json TEXT NOT NULL DEFAULT '[]',
        missing_keywords_json TEXT NOT NULL DEFAULT '[]',
        missing_concepts_json TEXT NOT NULL DEFAULT '[]',
        improvements_json TEXT NOT NULL DEFAULT '[]',
        model_answer TEXT DEFAULT '',
        feedback_summary TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS exam_schedules (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        syllabus_id TEXT,
        subject_name TEXT NOT NULL,
        exam_date TEXT NOT NULL,
        hours_per_day REAL NOT NULL DEFAULT 3,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (syllabus_id) REFERENCES syllabi(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS revision_tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        schedule_id TEXT NOT NULL,
        plan_date TEXT NOT NULL,
        mission_code TEXT DEFAULT '',
        unit_title TEXT NOT NULL DEFAULT '',
        topic_title TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'medium',
        reason TEXT NOT NULL DEFAULT '',
        estimated_minutes INTEGER NOT NULL DEFAULT 45,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (schedule_id) REFERENCES exam_schedules(id) ON DELETE CASCADE
      );
    `);

    // Safe idempotent migrations for existing databases
    await ensureColumn('documents', 'subject_name', "TEXT DEFAULT ''");
    await ensureColumn('exam_answers', 'sources_json', "TEXT DEFAULT '[]'");
    await ensureColumn('exam_answers', 'missing_info', "TEXT DEFAULT ''");
    await migrateExamAnswersFor13Marks();
    await ensureColumn('answer_evaluations', 'model_answer', "TEXT DEFAULT ''");
    await ensureColumn('quizzes', 'test_mode', "TEXT DEFAULT 'mcq'");
    await ensureColumn('quizzes', 'time_limit_minutes', 'INTEGER DEFAULT 0');
    await ensureColumn('quizzes', 'unit_focus', "TEXT DEFAULT ''");
    await ensureColumn('quiz_attempts', 'duration_seconds', 'INTEGER DEFAULT 0');
    await ensureColumn('quiz_attempts', 'weak_topics_json', "TEXT DEFAULT '[]'");
    await ensureColumn('quiz_attempts', 'recommendations_json', "TEXT DEFAULT '[]'");
    await ensureColumn('revision_tasks', 'mission_code', "TEXT DEFAULT ''");

    // Non-destructive performance indexes for user/foreign-key lookups
    await db.execMany(`
      CREATE INDEX IF NOT EXISTS idx_documents_user_created ON documents(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON conversations(user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON messages(conversation_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_summaries_user_doc ON summaries(user_id, document_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exam_answers_user_created ON exam_answers(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_generated_questions_user_created ON generated_questions(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_quizzes_user_created ON quizzes(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_quiz_attempts_user_quiz ON quiz_attempts(user_id, quiz_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_syllabi_user_updated ON syllabi(user_id, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_answer_evaluations_user_created ON answer_evaluations(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exam_schedules_user_date ON exam_schedules(user_id, exam_date ASC);
      CREATE INDEX IF NOT EXISTS idx_revision_tasks_schedule_plan ON revision_tasks(schedule_id, plan_date ASC);
      CREATE INDEX IF NOT EXISTS idx_revision_tasks_user_completed ON revision_tasks(user_id, completed, plan_date ASC);
    `);
  })();

  try {
    await initPromise;
  } catch (err) {
    initPromise = null;
    throw err;
  }
}

export async function getDocumentTextsForUser(userId, documentIds = []) {
  if (!Array.isArray(documentIds) || documentIds.length === 0) return [];
  const placeholders = documentIds.map(() => '?').join(',');
  return db.all(
    `SELECT d.id, d.original_name, d.file_type, d.subject_name, et.content
     FROM documents d
     JOIN extracted_texts et ON et.document_id = d.id
     WHERE d.user_id = ? AND d.status = 'processed' AND d.id IN (${placeholders})`,
    [userId, ...documentIds]
  );
}

export async function getAllProcessedDocsForUser(userId) {
  return db.all(
    `SELECT d.id, d.original_name, d.file_type, d.subject_name, d.word_count, et.content
     FROM documents d
     JOIN extracted_texts et ON et.document_id = d.id
     WHERE d.user_id = ? AND d.status = 'processed'
     ORDER BY d.created_at DESC`,
    [userId]
  );
}
