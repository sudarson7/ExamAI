function buildMessages(systemInstruction, history, prompt) {
  const messages = [];
  if (systemInstruction) {
    messages.push({ role: 'system', content: systemInstruction });
  }
  for (const msg of history) {
    messages.push({
      role: msg.role === 'assistant' ? 'assistant' : 'user',
      content: msg.content,
    });
  }
  messages.push({ role: 'user', content: prompt });
  return messages;
}

export async function generateOpenAICompatText({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  prompt,
  history = [],
  extraHeaders = {},
}) {
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: buildMessages(systemInstruction, history, prompt),
      temperature: 0.4,
      stream: false,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`AI provider error (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

export async function streamOpenAICompatText({
  baseUrl,
  apiKey,
  model,
  systemInstruction,
  prompt,
  history = [],
  extraHeaders = {},
  onToken,
}) {
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      messages: buildMessages(systemInstruction, history, prompt),
      temperature: 0.4,
      stream: true,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`AI provider error (${res.status}): ${errBody.slice(0, 240)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        const token = parsed?.choices?.[0]?.delta?.content || '';
        if (token) {
          fullText += token;
          if (onToken) onToken(token);
        }
      } catch {
        // ignore partial JSON chunks
      }
    }
  }

  return fullText;
}
