import { createContext, useContext, useEffect, useState } from 'react';
import { ttsService } from '../services/voice/textToSpeech';
import { SUPPORTED_LANGUAGES } from '../services/voice/languages';

const VoiceContext = createContext(null);

export function VoiceProvider({ children }) {
  const [language, setLanguage] = useState(
    () => localStorage.getItem('examai_voice_lang') || 'en'
  );
  const [ttsSnapshot, setTtsSnapshot] = useState({
    state: ttsService.state,
    activeId: ttsService.activeId,
  });

  useEffect(() => {
    localStorage.setItem('examai_voice_lang', language);
  }, [language]);

  useEffect(() => {
    return ttsService.subscribe(setTtsSnapshot);
  }, []);

  return (
    <VoiceContext.Provider
      value={{
        language,
        setLanguage,
        languages: SUPPORTED_LANGUAGES,
        ttsState: ttsSnapshot.state,
        ttsActiveId: ttsSnapshot.activeId,
        speak: (text, options = {}) =>
          ttsService.play(text, { language, ...options }),
        pauseSpeech: () => ttsService.pause(),
        resumeSpeech: () => ttsService.resume(),
        stopSpeech: () => ttsService.stop(),
        ttsSupported: ttsService.isSupported(),
      }}
    >
      {children}
    </VoiceContext.Provider>
  );
}

export function useVoice() {
  const ctx = useContext(VoiceContext);
  if (!ctx) throw new Error('useVoice must be used within VoiceProvider');
  return ctx;
}
