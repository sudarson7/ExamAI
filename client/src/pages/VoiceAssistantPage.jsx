import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Loader2,
  Sparkles,
  CheckSquare,
  MessageSquare,
  Send,
  Play,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Trophy,
  AlertCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import {
  createSpeechRecognizer,
  getSpeechCapabilities,
} from '../services/voice/speechToText';
import { LanguagePill, ListenButton } from '../components/voice/ListenControls';
import { AudioWaveform } from '../components/common/TacticalEffects';
import DocumentSelector from '../components/common/DocumentSelector';
import MarkdownRenderer from '../components/common/MarkdownRenderer';

export default function VoiceAssistantPage({
  documents = [],
  onConversationCreated,
  embedded = false,
  externalMode,
}) {
  const [mode, setMode] = useState(externalMode || 'tutor'); // 'tutor' | 'quiz'

  useEffect(() => {
    if (externalMode) {
      stopSpeech();
      setMode(externalMode);
    }
  }, [externalMode]);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [autoSpeak, setAutoSpeak] = useState(true);

  // Tutor state
  const [conversationId, setConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle'); // 'idle' | 'recording' | 'processing'
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState('');

  // Voice Quiz state
  const [savedQuizzes, setSavedQuizzes] = useState([]);
  const [quizDocIds, setQuizDocIds] = useState([]);
  const [quizDifficulty, setQuizDifficulty] = useState('medium');
  const [quizCount, setQuizCount] = useState(5);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState(null);
  const [qIndex, setQIndex] = useState(0);
  const [quizResults, setQuizResults] = useState([]);
  const [evaluatingAnswer, setEvaluatingAnswer] = useState(false);
  const [spokenQuizDraft, setSpokenQuizDraft] = useState('');
  const [quizVoiceStatus, setQuizVoiceStatus] = useState('idle');
  const [quizFinalAttempt, setQuizFinalAttempt] = useState(null);

  const recognizerRef = useRef(null);
  const quizRecognizerRef = useRef(null);
  const bottomRef = useRef(null);

  const { toast } = useToast();
  const { language, speak, stopSpeech, ttsState } = useVoice();

  useEffect(() => {
    api
      .get('/quizzes')
      .then((data) => setSavedQuizzes(data.quizzes || []))
      .catch(() => {});
    return () => {
      recognizerRef.current?.stop();
      quizRecognizerRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  // ---------------- VOICE TUTOR HANDLERS ----------------
  const askTutor = async (promptText) => {
    const clean = (promptText || '').trim();
    if (!clean || streaming) return;

    setVoiceError('');
    setTextInput('');
    stopSpeech();

    const tempUserId = `vt-u-${Date.now()}`;
    const tempAiId = `vt-a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: clean },
      { id: tempAiId, role: 'assistant', content: '', streaming: true },
    ]);

    setStreaming(true);
    let currentConvId = conversationId;
    let finalReply = '';

    try {
      await api.streamPost(
        '/chat/stream',
        {
          conversationId: currentConvId,
          message: clean,
          documentIds: selectedDocIds,
          language,
          voiceMode: true,
        },
        {
          onMeta: (meta) => {
            if (meta.conversationId && !currentConvId) {
              currentConvId = meta.conversationId;
              setConversationId(meta.conversationId);
              onConversationCreated?.(meta.conversation);
            }
          },
          onToken: (chunk) => {
            finalReply += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId ? { ...m, content: (m.content || '') + chunk } : m
              )
            );
          },
          onDone: (doneMeta) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId
                  ? { ...m, id: doneMeta.assistantMessageId || m.id, streaming: false }
                  : m
              )
            );
            if (autoSpeak && finalReply.trim()) {
              speak(finalReply, {
                id: `vt-${doneMeta.assistantMessageId || tempAiId}`,
                onError: (msg) => toast.error(msg),
              });
            }
          },
          onError: (err) => {
            setVoiceError(err.message);
            setMessages((prev) => prev.filter((m) => !(m.id === tempAiId && !m.content)));
          },
        }
      );
    } catch (err) {
      setVoiceError(err.message);
      setMessages((prev) => prev.filter((m) => !(m.id === tempAiId && !m.content)));
    } finally {
      setStreaming(false);
    }
  };

  const toggleTutorMic = async () => {
    if (voiceStatus === 'recording') {
      recognizerRef.current?.stop();
      return;
    }
    if (voiceStatus === 'processing' || streaming) return;

    stopSpeech();
    setVoiceError('');
    setInterimText('');

    const caps = getSpeechCapabilities();
    if (!caps.supported) {
      const msg = 'Speech recognition and microphone recording are not supported in this browser.';
      setVoiceError(msg);
      toast.error(msg);
      return;
    }

    recognizerRef.current = createSpeechRecognizer({
      language,
      onStatusChange: setVoiceStatus,
      onInterim: setInterimText,
      onFinal: (transcript) => {
        setInterimText('');
        if (transcript?.trim()) {
          askTutor(transcript.trim());
        }
      },
      onError: (errMsg) => {
        setInterimText('');
        setVoiceError(errMsg);
        toast.error(errMsg);
      },
    });

    await recognizerRef.current.start();
  };

  // ---------------- VOICE QUIZ HANDLERS ----------------
  const readQuestionAloud = (quizObj, index) => {
    const q = quizObj?.questions?.[index];
    if (!q) return;
    const spokenScript = `Question ${index + 1}. ${q.question}. Option A: ${q.options[0]}. Option B: ${q.options[1]}. Option C: ${q.options[2]}. Option D: ${q.options[3]}.`;
    speak(spokenScript, {
      id: `vq-${quizObj.id}-${index}`,
      onError: (msg) => toast.error(msg),
    });
  };

  const startVoiceQuiz = (quiz) => {
    stopSpeech();
    setActiveQuiz(quiz);
    setQIndex(0);
    setQuizResults([]);
    setQuizFinalAttempt(null);
    setSpokenQuizDraft('');
    setVoiceError('');
    if (autoSpeak) {
      readQuestionAloud(quiz, 0);
    }
  };

  const handleGenerateVoiceQuiz = async () => {
    if (quizDocIds.length === 0) {
      toast.warning('Select a processed study document first.');
      return;
    }
    setGeneratingQuiz(true);
    try {
      const data = await api.post('/quizzes/generate', {
        documentId: quizDocIds[0],
        count: quizCount,
        difficulty: quizDifficulty,
      });
      setSavedQuizzes((prev) => [data.quiz, ...prev]);
      startVoiceQuiz(data.quiz);
      toast.success('Voice quiz ready!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const evaluateSpokenQuizAnswer = async (spokenText) => {
    const clean = (spokenText || '').trim();
    if (!clean || !activeQuiz || evaluatingAnswer) return;

    const currentQ = activeQuiz.questions[qIndex];
    setEvaluatingAnswer(true);
    setVoiceError('');
    try {
      const evalRes = await api.post('/voice/quiz-evaluate', {
        quizId: activeQuiz.id,
        questionIndex: qIndex,
        question: currentQ.question,
        options: currentQ.options,
        correctIndex: currentQ.correctIndex,
        explanation: currentQ.explanation,
        spokenAnswer: clean,
        language,
      });

      const record = {
        questionIndex: qIndex,
        spokenAnswer: clean,
        isCorrect: evalRes.isCorrect,
        matchedOptionIndex: evalRes.matchedOptionIndex,
        correctIndex: evalRes.correctIndex,
        spokenFeedback: evalRes.spokenFeedback,
      };

      const nextResults = [...quizResults, record];
      setQuizResults(nextResults);
      setSpokenQuizDraft('');

      if (autoSpeak && evalRes.spokenFeedback) {
        speak(evalRes.spokenFeedback, {
          id: `vq-fb-${qIndex}`,
          onError: (msg) => toast.error(msg),
        });
      }
    } catch (err) {
      setVoiceError(err.message);
      toast.error(err.message);
    } finally {
      setEvaluatingAnswer(false);
    }
  };

  const toggleQuizMic = async () => {
    if (quizVoiceStatus === 'recording') {
      quizRecognizerRef.current?.stop();
      return;
    }
    if (quizVoiceStatus === 'processing' || evaluatingAnswer) return;

    stopSpeech();
    setVoiceError('');
    const caps = getSpeechCapabilities();
    if (!caps.supported) {
      const msg = 'Speech recognition and microphone recording are not supported in this browser.';
      setVoiceError(msg);
      toast.error(msg);
      return;
    }

    quizRecognizerRef.current = createSpeechRecognizer({
      language,
      onStatusChange: setQuizVoiceStatus,
      onInterim: (t) => setSpokenQuizDraft(t),
      onFinal: (transcript) => {
        if (transcript?.trim()) {
          setSpokenQuizDraft(transcript.trim());
          evaluateSpokenQuizAnswer(transcript.trim());
        }
      },
      onError: (errMsg) => {
        setVoiceError(errMsg);
        toast.error(errMsg);
      },
    });

    await quizRecognizerRef.current.start();
  };

  const handleNextOrFinishQuiz = async () => {
    stopSpeech();
    if (!activeQuiz) return;
    if (qIndex + 1 < activeQuiz.questions.length) {
      const nextIdx = qIndex + 1;
      setQIndex(nextIdx);
      setSpokenQuizDraft('');
      if (autoSpeak) readQuestionAloud(activeQuiz, nextIdx);
      return;
    }

    // Complete quiz & save to SQLite
    try {
      const data = await api.post('/voice/quiz-complete', {
        quizId: activeQuiz.id,
        results: quizResults,
      });
      setQuizFinalAttempt(data.attempt);
      const summarySpeech =
        language === 'ta'
          ? `வினாடி வினா முடிந்தது. உங்கள் மதிப்பெண் ${data.attempt.total_questions} இல் ${data.attempt.score}, ${data.attempt.percentage} சதவீதம்.`
          : `Quiz complete! You scored ${data.attempt.score} out of ${data.attempt.total_questions}, which is ${data.attempt.percentage} percent.`;
      if (autoSpeak) {
        speak(summarySpeech, { id: `vq-final-${activeQuiz.id}` });
      }
      toast.success(`Saved score: ${data.attempt.score}/${data.attempt.total_questions}`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const currentQ = activeQuiz?.questions?.[qIndex];
  const currentQResult = quizResults.find((r) => r.questionIndex === qIndex);

  return (
    <div
      className={
        embedded
          ? 'max-w-3xl mx-auto px-4 sm:px-6 py-5 space-y-5 animate-fade-in'
          : 'max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in'
      }
    >
      {/* Header & Mode Switcher */}
      {embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-[var(--text-secondary)]">
            {mode === 'tutor'
              ? 'Speak naturally to learn concepts aloud from your study materials.'
              : 'Listen to MCQ questions and answer using your voice.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (autoSpeak) stopSpeech();
              setAutoSpeak((a) => !a);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              autoSpeak
                ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
            }`}
            title="Toggle automatic voice playback"
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span>Auto-Speak {autoSpeak ? 'On' : 'Off'}</span>
          </button>
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              ExamAI Voice Assistant
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-0.5">
              Hands-free Voice Tutor and spoken MCQ Quiz grounded in your study materials.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <LanguagePill />

            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeech();
                setAutoSpeak((a) => !a);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                autoSpeak
                  ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
              title="Toggle automatic voice playback"
            >
              {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>Auto-Speak {autoSpeak ? 'On' : 'Off'}</span>
            </button>

            <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-1 bg-[var(--bg-canvas)] text-xs">
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  setMode('tutor');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  mode === 'tutor'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Voice Tutor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  setMode('quiz');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  mode === 'quiz'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Voice Quiz</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {voiceError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-600 dark:text-rose-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{voiceError}</span>
          </div>
          <button
            type="button"
            onClick={() => setVoiceError('')}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ================= VOICE TUTOR MODE ================= */}
      {mode === 'tutor' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Study Material Context:
            </span>
            <div className="flex-1 max-w-md">
              <DocumentSelector
                documents={documents}
                selectedIds={selectedDocIds}
                onChange={setSelectedDocIds}
                multiple
                allowNone
                noneLabel="General Voice Tutor (No document)"
              />
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  setConversationId(null);
                  setMessages([]);
                }}
                className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Session</span>
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 min-h-[340px] max-h-[52vh] overflow-y-auto space-y-5">
            {messages.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <img
                  src="/assets/ai-avatar.jpg"
                  alt="ExamAI Voice Tutor"
                  className="mx-auto w-16 h-16 rounded-2xl object-cover border border-[var(--accent)]/40 shadow-lg"
                />
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  Tap the microphone below to start talking
                </h3>
                <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto">
                  Ask concepts in {language === 'ta' ? 'Tamil or English' : 'English'} — ExamAI answers from your uploaded notes and reads explanations aloud.
                </p>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'user' ? (
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[var(--bg-subtle)] border border-[var(--border-primary)] px-4 py-2.5 text-sm">
                      {m.content}
                    </div>
                  ) : (
                    <div className="w-full space-y-2">
                      {m.streaming && !m.content ? (
                        <div className="flex items-center gap-1.5 py-2">
                          <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                        </div>
                      ) : (
                        <MarkdownRenderer content={m.content} />
                      )}
                      {!m.streaming && m.content && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <ListenButton text={m.content} id={`vt-${m.id}`} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick Follow-Up Chips */}
          {messages.length > 0 && !streaming && (
            <div className="flex flex-wrap gap-2">
              {[
                'Explain that in much simpler words',
                'Give me a real-world or exam example',
                'Summarize this into 4 short exam points',
              ].map((follow) => (
                <button
                  key={follow}
                  type="button"
                  onClick={() => askTutor(follow)}
                  className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                >
                  {follow}
                </button>
              ))}
            </div>
          )}

          {/* Voice Mic + Text Fallback Control Bar */}
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <button
                type="button"
                disabled={streaming || voiceStatus === 'processing'}
                onClick={toggleTutorMic}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-xl px-5 py-3 text-sm font-semibold transition cursor-pointer disabled:opacity-50 shrink-0 ${
                  voiceStatus === 'recording'
                    ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                    : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
                }`}
              >
                {voiceStatus === 'processing' ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" />
                ) : voiceStatus === 'recording' ? (
                  <MicOff className="w-4.5 h-4.5" />
                ) : (
                  <Mic className="w-4.5 h-4.5" />
                )}
                <span>
                  {voiceStatus === 'recording'
                    ? 'Stop & Ask'
                    : voiceStatus === 'processing'
                    ? 'Transcribing...'
                    : 'Speak Question'}
                </span>
              </button>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  askTutor(textInput);
                }}
                className="flex-1 w-full flex items-center gap-2"
              >
                <input
                  type="text"
                  value={interimText || textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder={
                    voiceStatus === 'recording'
                      ? 'Listening...'
                      : 'Or type a follow-up question...'
                  }
                  className="flex-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={!textInput.trim() || streaming}
                  className="p-2.5 rounded-xl border border-[var(--border-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                  aria-label="Send text question"
                >
                  <Send className="w-4 h-4 text-[var(--accent)]" />
                </button>
              </form>
            </div>

            {voiceStatus === 'recording' && (
              <div className="flex items-center justify-between text-xs text-[var(--accent-text)] bg-[var(--accent-soft)] rounded-xl px-3.5 py-2">
                <div className="flex items-center gap-2">
                  <AudioWaveform active bars={12} />
                  <span>Listening... speak clearly into your microphone</span>
                </div>
                <span className="font-mono text-[10px] uppercase">LIVE MIC</span>
              </div>
            )}

            {ttsState !== 'idle' && (
              <div className="flex items-center justify-between text-xs text-[var(--accent-text)] bg-[var(--accent-soft)] rounded-xl px-3.5 py-2">
                <div className="flex items-center gap-2">
                  <AudioWaveform active={ttsState === 'speaking'} bars={12} />
                  <span>AI Voice Tutor is {ttsState}...</span>
                </div>
                <button
                  type="button"
                  onClick={stopSpeech}
                  className="font-semibold hover:underline cursor-pointer"
                >
                  Stop Audio
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= VOICE QUIZ MODE ================= */}
      {mode === 'quiz' && (
        <div className="space-y-5">
          {/* Generator / Selector */}
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5">
              <div className="md:col-span-5">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Study Material
                </label>
                <DocumentSelector
                  documents={documents}
                  selectedIds={quizDocIds}
                  onChange={setQuizDocIds}
                  placeholder="Select document for Voice Quiz..."
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Questions
                </label>
                <select
                  value={quizCount}
                  onChange={(e) => setQuizCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
                >
                  <option value={3}>3</option>
                  <option value={5}>5</option>
                  <option value={10}>10</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Difficulty
                </label>
                <select
                  value={quizDifficulty}
                  onChange={(e) => setQuizDifficulty(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3 py-2.5 text-sm"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              <div className="md:col-span-3 flex items-end">
                <button
                  type="button"
                  disabled={generatingQuiz || quizDocIds.length === 0}
                  onClick={handleGenerateVoiceQuiz}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-4 py-2.5 text-sm font-medium transition cursor-pointer"
                >
                  {generatingQuiz ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{generatingQuiz ? 'Creating...' : 'Start New Voice Quiz'}</span>
                </button>
              </div>
            </div>

            {savedQuizzes.length > 0 && !activeQuiz && (
              <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Or practice an existing quiz by voice:
                </span>
                <div className="flex flex-wrap gap-2">
                  {savedQuizzes.slice(0, 6).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => startVoiceQuiz(q)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium cursor-pointer"
                    >
                      <Play className="w-3 h-3 text-[var(--accent)]" />
                      <span className="truncate max-w-[220px]">{q.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Active Voice Quiz Runner */}
          {activeQuiz && !quizFinalAttempt && currentQ && (
            <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="text-xs font-mono font-semibold text-[var(--accent)]">
                    Question {qIndex + 1} of {activeQuiz.questions.length}
                  </span>
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {activeQuiz.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => readQuestionAloud(activeQuiz, qIndex)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>Read Question Aloud</span>
                </button>
              </div>

              <p className="text-base font-medium text-[var(--text-primary)]">
                {currentQ.question}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {currentQ.options.map((opt, idx) => {
                  const isCorrectOpt = currentQResult && currentQ.correctIndex === idx;
                  const isChosenWrong =
                    currentQResult &&
                    currentQResult.matchedOptionIndex === idx &&
                    !currentQResult.isCorrect;

                  return (
                    <div
                      key={idx}
                      className={`rounded-xl border px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 ${
                        isCorrectOpt
                          ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium'
                          : isChosenWrong
                          ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : 'border-[var(--border-primary)] bg-[var(--bg-canvas)]'
                      }`}
                    >
                      <span>
                        <span className="font-mono text-xs opacity-65 mr-2">
                          {String.fromCharCode(65 + idx)}.
                        </span>
                        {opt}
                      </span>
                      {isCorrectOpt && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />}
                      {isChosenWrong && <XCircle className="w-4 h-4 text-rose-500 shrink-0" />}
                    </div>
                  );
                })}
              </div>

              {!currentQResult ? (
                <div className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <button
                      type="button"
                      disabled={evaluatingAnswer || quizVoiceStatus === 'processing'}
                      onClick={toggleQuizMic}
                      className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold transition cursor-pointer disabled:opacity-50 ${
                        quizVoiceStatus === 'recording'
                          ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                          : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
                      }`}
                    >
                      {quizVoiceStatus === 'processing' || evaluatingAnswer ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : quizVoiceStatus === 'recording' ? (
                        <MicOff className="w-4 h-4" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                      <span>
                        {quizVoiceStatus === 'recording'
                          ? 'Stop & Submit Answer'
                          : quizVoiceStatus === 'processing'
                          ? 'Transcribing...'
                          : evaluatingAnswer
                          ? 'Grading...'
                          : 'Speak Answer'}
                      </span>
                    </button>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        evaluateSpokenQuizAnswer(spokenQuizDraft);
                      }}
                      className="flex-1 w-full flex items-center gap-2"
                    >
                      <input
                        type="text"
                        value={spokenQuizDraft}
                        onChange={(e) => setSpokenQuizDraft(e.target.value)}
                        placeholder='Say e.g. "Option A" or speak the answer...'
                        className="flex-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm focus:outline-none focus:border-[var(--accent)]"
                      />
                      <button
                        type="submit"
                        disabled={!spokenQuizDraft.trim() || evaluatingAnswer}
                        className="px-3.5 py-2 rounded-xl border border-[var(--border-primary)] text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                      >
                        Check
                      </button>
                    </form>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl p-4 text-sm ${
                      currentQResult.isCorrect
                        ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/25'
                        : 'bg-rose-500/10 text-rose-800 dark:text-rose-200 border border-rose-500/25'
                    }`}
                  >
                    <p className="font-semibold">
                      {currentQResult.isCorrect ? 'Correct!' : 'Incorrect'} — Heard: “
                      {currentQResult.spokenAnswer}”
                    </p>
                    <p className="mt-1 text-xs sm:text-sm opacity-95">
                      {currentQResult.spokenFeedback}
                    </p>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleNextOrFinishQuiz}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white px-5 py-2.5 text-sm font-medium cursor-pointer"
                    >
                      <span>
                        {qIndex + 1 < activeQuiz.questions.length
                          ? 'Next Question'
                          : 'Finish & Save Score'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {quizFinalAttempt && (
            <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-[var(--accent)] text-white flex items-center justify-center">
                  <Trophy className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Voice Quiz Complete — {quizFinalAttempt.score} / {quizFinalAttempt.total_questions} ({quizFinalAttempt.percentage}%)
                  </h3>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    Your attempt has been saved to Study History.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => startVoiceQuiz(activeQuiz)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-primary)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Voice Quiz</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
