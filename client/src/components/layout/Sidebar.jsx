import { useEffect, useState } from 'react';
import {
  Settings,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  ShieldAlert,
  Trash2,
  X,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NAV_SECTIONS, findSectionByTab, normalizeTabId } from '../../constants/navigation';

export { NAV_SECTIONS as NAV_ITEMS } from '../../constants/navigation';

export default function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  conversations = [],
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
}) {
  const { user, logout } = useAuth();
  const normalizedTab = normalizeTabId(activeTab);
  const activeSection = findSectionByTab(normalizedTab);
  const [expandedSection, setExpandedSection] = useState(activeSection.id);

  useEffect(() => {
    if (activeSection?.children?.length > 1) {
      setExpandedSection(activeSection.id);
    }
  }, [activeSection.id, activeSection?.children?.length]);

  const handleNav = (id) => {
    onSelectTab(id);
    if (mobileOpen) onCloseMobile();
  };

  const handleSectionClick = (section) => {
    const hasSubmenu = section.children.length > 1;
    if (!hasSubmenu) {
      handleNav(section.defaultTab);
      return;
    }

    if (activeSection.id === section.id) {
      setExpandedSection((prev) => (prev === section.id ? null : section.id));
    } else {
      setExpandedSection(section.id);
      handleNav(section.defaultTab);
    }
  };

  const initials = (user?.name || 'S')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const sidebarContent = (isMobile = false) => {
    const isMini = !isMobile && collapsed;

    return (
      <div className="flex flex-col h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-primary)] select-none">
        {/* Dossier Brand Header */}
        <div className="flex items-center justify-between px-3.5 h-14 shrink-0 border-b border-[var(--border-subtle)]">
          {!isMini && (
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className="flex items-center gap-2.5 text-left cursor-pointer group"
            >
              <div className="w-8 h-8 rounded-xl bg-[var(--accent)] text-white flex items-center justify-center shadow-sm border border-red-400/20">
                <ShieldAlert className="w-4 h-4" />
              </div>
              <div>
                <span className="font-dossier font-bold text-sm tracking-wider text-[var(--text-primary)]">
                  EXAMAI 2.0
                </span>
                <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-[var(--bronze-text)] -mt-0.5">
                  Command Centre
                </span>
              </div>
            </button>
          )}

          {isMobile ? (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              aria-label="Close sidebar"
            >
              <X className="w-5 h-5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className={`p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer ${
                isMini ? 'mx-auto' : ''
              }`}
              title={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={isMini ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isMini ? (
                <PanelLeftOpen className="w-4.5 h-4.5" />
              ) : (
                <PanelLeftClose className="w-4.5 h-4.5" />
              )}
            </button>
          )}
        </div>

        {/* Quick AI Chat Action */}
        <div className="px-3 pt-3 pb-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (mobileOpen) onCloseMobile();
            }}
            title="New Study Session"
            className={`w-full flex items-center gap-2.5 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] hover:bg-[var(--accent)] hover:text-white text-[var(--accent-text)] font-medium text-xs sm:text-sm transition cursor-pointer ${
              isMini ? 'justify-center p-2.5' : 'px-3 py-2.5'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!isMini && <span>New Study Session</span>}
          </button>
        </div>

        {/* Strictly 6 Main Headings + Optional Expandable Submenus */}
        <div className="flex-1 overflow-y-auto px-2.5 py-1.5 space-y-4">
          <nav className="space-y-1" aria-label="Primary navigation">
            {NAV_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isSectionActive = activeSection.id === section.id;
              const hasSubmenu = section.children.length > 1;
              const isExpanded = !isMini && hasSubmenu && expandedSection === section.id;

              return (
                <div key={section.id} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => handleSectionClick(section)}
                    title={isMini ? section.label : undefined}
                    aria-expanded={hasSubmenu ? isExpanded : undefined}
                    className={`w-full flex items-center gap-2.5 rounded-xl text-[13px] transition cursor-pointer ${
                      isMini ? 'justify-center p-2.5' : 'px-3 py-2.5 justify-between'
                    } ${
                      isSectionActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold border border-[var(--accent)]/25'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      {!isMini && <span className="truncate">{section.label}</span>}
                    </span>
                    {!isMini && hasSubmenu && (
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="ml-4 pl-3 border-l border-[var(--border-primary)] space-y-0.5 py-0.5 animate-fade-in">
                      {section.children.map((sub) => {
                        const SubIcon = sub.icon;
                        const subActive = normalizedTab === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => handleNav(sub.id)}
                            className={`w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition cursor-pointer ${
                              subActive
                                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-semibold'
                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <SubIcon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                            <span className="truncate">{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Recent Conversations */}
          {!isMini && conversations.length > 0 && (
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              <div className="px-3 mb-1.5 flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[var(--text-muted)]">
                  Recent Sessions
                </span>
              </div>
              <div className="space-y-0.5">
                {conversations.slice(0, 6).map((conv) => {
                  const isSelected =
                    normalizedTab === 'assistant' && activeConversationId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      className={`group flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs transition ${
                        isSelected
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectConversation(conv.id);
                          if (mobileOpen) onCloseMobile();
                        }}
                        className="flex-1 truncate text-left py-0.5 cursor-pointer"
                        title={conv.title}
                      >
                        {conv.title || 'New Study Session'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] transition cursor-pointer"
                        aria-label="Delete conversation"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* User Dossier Profile & System Config Footer */}
        <div className="p-2.5 border-t border-[var(--border-subtle)] shrink-0">
          <div
            className={`flex items-center gap-2 rounded-xl p-2 hover:bg-[var(--bg-hover)] transition ${
              isMini ? 'flex-col justify-center gap-1.5' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => handleNav('settings')}
              title={isMini ? 'System Settings' : `${user?.name || 'Student'} — Open Settings`}
              className="w-8 h-8 rounded-full bg-[var(--tactical)] text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0 border border-white/10 cursor-pointer"
            >
              {initials}
            </button>

            {!isMini && (
              <>
                <button
                  type="button"
                  onClick={() => handleNav('settings')}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                    {user?.name || 'Student'}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {user?.department || user?.email}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('settings')}
                  title="System Settings"
                  aria-label="System Settings"
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    normalizedTab === 'settings'
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={logout}
                  title="Sign out"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-surface)] transition cursor-pointer"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-all duration-200 ease-out h-screen sticky top-0 z-20 ${
          collapsed ? 'w-[68px]' : 'w-[266px]'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Overlay Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-50 animate-fade-in">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
