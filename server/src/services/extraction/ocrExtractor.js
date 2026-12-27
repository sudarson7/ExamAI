import fs from 'node:fs/promises';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';
import { formatGeminiError, withGeminiRetry } from '../ai/geminiProvider.js';

function detectImageMime(buffer) {
  if (!buffer || buffer.length < 8) {
    throw new Error('Image file is empty or corrupted.');
  }
  const isPng =
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47;
  const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  if (isPng) return 'image/png';
  if (isJpeg) return 'image/jpeg';
  throw new Error('Invalid or corrupted image file. Please upload a valid JPG or PNG image.');
}

async function extractWithGeminiVision(buffer, mimeType) {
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
              {
                inlineData: {
                  mimeType,
                  data: buffer.toString('base64'),
                },
              },
              {
                text: `Carefully transcribe ALL handwritten or printed study content from this image (supporting English, Tamil, and mixed Tamil-English notes) in accurate top-to-bottom reading order.
Preserve headings, numbered/bulleted lists, underlined keywords, mathematical formulas, symbols, and labeled diagram annotations cleanly in Markdown.
Do not invent missing words or add outside commentary; if a word is faint, use surrounding academic context carefully without fabricating new sentences. Output only the transcribed study content.`,
              },
            ],
          },
        ],
      })
    );
  } catch (err) {
    throw formatGeminiError(err);
  }

  const cleaned = (response.text || '').trim();
  if (!cleaned || cleaned.length < 5) {
    throw new Error('No readable text detected in this image.');
  }

  return {
    text: cleaned,
    method: 'gemini-vision-ocr',
  };
}

async function extractWithTesseract(filePath) {
  const cachePath = path.join(env.paths.dataDir, 'tessdata');
  await fs.mkdir(cachePath, { recursive: true });

  let workerError = null;
  let worker = null;

  try {
    worker = await createWorker('eng', 1, {
      cachePath,
      errorHandler: (err) => {
        workerError = err;
      },
    });

    if (workerError) {
      throw new Error(workerError.message || 'OCR initialization failed.');
    }

    const {
      data: { text, confidence },
    } = await worker.recognize(filePath);

    const cleaned = (text || '').replace(/\n{3,}/g, '\n\n').trim();
    if (!cleaned || cleaned.length < 5) {
      throw new Error(
        'OCR could not detect readable text in this image. Ensure the photo is well-lit, sharp, and upright.'
      );
    }

    return {
      text: cleaned,
      method: `tesseract-ocr (confidence: ${Math.round(confidence || 0)}%)`,
    };
  } finally {
    if (worker) {
      await worker.terminate().catch(() => {});
    }
  }
}

export async function extractImageOcrText(filePath) {
  const buffer = await fs.readFile(filePath);
  const mimeType = detectImageMime(buffer);

  // Prefer Gemini Vision OCR for handwritten notes & complex photos when key is configured
  let visionErr = null;
  if (env.geminiApiKey) {
    try {
      return await extractWithGeminiVision(buffer, mimeType);
    } catch (err) {
      visionErr = err;
      // Fall back to local Tesseract OCR if Vision request fails
    }
  }

  try {
    return await extractWithTesseract(filePath);
  } catch (err) {
    if (visionErr?.statusCode && [401, 403, 429, 503].includes(visionErr.statusCode)) {
      throw visionErr;
    }
    throw new Error(
      err?.message ||
        visionErr?.message ||
        'OCR text extraction failed. Ensure the image is clear and readable.'
    );
  }
}
