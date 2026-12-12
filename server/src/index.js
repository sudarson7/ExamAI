import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { env } from './config/env.js';
import { db, initDatabase } from './db/database.js';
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

if (env.isProduction && process.env.EXAMAI_TEST_MODE !== '1' && !env.hasCustomJwtSecret) {
  throw new Error('JWT_SECRET must be set to a strong secret in production.');
}

await initDatabase();

const app = express();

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
      return callback(new Error(`CORS origin "${origin}" is not allowed.`));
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
  app.listen(env.port, () => {
    console.log(`ExamAI server listening on http://localhost:${env.port} (${db.mode})`);
  });
}

export default app;
