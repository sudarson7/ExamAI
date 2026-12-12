import {
  LayoutDashboard,
  BookOpenCheck,
  MessageSquareText,
  FolderOpen,
  FileSpreadsheet,
  GraduationCap,
  BookOpen,
  HelpCircle,
  Award,
  Swords,
  Layers,
  Target,
  BarChart3,
  FileCheck2,
  History,
  Settings,
} from 'lucide-react';

/**
 * Canonical 6-section sidebar structure for ExamAI 2.0.
 * Preserves all existing page views as expandable sub-items / internal hub tabs.
 */
export const NAV_SECTIONS = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    defaultTab: 'dashboard',
    children: [{ id: 'dashboard', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    id: 'study-hub',
    label: 'Study Hub',
    icon: BookOpenCheck,
    defaultTab: 'assistant',
    children: [
      { id: 'assistant', label: 'AI Workspace', icon: MessageSquareText },
      { id: 'documents', label: 'Document Vault & Uploads', icon: FolderOpen },
      { id: 'summaries', label: 'Summaries & Explanations', icon: FileSpreadsheet },
    ],
  },
  {
    id: 'exam-prep',
    label: 'Exam Preparation',
    icon: GraduationCap,
    defaultTab: 'syllabus',
    children: [
      { id: 'syllabus', label: 'Syllabus & Topics', icon: BookOpen },
      { id: 'questions', label: 'Important Questions', icon: HelpCircle },
      { id: 'exam-answers', label: 'Mark-Based Answers', icon: Award },
    ],
  },
  {
    id: 'practice-arena',
    label: 'Practice Arena',
    icon: Swords,
    defaultTab: 'quiz',
    children: [{ id: 'quiz', label: 'Quizzes & Mock Tests', icon: Swords }],
  },
  {
    id: 'revision-centre',
    label: 'Revision Centre',
    icon: Layers,
    defaultTab: 'planner',
    children: [
      { id: 'planner', label: 'Planner & Missions', icon: Target },
      { id: 'revision-notes', label: 'Revision Notes & Flashcards', icon: Layers },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    icon: BarChart3,
    defaultTab: 'evaluator',
    children: [
      { id: 'evaluator', label: 'Handwriting Evaluator', icon: FileCheck2 },
      { id: 'history', label: 'Activity & Progress', icon: History },
    ],
  },
];

export function normalizeTabId(tabId) {
  if (tabId === 'study-studio') return 'summaries';
  return tabId || 'dashboard';
}

export function findSectionByTab(tabId) {
  const normalized = normalizeTabId(tabId);
  if (normalized === 'settings') {
    return {
      id: 'settings',
      label: 'System Settings',
      icon: Settings,
      defaultTab: 'settings',
      children: [],
    };
  }
  return (
    NAV_SECTIONS.find((sec) => sec.children.some((item) => item.id === normalized)) ||
    NAV_SECTIONS[0]
  );
}

export function findSubItemByTab(tabId) {
  const normalized = normalizeTabId(tabId);
  if (normalized === 'settings') {
    return { id: 'settings', label: 'System Settings', icon: Settings };
  }
  for (const sec of NAV_SECTIONS) {
    const match = sec.children.find((item) => item.id === normalized);
    if (match) return match;
  }
  return NAV_SECTIONS[0].children[0];
}
