import { useState } from 'react';
import { ShieldAlert, ArrowRight, Loader2, Sun, Moon, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useToast } from '../../context/ToastContext';
import { EXAMNOTE_GALLERY } from '../../constants/examnoteArtwork';

export default function AuthScreen() {
  const [mode, setMode] = useState('login');
  const [activeSlide, setActiveSlide] = useState(0);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Information Technology');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
        toast.success('Command session initialized.');
      } else {
        await register(name.trim(), email.trim(), password, department.trim());
        toast.success('Operative dossier registered. Welcome to ExamAI 2.0.');
      }
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen relative flex flex-col justify-between bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-hidden">
      {/* Original Atmospheric Backdrop */}
      <div
        className="absolute inset-0 bg-cover bg-center opacity-25 dark:opacity-35 pointer-events-none"
        style={{ backgroundImage: "url('/assets/auth-bg.jpg')" }}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-[var(--bg-canvas)]/85 to-[var(--bg-canvas)] pointer-events-none dark:block hidden" />
      <div className="absolute inset-0 tactical-grid pointer-events-none opacity-60" />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shadow-lg shadow-red-950/30 border border-red-400/20">
            <ShieldAlert className="w-4.5 h-4.5" />
          </div>
          <div>
            <span className="font-dossier font-bold text-lg tracking-wider">EXAMAI 2.0</span>
            <span className="block font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--bronze-text)]">
              Exam Command Centre
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer backdrop-blur-md"
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      {/* Auth Split Showcase + Dossier Card */}
      <main className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 my-8 animate-fade-in">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left ExamNote Character Dossier Panel */}
          <div className="hidden lg:block lg:col-span-6 relative rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] overflow-hidden shadow-2xl h-[510px]">
            <img
              src={EXAMNOTE_GALLERY[activeSlide].src}
              alt={EXAMNOTE_GALLERY[activeSlide].alt}
              className="w-full h-full object-cover object-top transition-opacity duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6 space-y-3">
              <div className="flex flex-wrap gap-2">
                <span className="font-mono text-[10px] uppercase tracking-widest px-2.5 py-1 rounded-full bg-[var(--accent)]/25 border border-[var(--accent)]/50 text-red-200">
                  {EXAMNOTE_GALLERY[activeSlide].division}
                </span>
                <span className="font-mono text-[10px] uppercase tracking-widest px-2.5 py-1 rounded-full bg-[#4d6b53]/30 border border-[#4d6b53]/60 text-emerald-200">
                  Attack on Titan • Strategy
                </span>
              </div>
              <div>
                <h2 className="font-dossier text-xl font-bold text-white">
                  {EXAMNOTE_GALLERY[activeSlide].title}
                </h2>
                <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
                  {EXAMNOTE_GALLERY[activeSlide].subtitle}
                </p>
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1">
                {EXAMNOTE_GALLERY.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSlide(idx)}
                    className={`flex items-center gap-1.5 rounded-lg p-1 text-left border transition cursor-pointer ${
                      activeSlide === idx
                        ? 'border-[var(--accent)] bg-black/75 text-white'
                        : 'border-white/15 bg-black/45 text-zinc-300 hover:border-white/35'
                    }`}
                  >
                    <img
                      src={item.src}
                      alt={item.label}
                      className="w-6 h-6 rounded object-cover shrink-0"
                    />
                    <span className="font-mono text-[9px] uppercase tracking-wider truncate">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Auth Form */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto">
            <div className="text-center lg:text-left mb-5">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-[var(--accent-text)] mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                Intelligence • Strategy • Mastery
              </span>
              <h1 className="font-dossier text-2xl sm:text-3xl font-bold tracking-wide">
                {mode === 'login' ? 'Access Command Room' : 'Initialize Study Dossier'}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)]">
                Source-grounded answers, syllabus intelligence, handwriting grading &amp; tactical missions.
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)]/95 backdrop-blur-xl p-6 sm:p-7 shadow-2xl">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bg-subtle)] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-xs sm:text-sm font-medium rounded-lg transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 text-xs sm:text-sm font-medium rounded-lg transition cursor-pointer ${
                mode === 'register'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs border border-[var(--border-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Create Dossier
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--accent-text)]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                    Student Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)] transition"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                    Department / Course
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="e.g. B.E. Information Technology"
                    className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)] transition"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@university.edu"
                className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[var(--accent)] transition"
              />
            </div>

            <div>
              <label className="block font-mono text-[11px] uppercase tracking-wider text-[var(--text-secondary)] mb-1.5">
                Passcode
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:border-[var(--accent)] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white font-semibold py-2.5 text-sm transition cursor-pointer disabled:opacity-60 shadow-lg shadow-red-950/25"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>{mode === 'login' ? 'Enter Command Room' : 'Create Dossier'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 text-center text-[11px] font-mono text-[var(--text-muted)] pb-4 px-4">
        EXAMAI 2.0 • TACTICAL EXAMINATION INTELLIGENCE SYSTEM
      </footer>
    </div>
  );
}
