import { Volume2, Pause, Play, Square, Globe } from 'lucide-react';
import { useVoice } from '../../context/VoiceContext';
import { useToast } from '../../context/ToastContext';
import { AudioWaveform } from '../common/TacticalEffects';

export function LanguagePill({ compact = false }) {
  const { language, setLanguage, languages } = useVoice();

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs"
      title="AI & Voice language"
    >
      <Globe className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
      <select
        value={language}
        onChange={(e) => setLanguage(e.target.value)}
        aria-label="Select language"
        className="bg-transparent text-[var(--text-primary)] font-medium focus:outline-none cursor-pointer"
      >
        {languages.map((lang) => (
          <option
            key={lang.code}
            value={lang.code}
            className="bg-[var(--bg-surface)] text-[var(--text-primary)]"
          >
            {compact ? lang.label : `${lang.label} (${lang.nativeLabel})`}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ListenButton({ text, id, className = '' }) {
  const {
    ttsState,
    ttsActiveId,
    speak,
    pauseSpeech,
    resumeSpeech,
    stopSpeech,
    ttsSupported,
  } = useVoice();
  const { toast } = useToast();

  const isThisActive = ttsActiveId === id && ttsState !== 'idle';
  const isSpeaking = isThisActive && ttsState === 'speaking';
  const isPaused = isThisActive && ttsState === 'paused';

  const handleListen = () => {
    if (!ttsSupported) {
      toast.error('Text-to-Speech is not supported in this browser.');
      return;
    }
    speak(text, {
      id,
      onError: (msg) => toast.error(msg),
    });
  };

  if (!isThisActive) {
    return (
      <button
        type="button"
        onClick={handleListen}
        className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer ${className}`}
        title="Listen to response"
      >
        <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
        <span>Listen</span>
      </button>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2 py-0.5 text-xs text-[var(--accent-text)]">
      {isSpeaking ? (
        <button
          type="button"
          onClick={pauseSpeech}
          className="p-0.5 hover:opacity-80 cursor-pointer"
          title="Pause"
          aria-label="Pause speech"
        >
          <Pause className="w-3.5 h-3.5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={resumeSpeech}
          className="p-0.5 hover:opacity-80 cursor-pointer"
          title="Resume"
          aria-label="Resume speech"
        >
          <Play className="w-3.5 h-3.5" />
        </button>
      )}
      <button
        type="button"
        onClick={stopSpeech}
        className="p-0.5 hover:text-rose-400 cursor-pointer"
        title="Stop"
        aria-label="Stop speech"
      >
        <Square className="w-3 h-3 fill-current" />
      </button>
      <AudioWaveform active={isSpeaking} bars={6} />
      <span className="text-[11px] font-mono">
        {isPaused ? 'PAUSED' : 'AUDIO'}
      </span>
    </div>
  );
}
