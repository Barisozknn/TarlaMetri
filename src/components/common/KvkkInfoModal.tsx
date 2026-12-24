import { useEffect } from 'react';
import { ShieldCheck, X, CheckCircle2 } from 'lucide-react';
import {
  KVKK_DISCLOSURE_SECTIONS,
  KVKK_POLICY_VERSION,
} from '../../utils/kvkkConsent';

interface KvkkInfoModalProps {
  open: boolean;
  onClose: () => void;
  /** Onay butonu göstermek için (giriş/kayıt akışında ilk onay sırasında) */
  onAccept?: () => void;
  acceptedAt?: string | null;
}

export function KvkkInfoModal({
  open,
  onClose,
  onAccept,
  acceptedAt = null,
}: KvkkInfoModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="kvkk-modal-title"
      data-testid="kvkk-info-modal"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-stone-950/70 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="flex max-h-[88dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="kvkk-modal-title" className="text-base font-bold text-stone-900">
                KVKK Aydınlatma Metni &amp; Kullanım Bilgilendirmesi
              </h2>
              <p className="text-[11px] text-stone-500">
                6698 Sayılı Kanun Kapsamında Bilgilendirme • Sürüm {KVKK_POLICY_VERSION}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="KVKK metnini kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-stone-700">
          {acceptedAt && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                Onay tarihi: {new Date(acceptedAt).toLocaleString('tr-TR')}
              </span>
            </div>
          )}

          {KVKK_DISCLOSURE_SECTIONS.map((section) => (
            <section key={section.title} className="space-y-1.5">
              <h3 className="text-xs font-bold text-stone-900">{section.title}</h3>
              <ul className="space-y-1.5 pl-4 text-stone-600 list-disc">
                {section.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
          >
            Kapat
          </button>
          {onAccept && (
            <button
              type="button"
              onClick={() => {
                onAccept();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4" />
              Okudum, Onaylıyorum
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
