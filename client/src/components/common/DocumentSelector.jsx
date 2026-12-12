import { FileText, ChevronDown, Check, Sparkles } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';

export default function DocumentSelector({
  documents = [],
  selectedIds = [],
  onChange,
  multiple = false,
  placeholder = 'Select study material...',
  allowNone = false,
  noneLabel = 'General Mode (No document)',
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const readyDocs = documents.filter((d) => d.status === 'processed');
  const selectedDocs = readyDocs.filter((d) => selectedIds.includes(d.id));

  const toggleId = (id) => {
    if (!multiple) {
      onChange([id]);
      setOpen(false);
      return;
    }
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const label =
    selectedDocs.length === 0
      ? allowNone
        ? noneLabel
        : placeholder
      : selectedDocs.length === 1
      ? selectedDocs[0].original_name
      : `${selectedDocs.length} documents selected`;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] hover:border-[var(--accent)]/60 transition cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {selectedDocs.length > 0 ? (
            <FileText className="w-4 h-4 text-[var(--accent)] shrink-0" />
          ) : (
            <Sparkles className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          )}
          <span className="truncate font-medium">{label}</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-30 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] shadow-xl py-1.5 max-h-64 overflow-y-auto animate-fade-in">
          {allowNone && (
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setOpen(false);
              }}
              className="w-full flex items-center justify-between px-3.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)] transition cursor-pointer"
            >
              <span className="text-[var(--text-secondary)]">{noneLabel}</span>
              {selectedIds.length === 0 && <Check className="w-4 h-4 text-[var(--accent)]" />}
            </button>
          )}

          {readyDocs.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-[var(--text-muted)] text-center">
              No processed documents yet. Upload a PDF, PPTX, or image note first.
            </div>
          ) : (
            readyDocs.map((doc) => {
              const active = selectedIds.includes(doc.id);
              return (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => toggleId(doc.id)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-sm hover:bg-[var(--bg-hover)] transition cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-[var(--text-primary)]">
                      {doc.original_name}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {doc.file_type.toUpperCase()} • {doc.word_count || 0} words
                    </p>
                  </div>
                  {active && <Check className="w-4 h-4 text-[var(--accent)] shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
