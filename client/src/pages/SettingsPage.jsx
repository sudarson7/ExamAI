import { useEffect, useState } from 'react';
import {
  User,
  Sun,
  Moon,
  Cpu,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Save,
  Zap,
  Globe,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { useVoice } from '../context/VoiceContext';
import { api } from '../services/api';

export default function SettingsPage({ onAiStatusChange }) {
  const { user, setUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const { language, setLanguage, languages } = useVoice();

  const [name, setName] = useState(user?.name || '');
  const [department, setDepartment] = useState(user?.department || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [aiInfo, setAiInfo] = useState(null);
  const [provider, setProvider] = useState('gemini');
  const [model, setModel] = useState('gemini-3.5-flash-lite');
  const [testingAi, setTestingAi] = useState(false);
  const [savingAi, setSavingAi] = useState(false);

  useEffect(() => {
    api
      .get('/settings/ai')
      .then((data) => {
        setAiInfo(data);
        setProvider(data.provider || 'gemini');
        setModel(data.model || 'gemini-3.5-flash-lite');
      })
      .catch((err) => toast.error(err.message));
  }, []);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const data = await api.put('/settings/profile', {
        name: name.trim(),
        department: department.trim(),
      });
      setUser(data.user);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAiConfig = async (e) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const data = await api.put('/settings/ai', { provider, model });
      setAiInfo(data);
      onAiStatusChange?.(data);
      toast.success(`Switched AI provider to ${data.provider} (${data.model})`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingAi(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    try {
      const data = await api.post('/settings/ai/test', { provider, model });
      toast.success(data.message || 'AI connection verified!');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setTestingAi(false);
    }
  };

  const availableModels = aiInfo?.providers?.[provider]?.models || [];

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 animate-fade-in">
      {/* Profile Settings */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <User className="w-5 h-5 text-[var(--accent)]" />
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            Student Profile
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Department / Year
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="e.g. Third Year IT"
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-4 py-2 text-sm font-medium transition cursor-pointer"
          >
            {savingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Profile</span>
          </button>
        </div>
      </form>

      {/* Appearance */}
      <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          {theme === 'dark' ? (
            <Moon className="w-5 h-5 text-[var(--accent)]" />
          ) : (
            <Sun className="w-5 h-5 text-[var(--accent)]" />
          )}
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            Appearance
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-sm">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition cursor-pointer ${
              theme === 'light'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light Mode</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium transition cursor-pointer ${
              theme === 'dark'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark Mode</span>
          </button>
        </div>
      </div>

      {/* Language Preference */}
      <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-[var(--accent)]" />
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Language Option
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Used for AI responses, Voice Assistant speech recognition, and audio playback.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 max-w-sm">
          {languages.map((lang) => (
            <button
              key={lang.code}
              type="button"
              onClick={() => {
                setLanguage(lang.code);
                toast.success(`Language switched to ${lang.label}`);
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition cursor-pointer ${
                language === lang.code
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-primary)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span>{lang.label}</span>
              <span className="text-xs opacity-75">{lang.nativeLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Modular AI Engine Settings */}
      <form
        onSubmit={handleSaveAiConfig}
        className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[var(--accent)]" />
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Modular AI Provider
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                API keys stay strictly server-side in <code className="font-mono">.env</code>.
              </p>
            </div>
          </div>

          {aiInfo && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                aiInfo.configured
                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
              }`}
            >
              {aiInfo.configured ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" />
              )}
              <span>{aiInfo.configured ? 'API Key Loaded' : 'Missing Server Key'}</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Provider
            </label>
            <select
              value={provider}
              onChange={(e) => {
                const nextProv = e.target.value;
                setProvider(nextProv);
                const firstModel = aiInfo?.providers?.[nextProv]?.models?.[0];
                if (firstModel) setModel(firstModel);
              }}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="gemini">Google Gemini (Free Tier)</option>
              <option value="groq">Groq (OpenAI-Compatible)</option>
              <option value="openrouter">OpenRouter (Free Tier Models)</option>
              <option value="openai-compatible">Custom / Local Ollama</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Model Identifier
            </label>
            <input
              type="text"
              list="model-suggestions"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[var(--accent)]"
            />
            <datalist id="model-suggestions">
              {availableModels.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={testingAi}
            onClick={handleTestAi}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] px-4 py-2 text-sm font-medium hover:bg-[var(--bg-hover)] transition cursor-pointer disabled:opacity-50"
          >
            {testingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4 text-[var(--accent)]" />}
            <span>Test Connection</span>
          </button>

          <button
            type="submit"
            disabled={savingAi}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white px-4 py-2 text-sm font-medium transition cursor-pointer"
          >
            {savingAi ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Apply Provider</span>
          </button>
        </div>
      </form>
    </div>
  );
}
