import { useEffect } from 'react';
import { AlertTriangle, Combine, Trash2, X } from 'lucide-react';

interface ConfirmDeleteModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  message: string;
  warningNote?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDeleteModal({
  open,
  title,
  subtitle,
  message,
  warningNote,
  confirmLabel = 'Evet, Sil',
  cancelLabel = 'Vazgeç',
  variant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDeleteModalProps) {
  const isPrimary = variant === 'primary';
  const effectiveSubtitle =
    subtitle ?? (isPrimary ? 'Kayıtlarınız korunarak birleştirilir' : 'Bu işlem geri alınamaz');
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-desc"
      data-testid="confirm-delete-modal"
      onClick={(e) => {
        e.stopPropagation();
        onCancel();
      }}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/65 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="flex items-center gap-3">
            <div
              className={[
                'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
                isPrimary ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600',
              ].join(' ')}
            >
              {isPrimary ? (
                <Combine className="h-5 w-5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="confirm-delete-title"
                className="text-base font-bold text-stone-900"
              >
                {title}
              </h2>
              <p className="text-xs text-stone-500">{effectiveSubtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Silme onayını kapat"
            className="rounded-xl p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2.5 px-5 py-4">
          <p
            id="confirm-delete-desc"
            className="text-sm leading-relaxed text-stone-700"
          >
            {message}
          </p>
          {warningNote && (
            <p
              className={[
                'rounded-xl border px-3 py-2 text-xs',
                isPrimary
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-800',
              ].join(' ')}
            >
              {warningNote}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={[
              'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs transition',
              isPrimary
                ? 'bg-emerald-700 hover:bg-emerald-800'
                : 'bg-red-600 hover:bg-red-700',
            ].join(' ')}
          >
            {isPrimary ? (
              <Combine className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
