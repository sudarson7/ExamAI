import { Menu, Sun, Moon, Upload } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { findSectionByTab, findSubItemByTab, normalizeTabId } from '../../constants/navigation';
import { LanguagePill } from '../voice/ListenControls';

export default function TopBar({ activeTab, onOpenMobile, onQuickUpload, aiStatus }) {
  const { theme, toggleTheme } = useTheme();
  const normalized = normalizeTabId(activeTab);
  const section = findSectionByTab(normalized);
  const subItem = findSubItemByTab(normalized);
  const title =
    section.children && section.children.length > 1
      ? `${section.label} • ${subItem.label}`
      : section.label;

  return (
    <header className="sticky top-0 z-20 h-14 shrink-0 border-b border-[var(--border-primary)] bg-[var(--bg-canvas)]/88 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobile}
          className="md:hidden p-2 -ml-2 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <h1 className="font-dossier font-bold text-sm sm:text-base tracking-wide text-[var(--text-primary)] truncate">
          {title}
        </h1>

        {aiStatus && (
          <span
            className={`hidden lg:inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium border ${
              aiStatus.configured
                ? 'border-[var(--tactical)]/35 bg-[var(--tactical-soft)] text-[var(--tactical-text)]'
                : 'border-[var(--bronze)]/40 bg-[var(--bronze-soft)] text-[var(--bronze-text)]'
            }`}
            title={
              aiStatus.configured
                ? `Connected to ${aiStatus.provider} (${aiStatus.model})`
                : 'Configure an AI API key in System Settings or .env'
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                aiStatus.configured ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {aiStatus.configured ? `${aiStatus.provider} • ${aiStatus.model}` : 'AI Key Needed'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <LanguagePill />

        <button
          type="button"
          onClick={onQuickUpload}
          className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/50 hover:bg-[var(--bg-hover)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Upload Intel</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
          title={theme === 'dark' ? 'Switch to Dossier Light mode' : 'Switch to Dark Command mode'}
          aria-label="Toggle color theme"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
