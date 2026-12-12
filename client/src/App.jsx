import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { VoiceProvider } from './context/VoiceContext';
import ToastContainer from './components/common/ToastContainer';
import { AmbientParticles } from './components/common/TacticalEffects';
import AuthScreen from './components/auth/AuthScreen';
import Sidebar from './components/layout/Sidebar';
import TopBar from './components/layout/TopBar';
import SectionTabs from './components/layout/SectionTabs';
import DashboardPage from './pages/DashboardPage';
import AssistantPage from './pages/AssistantPage';
import DocumentsPage from './pages/DocumentsPage';
import SummariesPage from './pages/SummariesPage';
import ExamAnswersPage from './pages/ExamAnswersPage';
import ImportantQuestionsPage from './pages/ImportantQuestionsPage';
import QuizPage from './pages/QuizPage';
import SyllabusPage from './pages/SyllabusPage';
import EvaluatorPage from './pages/EvaluatorPage';
import PlannerPage from './pages/PlannerPage';
import StudyHistoryPage from './pages/StudyHistoryPage';
import SettingsPage from './pages/SettingsPage';
import { api } from './services/api';
import { normalizeTabId } from './constants/navigation';

function Workspace() {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [initialChatPrompt, setInitialChatPrompt] = useState('');
  const [dashboardData, setDashboardData] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [aiStatus, setAiStatus] = useState(null);

  // Cross-tab preselection helpers
  const [studioDocId, setStudioDocId] = useState(null);
  const [examMarks, setExamMarks] = useState(5);
  const [examQuestion, setExamQuestion] = useState('');
  const [plannerSyllabus, setPlannerSyllabus] = useState(null);

  const navigateTo = useCallback((tab) => {
    setActiveTab(normalizeTabId(tab));
  }, []);

  const fetchDocuments = useCallback(async () => {
    setDocsLoading(true);
    try {
      const data = await api.get('/documents');
      setDocuments(data.documents || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDocsLoading(false);
    }
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      const data = await api.get('/chat/conversations');
      setConversations(data.conversations || []);
    } catch {
      // handled silently
    }
  }, []);

  const fetchDashboard = useCallback(async () => {
    setDashboardLoading(true);
    try {
      const data = await api.get('/dashboard');
      setDashboardData(data);
    } catch {
      // handled silently
    } finally {
      setDashboardLoading(false);
    }
  }, []);

  const fetchAiStatus = useCallback(async () => {
    try {
      const data = await api.get('/settings/ai');
      setAiStatus(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchDocuments();
    fetchConversations();
    fetchDashboard();
    fetchAiStatus();
  }, [isAuthenticated, fetchDocuments, fetchConversations, fetchDashboard, fetchAiStatus]);

  // Refresh dashboard metrics when visiting dashboard
  useEffect(() => {
    if (isAuthenticated && activeTab === 'dashboard') {
      fetchDashboard();
    }
  }, [activeTab, isAuthenticated, fetchDashboard]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)] gap-2.5">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--accent)]" />
        <span className="text-sm font-medium">Loading ExamAI workspace...</span>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  const handleNewChat = () => {
    setActiveConversationId(null);
    setInitialChatPrompt('');
    setActiveTab('assistant');
  };

  const handleSelectConversation = (convId) => {
    setActiveConversationId(convId);
    setActiveTab('assistant');
  };

  const handleDeleteConversation = async (convId) => {
    try {
      await api.delete(`/chat/conversations/${convId}`);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        setActiveConversationId(null);
      }
      toast.success('Conversation deleted');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleStartChatWithPrompt = (prompt) => {
    setActiveConversationId(null);
    setInitialChatPrompt(prompt);
    setActiveTab('assistant');
  };

  const handleDocumentsChanged = () => {
    fetchDocuments();
    fetchDashboard();
  };

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--bg-canvas)] text-[var(--text-primary)] relative">
      <AmbientParticles />
      <Sidebar
        activeTab={activeTab}
        onSelectTab={navigateTo}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <TopBar
          activeTab={activeTab}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onQuickUpload={() => navigateTo('documents')}
          aiStatus={aiStatus}
        />

        <SectionTabs activeTab={activeTab} onSelectTab={navigateTo} />

        <main className="flex-1 min-h-0 overflow-y-auto">
          {activeTab === 'dashboard' && (
            <DashboardPage
              dashboardData={dashboardData}
              loading={dashboardLoading}
              onNavigate={navigateTo}
              onStartChatWithPrompt={handleStartChatWithPrompt}
              onSelectConversation={handleSelectConversation}
              onOpenExamMark={(marks) => {
                setExamMarks(marks);
                navigateTo('exam-answers');
              }}
              onOpenSummaries={() => navigateTo('summaries')}
              onRefreshDashboard={fetchDashboard}
            />
          )}

          {activeTab === 'assistant' && (
            <AssistantPage
              documents={documents}
              conversationId={activeConversationId}
              initialPrompt={initialChatPrompt}
              onClearInitialPrompt={() => setInitialChatPrompt('')}
              onConversationCreated={(conv) => {
                if (conv) {
                  setActiveConversationId(conv.id);
                  setConversations((prev) => [
                    conv,
                    ...prev.filter((c) => c.id !== conv.id),
                  ]);
                }
              }}
              onDocumentUploaded={handleDocumentsChanged}
            />
          )}

          {activeTab === 'documents' && (
            <DocumentsPage
              documents={documents}
              loading={docsLoading}
              onDocumentsChange={handleDocumentsChanged}
              onGenerateSummary={(docId) => {
                setStudioDocId(docId);
                navigateTo('summaries');
              }}
              onGenerateExamAnswer={(docId) => {
                setStudioDocId(docId);
                navigateTo('exam-answers');
              }}
            />
          )}

          {activeTab === 'summaries' && (
            <SummariesPage
              documents={documents}
              preselectedDocId={studioDocId}
              initialMode="short"
            />
          )}

          {activeTab === 'exam-answers' && (
            <ExamAnswersPage
              documents={documents}
              preselectedDocId={studioDocId}
              preselectedMarks={examMarks}
              preselectedQuestion={examQuestion}
            />
          )}

          {activeTab === 'syllabus' && (
            <SyllabusPage
              onPrepareExamTopic={(topicTitle) => {
                setExamQuestion(topicTitle);
                navigateTo('exam-answers');
              }}
              onPlanFromSyllabus={(syl) => {
                setPlannerSyllabus(syl);
                navigateTo('planner');
              }}
            />
          )}

          {activeTab === 'evaluator' && <EvaluatorPage documents={documents} />}

          {activeTab === 'planner' && <PlannerPage preselectedSyllabus={plannerSyllabus} />}

          {activeTab === 'revision-notes' && (
            <SummariesPage
              documents={documents}
              preselectedDocId={studioDocId}
              initialMode="revision"
              defaultFlashcards={true}
              headingLabel="Revision Notes & Recall Flashcards"
              subheadingLabel="Generate cram sheets, key definitions, and flip interactive recall flashcards from your study notes."
            />
          )}

          {activeTab === 'questions' && <ImportantQuestionsPage documents={documents} />}

          {activeTab === 'quiz' && <QuizPage documents={documents} />}

          {activeTab === 'history' && (
            <StudyHistoryPage
              dashboardData={dashboardData}
              onNavigate={(tab) => navigateTo(tab)}
              onSelectConversation={handleSelectConversation}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage onAiStatusChange={(status) => setAiStatus(status)} />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <VoiceProvider>
          <AuthProvider>
            <Workspace />
            <ToastContainer />
          </AuthProvider>
        </VoiceProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
