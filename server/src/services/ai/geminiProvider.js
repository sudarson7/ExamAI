import { GoogleGenAI } from '@google/genai';

function extractErrorMessage(err) {
  const msg = err?.message || String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('401')) {
    return 'Invalid Gemini API key. Check GEMINI_API_KEY in your .env file.';
  }
  if (msg.includes('429') || msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('rate')) {
    return 'Gemini API free-tier rate limit reached. Please wait a moment and try again.';
  }
  if (msg.includes('503') || msg.includes('UNAVAILABLE')) {
    return 'Gemini model is temporarily busy (503). Please try again in a few seconds or switch model in Settings.';
  }
  return `Gemini API error: ${msg}`;
}

async function withRetry(fn, retries = 2) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err?.message || '';
      const transient = msg.includes('503') || msg.includes('UNAVAILABLE');
      if (!transient || i === retries) break;
      await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

export async function generateGeminiText({ apiKey, model, systemInstruction, prompt, history = [] }) {
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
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
    const response = await withRetry(() =>
      ai.models.generateContent({
        model,
        contents,
        config: systemInstruction ? { systemInstruction } : undefined,
      })
    );
    return response.text || '';
  } catch (err) {
    throw new Error(extractErrorMessage(err));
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
    throw new Error('GEMINI_API_KEY is not configured on the server.');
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
    const stream = await withRetry(() =>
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
    throw new Error(extractErrorMessage(err));
  }
}
