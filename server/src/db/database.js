import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';

fs.mkdirSync(env.paths.dataDir, { recursive: true });
fs.mkdirSync(env.paths.uploadsDir, { recursive: true });

const dbPath = path.join(env.paths.dataDir, 'examai.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function ensureColumn(tableName, columnName, definition) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
}

function migrateExamAnswersFor13Marks() {
  const row = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'exam_answers'")
    .get();
  if (!row || !row.sql || row.sql.includes('13')) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec(`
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
  `);
  db.exec('PRAGMA foreign_keys = ON;');
}

export function initDatabase() {
  db.exec(`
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

  // Safe migrations for existing databases
  ensureColumn('documents', 'subject_name', "TEXT DEFAULT ''");
  ensureColumn('exam_answers', 'sources_json', "TEXT DEFAULT '[]'");
  ensureColumn('exam_answers', 'missing_info', "TEXT DEFAULT ''");
  migrateExamAnswersFor13Marks();
  ensureColumn('answer_evaluations', 'model_answer', "TEXT DEFAULT ''");
  ensureColumn('quizzes', 'test_mode', "TEXT DEFAULT 'mcq'");
  ensureColumn('quizzes', 'time_limit_minutes', 'INTEGER DEFAULT 0');
  ensureColumn('quizzes', 'unit_focus', "TEXT DEFAULT ''");
  ensureColumn('quiz_attempts', 'duration_seconds', 'INTEGER DEFAULT 0');
  ensureColumn('quiz_attempts', 'weak_topics_json', "TEXT DEFAULT '[]'");
  ensureColumn('quiz_attempts', 'recommendations_json', "TEXT DEFAULT '[]'");
  ensureColumn('revision_tasks', 'mission_code', "TEXT DEFAULT ''");
}

export function getDocumentTextsForUser(userId, documentIds = []) {
  if (!Array.isArray(documentIds) || documentIds.length === 0) return [];
  const placeholders = documentIds.map(() => '?').join(',');
  const stmt = db.prepare(`
    SELECT d.id, d.original_name, d.file_type, d.subject_name, et.content
    FROM documents d
    JOIN extracted_texts et ON et.document_id = d.id
    WHERE d.user_id = ? AND d.status = 'processed' AND d.id IN (${placeholders})
  `);
  return stmt.all(userId, ...documentIds);
}

export function getAllProcessedDocsForUser(userId) {
  return db
    .prepare(
      `SELECT d.id, d.original_name, d.file_type, d.subject_name, d.word_count, et.content
       FROM documents d
       JOIN extracted_texts et ON et.document_id = d.id
       WHERE d.user_id = ? AND d.status = 'processed'
       ORDER BY d.created_at DESC`
    )
    .all(userId);
}
