import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  WifiOff,
} from 'lucide-react';
import {
  YOUGLISH_ACCENTS,
  YOUGLISH_ACCENT_SHORT,
  type YouGlishAccent,
} from '../../types/domain';
import type { YouGlishWidgetInstance } from '../../types/youglish';
import {
  buildAlternativeQueries,
  buildYouGlishExternalUrl,
  describeYouGlishErrorCode,
  GOOGLE_PRIVACY_URL,
  loadYouGlishAPI,
  YG_COMPONENTS,
  YOUGLISH_HOME_URL,
  YOUTUBE_TERMS_URL,
} from '../../services/youglish';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface YouGlishEmbedProps {
  initialQuery: string;
  defaultAccent: YouGlishAccent;
}

const YG_SPEED_OPTIONS = [0.75, 1, 1.25] as const;

type WidgetStatus = 'loading' | 'ready' | 'empty' | 'error' | 'offline';

export function YouGlishEmbed({ initialQuery, defaultAccent }: YouGlishEmbedProps) {
  const isOnline = useOnlineStatus();
  const rawUid = useId();
  const widgetDomId = useMemo(
    () => `yg_widget_${rawUid.replace(/[^a-zA-Z0-9_]/g, '')}`,
    [rawUid]
  );

  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [accent, setAccent] = useState<YouGlishAccent>(defaultAccent);
  const [status, setStatus] = useState<WidgetStatus>(isOnline ? 'loading' : 'offline');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [totalResults, setTotalResults] = useState<number>(0);
  const [trackNumber, setTrackNumber] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playerReady, setPlayerReady] = useState<boolean>(false);
  const [confirmedSpeed, setConfirmedSpeed] = useState<number>(1);
  const [speedNotice, setSpeedNotice] = useState<string | null>(null);
  const [reloadCounter, setReloadCounter] = useState<number>(0);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<YouGlishWidgetInstance | null>(null);
  const speedTimerRef = useRef<number | null>(null);
  const fetchTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setAccent(defaultAccent);
  }, [defaultAccent]);

  const clearTimers = useCallback(() => {
    if (speedTimerRef.current !== null) {
      window.clearTimeout(speedTimerRef.current);
      speedTimerRef.current = null;
    }
    if (fetchTimeoutRef.current !== null) {
      window.clearTimeout(fetchTimeoutRef.current);
      fetchTimeoutRef.current = null;
    }
  }, []);

  const destroyWidget = useCallback(() => {
    clearTimers();
    if (widgetRef.current) {
      try {
        widgetRef.current.close();
      } catch {
        // ignore close errors
      }
      widgetRef.current = null;
    }
    if (hostRef.current) {
      hostRef.current.replaceChildren();
    }
  }, [clearTimers]);

  useEffect(() => {
    if (!isOnline) {
      destroyWidget();
      setStatus('offline');
      setErrorMessage(null);
      return;
    }

    let cancelled = false;
    setStatus('loading');
    setErrorMessage(null);
    setSpeedNotice(null);
    setTotalResults(0);
    setTrackNumber(0);
    setIsPlaying(false);
    setPlayerReady(false);

    const startWidget = async () => {
      try {
        const YG = await loadYouGlishAPI();
        if (cancelled) return;

        // Isolate DOM node inside React-owned wrapper so widget.js's outerHTML never breaks React reconciliation
        const host = hostRef.current;
        if (!host) return;
        destroyWidget();

        const targetNode = document.createElement('div');
        targetNode.id = widgetDomId;
        host.appendChild(targetNode);

        const widget = new YG.Widget(widgetDomId, {
          autoStart: 1,
          components: YG_COMPONENTS.CAPTION,
          backgroundColor: '#FAFAF7',
          captionColor: '#1A1A1A',
          queryColor: '#2F6F4E',
          markerColor: '#E9F2EC',
          linkColor: '#2F6F4E',
          videoQuality: 'default',
          events: {
            onFetchDone: (event) => {
              if (cancelled) return;
              if (fetchTimeoutRef.current !== null) {
                window.clearTimeout(fetchTimeoutRef.current);
                fetchTimeoutRef.current = null;
              }
              const total = Number(event.totalResult ?? 0);
              setTotalResults(total);
              if (total <= 0) {
                setTrackNumber(0);
                setStatus('empty');
              } else {
                setTrackNumber((prev) => (prev > 0 ? prev : 1));
                setStatus('ready');
              }
            },
            onVideoChange: (event) => {
              if (cancelled) return;
              setTrackNumber(Number(event.trackNumber ?? 1));
            },
            onPlayerReady: () => {
              if (cancelled) return;
              setPlayerReady(true);
              try {
                const currentSpeed = widget.getSpeed();
                if (typeof currentSpeed === 'number' && currentSpeed > 0) {
                  setConfirmedSpeed(currentSpeed);
                }
              } catch {
                // ignore if unavailable
              }
            },
            onPlayerStateChange: (event) => {
              if (cancelled) return;
              setIsPlaying(event.state === YG.PlayerState.PLAYING);
            },
            onSpeedChange: (event) => {
              if (cancelled) return;
              if (speedTimerRef.current !== null) {
                window.clearTimeout(speedTimerRef.current);
                speedTimerRef.current = null;
              }
              if (typeof event.speed === 'number' && event.speed > 0) {
                setConfirmedSpeed(event.speed);
                setSpeedNotice(null);
              }
            },
            onError: (event) => {
              if (cancelled) return;
              clearTimers();
              setStatus('error');
              setErrorMessage(describeYouGlishErrorCode(event.code));
            },
          },
        });

        widgetRef.current = widget;

        // Safety timer in case YouGlish responds with a silent generic failure
        fetchTimeoutRef.current = window.setTimeout(() => {
          if (cancelled) return;
          setStatus((current) => {
            if (current === 'loading') {
              setErrorMessage(
                'YouGlish no respondió a tiempo. Puedes reintentar o abrir los ejemplos directamente en youglish.com.'
              );
              return 'error';
            }
            return current;
          });
        }, 12000);

        widget.fetch(activeQuery, 'english', accent);
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'No se pudo inicializar YouGlish en este momento.'
        );
      }
    };

    void startWidget();

    return () => {
      cancelled = true;
      destroyWidget();
    };
  }, [isOnline, activeQuery, accent, reloadCounter, widgetDomId, destroyWidget, clearTimers]);

  const externalUrl = buildYouGlishExternalUrl(activeQuery, accent);
  const alternativeQueries = useMemo(() => buildAlternativeQueries(activeQuery), [activeQuery]);

  const handleSpeedRequest = (rate: number) => {
    const widget = widgetRef.current;
    if (!widget) return;
    setSpeedNotice(null);
    try {
      widget.setSpeed(rate);
      if (speedTimerRef.current !== null) {
        window.clearTimeout(speedTimerRef.current);
      }
      // Per official YouGlish JS API docs: setSpeed does not guarantee change; wait for onSpeedChange
      speedTimerRef.current = window.setTimeout(() => {
        setSpeedNotice(
          `El reproductor mantiene velocidad ${confirmedSpeed}x (el cambio depende del video de YouTube).`
        );
      }, 1300);
    } catch {
      setSpeedNotice('El reproductor no permitió cambiar la velocidad en este ejemplo.');
    }
  };

  return (
    <section
      aria-label={`Ejemplos de pronunciación en YouGlish para ${activeQuery}`}
      className="space-y-3 rounded-[6px] border border-[var(--border)] bg-[var(--bg-paper)] p-3.5"
    >
      {/* Header + Accent selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-sans text-xs font-semibold text-[var(--ink)]">
            Ejemplos reales en YouGlish
          </h3>
          <p className="text-xs text-[var(--ink-muted)]">
            Consulta: <strong className="font-medium text-[var(--ink)]">{activeQuery}</strong>
          </p>
        </div>

        <div role="group" aria-label="Seleccionar acento de YouGlish" className="flex items-center gap-1">
          {YOUGLISH_ACCENTS.map((acc) => (
            <button
              key={acc}
              type="button"
              disabled={!isOnline}
              onClick={() => setAccent(acc)}
              aria-pressed={accent === acc}
              aria-label={`Cambiar acento de YouGlish a ${YOUGLISH_ACCENT_SHORT[acc]}`}
              className={`rounded-[4px] border px-2 py-1 text-xs font-medium disabled:opacity-45 ${
                accent === acc
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                  : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              {YOUGLISH_ACCENT_SHORT[acc]}
            </button>
          ))}
        </div>
      </div>

      {/* Offline state */}
      {status === 'offline' ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--ink-muted)]"
        >
          <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
            <WifiOff className="h-4 w-4 text-[var(--alert)]" aria-hidden="true" />
            <span>Sin conexión a internet</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed">
            YouGlish requiere conexión para reproducir ejemplos reales de video. Puedes seguir usando
            la lectura, traducciones y la pronunciación local del dispositivo sin conexión.
          </p>
        </div>
      ) : null}

      {/* Loading state */}
      {status === 'loading' ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-3 text-xs text-[var(--ink-muted)]"
        >
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
          <span>Cargando ejemplos reales en YouGlish ({YOUGLISH_ACCENT_SHORT[accent]})...</span>
        </div>
      ) : null}

      {/* Error state + external fallback */}
      {status === 'error' ? (
        <div
          role="alert"
          className="space-y-3 rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] p-3.5 text-xs text-[var(--alert)]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{errorMessage || 'YouGlish no está disponible en este momento.'}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setReloadCounter((c) => c + 1)}
              className="rounded-[4px] border border-[var(--alert)] bg-[var(--bg-surface)] px-3 py-1.5 font-medium text-[var(--alert)] hover:bg-[var(--alert)] hover:text-white"
            >
              Reintentar
            </button>
            <a
              href={externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[var(--ink)] px-3 py-1.5 font-medium text-white hover:opacity-90"
            >
              <span>Abrir en YouGlish.com</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : null}

      {/* Empty results state + explicit alternative search options */}
      {status === 'empty' ? (
        <div
          role="status"
          aria-live="polite"
          className="space-y-3 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5 text-xs text-[var(--ink)]"
        >
          <p>
            No se encontraron resultados en YouGlish para <strong>"{activeQuery}"</strong> con
            acento {YOUGLISH_ACCENT_SHORT[accent]}.
          </p>

          {alternativeQueries.length > 0 ? (
            <div className="space-y-2">
              <p className="text-[var(--ink-muted)]">
                Puedes probar una búsqueda alternativa (no se cambia automáticamente):
              </p>
              <div className="flex flex-wrap gap-2">
                {alternativeQueries.map((opt) => (
                  <button
                    key={opt.query}
                    type="button"
                    onClick={() => setActiveQuery(opt.query)}
                    className="rounded-[4px] border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-[var(--accent)] hover:bg-[#dbece1]"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {activeQuery !== initialQuery ? (
            <button
              type="button"
              onClick={() => setActiveQuery(initialQuery)}
              className="text-xs font-medium text-[var(--accent)] underline"
            >
              Volver a la expresión original ("{initialQuery}")
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Isolated imperative mount container for YG.Widget (kept visible during loading so YouTube initializes cleanly) */}
      <div
        ref={hostRef}
        className={`w-full overflow-hidden rounded-[4px] ${
          status === 'loading' || status === 'ready' ? 'block min-h-[240px]' : 'hidden'
        }`}
      />

      {/* Official API programmatic controls */}
      {status === 'ready' ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span aria-live="polite">
              Ejemplo <strong className="text-[var(--ink)]">{trackNumber}</strong> de{' '}
              <strong className="text-[var(--ink)]">{totalResults}</strong>
              {!playerReady ? ' · Preparando reproductor...' : ''}
            </span>
            {activeQuery !== initialQuery ? (
              <button
                type="button"
                onClick={() => setActiveQuery(initialQuery)}
                className="font-medium text-[var(--accent)] underline"
              >
                Volver a "{initialQuery}"
              </button>
            ) : null}
          </div>

          {!isPlaying ? (
            <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
              Si el audio no comienza automáticamente por la política del navegador o un bloqueador
              de anuncios, pulsa directamente sobre el reproductor de YouTube o desactiva el
              silencio en el video.
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={trackNumber <= 1}
              onClick={() => widgetRef.current?.previous()}
              aria-label="Ejemplo anterior en YouGlish"
              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Anterior</span>
            </button>

            {isPlaying ? (
              <button
                type="button"
                onClick={() => widgetRef.current?.pause()}
                aria-label="Pausar video de YouGlish"
                className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pausar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => widgetRef.current?.play()}
                aria-label="Reproducir video de YouGlish"
                className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--accent)] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reproducir</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => widgetRef.current?.replay()}
              aria-label="Repetir ejemplo actual en YouGlish"
              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Repetir</span>
            </button>

            <button
              type="button"
              disabled={trackNumber >= totalResults}
              onClick={() => widgetRef.current?.next()}
              aria-label="Siguiente ejemplo en YouGlish"
              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-40"
            >
              <span>Siguiente</span>
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[var(--ink-muted)]">Velocidad YouGlish:</span>
            {YG_SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => handleSpeedRequest(rate)}
                aria-pressed={Math.abs(confirmedSpeed - rate) < 0.05}
                aria-label={`Solicitar velocidad ${rate}x en YouGlish`}
                className={`rounded-[4px] border px-2 py-0.5 font-medium ${
                  Math.abs(confirmedSpeed - rate) < 0.05
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>

          {speedNotice ? (
            <p role="status" className="text-[11px] text-[var(--ink-muted)]">
              {speedNotice}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* External fallback & mandatory legal attributions */}
      <footer className="space-y-1.5 border-t border-[var(--border)] pt-2.5 text-[11px] leading-relaxed text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Ejemplos proporcionados por{' '}
            <a
              href={YOUGLISH_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--accent)] underline"
            >
              YouGlish.com
            </a>
            .
          </span>
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--accent)] underline"
          >
            <span>Abrir en YouGlish</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
        <p>
          El contenido audiovisual está protegido por derechos de autor y no se descarga ni almacena.
          Al reproducirlo aceptas los{' '}
          <a
            href={YOUTUBE_TERMS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[var(--ink)]"
          >
            Términos de Servicio de YouTube
          </a>{' '}
          y la{' '}
          <a
            href={GOOGLE_PRIVACY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-[var(--ink)]"
          >
            Política de Privacidad de Google
          </a>
          .
        </p>
      </footer>
    </section>
  );
}
