import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  RotateCcw,
  Copy,
  Check,
  Sparkles,
  FileText,
  X,
  Loader2,
  AlertCircle,
  Square,
  ShieldAlert,
  Mic,
  MicOff,
  MessageSquareText,
  CheckSquare,
  Columns2,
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
import MarkdownRenderer from '../components/common/MarkdownRenderer';
import DocumentSelector from '../components/common/DocumentSelector';
import VoiceAssistantPage from './VoiceAssistantPage';

const EXPLANATION_STYLES = [
  { id: 'standard', label: 'Exam Standard' },
  { id: 'simple', label: 'Simple & Clear' },
  { id: 'detailed', label: 'Deep Detailed' },
  { id: 'examples', label: 'Real-World Examples' },
  { id: 'step_by_step', label: 'Step-by-Step' },
  { id: 'translate', label: 'Translate Concept' },
];

export default function AssistantPage({
  documents = [],
  conversationId,
  initialPrompt,
  onClearInitialPrompt,
  onConversationCreated,
  onDocumentUploaded,
}) {
  const [messages, setMessages] = useState([]);
  const [assistantMode, setAssistantMode] = useState('chat'); // 'chat' | 'voice-tutor' | 'voice-quiz'
  const [explanationStyle, setExplanationStyle] = useState('standard');
  const [showSplitDoc, setShowSplitDoc] = useState(false);
  const [splitDocDetail, setSplitDocDetail] = useState(null);
  const [splitDocTab, setSplitDocTab] = useState('source'); // 'source' | 'summaries'
  const [loadingSplitDoc, setLoadingSplitDoc] = useState(false);

  const [input, setInput] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [chatError, setChatError] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceError, setVoiceError] = useState('');

  const bottomRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const recognizerRef = useRef(null);
  const sentInitialRef = useRef(false);
  const skipNextLoadIdRef = useRef(null);
  const { toast } = useToast();
  const { language } = useVoice();

  // Load split-screen source document detail when active
  useEffect(() => {
    const firstDocId = selectedDocIds[0];
    if (!showSplitDoc || !firstDocId) {
      setSplitDocDetail(null);
      return;
    }
    let active = true;
    setLoadingSplitDoc(true);
    api
      .get(`/documents/${firstDocId}`)
      .then((data) => {
        if (active) setSplitDocDetail(data.document);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingSplitDoc(false);
      });
    return () => {
      active = false;
    };
  }, [showSplitDoc, selectedDocIds]);

  // Load conversation messages when conversationId changes
  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setChatError('');
      return;
    }
    if (skipNextLoadIdRef.current === conversationId) {
      skipNextLoadIdRef.current = null;
      return;
    }
    let active = true;
    setLoadingHistory(true);
    setChatError('');
    api
      .get(`/chat/conversations/${conversationId}`)
      .then((data) => {
        if (!active) return;
        setMessages(data.messages || []);
        if (data.conversation?.document_ids) {
          try {
            const parsed = JSON.parse(data.conversation.document_ids);
            if (Array.isArray(parsed)) setSelectedDocIds(parsed);
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => {
        if (active) setChatError(err.message);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  // Handle initial quick prompt from Command Centre
  useEffect(() => {
    if (initialPrompt && !sentInitialRef.current && !streaming) {
      sentInitialRef.current = true;
      const promptToRun = initialPrompt;
      onClearInitialPrompt?.();
      sendMessage(promptToRun);
    }
    return () => {
      sentInitialRef.current = false;
    };
  }, [initialPrompt]);

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  };

  const handleCopy = async (id, text) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleFileAttach = async (file) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const res = await api.uploadFile('/documents/upload', file);
      const doc = res.document;
      if (doc.status === 'processed') {
        toast.success(`Attached "${doc.original_name}" (${doc.word_count} words extracted)`);
        setSelectedDocIds((prev) => (prev.includes(doc.id) ? prev : [...prev, doc.id]));
        setShowSplitDoc(true);
        onDocumentUploaded?.(doc);
      } else {
        toast.error(doc.error_message || 'Could not extract text from this file.');
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploadingFile(false);
    }
  };

  const sendMessage = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text || streaming) return;

    setChatError('');
    if (!overrideText) {
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    }

    const tempUserId = `u-${Date.now()}`;
    const tempAiId = `a-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: tempUserId, role: 'user', content: text, created_at: new Date().toISOString() },
      { id: tempAiId, role: 'assistant', content: '', streaming: true },
    ]);

    setStreaming(true);
    const controller = new AbortController();
    abortRef.current = controller;

    let activeConvId = conversationId;

    try {
      await api.streamPost(
        '/chat/stream',
        {
          conversationId: activeConvId,
          message: text,
          documentIds: selectedDocIds,
          language,
          explanationStyle,
        },
        {
          signal: controller.signal,
          onMeta: (meta) => {
            if (meta.conversationId && !activeConvId) {
              activeConvId = meta.conversationId;
              skipNextLoadIdRef.current = meta.conversationId;
              onConversationCreated?.(meta.conversation);
            }
          },
          onToken: (chunk) => {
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
                  ? {
                      ...m,
                      id: doneMeta.assistantMessageId || m.id,
                      streaming: false,
                    }
                  : m
              )
            );
          },
          onError: (err) => {
            setChatError(err.message);
            setMessages((prev) => prev.filter((m) => !(m.id === tempAiId && !m.content)));
          },
        }
      );
    } catch (err) {
      if (err.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) => (m.id === tempAiId ? { ...m, streaming: false } : m))
        );
      } else {
        setChatError(err.message);
        setMessages((prev) => prev.filter((m) => !(m.id === tempAiId && !m.content)));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleRegenerate = async () => {
    if (streaming || !conversationId || messages.length === 0) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;

    setChatError('');
    setStreaming(true);
    const tempAiId = `a-regen-${Date.now()}`;

    setMessages((prev) => {
      const copy = [...prev];
      if (copy[copy.length - 1]?.role === 'assistant') {
        copy.pop();
      }
      copy.push({ id: tempAiId, role: 'assistant', content: '', streaming: true });
      return copy;
    });

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await api.streamPost(
        '/chat/regenerate',
        {
          conversationId,
          documentIds: selectedDocIds,
          language,
          explanationStyle,
        },
        {
          signal: controller.signal,
          onToken: (chunk) => {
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
          },
          onError: (err) => {
            setChatError(err.message);
          },
        }
      );
    } catch (err) {
      if (err.name !== 'AbortError') {
        setChatError(err.message);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  useEffect(() => {
    return () => {
      recognizerRef.current?.stop();
    };
  }, []);

  const toggleVoiceInput = async () => {
    if (voiceStatus === 'recording') {
      recognizerRef.current?.stop();
      return;
    }
    if (voiceStatus === 'processing' || streaming) return;

    setVoiceError('');
    setVoiceInterim('');
    const caps = getSpeechCapabilities();
    if (!caps.supported) {
      const msg = 'Speech recognition and microphone recording are not supported in this browser.';
      setVoiceError(msg);
      toast.error(msg);
      return;
    }

    recognizerRef.current = createSpeechRecognizer({
      language,
      onStatusChange: (status) => setVoiceStatus(status),
      onInterim: (text) => setVoiceInterim(text),
      onFinal: (transcript) => {
        setVoiceInterim('');
        if (transcript?.trim()) {
          sendMessage(transcript.trim());
        }
      },
      onError: (errMsg) => {
        setVoiceInterim('');
        setVoiceError(errMsg);
        toast.error(errMsg);
      },
    });

    await recognizerRef.current.start();
  };

  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d.id));

  const starterSuggestions = [
    'Explain the core concepts in my selected notes in 13-mark exam format',
    'Give me 5 likely 5-mark exam questions with clean structured outlines',
    'Walk me step-by-step through the key definitions and syntax here',
    'Create a last-minute revision checklist from my uploaded notes',
  ];

  return (
    <div
      className="flex flex-col h-full relative"
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const dropped = e.dataTransfer.files?.[0];
        if (dropped) handleFileAttach(dropped);
      }}
    >
      {dragOver && (
        <div className="absolute inset-0 z-30 bg-[var(--accent)]/10 backdrop-blur-xs border-2 border-dashed border-[var(--accent)] m-3 rounded-2xl flex items-center justify-center pointer-events-none">
          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-primary)] px-6 py-4 shadow-xl text-center">
            <p className="font-semibold text-sm text-[var(--text-primary)]">
              Drop PDF, PPTX, or handwritten note image to attach to this workspace
            </p>
          </div>
        </div>
      )}

      {/* Top Workspace Control Bar */}
      <div className="border-b border-[var(--border-primary)] bg-[var(--bg-canvas)] px-4 sm:px-6 py-2.5 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center gap-2.5 justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-1 bg-[var(--bg-surface)] text-xs">
              <button
                type="button"
                onClick={() => setAssistantMode('chat')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  assistantMode === 'chat'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setAssistantMode('voice-tutor')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  assistantMode === 'voice-tutor'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>Voice Tutor</span>
              </button>
              <button
                type="button"
                onClick={() => setAssistantMode('voice-quiz')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                  assistantMode === 'voice-quiz'
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Voice Quiz</span>
              </button>
            </div>

            {assistantMode === 'chat' && (
              <select
                value={explanationStyle}
                onChange={(e) => setExplanationStyle(e.target.value)}
                title="Tutor explanation style"
                className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                {EXPLANATION_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    Style: {st.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {assistantMode === 'chat' && (
            <div className="flex-1 max-w-xl flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <DocumentSelector
                  documents={documents}
                  selectedIds={selectedDocIds}
                  onChange={(ids) => {
                    setSelectedDocIds(ids);
                    if (ids.length > 0 && !showSplitDoc) setShowSplitDoc(true);
                  }}
                  multiple
                  allowNone
                  noneLabel="All general knowledge (no document filter)"
                />
              </div>

              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSplitDoc((s) => !s)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition cursor-pointer shrink-0 ${
                    showSplitDoc
                      ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-primary)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title="Toggle split-screen document preview"
                >
                  <Columns2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Source Split</span>
                </button>
              )}

              <LanguagePill compact />
            </div>
          )}
        </div>
      </div>

      {assistantMode !== 'chat' ? (
        <div className="flex-1 overflow-y-auto">
          <VoiceAssistantPage
            documents={documents}
            embedded
            externalMode={assistantMode === 'voice-quiz' ? 'quiz' : 'tutor'}
            onConversationCreated={onConversationCreated}
          />
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Split-Screen Source Document Preview Pane */}
          {showSplitDoc && selectedDocIds.length > 0 && (
            <aside className="hidden lg:flex lg:w-[42%] flex-col border-r border-[var(--border-primary)] bg-[var(--bg-surface)] min-h-0">
              <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--bronze-text)]">
                    Verified Source Dossier
                  </span>
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {splitDocDetail?.original_name || selectedDocs[0]?.original_name}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="inline-flex rounded-lg border border-[var(--border-primary)] p-0.5 bg-[var(--bg-canvas)] text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSplitDocTab('source')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        splitDocTab === 'source'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Text
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitDocTab('summaries')}
                      className={`px-2 py-0.5 rounded cursor-pointer ${
                        splitDocTab === 'summaries'
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      Notes ({splitDocDetail?.summaries?.length || 0})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSplitDoc(false)}
                    className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label="Close split view"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 text-xs">
                {loadingSplitDoc ? (
                  <div className="py-12 flex items-center justify-center gap-2 text-[var(--text-muted)]">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading source document...</span>
                  </div>
                ) : splitDocTab === 'summaries' ? (
                  splitDocDetail?.summaries?.length > 0 ? (
                    <div className="space-y-4">
                      {splitDocDetail.summaries.map((s) => (
                        <div
                          key={s.id}
                          className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-3.5 space-y-2"
                        >
                          <span className="font-mono text-[10px] uppercase text-[var(--accent-text)]">
                            {s.summary_type.replace(/_/g, ' ')}
                          </span>
                          <MarkdownRenderer content={s.content} />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[var(--text-muted)] text-center py-8">
                      No summaries generated for this document yet.
                    </p>
                  )
                ) : (
                  <MarkdownRenderer
                    content={splitDocDetail?.extracted_text || 'No extracted text available.'}
                  />
                )}
              </div>
            </aside>
          )}

          {/* Right/Main Chat Pane */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
              <div className="max-w-3xl mx-auto space-y-6">
                {loadingHistory ? (
                  <div className="flex items-center justify-center py-16 text-sm text-[var(--text-muted)] gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Loading case log...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="py-10 sm:py-16 text-center space-y-6 animate-fade-in">
                    <div className="space-y-3">
                      <img
                        src="/assets/ai-avatar.jpg"
                        alt="ExamAI Strategist"
                        className="mx-auto w-16 h-16 rounded-2xl object-cover border border-[var(--accent)]/40 shadow-lg"
                      />
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-[var(--text-secondary)]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                        <span>ExamNote • Study Assistant</span>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
                        How can I help you prepare?
                      </h2>
                      <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                        Attach notes or handwritten pages for side-by-side citations, switch between English, Tamil, or Tanglish, or ask by voice.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto text-left">
                      {starterSuggestions.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => sendMessage(item)}
                          className="group rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/45 hover:bg-[var(--bg-hover)] p-4 text-xs sm:text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer shadow-2xs"
                        >
                          <div className="flex items-center justify-between mb-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span className="font-mono text-[10px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition">
                              Ask →
                            </span>
                          </div>
                          <span className="line-clamp-2 leading-relaxed">{item}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg, idx) => {
                    const isUser = msg.role === 'user';
                    const isLastAssistant =
                      !isUser && idx === messages.length - 1 && !msg.streaming;

                    return (
                      <div
                        key={msg.id}
                        className={`flex gap-3.5 animate-fade-in ${
                          isUser ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {!isUser && (
                          <img
                            src="/assets/ai-avatar.jpg"
                            alt="ExamAI"
                            className="w-8 h-8 rounded-xl object-cover shrink-0 mt-0.5 border border-[var(--accent)]/35"
                          />
                        )}

                        <div
                          className={`max-w-[88%] sm:max-w-[84%] ${
                            isUser
                              ? 'rounded-2xl rounded-tr-sm bg-[var(--bg-subtle)] text-[var(--text-primary)] px-4 py-3 text-sm leading-relaxed border border-[var(--border-primary)]'
                              : 'flex-1 min-w-0'
                          }`}
                        >
                          {isUser ? (
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          ) : (
                            <div>
                              {msg.streaming && !msg.content ? (
                                <div className="flex items-center gap-1.5 py-2.5">
                                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                                  <span className="w-2 h-2 rounded-full bg-[var(--accent)] typing-dot" />
                                </div>
                              ) : (
                                <MarkdownRenderer content={msg.content} />
                              )}

                              {!msg.streaming && msg.content && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                  <ListenButton text={msg.content} id={`chat-${msg.id}`} />

                                  <button
                                    type="button"
                                    onClick={() => handleCopy(msg.id, msg.content)}
                                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                                  >
                                    {copiedId === msg.id ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                                        <span>Copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Copy</span>
                                      </>
                                    )}
                                  </button>

                                  {isLastAssistant && (
                                    <button
                                      type="button"
                                      onClick={handleRegenerate}
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                      <span>Regenerate</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}

                {chatError && (
                  <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm text-[var(--accent-text)] flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <p className="font-medium">Unable to generate response</p>
                      <p className="text-xs mt-0.5 opacity-90">{chatError}</p>
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Bottom Input Composer */}
            <div className="px-4 sm:px-6 pb-4 pt-2 bg-[var(--bg-canvas)] shrink-0">
              <div className="max-w-3xl mx-auto space-y-2">
                {selectedDocs.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedDocs.map((doc) => (
                      <span
                        key={doc.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
                      >
                        <FileText className="w-3 h-3 text-[var(--accent)]" />
                        <span className="truncate max-w-[180px]">{doc.original_name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDocIds((prev) => prev.filter((id) => id !== doc.id))
                          }
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label={`Remove ${doc.original_name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {(voiceStatus !== 'idle' || voiceError) && (
                  <div
                    className={`rounded-xl border px-3.5 py-2 text-xs flex items-center justify-between gap-2 ${
                      voiceError
                        ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                        : 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {voiceStatus === 'recording' && <AudioWaveform active bars={10} />}
                      {voiceStatus === 'processing' && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      )}
                      <span className="truncate">
                        {voiceError
                          ? voiceError
                          : voiceStatus === 'processing'
                          ? 'Transcribing speech audio...'
                          : voiceInterim
                          ? `Listening: "${voiceInterim}"`
                          : 'Listening... speak your question (click mic again to stop & send)'}
                      </span>
                    </div>
                    {voiceError && (
                      <button
                        type="button"
                        onClick={() => setVoiceError('')}
                        className="p-0.5 hover:opacity-80 cursor-pointer"
                        aria-label="Dismiss voice error"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                <div className="rounded-3xl border border-[var(--border-primary)] bg-[var(--bg-surface)] shadow-lg shadow-black/10 dark:shadow-black/35 focus-within:border-[var(--accent)]/70 transition p-2 flex items-end gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.ppt,.pptx,.jpg,.jpeg,.png"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleFileAttach(file);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingFile}
                    onClick={() => fileInputRef.current?.click()}
                    title="Attach study material (PDF, PPTX, Image)"
                    className="p-2.5 rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer disabled:opacity-50 shrink-0"
                    aria-label="Attach document"
                  >
                    {uploadingFile ? (
                      <Loader2 className="w-4.5 h-4.5 animate-spin text-[var(--accent)]" />
                    ) : (
                      <Paperclip className="w-4.5 h-4.5" />
                    )}
                  </button>

                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => {
                      setInput(e.target.value);
                      resizeTextarea();
                    }}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask about your notes, handwritten diagrams, or exam topics..."
                    className="flex-1 resize-none bg-transparent py-2.5 px-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none max-h-44 leading-relaxed"
                  />

                  <button
                    type="button"
                    disabled={streaming || voiceStatus === 'processing'}
                    onClick={toggleVoiceInput}
                    title={voiceStatus === 'recording' ? 'Stop recording & send' : 'Ask with voice'}
                    aria-label={voiceStatus === 'recording' ? 'Stop recording' : 'Start voice input'}
                    className={`p-2.5 rounded-full transition cursor-pointer disabled:opacity-40 shrink-0 ${
                      voiceStatus === 'recording'
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)] ring-2 ring-[var(--accent)]/40 animate-pulse'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {voiceStatus === 'recording' ? (
                      <MicOff className="w-4.5 h-4.5" />
                    ) : (
                      <Mic className="w-4.5 h-4.5" />
                    )}
                  </button>

                  {streaming ? (
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="p-2.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition cursor-pointer shrink-0 shadow-sm"
                      title="Stop generating"
                      aria-label="Stop generating"
                    >
                      <Square className="w-4 h-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!input.trim()}
                      onClick={() => sendMessage()}
                      className="p-2.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-35 text-white transition cursor-pointer shrink-0 shadow-sm"
                      title="Send message (Enter)"
                      aria-label="Send message"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-center text-[var(--text-muted)]">
                  {selectedDocs.length > 0
                    ? 'Source-grounded mode active • Enter to send • Shift+Enter for new line'
                    : 'Select a document above for verified citations • Enter to send • Shift+Enter for new line'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
