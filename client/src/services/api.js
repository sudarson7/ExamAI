const rawApiOrigin = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const API_BASE = rawApiOrigin
  ? rawApiOrigin.endsWith('/api')
    ? rawApiOrigin
    : `${rawApiOrigin}/api`
  : '/api';

function getHeaders(extra = {}) {
  const token = localStorage.getItem('examai_token');
  const headers = { ...extra };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function handleResponse(res) {
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message =
      (typeof data === 'object' && (data?.error || data?.message)) ||
      (typeof data === 'string' && data) ||
      `Request failed (${res.status})`;
    const error = new Error(message);
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

export const api = {
  async get(path) {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async post(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: getHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async put(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'PUT',
      headers: getHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async patch(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'PATCH',
      headers: getHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
    return handleResponse(res);
  },

  async delete(path) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'DELETE',
      headers: getHeaders(),
    });
    return handleResponse(res);
  },

  async postForm(path, formData) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: getHeaders(),
      body: formData,
    });
    return handleResponse(res);
  },

  uploadFile(path, file, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}${path}`);
      const token = localStorage.getItem('examai_token');
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable && onProgress) {
          const percent = Math.round((event.loaded / event.total) * 100);
          onProgress(percent);
        }
      });

      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(data);
          } else {
            const err = new Error(data.error || data.message || `Upload failed (${xhr.status})`);
            err.status = xhr.status;
            err.data = data;
            reject(err);
          }
        } catch {
          reject(new Error(`Upload failed (${xhr.status})`));
        }
      };

      xhr.onerror = () => reject(new Error('Network error while uploading file'));

      const formData = new FormData();
      formData.append('file', file);
      xhr.send(formData);
    });
  },

  async downloadFile(path, fallbackName = 'document') {
    const res = await fetch(`${API_BASE}${path}`, {
      headers: getHeaders(),
    });
    if (!res.ok) {
      await handleResponse(res);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  async streamPost(path, body, { onToken, onMeta, onDone, onError, signal }) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: getHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
      signal,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || errData.message || `Stream request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const processBlock = (block) => {
      const lines = block.split(/\r?\n/);
      let eventType = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) return;
      try {
        const parsed = JSON.parse(dataStr);
        if (eventType === 'token' && onToken) onToken(parsed.text || '');
        else if (eventType === 'meta' && onMeta) onMeta(parsed);
        else if (eventType === 'done' && onDone) onDone(parsed);
        else if (eventType === 'error') {
          const err = new Error(parsed.error || 'AI generation failed');
          if (onError) onError(err);
          else throw err;
        }
      } catch (parseErr) {
        if (eventType === 'error') throw parseErr;
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: true });
      }

      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() || '';
      for (const block of events) {
        processBlock(block);
      }

      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) {
          processBlock(buffer);
        }
        break;
      }
    }
  },
};
