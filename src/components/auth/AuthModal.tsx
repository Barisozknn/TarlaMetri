import { useEffect, useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import {
  X,
  Cloud,
  Mail,
  Lock,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  FileText,
} from 'lucide-react';
import { getFirebaseServices } from '../../lib/firebaseClient';
import {
  hasAcceptedKvkkConsent,
  saveKvkkConsent,
} from '../../utils/kvkkConsent';
import { KvkkInfoModal, type LegalModalTab } from '../common/KvkkInfoModal';

interface AuthModalProps {
  open: boolean;
  isFirstLaunch?: boolean;
  onClose: () => void;
  onAuthenticated: () => void;
}

type AuthMode = 'login' | 'signup' | 'reset';

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-posta adresi veya şifre hatalı.';
    case 'auth/email-already-in-use':
      return 'Bu e-posta adresi zaten kayıtlı. Giriş Yap sekmesini kullanın.';
    case 'auth/weak-password':
      return 'Şifre en az 6 karakter olmalıdır.';
    case 'auth/invalid-email':
      return 'Lütfen geçerli bir e-posta adresi girin.';
    case 'auth/too-many-requests':
      return 'Çok fazla başarısız deneme yapıldı. Lütfen biraz sonra tekrar deneyin.';
    case 'auth/network-request-failed':
      return 'İnternet bağlantısı kurulamadı. Bağlantınızı kontrol edin.';
    default:
      return err instanceof Error
        ? err.message
        : 'Firebase kimlik doğrulama sırasında bir hata oluştu.';
  }
}

export function AuthModal({
  open,
  isFirstLaunch = false,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [termsAlreadyAccepted, setTermsAlreadyAccepted] = useState<boolean>(() =>
    hasAcceptedKvkkConsent(),
  );
  const [termsChecked, setTermsChecked] = useState<boolean>(() =>
    hasAcceptedKvkkConsent(),
  );
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalModalTab>('kvkk');

  useEffect(() => {
    if (!open) return;
    const accepted = hasAcceptedKvkkConsent();
    setTermsAlreadyAccepted(accepted);
    setTermsChecked(accepted);
    setLegalModalOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(false);
  }, [open, mode]);

  useEffect(() => {
    if (!open || legalModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, legalModalOpen, onClose]);

  if (!open) return null;

  const needsTermsAcceptance = !termsAlreadyAccepted && mode !== 'reset';

  const openLegalModal = (tab: LegalModalTab) => {
    setLegalModalTab(tab);
    setLegalModalOpen(true);
  };

  const handleAcceptTermsDirectly = () => {
    saveKvkkConsent();
    setTermsAlreadyAccepted(true);
    setTermsChecked(true);
    setErrorMsg(null);
  };

  const handleContinueWithoutAccount = () => {
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (needsTermsAcceptance && !termsChecked) {
      setErrorMsg(
        'Devam etmek için Kullanım Koşulları ve Sorumluluk Reddi onay kutusunu işaretleyin.',
      );
      return;
    }

    const services = getFirebaseServices();
    if (!services) {
      setErrorMsg(
        'Firebase bağlantısı henüz yapılandırılmamış. .env.local dosyasına Firebase Web App bilgilerinizi ekleyin.',
      );
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(services.auth, email.trim(), password);
        if (!termsAlreadyAccepted) {
          saveKvkkConsent();
          setTermsAlreadyAccepted(true);
        }
        onAuthenticated();
        onClose();
      } else if (mode === 'signup') {
        if (password.length < 6) {
          throw new Error('Şifre en az 6 karakter olmalıdır.');
        }
        await createUserWithEmailAndPassword(
          services.auth,
          email.trim(),
          password,
        );
        if (!termsAlreadyAccepted) {
          saveKvkkConsent();
          setTermsAlreadyAccepted(true);
        }
        onAuthenticated();
        onClose();
      } else {
        await sendPasswordResetEmail(services.auth, email.trim());
        setInfoMsg(
          'Şifre sıfırlama bağlantısı e-posta adresinize gönderildi.',
        );
      }
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-3 backdrop-blur-xs sm:p-5"
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-stone-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="auth-modal-title"
                className="text-base font-bold text-stone-900"
              >
                {isFirstLaunch && mode !== 'reset'
                  ? "TarlaMetri'ye Hoş Geldiniz"
                  : mode === 'login'
                    ? 'Hesabına Giriş Yap'
                    : mode === 'signup'
                      ? 'Hesap Oluştur'
                      : 'Şifre Sıfırlama'}
              </h2>
              <p className="text-xs text-stone-500">
                {isFirstLaunch && mode !== 'reset'
                  ? 'Verilerinizi tüm cihazlarınızda eşitlemek için giriş yapın veya kayıt olun'
                  : 'Telefon ve bilgisayar arasında tarlalarınızı eşitleyin'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={isFirstLaunch ? handleContinueWithoutAccount : onClose}
            aria-label="Giriş penceresini kapat"
            title="Giriş penceresini kapat"
            className="rounded-xl p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {/* Giriş / Kayıt Mod Seçici */}
          <div className="grid grid-cols-2 rounded-xl border border-stone-200 bg-stone-50 p-1">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={[
                'rounded-lg py-1.5 text-xs font-bold transition',
                mode === 'login'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              Giriş Yap
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className={[
                'rounded-lg py-1.5 text-xs font-bold transition',
                mode === 'signup'
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900',
              ].join(' ')}
            >
              Kayıt Ol
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700">
              E-posta Adresi
            </label>
            <div className="relative mt-1">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="email"
                required
                aria-label="E-posta adresi"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@eposta.com"
                className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block text-xs font-semibold text-stone-700">
                Şifre
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="password"
                  required
                  minLength={6}
                  aria-label="Şifre"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="En az 6 karakter"
                  className="h-10 w-full rounded-xl border border-stone-300 bg-white pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
                />
              </div>
            </div>
          )}

          {/* KVKK Aydınlatma Bilgilendirmesi (Onay kutusundan bağımsız şeffaf bilgilendirme) */}
          <div
            data-testid="kvkk-disclosure-notice"
            className="rounded-2xl border border-stone-200 bg-stone-50/80 p-3 text-[11px] leading-relaxed text-stone-600"
          >
            <p>
              Kişisel verilerinizin işlenmesi, bulut altyapısı (Firebase / Cloudflare R2) ve
              zorunlu yerel depolama hakkında{' '}
              <button
                type="button"
                onClick={() => openLegalModal('kvkk')}
                className="inline-flex items-center gap-1 font-bold text-emerald-700 underline decoration-emerald-600/60 hover:text-emerald-800"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                KVKK &amp; Çerez Aydınlatma Metni
              </button>
              &apos;ni inceleyebilirsiniz.
            </p>
          </div>

          {/* Kullanım Koşulları & Sorumluluk Reddi Onayı (Giriş / Kayıt için tek seferlik) */}
          {needsTermsAcceptance && (
            <div
              data-testid="kvkk-consent-box"
              className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-stone-700"
            >
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  aria-label="Kullanım Koşulları ve Sorumluluk Reddi metnini kabul ediyorum"
                  checked={termsChecked}
                  onChange={(e) => {
                    setTermsChecked(e.target.checked);
                    if (e.target.checked) setErrorMsg(null);
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-emerald-700"
                />
                <span className="leading-relaxed">
                  <strong className="text-stone-900">
                    Kullanım Koşulları ve Tarımsal Sorumluluk Reddi
                  </strong>
                  &apos;ni okudum, kabul ediyorum; KVKK Aydınlatma Metni ile
                  bilgilendirildim.{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      openLegalModal('terms');
                    }}
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 underline decoration-emerald-600/60 hover:text-emerald-800"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    Koşulları Oku
                  </button>
                </span>
              </label>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
              <span>{infoMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (needsTermsAcceptance && !termsChecked)}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {mode === 'login'
                ? 'Giriş Yap ve Eşitle'
                : mode === 'signup'
                  ? 'Hesap Oluştur'
                  : 'Sıfırlama Bağlantısı Gönder'}
            </span>
          </button>

          <div className="text-center">
            {mode !== 'reset' ? (
              <button
                type="button"
                onClick={() => setMode('reset')}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                Şifremi unuttum
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="text-xs font-medium text-emerald-700 hover:underline"
              >
                Giriş ekranına dön
              </button>
            )}
          </div>

          {isFirstLaunch && (
            <div className="border-t border-stone-200 pt-3.5 text-center">
              <button
                type="button"
                disabled={submitting}
                onClick={handleContinueWithoutAccount}
                className="flex h-10 w-full items-center justify-center rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold text-stone-700 transition hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Kayıt Olmadan Devam Et
              </button>
              <p className="mt-1.5 text-[11px] text-stone-400">
                Kayıt olmadan verileriniz yalnızca bu cihazda saklanır; dilediğiniz zaman
                Ayarlar &amp; Bulut sekmesinden hesap bağlayabilirsiniz.
              </p>
            </div>
          )}
        </form>
      </div>

      <KvkkInfoModal
        open={legalModalOpen}
        initialTab={legalModalTab}
        onClose={() => setLegalModalOpen(false)}
        onAccept={
          needsTermsAcceptance ? handleAcceptTermsDirectly : undefined
        }
      />
    </div>
  );
}
