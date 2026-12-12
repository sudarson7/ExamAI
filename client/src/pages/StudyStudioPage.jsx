import { useEffect, useState } from 'react';
import { FileSpreadsheet, Award } from 'lucide-react';
import SummariesPage from './SummariesPage';
import ExamAnswersPage from './ExamAnswersPage';

export default function StudyStudioPage({
  documents = [],
  initialMode = 'summaries',
  preselectedDocId,
  preselectedMarks,
  preselectedQuestion,
}) {
  const [mode, setMode] = useState(initialMode);

  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  return (
    <div className="animate-fade-in">
      {/* Unified Workspace Mode Switcher */}
      <div className="border-b border-[var(--border-primary)] bg-[var(--bg-canvas)] px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/examnote-book.jpg"
              alt="ExamNote Dossier"
              className="w-9 h-9 rounded-lg object-cover border border-[var(--accent)]/40 shrink-0"
            />
            <div>
              <span className="font-mono text-[10px] uppercase tracking-widest text-[var(--accent-text)] block -mb-0.5">
                ExamNote Studio
              </span>
              <p className="text-xs text-[var(--text-secondary)]">
                Generate study summaries or source-cited 2, 5, 13, and 16-mark university exam answers in one place.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-primary)] p-1 bg-[var(--bg-surface)] text-xs">
            <button
              type="button"
              onClick={() => setMode('summaries')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                mode === 'summaries'
                  ? 'bg-[var(--accent)] text-white shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Summaries &amp; Notes</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('exam-answers')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                mode === 'exam-answers'
                  ? 'bg-[var(--accent)] text-white shadow-2xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Exam Answers (2M / 5M / 13M / 16M)</span>
            </button>
          </div>
        </div>
      </div>

      {mode === 'summaries' ? (
        <SummariesPage documents={documents} preselectedDocId={preselectedDocId} />
      ) : (
        <ExamAnswersPage
          documents={documents}
          preselectedDocId={preselectedDocId}
          preselectedMarks={preselectedMarks}
          preselectedQuestion={preselectedQuestion}
        />
      )}
    </div>
  );
}
