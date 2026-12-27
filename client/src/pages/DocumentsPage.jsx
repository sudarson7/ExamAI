import { useState } from 'react';
import {
  Search,
  FileText,
  Presentation,
  Image as ImageIcon,
  Trash2,
  Eye,
  FileSpreadsheet,
  Award,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Copy,
  Check,
  Tag,
  Download,
} from 'lucide-react';
import UploadDropzone from '../components/upload/UploadDropzone';
import ConfirmModal from '../components/common/ConfirmModal';
import MarkdownRenderer from '../components/common/MarkdownRenderer';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getTypeIcon(type) {
  if (type === 'ppt' || type === 'pptx') return Presentation;
  if (type === 'jpg' || type === 'jpeg' || type === 'png') return ImageIcon;
  return FileText;
}

export default function DocumentsPage({
  documents = [],
  loading,
  onDocumentsChange,
  onGenerateSummary,
  onGenerateExamAnswer,
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [previewDoc, setPreviewDoc] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewTab, setPreviewTab] = useState('formatted'); // 'formatted' | 'raw' | 'summaries'
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [reprocessingId, setReprocessingId] = useState(null);
  const [editingSubjectId, setEditingSubjectId] = useState(null);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [copiedPreview, setCopiedPreview] = useState(false);
  const [downloadingOriginal, setDownloadingOriginal] = useState(false);
  const { toast } = useToast();

  const subjects = [
    ...new Set(documents.map((d) => (d.subject_name || '').trim()).filter(Boolean)),
  ];

  const filtered = documents.filter((doc) => {
    const matchesSearch =
      doc.original_name.toLowerCase().includes(search.toLowerCase()) ||
      (doc.subject_name || '').toLowerCase().includes(search.toLowerCase());
    const matchesType =
      typeFilter === 'all' ||
      (typeFilter === 'images' && ['jpg', 'jpeg', 'png'].includes(doc.file_type)) ||
      (typeFilter === 'slides' && ['ppt', 'pptx'].includes(doc.file_type)) ||
      doc.file_type === typeFilter;
    const matchesSubject =
      subjectFilter === 'all' || (doc.subject_name || '').trim() === subjectFilter;
    return matchesSearch && matchesType && matchesSubject;
  });

  const openDocument = async (doc) => {
    setPreviewLoading(true);
    setPreviewTab('formatted');
    setPreviewDoc({ ...doc, extracted_text: '', summaries: [] });
    try {
      const data = await api.get(`/documents/${doc.id}`);
      setPreviewDoc(data.document);
    } catch (err) {
      toast.error(err.message);
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSaveSubject = async (docId) => {
    try {
      await api.patch(`/documents/${docId}`, { subjectName: subjectDraft.trim() });
      setEditingSubjectId(null);
      onDocumentsChange();
      toast.success('Subject updated');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleReprocess = async (doc) => {
    setReprocessingId(doc.id);
    try {
      const data = await api.post(`/documents/${doc.id}/reprocess`, {});
      const updated = data.document;
      if (updated.status === 'processed') {
        toast.success(`Re-extracted "${updated.original_name}" (${updated.word_count} words)`);
      } else {
        toast.error(updated.error_message || 'Re-extraction failed');
      }
      onDocumentsChange();
      if (previewDoc?.id === doc.id) {
        const detail = await api.get(`/documents/${doc.id}`);
        setPreviewDoc(detail.document);
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReprocessingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/documents/${deleteTarget.id}`);
      toast.success(`Deleted "${deleteTarget.original_name}"`);
      setDeleteTarget(null);
      onDocumentsChange();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-7 animate-fade-in">
      <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-5 space-y-4">
        <div>
          <h2 className="font-dossier text-lg font-bold text-[var(--text-primary)]">
            Document Intelligence Vault
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Upload PDFs, PowerPoint decks, scanned pages, or handwritten notes. Texts are extracted with page/slide markers for verified study answers.
          </p>
        </div>
        <UploadDropzone onUploaded={onDocumentsChange} />
      </div>

      {/* Document Library */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="font-dossier text-base font-bold text-[var(--text-primary)]">
            Indexed Materials ({filtered.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 sm:w-56">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search files or subjects..."
                className="w-full rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:border-[var(--accent)]"
              />
            </div>

            {subjects.length > 0 && (
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              >
                <option value="all">All Subjects</option>
                {subjects.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            )}

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
            >
              <option value="all">All Types</option>
              <option value="pdf">PDF</option>
              <option value="slides">PPT / PPTX</option>
              <option value="images">Images / Handwritten</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center text-sm text-[var(--text-muted)] gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading vault...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-10 text-center">
            <FileText className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2.5" />
            <p className="text-sm font-medium text-[var(--text-primary)]">
              {documents.length === 0 ? 'Vault is empty' : 'No matching documents'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {documents.length === 0
                ? 'Upload a PDF, PPTX, or handwritten note image above to get started.'
                : 'Try adjusting your search query or filters.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filtered.map((doc) => {
              const Icon = getTypeIcon(doc.file_type);
              const isProcessed = doc.status === 'processed';
              return (
                <div
                  key={doc.id}
                  className="rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-4 hover:border-[var(--accent)]/45 transition"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[var(--bg-subtle)] text-[var(--accent)] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-sm text-[var(--text-primary)] truncate">
                        {doc.original_name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--text-muted)]">
                        <span className="uppercase font-mono text-[11px]">{doc.file_type}</span>
                        <span>•</span>
                        <span>{formatBytes(doc.file_size)}</span>
                        <span>•</span>
                        <span>{new Date(doc.created_at).toLocaleDateString()}</span>
                        {doc.summaries_count > 0 && (
                          <>
                            <span>•</span>
                            <span className="text-[var(--bronze-text)]">
                              {doc.summaries_count} summaries
                            </span>
                          </>
                        )}
                      </div>

                      {/* Subject Association */}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {editingSubjectId === doc.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={subjectDraft}
                              onChange={(e) => setSubjectDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveSubject(doc.id);
                                if (e.key === 'Escape') setEditingSubjectId(null);
                              }}
                              placeholder="e.g. DBMS / Full Stack"
                              className="rounded-lg border border-[var(--accent)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs focus:outline-none w-36"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveSubject(doc.id)}
                              className="text-[11px] font-medium text-[var(--tactical-text)] hover:underline cursor-pointer"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSubjectId(doc.id);
                              setSubjectDraft(doc.subject_name || '');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border border-[var(--border-primary)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--bronze)] transition cursor-pointer"
                            title="Assign or edit subject"
                          >
                            <Tag className="w-3 h-3 text-[var(--bronze)]" />
                            <span>{doc.subject_name || 'Assign Subject'}</span>
                          </button>
                        )}

                        {isProcessed ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--tactical-soft)] text-[var(--tactical-text)]">
                            <CheckCircle2 className="w-3 h-3" />
                            Processed • {doc.word_count || 0} words
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent-text)]">
                            <AlertCircle className="w-3 h-3" />
                            Failed: {doc.error_message || 'Extraction error'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openDocument(doc)}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[var(--text-primary)] transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Open</span>
                      </button>

                      {isProcessed && (
                        <>
                          <button
                            type="button"
                            onClick={() => onGenerateSummary(doc.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[var(--accent-soft)] text-[var(--accent-text)] hover:opacity-90 transition cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Summarize</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onGenerateExamAnswer(doc.id)}
                            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium bg-[var(--bronze-soft)] text-[var(--bronze-text)] hover:opacity-90 transition cursor-pointer"
                          >
                            <Award className="w-3.5 h-3.5" />
                            <span>Exam Answers</span>
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={reprocessingId === doc.id}
                        onClick={() => handleReprocess(doc)}
                        title="Re-extract text"
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent-text)] hover:bg-[var(--bg-hover)] transition cursor-pointer disabled:opacity-50"
                        aria-label={`Re-extract ${doc.original_name}`}
                      >
                        <RefreshCw
                          className={`w-4 h-4 ${
                            reprocessingId === doc.id ? 'animate-spin text-[var(--accent)]' : ''
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(doc)}
                        className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--accent-soft)] transition cursor-pointer"
                        aria-label={`Delete ${doc.original_name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Document Dossier Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-2xl border border-[var(--border-primary)] bg-[var(--bg-surface)] shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border-primary)]">
              <div className="min-w-0">
                <h3 className="font-semibold text-base text-[var(--text-primary)] truncate">
                  {previewDoc.original_name}
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {previewDoc.file_type.toUpperCase()} • {previewDoc.word_count || 0} words
                  {previewDoc.subject_name ? ` • ${previewDoc.subject_name}` : ''}
                  {previewDoc.extraction_method ? ` • ${previewDoc.extraction_method}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {previewDoc.status === 'processed' && previewDoc.extracted_text && (
                  <>
                    <div className="inline-flex rounded-lg border border-[var(--border-primary)] p-0.5 bg-[var(--bg-canvas)] text-xs">
                      <button
                        type="button"
                        onClick={() => setPreviewTab('formatted')}
                        className={`px-2 py-1 rounded-md cursor-pointer ${
                          previewTab === 'formatted'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Formatted
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTab('raw')}
                        className={`px-2 py-1 rounded-md cursor-pointer ${
                          previewTab === 'raw'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Raw
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTab('summaries')}
                        className={`px-2 py-1 rounded-md cursor-pointer ${
                          previewTab === 'summaries'
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        Summaries ({previewDoc.summaries?.length || 0})
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(previewDoc.extracted_text || '');
                        setCopiedPreview(true);
                        setTimeout(() => setCopiedPreview(false), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-primary)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      {copiedPreview ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedPreview ? 'Copied' : 'Copy'}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  disabled={downloadingOriginal}
                  onClick={async () => {
                    setDownloadingOriginal(true);
                    try {
                      await api.downloadFile(
                        `/documents/${previewDoc.id}/file`,
                        previewDoc.original_name || 'document'
                      );
                    } catch (err) {
                      toast.error(err.message);
                    } finally {
                      setDownloadingOriginal(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-primary)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {downloadingOriginal ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download Original</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              {previewLoading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Loading document dossier...</span>
                </div>
              ) : previewDoc.status !== 'processed' ? (
                <div className="rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4 text-sm text-[var(--accent-text)]">
                  Text extraction failed: {previewDoc.error_message || 'No text could be extracted.'}
                </div>
              ) : previewTab === 'summaries' ? (
                previewDoc.summaries?.length > 0 ? (
                  <div className="space-y-4">
                    {previewDoc.summaries.map((s) => (
                      <div
                        key={s.id}
                        className="rounded-xl border border-[var(--border-primary)] bg-[var(--bg-canvas)] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono uppercase text-[var(--accent-text)]">
                            {s.summary_type.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {new Date(s.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <MarkdownRenderer content={s.content} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)] text-center py-8">
                    No summaries generated for this document yet.
                  </p>
                )
              ) : previewTab === 'raw' ? (
                <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-[var(--text-primary)]">
                  {previewDoc.extracted_text || 'No text extracted.'}
                </pre>
              ) : (
                <MarkdownRenderer content={previewDoc.extracted_text || 'No text extracted.'} />
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Purge document from vault?"
        message={`"${deleteTarget?.original_name}" and its extracted text will be permanently removed.`}
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
