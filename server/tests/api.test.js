import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

process.env.EXAMAI_TEST_MODE = '1';

const { default: app } = await import('../src/index.js');
const { db, initDatabase } = await import('../src/db/database.js');
const { extractTextFromFile } = await import('../src/services/extraction/index.js');
const { env, validateProductionEnv } = await import('../src/config/env.js');
const { formatGeminiError } = await import('../src/services/ai/geminiProvider.js');
const {
  buildDocumentObjectKey,
  extractR2Key,
  isR2StoredPath,
  toR2StoredPath,
} = await import('../src/services/storage/storageService.js');

let server;
let baseUrl;
let authToken;
let testUserId;
let uploadedDocId;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (testUserId) {
    await db.run('DELETE FROM users WHERE id = ?', [testUserId]);
  }
  await new Promise((resolve) => server.close(resolve));
});

test('GET /api/health returns ok', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'ok');
  assert.ok(data.database);
  assert.ok(data.storage);
});

test('Protected routes reject unauthenticated requests', async () => {
  const res = await fetch(`${baseUrl}/api/documents`);
  assert.equal(res.status, 401);
});

test('User registration, login, and /auth/me flow', async () => {
  const email = `test-${crypto.randomUUID().slice(0, 8)}@examai.test`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test Student',
      email,
      password: 'password123',
      department: 'IT Year 3',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.ok(regData.token);
  assert.equal(regData.user.email, email);
  testUserId = regData.user.id;

  const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Duplicate',
      email,
      password: 'password123',
    }),
  });
  assert.equal(dupRes.status, 409);

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'password123' }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  authToken = loginData.token;

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(meRes.status, 200);
  const meData = await meRes.json();
  assert.equal(meData.user.id, testUserId);
});

test('PPTX upload and real text extraction workflow', async () => {
  // Create a real valid .pptx archive in memory
  const zip = new JSZip();
  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
     <p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
       <p:cSld><p:spTree><p:sp><p:txBody>
         <a:p><a:r><a:t>Database Normalization and BCNF</a:t></a:r></a:p>
         <a:p><a:r><a:t>Boyce-Codd Normal Form removes partial and transitive dependencies.</a:t></a:r></a:p>
       </p:txBody></p:sp></p:spTree></p:cSld>
     </p:sld>`
  );
  const pptxBuffer = await zip.generateAsync({ type: 'nodebuffer' });

  const form = new FormData();
  form.append(
    'file',
    new Blob([pptxBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    }),
    'dbms-unit3.pptx'
  );

  const uploadRes = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });

  assert.equal(uploadRes.status, 201);
  const uploadData = await uploadRes.json();
  assert.equal(uploadData.document.status, 'processed');
  assert.ok(uploadData.document.word_count >= 10);
  uploadedDocId = uploadData.document.id;

  const detailRes = await fetch(`${baseUrl}/api/documents/${uploadedDocId}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(detailRes.status, 200);
  const detailData = await detailRes.json();
  assert.match(detailData.document.extracted_text, /Boyce-Codd Normal Form/);

  // Verify authenticated original file retrieval
  const fileRes = await fetch(`${baseUrl}/api/documents/${uploadedDocId}/file`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(fileRes.status, 200);
  const downloadedBuf = Buffer.from(await fileRes.arrayBuffer());
  assert.ok(downloadedBuf.length >= 100);

  const unauthFileRes = await fetch(`${baseUrl}/api/documents/${uploadedDocId}/file`);
  assert.equal(unauthFileRes.status, 401);
});

test('Corrupt PDF fails honestly instead of faking success', async () => {
  const form = new FormData();
  form.append('file', new Blob(['not-a-real-pdf'], { type: 'application/pdf' }), 'broken.pdf');

  const res = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  assert.equal(data.document.status, 'failed');
  assert.ok(data.document.error_message.length > 0);

  // Clean up failed test doc
  await fetch(`${baseUrl}/api/documents/${data.document.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
});

test('Unsupported extension is rejected with 400', async () => {
  const form = new FormData();
  form.append('file', new Blob(['binary'], { type: 'application/octet-stream' }), 'script.exe');

  const res = await fetch(`${baseUrl}/api/documents/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
    body: form,
  });
  assert.equal(res.status, 400);
});

test('Quiz attempt grading and persistence work end-to-end', async () => {
  const quizId = crypto.randomUUID();
  const questions = [
    {
      question: 'What does BCNF stand for?',
      options: [
        'Boyce-Codd Normal Form',
        'Binary Coded Normal File',
        'Basic Column Normal Format',
        'Bounded Constraint Normal Form',
      ],
      correctIndex: 0,
      explanation: 'BCNF stands for Boyce-Codd Normal Form.',
    },
    {
      question: 'Which dependency violates 2NF?',
      options: ['Full dependency', 'Partial dependency', 'Trivial dependency', 'None'],
      correctIndex: 1,
      explanation: 'Partial dependency of a non-prime attribute on part of a candidate key violates 2NF.',
    },
  ];

  await db.run(
    `INSERT INTO quizzes (id, user_id, document_id, title, difficulty, questions_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      quizId,
      testUserId,
      uploadedDocId,
      'DBMS Quiz',
      'medium',
      JSON.stringify(questions),
      new Date().toISOString(),
    ]
  );

  const attemptRes = await fetch(`${baseUrl}/api/quizzes/${quizId}/attempt`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ answers: { 0: 0, 1: 0 } }),
  });
  assert.equal(attemptRes.status, 201);
  const attemptData = await attemptRes.json();
  assert.equal(attemptData.attempt.score, 1);
  assert.equal(attemptData.attempt.total_questions, 2);
  assert.equal(attemptData.attempt.percentage, 50);
});

test('Dashboard, History, Settings, and Document Deletion', async () => {
  const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dash = await dashRes.json();
  assert.equal(dash.stats.documentsCount, 1);
  assert.equal(dash.stats.quizAttemptsCount, 1);
  assert.equal(dash.stats.averageQuizScore, 50);

  const histRes = await fetch(`${baseUrl}/api/history`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(histRes.status, 200);
  const hist = await histRes.json();
  assert.ok(hist.history.length >= 2);

  const aiSettingsRes = await fetch(`${baseUrl}/api/settings/ai`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(aiSettingsRes.status, 200);

  const delRes = await fetch(`${baseUrl}/api/documents/${uploadedDocId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(delRes.status, 200);
});

test('OCR extractor module rejects unreadable empty buffer cleanly', async () => {
  const tmpFile = path.join(env.paths.uploadsDir, 'invalid-img.png');
  await fs.writeFile(tmpFile, Buffer.from('not-an-image'));
  await assert.rejects(() => extractTextFromFile(tmpFile, 'png'));
  await fs.unlink(tmpFile).catch(() => {});
});

test('Syllabus Intelligence topic progress tracking and deletion', async () => {
  const sylId = crypto.randomUUID();
  const units = [
    {
      id: 'unit-1',
      unitNumber: 'Unit 1',
      unitTitle: 'Relational Design',
      topics: [
        {
          id: 'topic-bcnf',
          title: 'BCNF Normalization',
          status: 'covered',
          matchedDocuments: ['dbms-unit3.pptx'],
          coverageNote: 'Covered on Slide 1',
          completed: false,
        },
        {
          id: 'topic-mv',
          title: 'Multivalued Dependencies',
          status: 'missing',
          matchedDocuments: [],
          coverageNote: 'Not in uploaded notes',
          completed: false,
        },
      ],
    },
  ];
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO syllabi (id, user_id, title, subject_name, raw_text, units_json, coverage_summary_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [sylId, testUserId, 'DBMS Syllabus', 'DBMS', 'Unit 1...', JSON.stringify(units), '{}', now, now]
  );

  const listRes = await fetch(`${baseUrl}/api/syllabus`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(listRes.status, 200);
  const listData = await listRes.json();
  assert.equal(listData.syllabi[0].stats.totalTopics, 2);
  assert.equal(listData.syllabi[0].stats.materialCoveragePercent, 50);

  const toggleRes = await fetch(`${baseUrl}/api/syllabus/${sylId}/topics/topic-bcnf`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ completed: true }),
  });
  assert.equal(toggleRes.status, 200);
  const toggled = await toggleRes.json();
  assert.equal(toggled.syllabus.stats.completedTopics, 1);
  assert.equal(toggled.syllabus.stats.preparationPercent, 50);

  const delRes = await fetch(`${baseUrl}/api/syllabus/${sylId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(delRes.status, 200);
});

test('Answer Evaluator input validation and persistence', async () => {
  const badRes = await fetch(`${baseUrl}/api/evaluator/evaluate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question: 'Explain BCNF', maxMarks: 5, answerText: 'short' }),
  });
  assert.equal(badRes.status, 400);

  const evalId = crypto.randomUUID();
  await db.run(
    `INSERT INTO answer_evaluations
     (id, user_id, document_id, question, max_marks, submission_type, extracted_answer, estimated_marks,
      rubric_json, missing_keywords_json, missing_concepts_json, improvements_json, feedback_summary, created_at)
     VALUES (?, ?, NULL, ?, ?, 'typed', ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      evalId,
      testUserId,
      'Explain BCNF',
      5,
      'BCNF removes transitive dependencies.',
      3,
      JSON.stringify([{ criterion: 'Definition', maxMarks: 2, awardedMarks: 2, comment: 'Good' }]),
      JSON.stringify(['superkey']),
      JSON.stringify(['Determinant condition X -> Y']),
      JSON.stringify(['State that X must be a superkey.']),
      'Good start, missing superkey rule.',
      new Date().toISOString(),
    ]
  );

  const getRes = await fetch(`${baseUrl}/api/evaluator`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(getRes.status, 200);
  const getData = await getRes.json();
  assert.equal(getData.evaluations.length, 1);
  assert.equal(getData.evaluations[0].estimated_marks, 3);
  assert.deepEqual(getData.evaluations[0].missing_keywords, ['superkey']);

  const delRes = await fetch(`${baseUrl}/api/evaluator/${evalId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(delRes.status, 200);
});

test('Smart Revision Planner validation, task completion, and cleanup', async () => {
  const pastRes = await fetch(`${baseUrl}/api/planner/generate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ subjectName: 'DBMS', examDate: '2020-01-01', hoursPerDay: 3 }),
  });
  assert.equal(pastRes.status, 400);

  const schId = crypto.randomUUID();
  const taskId = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.batch([
    {
      sql: `INSERT INTO exam_schedules (id, user_id, syllabus_id, subject_name, exam_date, hours_per_day, created_at)
            VALUES (?, ?, NULL, ?, ?, ?, ?)`,
      args: [schId, testUserId, 'DBMS', '2027-01-15', 3, now],
    },
    {
      sql: `INSERT INTO revision_tasks (id, user_id, schedule_id, plan_date, unit_title, topic_title, priority, reason, estimated_minutes, completed, created_at)
            VALUES (?, ?, ?, ?, ?, ?, 'high', 'Incomplete topic', 45, 0, ?)`,
      args: [taskId, testUserId, schId, '2027-01-10', 'Unit 1', 'BCNF', now],
    },
  ]);

  const toggleRes = await fetch(`${baseUrl}/api/planner/tasks/${taskId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ completed: true }),
  });
  assert.equal(toggleRes.status, 200);
  const toggleData = await toggleRes.json();
  assert.equal(toggleData.schedule.progress.completed, 1);
  assert.equal(toggleData.schedule.progress.percent, 100);

  const delRes = await fetch(`${baseUrl}/api/planner/schedules/${schId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(delRes.status, 200);
});

test('Voice endpoints validation and quiz-complete score persistence', async () => {
  const noAudioRes = await fetch(`${baseUrl}/api/voice/transcribe`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(noAudioRes.status, 400);

  const badEvalRes = await fetch(`${baseUrl}/api/voice/quiz-evaluate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ question: 'Test?', options: ['A', 'B'], spokenAnswer: 'A' }),
  });
  assert.equal(badEvalRes.status, 400);

  // Create a temp document & quiz to test quiz-complete persistence
  const tmpDocId = crypto.randomUUID();
  const tmpQuizId = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO documents (id, user_id, original_name, stored_name, file_path, file_type, mime_type, file_size, status, word_count, created_at)
     VALUES (?, ?, 'voice.pdf', 'voice.pdf', '/tmp/voice.pdf', 'pdf', 'application/pdf', 50, 'processed', 10, ?)`,
    [tmpDocId, testUserId, now]
  );

  await db.run(
    `INSERT INTO quizzes (id, user_id, document_id, title, difficulty, questions_json, created_at)
     VALUES (?, ?, ?, 'Voice Test Quiz', 'easy', ?, ?)`,
    [
      tmpQuizId,
      testUserId,
      tmpDocId,
      JSON.stringify([
        { question: 'Q1?', options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'Exp 1' },
        { question: 'Q2?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Exp 2' },
      ]),
      now,
    ]
  );

  const completeRes = await fetch(`${baseUrl}/api/voice/quiz-complete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      quizId: tmpQuizId,
      results: [
        { questionIndex: 0, spokenAnswer: 'Option A', isCorrect: true },
        { questionIndex: 1, spokenAnswer: 'Option C', isCorrect: false },
      ],
    }),
  });
  assert.equal(completeRes.status, 201);
  const completeData = await completeRes.json();
  assert.equal(completeData.attempt.score, 1);
  assert.equal(completeData.attempt.total_questions, 2);
  assert.equal(completeData.attempt.percentage, 50);

  const noSpeakRes = await fetch(`${baseUrl}/api/voice/speak`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text: '   ', language: 'ta' }),
  });
  assert.equal(noSpeakRes.status, 400);

  await db.run('DELETE FROM documents WHERE id = ?', [tmpDocId]);
});

test('ExamAI 2.0: document subject association, 13-mark schema, timed Arena weak topics, and Command Centre telemetry', async () => {
  const docId = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO documents (id, user_id, original_name, stored_name, file_path, file_type, mime_type, file_size, status, word_count, created_at)
     VALUES (?, ?, 'os-unit2.pdf', 'os.pdf', '/tmp/os.pdf', 'pdf', 'application/pdf', 120, 'processed', 50, ?)`,
    [docId, testUserId, now]
  );

  const patchRes = await fetch(`${baseUrl}/api/documents/${docId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ subjectName: 'Operating Systems' }),
  });
  assert.equal(patchRes.status, 200);
  const patchData = await patchRes.json();
  assert.equal(patchData.document.subject_name, 'Operating Systems');

  // Verify 13-mark CHECK constraint migration
  const ansId = crypto.randomUUID();
  await db.run(
    `INSERT INTO exam_answers (id, user_id, document_id, marks, question, content, created_at)
     VALUES (?, ?, ?, 13, 'Explain Deadlock Prevention', '### Deadlock Prevention', ?)`,
    [ansId, testUserId, docId, now]
  );

  // Verify timed mock exam attempt with weak-topic detection
  const quizId = crypto.randomUUID();
  await db.run(
    `INSERT INTO quizzes (id, user_id, document_id, title, difficulty, test_mode, time_limit_minutes, questions_json, created_at)
     VALUES (?, ?, ?, 'OS Mock Exam', 'medium', 'mock_exam', 20, ?, ?)`,
    [
      quizId,
      testUserId,
      docId,
      JSON.stringify([
        {
          type: 'mcq',
          topic: 'Deadlocks',
          question: 'Which condition is NOT a Coffman condition?',
          options: ['Mutual Exclusion', 'Hold and Wait', 'Preemption', 'Circular Wait'],
          correctIndex: 2,
          explanation: 'No Preemption is the Coffman condition.',
        },
        {
          type: 'mcq',
          topic: 'CPU Scheduling',
          question: 'Which scheduling algorithm gives minimum average waiting time?',
          options: ['FCFS', 'SJF', 'RR', 'Priority'],
          correctIndex: 1,
          explanation: 'SJF is provably optimal for average waiting time.',
        },
      ]),
      now,
    ]
  );

  const attRes = await fetch(`${baseUrl}/api/quizzes/${quizId}/attempt`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${authToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ answers: { 0: 0, 1: 1 }, durationSeconds: 95 }),
  });
  assert.equal(attRes.status, 201);
  const attData = await attRes.json();
  assert.equal(attData.attempt.duration_seconds, 95);
  assert.deepEqual(attData.attempt.weak_topics, ['Deadlocks']);
  assert.ok(attData.attempt.recommendations.length > 0);

  const dashRes = await fetch(`${baseUrl}/api/dashboard`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.equal(dashRes.status, 200);
  const dash = await dashRes.json();
  assert.ok(dash.stats.examReadiness !== null);
  assert.ok(Array.isArray(dash.recommendations));

  await db.run('DELETE FROM documents WHERE id = ?', [docId]);
});

test('Repeated initDatabase() is idempotent and preserves all 14 tables and indexes', async () => {
  await initDatabase();
  await initDatabase();
  const tables = await db.all(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
  );
  const tableNames = new Set(tables.map((t) => t.name));
  for (const expected of [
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
  ]) {
    assert.ok(tableNames.has(expected), `Missing table: ${expected}`);
  }

  const indexes = await db.all(
    "SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'"
  );
  const indexNames = new Set(indexes.map((i) => i.name));
  for (const expectedIdx of [
    'idx_documents_user_created',
    'idx_conversations_user_updated',
    'idx_messages_conv_created',
    'idx_summaries_user_doc',
    'idx_quiz_attempts_user_quiz',
    'idx_revision_tasks_user_completed',
  ]) {
    assert.ok(indexNames.has(expectedIdx), `Missing index: ${expectedIdx}`);
  }
});

test('Cloudflare R2 storage key formatting and fallback helpers work safely', () => {
  const key = buildDocumentObjectKey('user-1', '123-notes.pdf');
  assert.equal(key, 'documents/user-1/123-notes.pdf');
  const stored = toR2StoredPath(key);
  assert.equal(stored, 'r2://documents/user-1/123-notes.pdf');
  assert.equal(isR2StoredPath(stored), true);
  assert.equal(extractR2Key(stored), key);
  assert.equal(isR2StoredPath('/tmp/local.pdf'), false);
});

test('validateProductionEnv enforces production safety without breaking local development', () => {
  assert.doesNotThrow(() => validateProductionEnv({ isProduction: false }));
  assert.throws(
    () => validateProductionEnv({ isProduction: true, hasCustomJwtSecret: false }),
    /JWT_SECRET/
  );
  assert.throws(
    () =>
      validateProductionEnv({
        isProduction: true,
        hasCustomJwtSecret: true,
        tursoDatabaseUrl: 'libsql://example.turso.io',
        tursoAuthToken: '',
      }),
    /TURSO_AUTH_TOKEN/
  );
  const valid = validateProductionEnv({
    isProduction: true,
    hasCustomJwtSecret: true,
    tursoDatabaseUrl: '',
    r2Endpoint: '',
    r2AccessKeyId: '',
    r2SecretAccessKey: '',
    r2BucketName: '',
  });
  assert.equal(valid.warnings.length, 2);
});

test('formatGeminiError standardizes 401/403/429/503 without exposing API keys', () => {
  const e429 = formatGeminiError({ status: 429, message: 'Quota exceeded for AIzaSyDummySecretKey123456789' });
  assert.equal(e429.statusCode, 429);
  assert.equal(e429.expose, true);
  assert.match(e429.message, /quota|rate limit/i);
  assert.doesNotMatch(e429.message, /AIzaSyDummySecretKey/);

  const e401 = formatGeminiError(new Error('API_KEY_INVALID AIzaSyAnotherSecretKey987654'));
  assert.equal(e401.statusCode, 401);
  assert.equal(e401.expose, true);
  assert.doesNotMatch(e401.message, /AIzaSyAnotherSecretKey/);

  const e403 = formatGeminiError({ status: 403, message: 'PERMISSION_DENIED' });
  assert.equal(e403.statusCode, 403);
  assert.equal(e403.expose, true);

  const e503 = formatGeminiError(new Error('503 Service UNAVAILABLE'));
  assert.equal(e503.statusCode, 503);
  assert.equal(e503.expose, true);
});

test('CORS allows configured CLIENT_URL header on API responses', async () => {
  const res = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: env.clientUrl },
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), env.clientUrl);
});
