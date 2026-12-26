import { useEffect, useState, type ReactNode } from 'react';
import { Menu, Moon, Sun } from 'lucide-react';
import { NAV_ITEMS } from '../../constants/navigation';
import { useTheme } from '../../hooks/useTheme';
import type { SyncState } from '../../services/syncService';
import type { TabId } from '../../types';
import { Sidebar } from './Sidebar';

interface AppShellProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  syncState?: SyncState;
  userEmail?: string | null;
  children: ReactNode;
}

export function AppShell({
  activeTab,
  onSelectTab,
  syncState = 'idle',
  userEmail = null,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const { isDark, toggleTheme } = useTheme();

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

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden safe-area-bottom">
        {/* Üst Çubuk (Header) */}
        <header className="safe-area-top z-20 shrink-0 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="flex h-11 items-center justify-between gap-2.5 px-3 pb-1.5 pt-0.5 sm:h-16 sm:gap-3 sm:px-5 sm:py-0">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Sol menüyü aç"
                aria-expanded={mobileMenuOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 transition hover:bg-stone-100 sm:h-10 sm:w-10 lg:hidden"
              >
                <Menu className="h-[18px] w-[18px] sm:h-5 sm:w-5" />
              </button>

              <div className="min-w-0">
                <h1 className="truncate text-[15px] font-bold tracking-tight text-stone-900 sm:text-lg">
                  {currentNav.label}
                </h1>
                <p className="hidden truncate text-xs text-stone-500 sm:block">
                  {currentNav.description}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Aydınlık moda geç' : 'Karanlık moda geç'}
              aria-pressed={isDark}
              title={isDark ? 'Aydınlık Moda Geç' : 'Karanlık Moda Geç'}
              data-testid="theme-toggle-button"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-2.5 text-xs font-semibold text-stone-700 shadow-2xs transition hover:bg-stone-100 active:scale-[0.98] sm:h-10 sm:px-3"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">
                {isDark ? 'Aydınlık' : 'Karanlık'}
              </span>
            </button>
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
