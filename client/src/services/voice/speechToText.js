import { api } from '../api';
import { getLanguageConfig } from './languages';

export function getSpeechCapabilities() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const hasMediaRecorder =
    typeof window.MediaRecorder !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  return {
    hasNativeRecognition: Boolean(SpeechRec),
    hasRecorderFallback: hasMediaRecorder,
    supported: Boolean(SpeechRec || hasMediaRecorder),
  };
}

function mapMicError(codeOrName, fallbackMsg) {
  const key = String(codeOrName || '').toLowerCase();
  if (key.includes('not-allowed') || key.includes('permission')) {
    return 'Microphone access was denied. Enable microphone permission in your browser settings and try again.';
  }
  if (key.includes('audio-capture') || key.includes('notfound')) {
    return 'No working microphone was detected on this device.';
  }
  if (key.includes('no-speech')) {
    return 'No speech was detected. Please speak clearly into your microphone and try again.';
  }
  if (key.includes('network')) {
    return 'Browser speech service network error. Switching to server transcription fallback.';
  }
  return fallbackMsg || 'Could not capture speech. Please try again.';
}

/**
 * Modular Speech-to-Text controller supporting:
 * 1) Browser SpeechRecognition (real-time interim + final transcripts)
 * 2) MediaRecorder -> /api/voice/transcribe server fallback
 */
export function createSpeechRecognizer({
  language = 'en',
  onInterim,
  onFinal,
  onStatusChange,
  onError,
}) {
  const langConfig = getLanguageConfig(language);
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let recognition = null;
  let mediaRecorder = null;
  let mediaStream = null;
  let audioChunks = [];
  let stoppedManually = false;
  let finalBuffer = '';

  const cleanupStream = () => {
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => t.stop());
      mediaStream = null;
    }
  };

  const startRecorderFallback = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      onStatusChange?.('idle');
      onError?.('Your browser does not support voice recording or speech recognition.');
      return;
    }

    try {
      mediaStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      mediaRecorder = mimeType
        ? new MediaRecorder(mediaStream, { mimeType })
        : new MediaRecorder(mediaStream);

      audioChunks = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        cleanupStream();
        if (audioChunks.length === 0) {
          onStatusChange?.('idle');
          return;
        }
        onStatusChange?.('processing');
        try {
          const blob = new Blob(audioChunks, {
            type: mediaRecorder.mimeType || 'audio/webm',
          });
          const formData = new FormData();
          formData.append('audio', blob, 'recording.webm');
          formData.append('language', langConfig.code);

          const data = await api.postForm('/voice/transcribe', formData);
          if (data.transcript) {
            onFinal?.(data.transcript);
          }
        } catch (err) {
          onError?.(err.message || 'Audio transcription failed.');
        } finally {
          onStatusChange?.('idle');
        }
      };

      mediaRecorder.start();
      onStatusChange?.('recording');
    } catch (err) {
      cleanupStream();
      onStatusChange?.('idle');
      onError?.(mapMicError(err?.name || err?.message, err?.message));
    }
  };

  const start = async () => {
    stoppedManually = false;
    finalBuffer = '';

    if (!SpeechRec) {
      await startRecorderFallback();
      return;
    }

    // Ensure mic permission explicitly before starting SpeechRecognition
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const testStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        testStream.getTracks().forEach((t) => t.stop());
      } catch (permErr) {
        onStatusChange?.('idle');
        onError?.(mapMicError(permErr?.name, permErr?.message));
        return;
      }
    }

    try {
      recognition = new SpeechRec();
      recognition.lang = langConfig.sttLocale;
      recognition.interimResults = true;
      recognition.continuous = true;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        onStatusChange?.('recording');
      };

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalBuffer += (finalBuffer ? ' ' : '') + piece.trim();
          } else {
            interim += piece;
          }
        }
        if (interim || finalBuffer) {
          onInterim?.(`${finalBuffer}${interim ? ' ' + interim : ''}`.trim());
        }
      };

      recognition.onerror = async (event) => {
        if (event.error === 'aborted' && stoppedManually) return;
        // Fallback to server audio transcription if browser speech service encounters network error
        if (event.error === 'network' || event.error === 'service-not-allowed') {
          try {
            recognition?.abort();
          } catch {
            // ignore
          }
          recognition = null;
          await startRecorderFallback();
          return;
        }
        onStatusChange?.('idle');
        onError?.(mapMicError(event.error));
      };

      recognition.onend = () => {
        onStatusChange?.('idle');
        if (finalBuffer.trim()) {
          onFinal?.(finalBuffer.trim());
          finalBuffer = '';
        }
      };

      recognition.start();
    } catch (err) {
      onStatusChange?.('idle');
      onError?.(mapMicError(err?.name, err?.message));
    }
  };

  const stop = () => {
    stoppedManually = true;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        onStatusChange?.('idle');
      }
      return;
    }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      mediaRecorder.stop();
    } else {
      cleanupStream();
      onStatusChange?.('idle');
    }
  };

  return { start, stop };
}
