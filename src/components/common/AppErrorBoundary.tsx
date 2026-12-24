import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw, Map as MapIcon } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: ReactNode;
  /** Sekme/görünüm değiştiğinde hata durumunu otomatik sıfırlamak için anahtar */
  resetKey?: string;
  /** Sekme içi kullanım için başlık ve haritaya dönüş desteği */
  scopeLabel?: string;
  onReturnHome?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  isChunkLoadError: boolean;
}

function detectChunkLoadError(error: Error): boolean {
  const msg = `${error.name} ${error.message}`.toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  );
}

/**
 * Beklenmeyen render hatalarının veya yeni sürüm yayınlandıktan sonra eski
 * JS parçalarının (chunk) yüklenememesinin tüm uygulamayı beyaz ekrana
 * düşürmesini engeller; güvenli Türkçe kurtarma ekranı sunar.
 */
export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    isChunkLoadError: false,
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Beklenmeyen bir arayüz hatası oluştu.',
      isChunkLoadError: detectChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[TarlaMetri ErrorBoundary]', error, info.componentStack);
  }

  componentDidUpdate(prevProps: AppErrorBoundaryProps): void {
    if (
      this.state.hasError &&
      this.props.resetKey !== undefined &&
      this.props.resetKey !== prevProps.resetKey
    ) {
      this.setState({
        hasError: false,
        errorMessage: '',
        isChunkLoadError: false,
      });
    }
  }

  private handleRetry = () => {
    this.setState({
      hasError: false,
      errorMessage: '',
      isChunkLoadError: false,
    });
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { scopeLabel, onReturnHome } = this.props;
    const { isChunkLoadError, errorMessage } = this.state;

    return (
      <div
        role="alert"
        data-testid="app-error-boundary"
        className="flex min-h-[280px] w-full items-center justify-center p-4 sm:p-6"
      >
        <div className="w-full max-w-lg rounded-3xl border border-red-200 bg-white p-6 text-center shadow-lg">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>

          <h2 className="mt-4 text-base font-bold text-stone-900">
            {isChunkLoadError
              ? 'Uygulama Güncellendi veya Bağlantı Kesildi'
              : scopeLabel
                ? `${scopeLabel} ekranı yüklenirken bir sorun oluştu`
                : 'Beklenmeyen bir hata oluştu'}
          </h2>

          <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
            {isChunkLoadError
              ? 'Yeni bir sürüm yayınlandığı veya internet bağlantısı kesildiği için ekran modülü yüklenemedi. Verileriniz güvende; sayfayı yenileyerek devam edebilirsiniz.'
              : 'Kayıtlı tarla ve işlem verileriniz güvende. Aşağıdaki seçeneklerden biriyle çalışmaya devam edebilirsiniz.'}
          </p>

          {!isChunkLoadError && errorMessage && (
            <p className="mt-3 truncate rounded-xl bg-stone-50 px-3 py-2 font-mono text-[11px] text-stone-500">
              {errorMessage}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Sayfayı Yenile
            </button>

            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Tekrar Dene
            </button>

            {onReturnHome && (
              <button
                type="button"
                onClick={() => {
                  this.handleRetry();
                  onReturnHome();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100"
              >
                <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
                Haritaya Dön
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}
