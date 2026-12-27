import { DatabaseSync } from 'node:sqlite';
import { createClient } from '@libsql/client';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../src/config/env.js';

const isDryRun = process.argv.includes('--dry-run');

// Foreign-key safe insertion order (parents before children)
const TABLES_IN_ORDER = [
  'users',
  'documents',
  'extracted_texts',
  'conversations',
  'messages',
  'summaries',
  'exam_answers',
  'generated_questions',
  'quizzes',
  'quiz_attempts',
  'syllabi',
  'answer_evaluations',
  'exam_schedules',
  'revision_tasks',
];

const SCHEMA_SQL = `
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
`;

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function createTimestampedSnapshot(sourceDbPath) {
  const snapshotDir = path.join(env.paths.dataDir, 'backups');
  fs.mkdirSync(snapshotDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destDir = path.join(snapshotDir, `pre-turso-migration-${stamp}`);
  fs.mkdirSync(destDir, { recursive: true });

  for (const suffix of ['', '-wal', '-shm']) {
    const src = `${sourceDbPath}${suffix}`;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(destDir, path.basename(src)));
    }
  }
  return destDir;
}

async function run() {
  const sourceDbPath = path.join(env.paths.dataDir, 'examai.sqlite');
  if (!fs.existsSync(sourceDbPath)) {
    throw new Error(`Local SQLite database not found at ${sourceDbPath}`);
  }

  const walPath = `${sourceDbPath}-wal`;
  const hasWal = fs.existsSync(walPath);
  const walSize = hasWal ? fs.statSync(walPath).size : 0;

  console.log(`Source SQLite: ${sourceDbPath}`);
  console.log(`WAL present: ${hasWal}${hasWal ? ` (${walSize} bytes)` : ''}`);

  // Open local SQLite directly (node:sqlite transparently includes WAL frames)
  const localDb = new DatabaseSync(sourceDbPath);
  localDb.exec('PRAGMA foreign_keys = ON;');

  const sourceData = {};
  const sourceCounts = {};
  for (const table of TABLES_IN_ORDER) {
    const rows = localDb.prepare(`SELECT * FROM ${table}`).all();
    sourceData[table] = rows;
    sourceCounts[table] = rows.length;
  }

  console.log('\nSource SQLite row counts:');
  for (const table of TABLES_IN_ORDER) {
    console.log(`  - ${table}: ${sourceCounts[table]}`);
  }

  if (isDryRun) {
    console.log('\n[Dry Run] No Turso connection or writes performed. Local SQLite left untouched.');
    return;
  }

  if (!env.tursoDatabaseUrl || !env.tursoAuthToken) {
    console.error(
      '\nMissing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN. Configure them in .env or environment variables before running live migration.'
    );
    process.exitCode = 1;
    return;
  }

  const backupDir = createTimestampedSnapshot(sourceDbPath);
  console.log(`\nLocal SQLite + WAL snapshot saved to: ${backupDir}`);

  const target = createClient({
    url: env.tursoDatabaseUrl,
    authToken: env.tursoAuthToken,
  });

  await target.executeMultiple(SCHEMA_SQL);

  const beforeCounts = {};
  for (const table of TABLES_IN_ORDER) {
    const res = await target.execute(`SELECT COUNT(*) AS c FROM ${table}`);
    beforeCounts[table] = Number(res.rows[0]?.c || 0);
  }

  console.log('\nMigrating rows idempotently (INSERT OR IGNORE) in FK dependency order...');
  for (const table of TABLES_IN_ORDER) {
    const rows = sourceData[table];
    if (rows.length === 0) continue;

    const cols = Object.keys(rows[0]);
    const colList = cols.join(', ');
    const placeholders = cols.map(() => '?').join(', ');
    const sql = `INSERT OR IGNORE INTO ${table} (${colList}) VALUES (${placeholders})`;

    for (const chunk of chunkArray(rows, 25)) {
      const statements = chunk.map((row) => ({
        sql,
        args: cols.map((c) => (row[c] === undefined ? null : row[c])),
      }));
      await target.batch(statements, 'write');
    }
  }

  console.log('\nPost-migration verification:');
  let mismatch = false;
  for (const table of TABLES_IN_ORDER) {
    const res = await target.execute(`SELECT COUNT(*) AS c FROM ${table}`);
    const after = Number(res.rows[0]?.c || 0);
    const ok = after >= sourceCounts[table];
    if (!ok) mismatch = true;
    console.log(
      `  - ${table}: source=${sourceCounts[table]}, turso_before=${beforeCounts[table]}, turso_after=${after} ${
        ok ? '[OK]' : '[MISMATCH]'
      }`
    );
  }

  if (mismatch) {
    throw new Error('One or more Turso tables have fewer rows than local SQLite source.');
  }

  console.log('\nTurso migration verified successfully. Local SQLite database was not modified or deleted.');
}

run().catch((err) => {
  console.error('\nMigration failed:', err.message);
  process.exit(1);
});
