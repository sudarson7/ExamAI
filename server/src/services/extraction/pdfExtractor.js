import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';
import { formatGeminiError, withGeminiRetry } from '../ai/geminiProvider.js';

const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

function renderPageWithMarker(pageData) {
  const renderOptions = {
    normalizeWhitespace: false,
    disableCombineTextItems: false,
  };
  return pageData.getTextContent(renderOptions).then((textContent) => {
    let lastY;
    let text = '';
    for (const item of textContent.items) {
      if (lastY === item.transform[5] || !lastY) {
        text += item.str;
      } else {
        text += '\n' + item.str;
      }
      lastY = item.transform[5];
    }
    const pageNum = (pageData.pageIndex || 0) + 1;
    const clean = text.trim();
    return clean ? `\n--- Page ${pageNum} ---\n${clean}\n` : '';
  });
}

function isScannedOrWatermarkOnly(text, numPages = 1) {
  const withoutMarkers = (text || '').replace(/---\s*Page\s+\d+\s*---/g, '').trim();
  if (!withoutMarkers || withoutMarkers.length < 30) return true;

  const words = withoutMarkers
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const uniqueWords = new Set(words.map((w) => w.toLowerCase()));
  if (uniqueWords.size < 15) return true;

  const avgWordsPerPage = words.length / Math.max(numPages, 1);
  if (words.length < 35 || avgWordsPerPage < 18) return true;

  return false;
}

async function withRetry(fn, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err?.message || '';
      const transient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!transient || i === retries) break;
      await new Promise((r) => setTimeout(r, 900 * (i + 1)));
    }
  }
  throw lastErr;
}

async function extractPdfWithGemini(buffer, numPages) {
  if (!env.geminiApiKey) {
    throw new Error(
      'This PDF appears to be a scanned or image-based PDF with no selectable text. Add a GEMINI_API_KEY in .env to enable automatic multimodal OCR for scanned PDFs.'
    );
  }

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
                  mimeType: 'application/pdf',
                  data: buffer.toString('base64'),
                },
              },
              {
                text: `Extract ALL study content verbatim from every page of this PDF (supporting English, Tamil, or bilingual content) in clean reading order.
Prefix each PDF page with "--- Page N ---" (starting at --- Page 1 ---).
Include all headings, numbered sections, paragraphs, bullet lists, tables, code/shell commands, and text inside screenshots or diagrams.
Omit ONLY repeating page headers/footers (such as book/chapter running headers, standalone page numbers, publisher footers like "TECHNICAL PUBLICATIONS® - an up-thrust for knowledge", and download watermarks like "lOMoARcPSD|...").
Do not summarize or skip any section. Output clean Markdown.`,
              },
            ],
          },
        ],
      })
    );
  } catch (err) {
    throw formatGeminiError(err);
  }

  const extracted = (response.text || '').trim();
  if (!extracted || extracted.length < 20) {
    throw new Error('Could not extract readable content from this PDF.');
  }

  return {
    text: extracted,
    method: `gemini-vision-pdf (${numPages || '?'} pages)`,
  };
}

export async function extractPdfText(filePath) {
  const buffer = await fs.readFile(filePath);

  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new Error('Invalid or corrupted PDF file.');
  }

  let parsedText = '';
  let numPages = 1;
  let pdfParseFailed = false;

  try {
    const data = await pdfParse(buffer, { pagerender: renderPageWithMarker });
    parsedText = (data?.text || '').replace(/\r\n/g, '\n').trim();
    numPages = data?.numpages || 1;
  } catch {
    pdfParseFailed = true;
  }

  if (!pdfParseFailed && !isScannedOrWatermarkOnly(parsedText, numPages)) {
    return {
      text: parsedText,
      method: `pdf-parse (${numPages} pages)`,
    };
  }

  return extractPdfWithGemini(buffer, numPages);
}
