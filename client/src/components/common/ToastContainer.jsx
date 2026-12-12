import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const STYLES = {
  success:
    'border-emerald-500/25 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/80 dark:text-emerald-100',
  error:
    'border-rose-500/25 bg-rose-50 text-rose-900 dark:bg-rose-950/80 dark:text-rose-100',
  warning:
    'border-amber-500/25 bg-amber-50 text-amber-900 dark:bg-amber-950/80 dark:text-amber-100',
  info:
    'border-indigo-500/25 bg-white text-slate-900 dark:bg-[#181c26] dark:text-slate-100',
};

export default function ToastContainer() {
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((item) => {
        const Icon = ICONS[item.type] || Info;
        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 shadow-lg backdrop-blur-md animate-fade-in text-sm ${
              STYLES[item.type] || STYLES.info
            }`}
          >
            <Icon className="w-4 h-4 mt-0.5 shrink-0 opacity-85" />
            <p className="flex-1 leading-snug font-medium">{item.message}</p>
            <button
              type="button"
              onClick={() => removeToast(item.id)}
              className="opacity-60 hover:opacity-100 transition p-0.5 rounded-md"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
