import { GoogleGenAI } from '@google/genai';

function scrubSecrets(text = '') {
  return String(text)
    .replace(/AIza[0-9A-Za-z_-]{15,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]');
}

export function formatGeminiError(err) {
  const raw = scrubSecrets(err?.message || String(err || ''));
  const lower = raw.toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);

  let code = 502;
  let message = 'Gemini AI service encountered an unexpected error. Please try again.';

  if (
    status === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('unauthenticated') ||
    lower.includes('401')
  ) {
    code = 401;
    message =
      'Gemini API authentication failed (401). Please verify your server-side GEMINI_API_KEY configuration.';
  } else if (
    status === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('403')
  ) {
    code = 403;
    message =
      'Gemini API access denied (403). Please verify your GEMINI_API_KEY permissions and API access.';
  } else if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('rate')
  ) {
    code = 429;
    message =
      'Gemini API rate limit or free-tier quota reached (429). Please wait a moment and try again.';
  } else if (
    status === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('fetch failed')
  ) {
    code = 503;
    message =
      'Gemini AI service is temporarily unavailable (503). Please try again in a few seconds.';
  } else if (raw) {
    message = `Gemini AI error: ${raw.slice(0, 180)}`;
  }

  const formatted = new Error(message);
  formatted.statusCode = code;
  formatted.expose = true;
  return formatted;
}

export async function withGeminiRetry(fn, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const status = Number(err?.status || err?.statusCode || 0);
      const transient =
        status === 503 ||
        status === 429 ||
        msg.includes('503') ||
        msg.includes('unavailable') ||
        msg.includes('429');
      if (!transient || i === retries) break;
      await new Promise((r) => setTimeout(r, 850 * (i + 1)));
    }
  }
  throw lastErr;
}

export async function generateGeminiText({ apiKey, model, systemInstruction, prompt, history = [] }) {
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.statusCode = 503;
    err.expose = true;
    throw err;
  }
  const ai = new GoogleGenAI({ apiKey });

  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    { role: 'user', parts: [{ text: prompt }] },
  ];

  try {
    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model,
        contents,
        config: systemInstruction ? { systemInstruction } : undefined,
      })
    );
    return response.text || '';
  } catch (err) {
    throw formatGeminiError(err);
  }
}

export async function streamGeminiText({
  apiKey,
  model,
  systemInstruction,
  prompt,
  history = [],
  onToken,
}) {
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.');
    err.statusCode = 503;
    err.expose = true;
    throw err;
  }
  const ai = new GoogleGenAI({ apiKey });

  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    { role: 'user', parts: [{ text: prompt }] },
  ];

  try {
    const stream = await withGeminiRetry(() =>
      ai.models.generateContentStream({
        model,
        contents,
        config: systemInstruction ? { systemInstruction } : undefined,
      })
    );

    let fullText = '';
    for await (const chunk of stream) {
      const piece = chunk.text || '';
      if (piece) {
        fullText += piece;
        if (onToken) onToken(piece);
      }
    }
    return fullText;
  } catch (err) {
    throw formatGeminiError(err);
  }
}
