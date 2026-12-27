import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  FileText,
  X,
  CheckCircle2,
  Mail,
  ExternalLink,
} from 'lucide-react';
import {
  DATA_CONTROLLER_NAME,
  KVKK_DISCLOSURE_SECTIONS,
  KVKK_POLICY_VERSION,
  LEGAL_PUBLIC_PRIVACY_PATH,
  LEGAL_PUBLIC_TERMS_PATH,
  SUPPORT_CONTACT_EMAIL,
  TERMS_OF_USE_SECTIONS,
} from '../../utils/kvkkConsent';
import { isNativeApp } from '../../utils/nativePlatform';

export type LegalModalTab = 'kvkk' | 'terms';

interface KvkkInfoModalProps {
  open: boolean;
  onClose: () => void;
  /** İlk sekme: 'kvkk' (Aydınlatma Metni) veya 'terms' (Kullanım Koşulları) */
  initialTab?: LegalModalTab;
  /** Kullanım Koşulları onayı göstermek için (giriş/kayıt akışında) */
  onAccept?: () => void;
  acceptedAt?: string | null;
}

export function KvkkInfoModal({
  open,
  onClose,
  initialTab = 'kvkk',
  onAccept,
  acceptedAt = null,
}: KvkkInfoModalProps) {
  const [activeTab, setActiveTab] = useState<LegalModalTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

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

  const sections =
    activeTab === 'kvkk' ? KVKK_DISCLOSURE_SECTIONS : TERMS_OF_USE_SECTIONS;
  const publicUrl =
    activeTab === 'kvkk'
      ? `https://tarla-metri.vercel.app${LEGAL_PUBLIC_PRIVACY_PATH}`
      : `https://tarla-metri.vercel.app${LEGAL_PUBLIC_TERMS_PATH}`;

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
              {activeTab === 'kvkk' ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <FileText className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="kvkk-modal-title"
                className="text-base font-bold text-stone-900"
              >
                {activeTab === 'kvkk'
                  ? 'KVKK & Çerez Aydınlatma Metni'
                  : 'Kullanım Koşulları & Sorumluluk Reddi'}
              </h2>
              <p className="text-[11px] text-stone-500">
                6698 Sayılı Kanun Kapsamında Bilgilendirme • Sürüm{' '}
                {KVKK_POLICY_VERSION}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Yasal bilgilendirme penceresini kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Sekme Seçici: KVKK Aydınlatma vs. Kullanım Koşulları */}
        <div className="border-b border-stone-200 bg-stone-50/70 px-5 py-2.5">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setActiveTab('kvkk')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition',
                activeTab === 'kvkk'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              KVKK &amp; Çerez
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('terms')}
              className={[
                'inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition',
                activeTab === 'terms'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Kullanım Koşulları
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-stone-700">
          {/* Veri Sorumlusu & İletişim Özet Kartı */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-[11px]">
            <div>
              <span className="font-semibold text-stone-500">
                Veri Sorumlusu &amp; Geliştirici:{' '}
              </span>
              <strong className="text-stone-900">{DATA_CONTROLLER_NAME}</strong>
            </div>
            <a
              href={`mailto:${SUPPORT_CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {SUPPORT_CONTACT_EMAIL}
            </a>
          </div>

          {acceptedAt && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>
                Kullanım Koşulları onay tarihi:{' '}
                {new Date(acceptedAt).toLocaleString('tr-TR')}
              </span>
            </div>
          )}

          {sections.map((section) => (
            <section key={section.title} className="space-y-1.5">
              <h3 className="text-xs font-bold text-stone-900">
                {section.title}
              </h3>
              <ul className="list-disc space-y-1.5 pl-4 text-stone-600">
                {section.items.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5">
          <a
            href={
              isNativeApp()
                ? publicUrl
                : activeTab === 'kvkk'
                  ? LEGAL_PUBLIC_PRIVACY_PATH
                  : LEGAL_PUBLIC_TERMS_PATH
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Web sayfasında aç
          </a>

          <div className="flex flex-wrap items-center gap-2">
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
                Koşulları Kabul Ediyorum
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
