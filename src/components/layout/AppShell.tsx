import { useEffect, useState, type ReactNode } from 'react';
import { Menu, Search, X } from 'lucide-react';
import { NAV_ITEMS } from '../../constants/navigation';
import type { SyncState } from '../../services/syncService';
import type { TabId } from '../../types';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  syncState?: SyncState;
  userEmail?: string | null;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  searchQuery,
  onSearchChange,
  syncState = 'idle',
  userEmail = null,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];
  const isMapTab = activeTab === 'map';

  return (
    <div className="flex h-full w-full overflow-hidden bg-stone-50 text-stone-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        isOnline={isOnline}
        syncState={syncState}
        userEmail={userEmail}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Üst Çubuk (Header) */}
        <header className="z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-3 backdrop-blur sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Sol menüyü aç"
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-stone-900 sm:text-lg">
                {currentNav.label}
              </h1>
              <p className="hidden truncate text-xs text-stone-500 sm:block">
                {currentNav.description}
              </p>
            </div>
          </div>

          {/* Hızlı Arama Alanı */}
          <div className="flex items-center gap-2">
            <div className="relative w-36 sm:w-64 md:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Tarla, ürün, işlem ara..."
                aria-label="Tarla, ürün veya işlem ara"
                className="h-9 w-full rounded-xl border border-stone-200 bg-stone-50 pl-9 pr-8 text-sm text-stone-800 placeholder:text-stone-400 transition focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-stone-400 hover:text-stone-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Ana İçerik Alanı */}
        <main
          className={[
            'relative min-w-0 flex-1',
            isMapTab ? 'overflow-hidden' : 'overflow-y-auto p-4 sm:p-6',
          ].join(' ')}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
