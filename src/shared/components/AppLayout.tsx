import type { ReactNode } from 'react';
import {
  BookOpen,
  Bookmark,
  Library,
  RefreshCw,
  Settings,
  WifiOff,
  X,
} from 'lucide-react';
import type { NavigationSection } from '../../types/domain';
import { useAppData } from '../context/AppDataContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { EditorialButton } from './ui/EditorialButton';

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
    <div className="min-h-screen bg-[var(--bg-paper)] text-[var(--ink)] pb-20 md:pb-14">
      <a
        href="#contenido-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[6px] focus:bg-[var(--olive)] focus:px-3.5 py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Ir al contenido principal
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--hairline)] bg-[var(--bg-paper)]/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 md:px-8 lg:py-0">
          {/* Distinctive Editorial Typographic Brand (no generic square SaaS icon) */}
          <div className="flex shrink-0 items-center gap-3 lg:py-3.5">
            <span
              aria-hidden="true"
              className="font-serif-editorial text-[1.6rem] font-normal italic leading-none text-[var(--olive)] select-none"
            >
              C
            </span>
            <span
              aria-hidden="true"
              className="h-7 w-px bg-[var(--hairline-strong)]"
            />
            <div>
              <p className="whitespace-nowrap font-serif-editorial text-[1.08rem] font-medium leading-tight tracking-[-0.02em] text-[var(--ink)] sm:text-[1.15rem]">
                Cuaderno de Inglés
              </p>
              <p className="hidden text-[11.5px] leading-snug text-[var(--ink-muted)] sm:block">
                Lectura y vocabulario en contexto
              </p>
            </div>
          </div>

          {/* Desktop editorial text navigation — underline indicator, zero SaaS pills */}
          <nav
            aria-label="Navegación principal"
            className="hidden items-stretch gap-7 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex items-center whitespace-nowrap py-5 text-[14px] ${
                    isActive
                      ? 'font-medium text-[var(--ink)]'
                      : 'font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'dificiles' && difficultWords.length > 0 ? (
                    <span
                      className={`ml-1.5 text-[11px] font-medium tabular-nums ${
                        isActive ? 'text-[var(--attention-ink)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {difficultWords.length}
                    </span>
                  ) : null}
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-[var(--olive)]"
                    />
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Discreet connection status */}
          <div className="flex shrink-0 items-center">
            <span
              role="status"
              aria-live="polite"
              className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12px] ${
                isOnline
                  ? 'text-[var(--ink-muted)]'
                  : 'rounded-[6px] bg-[var(--attention-soft)] px-2.5 py-1 font-medium text-[var(--attention-ink)]'
              }`}
            >
              {isOnline ? (
                <>
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--olive)]"
                  />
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

        {/* Tablet editorial navigation row (768px - 1023px) */}
        <nav
          aria-label="Navegación tableta"
          className="hidden border-t border-[var(--hairline)] bg-[var(--bg-paper)] px-8 md:flex lg:hidden"
        >
          <div className="mx-auto flex w-full max-w-6xl items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex items-center whitespace-nowrap py-3 text-[13.5px] ${
                    isActive
                      ? 'font-medium text-[var(--ink)]'
                      : 'font-normal text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'dificiles' && difficultWords.length > 0 ? (
                    <span
                      className={`ml-1.5 text-[11px] font-medium tabular-nums ${
                        isActive ? 'text-[var(--attention-ink)]' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {difficultWords.length}
                    </span>
                  ) : null}
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-[-1px] left-0 right-0 h-[2px] bg-[var(--olive)]"
                    />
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
            className="border-t border-[var(--olive-border)] bg-[var(--olive-soft)] px-5 py-2.5 text-[13px] text-[var(--ink)]"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 text-[var(--olive)]" aria-hidden="true" />
                Hay una nueva versión disponible de la aplicación.
              </span>
              <EditorialButton variant="primary" size="sm" onClick={onApplyUpdate}>
                Actualizar ahora
              </EditorialButton>
            </div>
          </div>
        ) : null}
      </header>

      <main
        id="contenido-principal"
        className={`mx-auto w-full px-5 py-8 md:px-8 md:py-12 ${
          activeSection === 'lectura' ? 'max-w-6xl' : 'max-w-5xl'
        }`}
      >
        {dbError ? (
          <div
            role="alert"
            className="mb-8 flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] px-4 py-3 text-sm text-[var(--attention-ink)]"
          >
            <span>{dbError}</span>
            <EditorialButton variant="secondary" size="sm" onClick={() => void reloadAll()}>
              Reintentar
            </EditorialButton>
          </div>
        ) : null}

        {children}
      </main>

      {notice ? (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          aria-live={notice.tone === 'error' ? 'assertive' : 'polite'}
          className="fixed bottom-20 left-4 right-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[6px] border px-4 py-3 text-[13.5px] editorial-dialog-shadow md:bottom-6 md:left-auto md:right-6"
          style={{
            backgroundColor: notice.tone === 'error' ? 'var(--attention-soft)' : 'var(--bg-surface)',
            borderColor: notice.tone === 'error' ? 'var(--attention)' : 'var(--hairline-strong)',
            color: notice.tone === 'error' ? 'var(--attention-ink)' : 'var(--ink)',
          }}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={clearNotice}
            aria-label="Cerrar aviso"
            className="rounded-[4px] p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Mobile bottom bar (< 768px) */}
      <nav
        aria-label="Navegación móvil"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[var(--hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-xs md:hidden"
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
              className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] ${
                isActive
                  ? 'font-medium text-[var(--olive)]'
                  : 'font-normal text-[var(--ink-muted)]'
              }`}
            >
              {isActive ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-4 right-4 h-[2px] bg-[var(--olive)]"
                />
              ) : null}
              <span className="relative">
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
                {item.id === 'dificiles' && difficultWords.length > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -right-2.5 -top-1.5 min-w-[15px] rounded-full bg-[var(--attention)] px-1 text-center text-[9.5px] font-semibold leading-[15px] text-white tabular-nums"
                  >
                    {difficultWords.length > 99 ? '99+' : difficultWords.length}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate px-1">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
