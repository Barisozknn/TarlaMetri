import { useEffect } from 'react';
import {
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Wifi,
  WifiOff,
  Cloud,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import { NAV_ITEMS } from '../../constants/navigation';
import { getAndroidApkDownloadUrl } from '../../services/nativeOtaUpdater';
import type { SyncState } from '../../services/syncService';
import type { TabId } from '../../types';
import { isAndroidWebBrowser } from '../../utils/nativePlatform';

interface SidebarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  isOnline: boolean;
  syncState?: SyncState;
  userEmail?: string | null;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  isOnline,
  syncState = 'idle',
  userEmail = null,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleNavClick = (tabId: TabId) => {
    onSelectTab(tabId);
    onCloseMobile();
  };

  const renderNavItems = (isCompact: boolean) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3" aria-label="Ana sekmeler">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNavClick(item.id)}
            title={isCompact ? item.label : undefined}
            aria-current={isActive ? 'page' : undefined}
            className={[
              'group flex w-full items-center rounded-xl transition-all duration-150',
              isCompact ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5 text-left',
              isActive
                ? 'bg-emerald-700 text-white shadow-sm shadow-emerald-950/20'
                : 'text-emerald-100/85 hover:bg-emerald-900/70 hover:text-white',
            ].join(' ')}
          >
            <Icon
              className={[
                'h-5 w-5 shrink-0 transition-transform duration-150',
                isActive ? 'text-amber-300' : 'text-emerald-300/80 group-hover:text-white',
              ].join(' ')}
              aria-hidden="true"
            />
            {!isCompact && (
              <span className="truncate text-sm font-medium tracking-tight">
                {item.label}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderStatusFooter = (isCompact: boolean) => {
    const syncLabel = !isOnline
      ? 'Çevrimdışı Mod'
      : userEmail
        ? syncState === 'syncing'
          ? 'Bulut Eşitleniyor...'
          : syncState === 'synced'
            ? 'Bulut Güncel'
            : syncState === 'error'
              ? 'Eşitleme Hatası'
              : 'Bulut Bağlı'
        : 'Çevrimiçi Hazır';

    const syncSubLabel = userEmail ? userEmail : 'Yerel Depolama';
    const showApkLink = isAndroidWebBrowser();
    const apkUrl = getAndroidApkDownloadUrl();

    return (
      <div className="space-y-2 border-t border-emerald-900/80 p-3">
        {showApkLink && (
          <a
            href={apkUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="sidebar-apk-download-link"
            title="Android Uygulamasını İndir (APK)"
            className={[
              'flex w-full items-center rounded-xl border border-emerald-700/70 bg-emerald-900/60 px-2.5 py-2 text-xs font-semibold text-emerald-100 transition hover:bg-emerald-800 hover:text-white',
              isCompact ? 'justify-center' : 'gap-2.5',
            ].join(' ')}
          >
            <Smartphone
              className="h-4 w-4 shrink-0 text-amber-300"
              aria-hidden="true"
            />
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-white">Android APK İndir</p>
                <p className="truncate text-[10px] text-emerald-300/80">
                  Otomatik güncellenen mobil uygulama
                </p>
              </div>
            )}
          </a>
        )}
        <div
          className={[
            'flex items-center rounded-xl bg-emerald-950/70 px-2.5 py-2 text-xs',
            isCompact ? 'justify-center' : 'gap-2.5',
          ].join(' ')}
          title={`${syncLabel} — ${syncSubLabel}`}
        >
          {!isOnline ? (
            <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
          ) : userEmail ? (
            syncState === 'syncing' ? (
              <RefreshCw
                className="h-4 w-4 shrink-0 animate-spin text-amber-300"
                aria-hidden="true"
              />
            ) : (
              <Cloud
                className={[
                  'h-4 w-4 shrink-0',
                  syncState === 'error' ? 'text-red-400' : 'text-emerald-400',
                ].join(' ')}
                aria-hidden="true"
              />
            )
          ) : (
            <Wifi className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
          )}
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-emerald-100">{syncLabel}</p>
              <p className="truncate text-[11px] text-emerald-300/70">
                {syncSubLabel}
              </p>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Masaüstü: Sabit ve Açılır-Kapanır (Daraltılabilir) Sol Sidebar */}
      <aside
        data-testid="desktop-sidebar"
        data-collapsed={collapsed ? 'true' : 'false'}
        className={[
          'hidden lg:flex lg:flex-col lg:shrink-0 bg-emerald-950 text-white border-r border-emerald-900/70 transition-[width] duration-200 ease-in-out select-none',
          collapsed ? 'w-[74px]' : 'w-64',
        ].join(' ')}
      >
        <div
          className={[
            'flex h-16 items-center border-b border-emerald-900/80 px-3',
            collapsed ? 'justify-center' : 'justify-between',
          ].join(' ')}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src="/icons/icon-192.svg"
              alt="TarlaMetri"
              className="h-9 w-9 shrink-0 rounded-xl shadow-sm ring-1 ring-emerald-400/30"
            />
            {!collapsed && (
              <div className="min-w-0">
                <span className="block truncate text-base font-bold tracking-tight text-white">
                  TarlaMetri
                </span>
                <span className="block truncate text-[11px] font-medium text-emerald-300/80">
                  Akıllı Tarla Takibi
                </span>
              </div>
            )}
          </div>

          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Sol menüyü daralt"
              aria-expanded="true"
              title="Menüyü daralt"
              className="rounded-lg p-1.5 text-emerald-200/80 transition hover:bg-emerald-900 hover:text-white"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center border-b border-emerald-900/60 py-2">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Sol menüyü genişlet"
              aria-expanded="false"
              title="Menüyü genişlet"
              className="rounded-lg p-1.5 text-emerald-200/80 transition hover:bg-emerald-900 hover:text-white"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        {renderNavItems(collapsed)}
        {renderStatusFooter(collapsed)}
      </aside>

      {/* Mobil / Tablet: Soldan Açılan Çekmece (Drawer) Sidebar */}
      <div
        data-testid="mobile-sidebar-backdrop"
        aria-hidden={!mobileOpen}
        onClick={onCloseMobile}
        className={[
          'fixed inset-0 z-40 bg-stone-950/55 backdrop-blur-[1px] transition-opacity duration-200 lg:hidden',
          mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none',
        ].join(' ')}
      />

      <aside
        data-testid="mobile-sidebar"
        aria-label="Mobil yan menü"
        aria-hidden={!mobileOpen}
        className={[
          'safe-area-top safe-area-bottom fixed inset-y-0 left-0 z-50 flex w-72 max-w-[82vw] flex-col bg-emerald-950 text-white shadow-2xl transition-transform duration-200 ease-out lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
      >
        <div className="flex h-16 items-center justify-between border-b border-emerald-900/80 px-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.svg"
              alt="TarlaMetri"
              className="h-9 w-9 shrink-0 rounded-xl shadow-sm ring-1 ring-emerald-400/30"
            />
            <div>
              <span className="block text-base font-bold tracking-tight text-white">
                TarlaMetri
              </span>
              <span className="block text-[11px] font-medium text-emerald-300/80">
                Akıllı Tarla Takibi
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Menüyü kapat"
            className="rounded-lg p-2 text-emerald-200 transition hover:bg-emerald-900 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {renderNavItems(false)}
        {renderStatusFooter(false)}
      </aside>
    </>
  );
}
