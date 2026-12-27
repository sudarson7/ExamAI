import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { env } from '../config/env.js';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateAI } from '../services/ai/aiProvider.js';
import { formatGeminiError, withGeminiRetry } from '../services/ai/geminiProvider.js';
import { parseJsonResponse } from '../services/ai/jsonParser.js';

const router = Router();
router.use(requireAuth);

const audioUpload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      cb(null, env.paths.uploadsDir);
    },
    filename(req, file, cb) {
      const ext = path.extname(file.originalname || '.webm') || '.webm';
      cb(null, `voice-${Date.now()}-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 15 * 1024 * 1024 },
}).single('audio');

const LANGUAGE_LABELS = {
  en: 'English',
  ta: 'Tamil',
  tanglish: 'Tanglish (Tamil written in English Roman script mixed with English technical terms)',
};

/**
 * Fallback Speech-to-Text endpoint when browser SpeechRecognition is unavailable.
 * Uses Gemini multimodal audio transcription server-side (API key stays hidden).
 */
router.post('/transcribe', audioUpload, async (req, res, next) => {
  const tempPath = req.file?.path;
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Audio recording is required.' });
    }
    if (!env.geminiApiKey) {
      return res.status(503).json({
        error:
          'Browser SpeechRecognition is unavailable and server-side audio transcription requires GEMINI_API_KEY in .env.',
      });
    }

    const langCode = String(req.body?.language || 'en').toLowerCase();
    const langName = LANGUAGE_LABELS[langCode] || 'English';
    const buffer = await fs.readFile(req.file.path);
    const mimeType = req.file.mimetype || 'audio/webm';

    const ai = new GoogleGenAI({ apiKey: env.geminiApiKey });
    const model =
      env.aiModel && env.aiProvider === 'gemini' ? env.aiModel : 'gemini-3.5-flash-lite';

    let response;
    try {
      response = await withGeminiRetry(() =>
        ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: buffer.toString('base64') } },
                {
                  text: `Transcribe the spoken audio accurately in ${langName}. Output ONLY the exact spoken words without quotes, labels, or extra commentary. If the audio is silent or unintelligible, return an empty string.`,
                },
              ],
            },
          ],
        })
      );
    } catch (err) {
      throw formatGeminiError(err);
    }

    const transcript = (response.text || '').trim();
    if (!transcript) {
      return res.status(422).json({
        error: 'Could not hear any clear speech in the recording. Please try speaking closer to the microphone.',
      });
    }

    res.json({ transcript, language: langCode });
  } catch (err) {
    next(err);
  } finally {
    if (tempPath) {
      await fs.unlink(tempPath).catch(() => {});
    }
  }
});

/**
 * Evaluate a student's spoken quiz answer using the AI backend.
 * Handles both explicit option letters ("Option B", "2") and spoken concept descriptions.
 */
router.post('/quiz-evaluate', async (req, res, next) => {
  try {
    const {
      quizId,
      questionIndex,
      question,
      options,
      correctIndex,
      explanation,
      spokenAnswer,
      language = 'en',
    } = req.body || {};

    if (!question || !Array.isArray(options) || options.length !== 4) {
      return res.status(400).json({ error: 'Valid quiz question and 4 options are required.' });
    }
    if (!spokenAnswer || typeof spokenAnswer !== 'string' || !spokenAnswer.trim()) {
      return res.status(400).json({ error: 'Spoken answer transcript is required.' });
    }

    const langName = LANGUAGE_LABELS[language] || 'English';
    const prompt = `You are ExamAI's Voice Quiz Evaluator.

A student answered a multiple-choice quiz question verbally. Evaluate their spoken answer honestly.
They may have said the option letter (e.g., "A", "Option B", "second one"), the option text, or a spoken explanation of the answer.

QUESTION: "${question}"
OPTIONS:
0 (A): ${options[0]}
1 (B): ${options[1]}
2 (C): ${options[2]}
3 (D): ${options[3]}

CORRECT OPTION INDEX: ${correctIndex} (${String.fromCharCode(65 + Number(correctIndex))}: ${options[Number(correctIndex)]})
REFERENCE EXPLANATION: ${explanation || ''}

STUDENT'S SPOKEN ANSWER: "${spokenAnswer.trim()}"

Respond in ${langName} for \`spokenFeedback\` (concise, encouraging, natural to hear aloud in 1–2 sentences, stating whether it is correct and briefly explaining why if wrong).
Return ONLY valid JSON:
{
  "isCorrect": true,
  "matchedOptionIndex": 0,
  "spokenFeedback": "Natural spoken feedback in ${langName}."
}`;

    const raw = await generateAI({ user: req.user, prompt });
    const parsed = parseJsonResponse(raw, 'Could not evaluate spoken quiz answer.');

    const matchedOptionIndex =
      Number.isInteger(parsed.matchedOptionIndex) &&
      parsed.matchedOptionIndex >= 0 &&
      parsed.matchedOptionIndex <= 3
        ? parsed.matchedOptionIndex
        : -1;

    const isCorrect =
      typeof parsed.isCorrect === 'boolean'
        ? parsed.isCorrect
        : matchedOptionIndex === Number(correctIndex);

    res.json({
      quizId: quizId || null,
      questionIndex: Number(questionIndex || 0),
      isCorrect,
      matchedOptionIndex,
      correctIndex: Number(correctIndex),
      spokenFeedback: String(parsed.spokenFeedback || explanation || '').trim(),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Persist a completed Voice Quiz session attempt to quiz_attempts so scores appear in Study History & Dashboard.
 */
router.post('/quiz-complete', async (req, res, next) => {
  try {
    const { quizId, results = [] } = req.body || {};
    if (!quizId || !Array.isArray(results) || results.length === 0) {
      return res.status(400).json({ error: 'quizId and results array are required.' });
    }

    const quizRow = await db.get(
      'SELECT * FROM quizzes WHERE id = ? AND user_id = ?',
      [quizId, req.user.id]
    );
    if (!quizRow) {
      return res.status(404).json({ error: 'Quiz not found.' });
    }

    const questions = JSON.parse(quizRow.questions_json);
    const totalQuestions = questions.length;
    const score = results.filter((r) => Boolean(r.isCorrect)).length;
    const percentage = Math.round((score / totalQuestions) * 100);
    const attemptId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    await db.run(
      `INSERT INTO quiz_attempts
       (id, user_id, quiz_id, answers_json, results_json, score, total_questions, percentage, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attemptId,
        req.user.id,
        quizRow.id,
        JSON.stringify(results.map((r) => r.spokenAnswer || '')),
        JSON.stringify(results),
        score,
        totalQuestions,
        percentage,
        createdAt,
      ]
    );

    res.status(201).json({
      attempt: {
        id: attemptId,
        quiz_id: quizRow.id,
        quiz_title: quizRow.title,
        score,
        total_questions: totalQuestions,
        percentage,
        created_at: createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

const TTS_VOICES = {
  en: 'en-IN-NeerjaNeural',
  ta: 'ta-IN-PallaviNeural',
};

function cleanForNeuralTts(text = '') {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' Code snippet shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\|/g, ', ')
    .replace(/[-*_~]{3,}/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Bilingual Neural Text-to-Speech endpoint (English + Tamil).
 * Auto-selects Tamil neural voice when Tamil script is present so mixed
 * Tamil + English technical text is read naturally.
 */
router.post('/speak', async (req, res, next) => {
  try {
    const rawText = String(req.body?.text || '').trim();
    const language = String(req.body?.language || 'en').toLowerCase();

    const cleaned = cleanForNeuralTts(rawText).slice(0, 2800);
    if (!cleaned) {
      return res.status(400).json({ error: 'Text is required for speech synthesis.' });
    }

    const hasTamilScript = /[\u0B80-\u0BFF]/.test(cleaned);
    const voiceName =
      hasTamilScript || language === 'ta' ? TTS_VOICES.ta : TTS_VOICES[language] || TTS_VOICES.en;

    const tts = new MsEdgeTTS();
    await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleaned);

    const chunks = [];
    for await (const chunk of audioStream) {
      chunks.push(chunk);
    }
    const audioBuffer = Buffer.concat(chunks);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', audioBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(audioBuffer);
  } catch (err) {
    next(err);
  }
});

export default router;
