import { Link } from 'react-router-dom';
import { X, CheckCircle2, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { useToastStore } from '../stores/useToastStore';
import { useUiCopy } from '../i18n/uiCopy';

export function ToastHost() {
  const c = useUiCopy();
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
      aria-atomic="true"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.tone === 'success'
            ? CheckCircle2
            : toast.tone === 'warning'
            ? AlertTriangle
            : toast.tone === 'error'
            ? AlertCircle
            : Info;
        const iconColor =
          toast.tone === 'success'
            ? 'text-[#27D980]'
            : toast.tone === 'warning'
            ? 'text-[#FFB547]'
            : toast.tone === 'error'
            ? 'text-[#FF526B]'
            : 'text-[#28C5FF]';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto bg-[#171C2B] border border-white/12 rounded-xl px-4 py-3 shadow-2xl flex items-start gap-3"
            role="status"
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${iconColor}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#F4F5FA] leading-snug">{toast.title}</p>
              {toast.description && (
                <p className="text-xs text-[#9299AD] mt-0.5 leading-relaxed">{toast.description}</p>
              )}
              {toast.link && (
                <Link
                  to={toast.link}
                  onClick={() => dismiss(toast.id)}
                  className="inline-block text-xs font-semibold text-[#28C5FF] hover:underline mt-1.5"
                >
                  {c.common.openLink}
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label={c.common.dismiss}
              className="text-[#9299AD] hover:text-[#F4F5FA] p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
