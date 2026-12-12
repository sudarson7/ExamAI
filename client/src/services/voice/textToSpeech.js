import { getLanguageConfig } from './languages';
import { API_BASE } from '../api';

/**
 * Strip Markdown syntax so speech output reads natural prose smoothly.
 */
export function cleanTextForSpeech(markdown = '') {
  return String(markdown)
    .replace(/```[\s\S]*?```/g, ' Code snippet shown on screen. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\|/g, ', ')
    .replace(/[-*_~]{3,}/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitIntoSpeechChunks(text, maxLen = 750) {
  const sentences = text.split(/(?<=[.!?।])\s+/);
  const chunks = [];
  let current = '';

  for (const s of sentences) {
    if (!s.trim()) continue;
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        const words = s.split(/\s+/);
        let sub = '';
        for (const w of words) {
          if ((sub + ' ' + w).trim().length <= maxLen) {
            sub = (sub + ' ' + w).trim();
          } else {
            if (sub) chunks.push(sub);
            sub = w;
          }
        }
        current = sub;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function containsTamil(text = '') {
  return /[\u0B80-\u0BFF]/.test(text);
}

function pickBrowserVoice(langPrefix) {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  if (voices.length === 0) return null;

  const exact = voices.find((v) =>
    v.lang.toLowerCase().startsWith(langPrefix.toLowerCase())
  );
  if (exact) return exact;

  if (langPrefix === 'en') {
    return (
      voices.find((v) => v.lang.toLowerCase().includes('en-in')) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
      null
    );
  }
  return null;
}

/**
 * Modular Bilingual Text-to-Speech Service (Tamil & English).
 * Primary: Server Neural TTS (/api/voice/speak via msedge-tts) for natural Tamil & English reading.
 * Fallback: Browser window.speechSynthesis when server audio is unavailable.
 */
class BilingualTTSService {
  constructor() {
    this.state = 'idle'; // 'idle' | 'speaking' | 'paused'
    this.activeId = null;
    this.queue = [];
    this.queueIndex = 0;
    this.listeners = new Set();
    this.cancelled = false;
    this.activeAudio = null;
    this.activeObjectUrl = null;
    this.abortController = null;
    this.mode = 'neural'; // 'neural' | 'browser'
  }

  isSupported() {
    return (
      typeof window !== 'undefined' &&
      (typeof Audio !== 'undefined' || 'speechSynthesis' in window)
    );
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const snapshot = { state: this.state, activeId: this.activeId };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  cleanupAudio() {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
    if (this.activeAudio) {
      this.activeAudio.onended = null;
      this.activeAudio.onerror = null;
      this.activeAudio.pause();
      this.activeAudio.src = '';
      this.activeAudio = null;
    }
    if (this.activeObjectUrl) {
      URL.revokeObjectURL(this.activeObjectUrl);
      this.activeObjectUrl = null;
    }
  }

  stop() {
    this.cancelled = true;
    this.queue = [];
    this.queueIndex = 0;
    this.state = 'idle';
    this.activeId = null;
    this.cleanupAudio();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.notify();
  }

  pause() {
    if (this.state !== 'speaking') return;
    if (this.mode === 'neural' && this.activeAudio) {
      this.activeAudio.pause();
      this.state = 'paused';
      this.notify();
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      this.state = 'paused';
      this.notify();
    }
  }

  resume() {
    if (this.state !== 'paused') return;
    if (this.mode === 'neural' && this.activeAudio) {
      this.activeAudio.play().catch(() => {});
      this.state = 'speaking';
      this.notify();
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      this.state = 'speaking';
      this.notify();
    }
  }

  async fetchNeuralAudioBlob(chunkText, language, signal) {
    const token = localStorage.getItem('examai_token');
    const res = await fetch(`${API_BASE}/voice/speak`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ text: chunkText, language }),
      signal,
    });
    if (!res.ok) {
      throw new Error('Neural TTS unavailable');
    }
    return res.blob();
  }

  playWithBrowserFallback(chunks, startIndex, language, rate, onEnd, onError) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.stop();
      onError?.('Speech synthesis is unavailable in this browser.');
      return;
    }

    this.mode = 'browser';
    const smallChunks = splitIntoSpeechChunks(chunks.slice(startIndex).join(' '), 210);
    this.queue = smallChunks;
    this.queueIndex = 0;

    const speakNextBrowser = () => {
      if (this.cancelled) return;
      if (this.queueIndex >= this.queue.length) {
        this.state = 'idle';
        this.activeId = null;
        this.notify();
        onEnd?.();
        return;
      }

      const chunk = this.queue[this.queueIndex];
      const detectedLang = containsTamil(chunk) ? 'ta' : language;
      const langConfig = getLanguageConfig(detectedLang);

      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = langConfig.sttLocale;
      utterance.rate = rate;

      const voice = pickBrowserVoice(langConfig.ttsLangPrefix);
      if (voice) utterance.voice = voice;

      utterance.onend = () => {
        if (this.cancelled) return;
        this.queueIndex += 1;
        speakNextBrowser();
      };

      utterance.onerror = (event) => {
        if (this.cancelled || event.error === 'interrupted' || event.error === 'canceled') {
          return;
        }
        this.state = 'idle';
        this.activeId = null;
        this.notify();
        onError?.(`Speech playback failed (${event.error}).`);
      };

      window.speechSynthesis.speak(utterance);
    };

    speakNextBrowser();
  }

  play(text, { id = 'default', language = 'en', rate = 1, onEnd, onError } = {}) {
    if (!this.isSupported()) {
      onError?.('Text-to-Speech is not supported in this browser.');
      return;
    }

    const cleaned = cleanTextForSpeech(text);
    if (!cleaned) {
      onError?.('No readable text to speak.');
      return;
    }

    this.stop();
    this.cancelled = false;
    this.mode = 'neural';
    this.activeId = id;
    this.state = 'speaking';
    this.queue = splitIntoSpeechChunks(cleaned, 750);
    this.queueIndex = 0;
    this.notify();

    let nextBlobPromise = null;

    const speakNextNeural = async () => {
      if (this.cancelled) return;
      if (this.queueIndex >= this.queue.length) {
        this.cleanupAudio();
        this.state = 'idle';
        this.activeId = null;
        this.notify();
        onEnd?.();
        return;
      }

      const idx = this.queueIndex;
      const chunk = this.queue[idx];
      const chunkLang = containsTamil(chunk) ? 'ta' : language;

      try {
        this.abortController = new AbortController();
        const blob = nextBlobPromise
          ? await nextBlobPromise
          : await this.fetchNeuralAudioBlob(chunk, chunkLang, this.abortController.signal);
        nextBlobPromise = null;

        if (this.cancelled) return;

        // Pre-fetch next chunk while current audio plays
        if (idx + 1 < this.queue.length) {
          const nextChunk = this.queue[idx + 1];
          const nextLang = containsTamil(nextChunk) ? 'ta' : language;
          nextBlobPromise = this.fetchNeuralAudioBlob(
            nextChunk,
            nextLang,
            this.abortController.signal
          ).catch(() => null);
        }

        const url = URL.createObjectURL(blob);
        this.activeObjectUrl = url;
        const audio = new Audio(url);
        audio.playbackRate = rate;
        this.activeAudio = audio;

        audio.onended = () => {
          if (this.cancelled) return;
          if (this.activeObjectUrl) {
            URL.revokeObjectURL(this.activeObjectUrl);
            this.activeObjectUrl = null;
          }
          this.queueIndex += 1;
          speakNextNeural();
        };

        audio.onerror = () => {
          if (this.cancelled) return;
          this.cleanupAudio();
          this.playWithBrowserFallback(this.queue, idx, language, rate, onEnd, onError);
        };

        await audio.play();
      } catch (err) {
        if (this.cancelled || err?.name === 'AbortError') return;
        this.cleanupAudio();
        this.playWithBrowserFallback(this.queue, idx, language, rate, onEnd, onError);
      }
    };

    speakNextNeural();
  }
}

export const ttsService = new BilingualTTSService();
