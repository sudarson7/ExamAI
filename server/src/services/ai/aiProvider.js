import { env } from '../../config/env.js';
import { generateGeminiText, streamGeminiText } from './geminiProvider.js';
import { generateOpenAICompatText, streamOpenAICompatText } from './openaiCompatProvider.js';

export const PROVIDER_CATALOG = {
  gemini: {
    label: 'Google Gemini (Free Tier)',
    models: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash', 'gemma-4'],
  },
  groq: {
    label: 'Groq (OpenAI-Compatible)',
    models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3-32b'],
    baseUrl: 'https://api.groq.com/openai/v1',
  },
  openrouter: {
    label: 'OpenRouter (Free Tier)',
    models: [
      'google/gemma-3-27b-it:free',
      'meta-llama/llama-3.3-70b-instruct:free',
      'mistralai/mistral-small-3.1-24b-instruct:free',
    ],
    baseUrl: 'https://openrouter.ai/api/v1',
  },
  'openai-compatible': {
    label: 'Custom / Local Ollama',
    models: ['llama3.2', 'qwen2.5:7b', 'mistral'],
  },
};

export function resolveAiConfig(user) {
  const provider = user?.ai_provider || env.aiProvider || 'gemini';
  const defaultModel = PROVIDER_CATALOG[provider]?.models?.[0] || env.aiModel;
  const model = user?.ai_model || (provider === env.aiProvider ? env.aiModel : defaultModel);

  let configured = false;
  if (provider === 'gemini') configured = Boolean(env.geminiApiKey);
  else if (provider === 'groq') configured = Boolean(env.groqApiKey);
  else if (provider === 'openrouter') configured = Boolean(env.openrouterApiKey);
  else if (provider === 'openai-compatible') configured = Boolean(env.customAiBaseUrl);

  return {
    provider,
    model,
    configured,
    providers: PROVIDER_CATALOG,
  };
}

function getProviderCredentials(provider) {
  if (provider === 'gemini') {
    if (!env.geminiApiKey) {
      throw new Error(
        'No Gemini API key configured. Add GEMINI_API_KEY to your .env file (free tier at aistudio.google.com) or switch provider in Settings.'
      );
    }
    return { type: 'gemini', apiKey: env.geminiApiKey };
  }

  if (provider === 'groq') {
    if (!env.groqApiKey) {
      throw new Error('GROQ_API_KEY is not set in your .env file.');
    }
    return {
      type: 'openai-compat',
      baseUrl: PROVIDER_CATALOG.groq.baseUrl,
      apiKey: env.groqApiKey,
    };
  }

  if (provider === 'openrouter') {
    if (!env.openrouterApiKey) {
      throw new Error('OPENROUTER_API_KEY is not set in your .env file.');
    }
    return {
      type: 'openai-compat',
      baseUrl: PROVIDER_CATALOG.openrouter.baseUrl,
      apiKey: env.openrouterApiKey,
      extraHeaders: { 'X-Title': 'ExamAI' },
    };
  }

  if (provider === 'openai-compatible') {
    if (!env.customAiBaseUrl) {
      throw new Error('CUSTOM_AI_BASE_URL is not set in your .env file.');
    }
    return {
      type: 'openai-compat',
      baseUrl: env.customAiBaseUrl,
      apiKey: env.customAiApiKey,
    };
  }

  throw new Error(`Unsupported AI provider "${provider}".`);
}

export async function generateAI({ user, overrideConfig, systemInstruction, prompt, history = [] }) {
  const resolved = overrideConfig || resolveAiConfig(user);
  const creds = getProviderCredentials(resolved.provider);

  if (creds.type === 'gemini') {
    return generateGeminiText({
      apiKey: creds.apiKey,
      model: resolved.model,
      systemInstruction,
      prompt,
      history,
    });
  }

  return generateOpenAICompatText({
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    model: resolved.model,
    systemInstruction,
    prompt,
    history,
    extraHeaders: creds.extraHeaders,
  });
}

export async function streamAI({
  user,
  overrideConfig,
  systemInstruction,
  prompt,
  history = [],
  onToken,
}) {
  const resolved = overrideConfig || resolveAiConfig(user);
  const creds = getProviderCredentials(resolved.provider);

  if (creds.type === 'gemini') {
    return streamGeminiText({
      apiKey: creds.apiKey,
      model: resolved.model,
      systemInstruction,
      prompt,
      history,
      onToken,
    });
  }

  return streamOpenAICompatText({
    baseUrl: creds.baseUrl,
    apiKey: creds.apiKey,
    model: resolved.model,
    systemInstruction,
    prompt,
    history,
    extraHeaders: creds.extraHeaders,
    onToken,
  });
}
