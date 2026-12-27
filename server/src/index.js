import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { env, validateProductionEnv } from './config/env.js';
import { db, initDatabase } from './db/database.js';
import { isR2Enabled } from './services/storage/storageService.js';
import { errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import documentsRoutes from './routes/documents.routes.js';
import chatRoutes from './routes/chat.routes.js';
import summariesRoutes from './routes/summaries.routes.js';
import examAnswersRoutes from './routes/examAnswers.routes.js';
import questionsRoutes from './routes/questions.routes.js';
import quizzesRoutes from './routes/quizzes.routes.js';
import historyRoutes from './routes/history.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import syllabusRoutes from './routes/syllabus.routes.js';
import evaluatorRoutes from './routes/evaluator.routes.js';
import plannerRoutes from './routes/planner.routes.js';
import voiceRoutes from './routes/voice.routes.js';

if (env.isProduction && process.env.EXAMAI_TEST_MODE !== '1') {
  const { warnings } = validateProductionEnv(env);
  for (const w of warnings) {
    console.warn(`[ExamAI Env Warning] ${w}`);
  }
}

await initDatabase();

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, '');
      if (env.clientUrls.includes('*') || env.clientUrls.includes(cleanOrigin)) {
        return callback(null, true);
      }
      if (!env.isProduction && cleanOrigin.startsWith('http://localhost:')) {
        return callback(null, true);
      }
      const corsErr = new Error(`CORS origin "${origin}" is not allowed.`);
      corsErr.statusCode = 403;
      return callback(corsErr);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (req, res, next) => {
  try {
    await db.get('SELECT 1 AS ok');
    res.json({
      status: 'ok',
      service: 'ExamAI API',
      database: db.mode,
      storage: isR2Enabled() ? 'cloudflare-r2' : 'local-disk',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/documents', documentsRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/summaries', summariesRoutes);
app.use('/api/exam-answers', examAnswersRoutes);
app.use('/api/questions', questionsRoutes);
app.use('/api/quizzes', quizzesRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/syllabus', syllabusRoutes);
app.use('/api/evaluator', evaluatorRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/voice', voiceRoutes);

// Serve built React frontend in production if present
if (fs.existsSync(env.paths.clientDistDir)) {
  app.use(express.static(env.paths.clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(env.paths.clientDistDir, 'index.html'));
  });
}

app.use(errorHandler);

if (process.env.EXAMAI_TEST_MODE !== '1') {
  const httpServer = app.listen(env.port, '0.0.0.0', () => {
    const storageMode = isR2Enabled() ? 'cloudflare-r2' : 'local-disk';
    console.log(
      `ExamAI server listening on http://0.0.0.0:${env.port} (db=${db.mode}, storage=${storageMode})`
    );
  });
  httpServer.requestTimeout = 120000;
  httpServer.headersTimeout = 65000;
  httpServer.keepAliveTimeout = 61000;
}

export default app;
