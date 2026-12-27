import type { ReactNode } from 'react';
import {
  BookOpen,
  Bookmark,
  Library,
  RefreshCw,
  Settings,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { NavigationSection } from '../../types/domain';
import { useAppData } from '../context/AppDataContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface AppLayoutProps {
  activeSection: NavigationSection;
  onNavigate: (section: NavigationSection) => void;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  children: ReactNode;
}

const NAV_ITEMS: {
  id: NavigationSection;
  label: string;
  mobileLabel: string;
  icon: typeof BookOpen;
}[] = [
  { id: 'lectura', label: 'Lectura', mobileLabel: 'Lectura', icon: BookOpen },
  { id: 'vocabulario', label: 'Vocabulario', mobileLabel: 'Vocabulario', icon: Library },
  { id: 'dificiles', label: 'Palabras difíciles', mobileLabel: 'Difíciles', icon: Bookmark },
  { id: 'configuracion', label: 'Configuración', mobileLabel: 'Ajustes', icon: Settings },
];

export function AppLayout({
  activeSection,
  onNavigate,
  updateAvailable = false,
  onApplyUpdate,
  children,
}: AppLayoutProps) {
  const isOnline = useOnlineStatus();
  const { difficultWords, notice, clearNotice, dbError, reloadAll } = useAppData();

  return (
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink)] pb-20 md:pb-10">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[4px] focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Ir al contenido principal
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-paper)]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 md:px-6">
          <div className="flex shrink-0 items-center gap-2.5">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] bg-[var(--accent)] font-serif-editorial text-base font-semibold text-white"
              aria-hidden="true"
            >
              En
            </span>
            <div>
              <p className="whitespace-nowrap font-serif-editorial text-[1.05rem] font-semibold leading-tight text-[var(--ink)] sm:text-[1.1rem]">
                Cuaderno de Inglés
              </p>
              <p className="hidden text-xs text-[var(--ink-muted)] sm:block md:block lg:block">
                Lectura y vocabulario en contexto
              </p>
            </div>
          </div>

          <nav
            aria-label="Navegación principal"
            className="hidden items-center gap-1 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-[6px] px-3 py-2 text-sm font-medium ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id === 'dificiles' && difficultWords.length > 0 ? (
                    <span
                      className={`rounded-[4px] px-1.5 py-0.5 text-xs font-semibold ${
                        isActive
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink)]'
                      }`}
                    >
                      {difficultWords.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-2.5 py-1 text-xs font-medium ${
                isOnline
                  ? 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)]'
                  : 'border-[var(--alert)] bg-[var(--alert-soft)] text-[var(--alert)]'
              }`}
            >
              {isOnline ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>En línea</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sin conexión</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Tablet navigation row (768px - 1023px) so header brand never truncates */}
        <nav
          aria-label="Navegación tableta"
          className="hidden border-t border-[var(--border)] bg-[var(--bg-paper)] px-6 py-2 md:flex lg:hidden"
        >
          <div className="mx-auto flex w-full max-w-5xl items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-[6px] px-3 py-1.5 text-sm font-medium ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.id === 'dificiles' && difficultWords.length > 0 ? (
                    <span
                      className={`rounded-[4px] px-1.5 py-0.5 text-xs font-semibold ${
                        isActive
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink)]'
                      }`}
                    >
                      {difficultWords.length}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        {updateAvailable && onApplyUpdate ? (
          <div
            role="status"
            aria-live="polite"
            className="border-t border-[var(--accent-border)] bg-[var(--accent-soft)] px-4 py-2 text-sm text-[var(--ink)]"
          >
            <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <RefreshCw className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                Hay una nueva versión disponible de la aplicación.
              </span>
              <button
                type="button"
                onClick={onApplyUpdate}
                className="rounded-[4px] bg-[var(--accent)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                Actualizar ahora
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="contenido-principal"
        className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6 md:py-8"
      >
        {dbError ? (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] px-4 py-3 text-sm text-[var(--alert)]"
          >
            <span>{dbError}</span>
            <button
              type="button"
              onClick={() => void reloadAll()}
              className="rounded-[4px] border border-[var(--alert)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--alert)] hover:bg-[var(--alert)] hover:text-white"
            >
              Reintentar
            </button>
          </div>
        ) : null}

        {children}
      </main>

      {notice ? (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
          className="fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[6px] border px-4 py-3 text-sm editorial-dialog-shadow md:bottom-6 md:left-auto md:right-6"
          style={{
            backgroundColor: notice.tone === 'error' ? 'var(--alert-soft)' : 'var(--bg-surface)',
            borderColor: notice.tone === 'error' ? 'var(--alert)' : 'var(--accent-border)',
            color: notice.tone === 'error' ? 'var(--alert)' : 'var(--ink)',
          }}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={clearNotice}
            aria-label="Cerrar aviso"
            className="rounded-[4px] p-1 opacity-75 hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[var(--border)] bg-[var(--bg-surface)] md:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium ${
                isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-0.5 bg-[var(--accent)]"
                />
              ) : null}
              <span className="relative">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.id === 'dificiles' && difficultWords.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-2.5 -top-1.5 min-w-[16px] rounded-[4px] bg-[var(--accent)] px-1 text-center text-[10px] font-semibold leading-4 text-white"
                  >
                    {difficultWords.length > 99 ? '99+' : difficultWords.length}
                  </span>
                ) : null}
              </span>
              <span className="truncate max-w-full px-1">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
