import { useState, useRef } from 'react';
import {
  UploadCloud,
  FileText,
  Image as ImageIcon,
  Presentation,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import { api } from '../../services/api';
import { useToast } from '../../context/ToastContext';

const ALLOWED_EXTENSIONS = ['.pdf', '.ppt', '.pptx', '.jpg', '.jpeg', '.png'];
const MAX_SIZE_MB = 20;

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

function getFileIcon(name = '') {
  const lower = name.toLowerCase();
  if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) return Presentation;
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) return ImageIcon;
  return FileText;
}

export default function UploadDropzone({ onUploaded, compact = false }) {
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState([]);
  const inputRef = useRef(null);
  const { toast } = useToast();

  const validateFile = (file) => {
    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return `Unsupported file type (${ext}). Allowed: PDF, PPT, PPTX, JPG, PNG.`;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      return `File exceeds ${MAX_SIZE_MB} MB size limit.`;
    }
    return null;
  };

  const processFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    for (const file of files) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const validationError = validateFile(file);
      const isImage = /\.(jpg|jpeg|png)$/i.test(file.name);
      const previewUrl = isImage ? URL.createObjectURL(file) : null;

      if (validationError) {
        setUploads((prev) => [
          {
            id,
            name: file.name,
            size: file.size,
            previewUrl,
            progress: 0,
            status: 'failed',
            error: validationError,
          },
          ...prev,
        ]);
        toast.error(validationError);
        continue;
      }

      setUploads((prev) => [
        {
          id,
          name: file.name,
          size: file.size,
          previewUrl,
          progress: 0,
          status: 'uploading',
          statusText: 'Uploading file...',
        },
        ...prev,
      ]);

      try {
        const res = await api.uploadFile('/documents/upload', file, (pct) => {
          setUploads((prev) =>
            prev.map((u) =>
              u.id === id
                ? {
                    ...u,
                    progress: pct,
                    status: pct >= 100 ? 'processing' : 'uploading',
                    statusText:
                      pct >= 100
                        ? isImage
                          ? 'Running OCR text extraction...'
                          : 'Extracting document text...'
                        : `Uploading ${pct}%...`,
                  }
                : u
            )
          );
        });

        const doc = res.document;
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id
              ? {
                  ...u,
                  progress: 100,
                  status: doc.status === 'processed' ? 'processed' : 'failed',
                  statusText:
                    doc.status === 'processed'
                      ? `Extracted ${doc.word_count || 0} words`
                      : doc.error_message || 'Extraction failed',
                  error: doc.status === 'failed' ? doc.error_message : null,
                  document: doc,
                }
              : u
          )
        );

        if (doc.status === 'processed') {
          toast.success(`"${file.name}" processed (${doc.word_count || 0} words extracted)`);
          if (onUploaded) onUploaded(doc);
        } else {
          toast.error(doc.error_message || `Could not extract text from "${file.name}"`);
        }
      } catch (err) {
        setUploads((prev) =>
          prev.map((u) =>
            u.id === id
              ? {
                  ...u,
                  status: 'failed',
                  error: err.message,
                  statusText: err.message,
                }
              : u
          )
        );
        toast.error(err.message);
      }
    }
  };

  const removeUploadItem = (id) => {
    setUploads((prev) => {
      const target = prev.find((u) => u.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((u) => u.id !== id);
    });
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          processFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={`relative rounded-2xl border-2 border-dashed transition-all cursor-pointer ${
          compact ? 'p-5' : 'p-8 sm:p-10'
        } text-center ${
          dragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-primary)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-subtle)]/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.ppt,.pptx,.jpg,.jpeg,.png"
          onChange={(e) => {
            processFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />

        <div className="mx-auto w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mb-3.5">
          <UploadCloud className="w-6 h-6" />
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
          Drop your study material here, or <span className="text-[var(--accent)]">browse</span>
        </h3>
        <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-secondary)]">
          Supports PDF, PPT, PPTX, JPG, PNG &amp; handwritten note photos (max {MAX_SIZE_MB} MB)
        </p>
      </div>

      {uploads.length > 0 && (
        <div className="space-y-2.5">
          {uploads.map((item) => {
            const Icon = getFileIcon(item.name);
            return (
              <div
                key={item.id}
                className="flex items-center gap-3.5 rounded-xl border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3 animate-fade-in"
              >
                {item.previewUrl ? (
                  <img
                    src={item.previewUrl}
                    alt={item.name}
                    className="w-11 h-11 rounded-lg object-cover border border-[var(--border-primary)] shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-lg bg-[var(--bg-subtle)] flex items-center justify-center text-[var(--accent)] shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                      {item.name}
                    </p>
                    <span className="text-xs text-[var(--text-muted)] shrink-0">
                      {formatBytes(item.size)}
                    </span>
                  </div>

                  {(item.status === 'uploading' || item.status === 'processing') && (
                    <div className="mt-1.5 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-300"
                          style={{ width: `${item.progress}%` }}
                        />
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />
                        <span>{item.statusText}</span>
                      </p>
                    </div>
                  )}

                  {item.status === 'processed' && (
                    <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.statusText}</span>
                    </p>
                  )}

                  {item.status === 'failed' && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.error || item.statusText}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => removeUploadItem(item.id)}
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition cursor-pointer"
                  aria-label="Remove item"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
