import { findSectionByTab, normalizeTabId } from '../../constants/navigation';

/**
 * Internal sub-navigation tabs rendered inside multi-tool sections
 * (Study Hub, Exam Preparation, Revision Centre, Performance).
 */
export default function SectionTabs({ activeTab, onSelectTab }) {
  const normalized = normalizeTabId(activeTab);
  const section = findSectionByTab(normalized);

  if (!section.children || section.children.length <= 1) {
    return null;
  }

  return (
    <div className="border-b border-[var(--border-primary)] bg-[var(--bg-canvas)]/75 backdrop-blur-sm px-4 sm:px-6 py-2.5">
      <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase tracking-widest px-2 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent)]/25">
            {section.label}
          </span>
        </div>

        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-1"
          role="tablist"
          aria-label={`${section.label} tools`}
        >
          {section.children.map((item) => {
            const Icon = item.icon;
            const active = normalized === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
