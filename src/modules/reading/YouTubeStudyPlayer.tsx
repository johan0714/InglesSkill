import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  RotateCcw,
  RotateCw,
  Trash2,
  WifiOff,
  Youtube,
} from 'lucide-react';
import {
  buildYouTubeExternalUrl,
  describeYouTubeErrorCode,
  extractYouTubeVideoId,
  formatSecondsAsTimestamp,
  loadYouTubeIframeAPI,
  type YTPlayerInstance,
} from '../../services/youtube';
import { GOOGLE_PRIVACY_URL, YOUTUBE_TERMS_URL } from '../../services/youglish';
import { useOnlineStatus } from '../../shared/hooks/useOnlineStatus';

export interface YouTubeStudyPlayerHandle {
  pauseForLookup: () => boolean;
  resumeAfterLookup: () => void;
  seekToAndPlay: (seconds: number) => void;
}

interface YouTubeStudyPlayerProps {
  youtubeUrl: string;
  hasSyncedSentences: boolean;
  onTimeUpdate?: (seconds: number) => void;
  onEditLink: () => void;
  onRemoveLink: () => void;
}

const STUDY_RATES = [0.75, 1, 1.25] as const;

type PlayerUiStatus = 'loading' | 'ready' | 'error' | 'offline';

export const YouTubeStudyPlayer = forwardRef<YouTubeStudyPlayerHandle, YouTubeStudyPlayerProps>(
  function YouTubeStudyPlayer(
    { youtubeUrl, hasSyncedSentences, onTimeUpdate, onEditLink, onRemoveLink },
    ref
  ) {
    const isOnline = useOnlineStatus();
    const videoId = useMemo(() => extractYouTubeVideoId(youtubeUrl), [youtubeUrl]);

    const [status, setStatus] = useState<PlayerUiStatus>(isOnline ? 'loading' : 'offline');
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [compact, setCompact] = useState(false);
    const [pinned, setPinned] = useState(true);
    const [autoPauseOnLookup, setAutoPauseOnLookup] = useState(true);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [availableRates, setAvailableRates] = useState<number[]>([0.75, 1, 1.25]);
    const [reloadTick, setReloadTick] = useState(0);

    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const isPlayingRef = useRef(false);
    const autoPauseRef = useRef(true);
    const pausedByLookupRef = useRef(false);
    const pendingSeekRef = useRef<number | null>(null);
    const onTimeUpdateRef = useRef(onTimeUpdate);

    useEffect(() => {
      isPlayingRef.current = isPlaying;
    }, [isPlaying]);

    useEffect(() => {
      autoPauseRef.current = autoPauseOnLookup;
    }, [autoPauseOnLookup]);

    useEffect(() => {
      onTimeUpdateRef.current = onTimeUpdate;
    }, [onTimeUpdate]);

    const destroyPlayer = useCallback(() => {
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore destroy errors
        }
        playerRef.current = null;
      }
      if (hostRef.current) {
        hostRef.current.replaceChildren();
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        pauseForLookup: () => {
          if (!autoPauseRef.current || !isPlayingRef.current || !playerRef.current) {
            return false;
          }
          try {
            playerRef.current.pauseVideo();
            pausedByLookupRef.current = true;
            return true;
          } catch {
            return false;
          }
        },
        resumeAfterLookup: () => {
          if (!pausedByLookupRef.current || !playerRef.current) {
            pausedByLookupRef.current = false;
            return;
          }
          pausedByLookupRef.current = false;
          try {
            playerRef.current.playVideo();
          } catch {
            // ignore playback errors
          }
        },
        seekToAndPlay: (seconds: number) => {
          pausedByLookupRef.current = false;
          const safe = Math.max(0, seconds);
          const player = playerRef.current;
          if (!player) {
            pendingSeekRef.current = safe;
            return;
          }
          try {
            player.seekTo(safe, true);
            player.playVideo();
            setCurrentTime(safe);
            onTimeUpdateRef.current?.(safe);
          } catch {
            pendingSeekRef.current = safe;
          }
        },
      }),
      []
    );

    useEffect(() => {
      if (!videoId) {
        destroyPlayer();
        setStatus('error');
        setErrorMessage('El enlace de YouTube guardado no es válido.');
        return;
      }

      if (!isOnline) {
        destroyPlayer();
        setStatus('offline');
        setErrorMessage(null);
        setIsPlaying(false);
        return;
      }

      let cancelled = false;
      setStatus('loading');
      setErrorMessage(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);

      const mountPlayer = async () => {
        try {
          const YT = await loadYouTubeIframeAPI();
          if (cancelled) return;

          const host = hostRef.current;
          if (!host) return;
          destroyPlayer();

          const target = document.createElement('div');
          target.style.width = '100%';
          target.style.height = '100%';
          host.appendChild(target);

          const player = new YT.Player(target, {
            videoId,
            width: '100%',
            height: '100%',
            host: 'https://www.youtube-nocookie.com',
            playerVars: {
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              enablejsapi: 1,
              origin: window.location.origin,
            },
            events: {
              onReady: (ev) => {
                if (cancelled) return;
                playerRef.current = ev.target;
                setStatus('ready');
                try {
                  const dur = ev.target.getDuration();
                  if (Number.isFinite(dur) && dur > 0) setDuration(dur);
                  const rate = ev.target.getPlaybackRate();
                  if (Number.isFinite(rate) && rate > 0) setPlaybackRate(rate);
                  const rates = ev.target.getAvailablePlaybackRates();
                  if (Array.isArray(rates) && rates.length > 0) setAvailableRates(rates);
                } catch {
                  // ignore query error
                }
                if (pendingSeekRef.current !== null) {
                  const targetSec = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  try {
                    ev.target.seekTo(targetSec, true);
                    ev.target.playVideo();
                    setCurrentTime(targetSec);
                    onTimeUpdateRef.current?.(targetSec);
                  } catch {
                    // ignore
                  }
                }
              },
              onStateChange: (ev) => {
                if (cancelled) return;
                const playingNow = ev.data === YT.PlayerState.PLAYING;
                setIsPlaying(playingNow);
                if (playingNow) {
                  pausedByLookupRef.current = false;
                  try {
                    const dur = ev.target.getDuration();
                    if (Number.isFinite(dur) && dur > 0) setDuration(dur);
                  } catch {
                    // ignore
                  }
                }
              },
              onPlaybackRateChange: (ev) => {
                if (cancelled) return;
                if (typeof ev.data === 'number' && ev.data > 0) {
                  setPlaybackRate(ev.data);
                }
              },
              onError: (ev) => {
                if (cancelled) return;
                setIsPlaying(false);
                setStatus('error');
                setErrorMessage(describeYouTubeErrorCode(ev.data));
              },
            },
          });

          playerRef.current = player;
        } catch (err) {
          if (cancelled) return;
          setStatus('error');
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'No se pudo cargar el reproductor de YouTube.'
          );
        }
      };

      void mountPlayer();

      return () => {
        cancelled = true;
        destroyPlayer();
      };
    }, [videoId, isOnline, reloadTick, destroyPlayer]);

    // Poll playback position cleanly only while playing (updates time indicator & optional sentence sync)
    useEffect(() => {
      if (!isPlaying || status !== 'ready') return;

      const intervalMs = hasSyncedSentences ? 350 : 900;
      const timer = window.setInterval(() => {
        const player = playerRef.current;
        if (!player) return;
        try {
          const sec = player.getCurrentTime();
          if (Number.isFinite(sec) && sec >= 0) {
            setCurrentTime(sec);
            onTimeUpdateRef.current?.(sec);
          }
        } catch {
          // ignore transient poll errors
        }
      }, intervalMs);

      return () => window.clearInterval(timer);
    }, [isPlaying, status, hasSyncedSentences]);

    const handleTogglePlay = () => {
      const player = playerRef.current;
      if (!player) return;
      pausedByLookupRef.current = false;
      try {
        if (isPlaying) {
          player.pauseVideo();
        } else {
          player.playVideo();
        }
      } catch {
        // ignore
      }
    };

    const handleSeekDelta = (deltaSeconds: number) => {
      const player = playerRef.current;
      if (!player) return;
      try {
        const now = player.getCurrentTime();
        const next = Math.max(0, (Number.isFinite(now) ? now : currentTime) + deltaSeconds);
        player.seekTo(next, true);
        setCurrentTime(next);
        onTimeUpdateRef.current?.(next);
      } catch {
        // ignore
      }
    };

    const handleRateChange = (rate: number) => {
      const player = playerRef.current;
      if (!player) return;
      try {
        player.setPlaybackRate(rate);
      } catch {
        // ignore
      }
    };

    const externalUrl = videoId
      ? buildYouTubeExternalUrl(videoId, currentTime)
      : youtubeUrl;

    return (
      <section
        aria-label="Reproductor de estudio de YouTube"
        className={`mt-5 rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] transition-shadow ${
          pinned ? 'sticky top-[62px] z-20 editorial-panel-shadow md:top-[116px] lg:top-[64px]' : ''
        }`}
      >
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <Youtube className="h-4 w-4 shrink-0 text-[var(--alert)]" aria-hidden="true" />
            <span>Video de estudio</span>
            {status === 'ready' && duration > 0 ? (
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                {formatSecondsAsTimestamp(currentTime)} / {formatSecondsAsTimestamp(duration)}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {status === 'ready' || status === 'loading' ? (
              <>
                <button
                  type="button"
                  onClick={() => setCompact((c) => !c)}
                  aria-pressed={compact}
                  aria-label={compact ? 'Expandir video de YouTube' : 'Compactar video de YouTube'}
                  className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-paper)] px-2 py-1 text-xs text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
                >
                  {compact ? (
                    <>
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Expandir</span>
                    </>
                  ) : (
                    <>
                      <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Compactar</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setPinned((p) => !p)}
                  aria-pressed={pinned}
                  aria-label={
                    pinned
                      ? 'Desfijar reproductor al desplazarse'
                      : 'Fijar reproductor arriba al desplazarse'
                  }
                  className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-xs ${
                    pinned
                      ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-paper)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {pinned ? (
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{pinned ? 'Fijo' : 'Fijar'}</span>
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={onEditLink}
              aria-label="Cambiar enlace de YouTube"
              className="rounded-[4px] p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onRemoveLink}
              aria-label="Quitar video de YouTube de este texto"
              className="rounded-[4px] p-1 text-[var(--ink-muted)] hover:bg-[var(--alert-soft)] hover:text-[var(--alert)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3">
          {status === 'offline' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-[4px] border border-[var(--border)] bg-[var(--bg-paper)] p-3 text-xs text-[var(--ink-muted)]"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--alert)]" aria-hidden="true" />
              <p>
                El video de YouTube requiere conexión a internet. Puedes seguir leyendo el texto y
                consultando tu vocabulario sin conexión.
              </p>
            </div>
          ) : null}

          {status === 'error' ? (
            <div
              role="alert"
              className="space-y-2.5 rounded-[4px] border border-[var(--alert)] bg-[var(--alert-soft)] p-3 text-xs text-[var(--alert)]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{errorMessage || 'No se pudo cargar el video de YouTube.'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setReloadTick((n) => n + 1)}
                  className="rounded-[4px] border border-[var(--alert)] bg-[var(--bg-surface)] px-2.5 py-1 font-medium text-[var(--alert)] hover:bg-[var(--alert)] hover:text-white"
                >
                  Reintentar
                </button>
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--ink)] px-2.5 py-1 font-medium text-white hover:opacity-90"
                >
                  <span>Abrir en YouTube</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : null}

          {/* Player + Controls container (kept mounted while compact so audio never interrupts) */}
          <div
            className={
              status === 'loading' || status === 'ready'
                ? compact
                  ? 'flex flex-wrap items-center gap-3'
                  : 'space-y-3'
                : 'hidden'
            }
          >
            <div
              className={`relative overflow-hidden rounded-[4px] bg-[#141414] ${
                compact ? 'w-28 shrink-0 aspect-video' : 'w-full aspect-video max-h-[340px]'
              }`}
            >
              <div ref={hostRef} className="h-full w-full" />
              {status === 'loading' ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 flex items-center justify-center gap-2 bg-[var(--bg-paper)]/90 text-xs text-[var(--ink-muted)]"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
                  {!compact ? <span>Cargando reproductor de YouTube...</span> : null}
                </div>
              ) : null}
            </div>

            {status === 'ready' ? (
              <div className="flex flex-1 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSeekDelta(-5)}
                    aria-label="Retroceder 5 segundos en el video"
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>-5 s</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pausar video de YouTube' : 'Reproducir video de YouTube'}
                    className="inline-flex items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pausar</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Reproducir</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSeekDelta(5)}
                    aria-label="Adelantar 5 segundos en el video"
                    className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
                  >
                    <span>+5 s</span>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div
                    role="group"
                    aria-label="Velocidad del video de YouTube"
                    className="ml-auto flex items-center gap-1"
                  >
                    {STUDY_RATES.filter((r) => availableRates.includes(r)).map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => handleRateChange(rate)}
                        aria-pressed={Math.abs(playbackRate - rate) < 0.05}
                        aria-label={`Velocidad ${rate}x en YouTube`}
                        className={`rounded-[4px] border px-2 py-1 text-xs font-medium ${
                          Math.abs(playbackRate - rate) < 0.05
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {rate}x
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--ink-muted)]">
                    <input
                      type="checkbox"
                      checked={autoPauseOnLookup}
                      onChange={(e) => setAutoPauseOnLookup(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--accent)]"
                    />
                    <span>Pausar automáticamente al consultar una palabra</span>
                  </label>

                  <a
                    href={externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[var(--accent)] underline"
                  >
                    <span>Abrir en YouTube</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : null}
          </div>

          {!compact ? (
            <p className="border-t border-[var(--border)] pt-2 text-[11px] leading-relaxed text-[var(--ink-muted)]">
              Reproductor oficial incrustado de YouTube (no se descarga ni almacena contenido).
              Sujeto a los{' '}
              <a
                href={YOUTUBE_TERMS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[var(--ink)]"
              >
                Términos de YouTube
              </a>{' '}
              y la{' '}
              <a
                href={GOOGLE_PRIVACY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-[var(--ink)]"
              >
                Privacidad de Google
              </a>
              .
            </p>
          ) : null}
        </div>
      </section>
    );
  }
);
