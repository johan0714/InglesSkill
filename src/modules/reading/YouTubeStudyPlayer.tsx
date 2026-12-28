import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Columns2,
  ExternalLink,
  ListVideo,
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
  Rows2,
  Sparkles,
  Timer,
  Trash2,
  Upload,
  WifiOff,
  Youtube,
} from 'lucide-react';
import type { KaraokeSyncMode } from '../../services/karaoke-sync';
import {
  buildYouTubeExternalUrl,
  describeYouTubeErrorCode,
  extractYouTubeVideoId,
  formatSecondsAsTimestamp,
  loadYouTubeIframeAPI,
  type YTPlayerInstance,
} from '../../services/youtube';
import { GOOGLE_PRIVACY_URL, YOUTUBE_TERMS_URL } from '../../services/youglish';
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { useOnlineStatus } from '../../shared/hooks/useOnlineStatus';

export interface YouTubeStudyPlayerHandle {
  pauseForLookup: () => boolean;
  resumeAfterLookup: () => void;
  seekToAndPlay: (seconds: number) => void;
  getCurrentTime: () => number;
}

export interface YouTubePlaybackMeta {
  isPlaying: boolean;
  duration: number;
  currentTime: number;
}

interface YouTubeStudyPlayerProps {
  youtubeUrl: string;
  hasSyncedSentences: boolean;
  layoutMode?: 'split' | 'stacked';
  onToggleLayoutMode?: () => void;
  karaokeEnabled?: boolean;
  onToggleKaraoke?: () => void;
  followVideo?: boolean;
  onToggleFollowVideo?: () => void;
  syncMode?: KaraokeSyncMode;
  inPause?: boolean;
  syncEditing?: boolean;
  onToggleSyncEditing?: () => void;
  anchoredCount?: number;
  totalSentences?: number;
  karaokeOffsetSec?: number;
  onAdjustKaraokeOffset?: (deltaSec: number) => void;
  onResetKaraokeOffset?: () => void;
  onMarkNextSentence?: () => void;
  onImportTimedTranscript?: (rawText: string) => Promise<{ ok: boolean; message: string }>;
  onClearSyncMarks?: () => void;
  onTimeUpdate?: (seconds: number) => void;
  onPlaybackMetaChange?: (meta: YouTubePlaybackMeta) => void;
  onEditLink: () => void;
  onRemoveLink: () => void;
}

const STUDY_RATES = [0.75, 1, 1.25] as const;

type PlayerUiStatus = 'loading' | 'ready' | 'error' | 'offline';

export const YouTubeStudyPlayer = forwardRef<YouTubeStudyPlayerHandle, YouTubeStudyPlayerProps>(
  function YouTubeStudyPlayer(
    {
      youtubeUrl,
      hasSyncedSentences,
      layoutMode = 'stacked',
      onToggleLayoutMode,
      karaokeEnabled = true,
      onToggleKaraoke,
      followVideo = true,
      onToggleFollowVideo,
      syncMode = 'estimated',
      inPause = false,
      syncEditing = false,
      onToggleSyncEditing,
      anchoredCount = 0,
      totalSentences = 0,
      karaokeOffsetSec = 0,
      onAdjustKaraokeOffset,
      onResetKaraokeOffset,
      onMarkNextSentence,
      onImportTimedTranscript,
      onClearSyncMarks,
      onTimeUpdate,
      onPlaybackMetaChange,
      onEditLink,
      onRemoveLink,
    },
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
    const [pasteOpen, setPasteOpen] = useState(false);
    const [transcriptDraft, setTranscriptDraft] = useState('');
    const [transcriptError, setTranscriptError] = useState<string | null>(null);
    const [importingTranscript, setImportingTranscript] = useState(false);

    const hostRef = useRef<HTMLDivElement | null>(null);
    const transcriptFileInputRef = useRef<HTMLInputElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const isPlayingRef = useRef(false);
    const durationRef = useRef(0);
    const currentTimeRef = useRef(0);
    const playbackRateRef = useRef(1);
    const lastClockSampleRef = useRef<{ sec: number; atMs: number } | null>(null);
    const autoPauseRef = useRef(true);
    const pausedByLookupRef = useRef(false);
    const pendingSeekRef = useRef<number | null>(null);
    const onTimeUpdateRef = useRef(onTimeUpdate);
    const onPlaybackMetaChangeRef = useRef(onPlaybackMetaChange);

    useEffect(() => {
      isPlayingRef.current = isPlaying;
    }, [isPlaying]);

    useEffect(() => {
      durationRef.current = duration;
    }, [duration]);

    useEffect(() => {
      currentTimeRef.current = currentTime;
    }, [currentTime]);

    useEffect(() => {
      playbackRateRef.current = playbackRate;
      lastClockSampleRef.current = null;
    }, [playbackRate]);

    useEffect(() => {
      if (!syncEditing) {
        setPasteOpen(false);
        setTranscriptError(null);
      }
    }, [syncEditing]);

    useEffect(() => {
      autoPauseRef.current = autoPauseOnLookup;
    }, [autoPauseOnLookup]);

    useEffect(() => {
      onTimeUpdateRef.current = onTimeUpdate;
    }, [onTimeUpdate]);

    useEffect(() => {
      onPlaybackMetaChangeRef.current = onPlaybackMetaChange;
    }, [onPlaybackMetaChange]);

    const emitMeta = useCallback((nextPlaying: boolean, nextDuration: number, nextTime: number) => {
      onPlaybackMetaChangeRef.current?.({
        isPlaying: nextPlaying,
        duration: nextDuration,
        currentTime: nextTime,
      });
    }, []);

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
            lastClockSampleRef.current = { sec: safe, atMs: performance.now() };
            currentTimeRef.current = safe;
            setCurrentTime(safe);
            onTimeUpdateRef.current?.(safe);
            emitMeta(true, durationRef.current, safe);
          } catch {
            pendingSeekRef.current = safe;
          }
        },
        getCurrentTime: () => {
          const player = playerRef.current;
          if (player) {
            try {
              const sec = player.getCurrentTime();
              if (Number.isFinite(sec) && sec >= 0) {
                return sec;
              }
            } catch {
              // fallback to tracked state
            }
          }
          return currentTimeRef.current;
        },
      }),
      [emitMeta]
    );

    useEffect(() => {
      if (!videoId) {
        destroyPlayer();
        setStatus('error');
        setErrorMessage('El enlace de YouTube guardado no es válido.');
        emitMeta(false, 0, 0);
        return;
      }

      if (!isOnline) {
        destroyPlayer();
        setStatus('offline');
        setErrorMessage(null);
        setIsPlaying(false);
        emitMeta(false, 0, 0);
        return;
      }

      let cancelled = false;
      setStatus('loading');
      setErrorMessage(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      currentTimeRef.current = 0;
      durationRef.current = 0;
      emitMeta(false, 0, 0);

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
                let nextDur = 0;
                try {
                  const dur = ev.target.getDuration();
                  if (Number.isFinite(dur) && dur > 0) {
                    nextDur = dur;
                    durationRef.current = dur;
                    setDuration(dur);
                  }
                  const rate = ev.target.getPlaybackRate();
                  if (Number.isFinite(rate) && rate > 0) setPlaybackRate(rate);
                  const rates = ev.target.getAvailablePlaybackRates();
                  if (Array.isArray(rates) && rates.length > 0) setAvailableRates(rates);
                } catch {
                  // ignore query error
                }
                emitMeta(false, nextDur, currentTimeRef.current);

                if (pendingSeekRef.current !== null) {
                  const targetSec = pendingSeekRef.current;
                  pendingSeekRef.current = null;
                  try {
                    ev.target.seekTo(targetSec, true);
                    ev.target.playVideo();
                    currentTimeRef.current = targetSec;
                    setCurrentTime(targetSec);
                    onTimeUpdateRef.current?.(targetSec);
                    emitMeta(true, nextDur, targetSec);
                  } catch {
                    // ignore
                  }
                }
              },
              onStateChange: (ev) => {
                if (cancelled) return;
                const playingNow = ev.data === YT.PlayerState.PLAYING;
                isPlayingRef.current = playingNow;
                setIsPlaying(playingNow);
                let nextDur = durationRef.current;
                let nextTime = currentTimeRef.current;
                try {
                  const dur = ev.target.getDuration();
                  if (Number.isFinite(dur) && dur > 0) {
                    nextDur = dur;
                    durationRef.current = dur;
                    setDuration(dur);
                  }
                  const sec = ev.target.getCurrentTime();
                  if (Number.isFinite(sec) && sec >= 0) {
                    nextTime = sec;
                    currentTimeRef.current = sec;
                    setCurrentTime(sec);
                  }
                } catch {
                  // ignore
                }
                if (playingNow) {
                  pausedByLookupRef.current = false;
                }
                onTimeUpdateRef.current?.(nextTime);
                emitMeta(playingNow, nextDur, nextTime);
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
                emitMeta(false, durationRef.current, currentTimeRef.current);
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
          emitMeta(false, 0, 0);
        }
      };

      void mountPlayer();

      return () => {
        cancelled = true;
        destroyPlayer();
      };
    }, [videoId, isOnline, reloadTick, destroyPlayer, emitMeta]);

    useEffect(() => {
      if (!isPlaying || status !== 'ready') {
        lastClockSampleRef.current = null;
        return;
      }

      // Smooth 60ms cadence with bounded monotonic interpolation between YouTube iframe clock ticks
      const intervalMs = karaokeEnabled || hasSyncedSentences ? 60 : 600;
      const timer = window.setInterval(() => {
        const player = playerRef.current;
        if (!player) return;
        try {
          const rawSec = player.getCurrentTime();
          if (Number.isFinite(rawSec) && rawSec >= 0) {
            const nowMs = performance.now();
            const prevSample = lastClockSampleRef.current;
            let smoothSec = rawSec;

            if (!prevSample || Math.abs(rawSec - prevSample.sec) >= 0.005) {
              lastClockSampleRef.current = { sec: rawSec, atMs: nowMs };
              smoothSec = rawSec;
            } else {
              const elapsedSec = Math.min(0.45, Math.max(0, (nowMs - prevSample.atMs) / 1000));
              smoothSec = rawSec + elapsedSec * playbackRateRef.current;
            }

            currentTimeRef.current = smoothSec;
            setCurrentTime(smoothSec);
            onTimeUpdateRef.current?.(smoothSec);
          }
          if (durationRef.current <= 0) {
            const dur = player.getDuration();
            if (Number.isFinite(dur) && dur > 0) {
              durationRef.current = dur;
              setDuration(dur);
              emitMeta(true, dur, currentTimeRef.current);
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }, intervalMs);

      return () => window.clearInterval(timer);
    }, [isPlaying, status, karaokeEnabled, hasSyncedSentences, emitMeta]);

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
        lastClockSampleRef.current = { sec: next, atMs: performance.now() };
        currentTimeRef.current = next;
        setCurrentTime(next);
        onTimeUpdateRef.current?.(next);
        emitMeta(isPlayingRef.current, durationRef.current, next);
      } catch {
        // ignore
      }
    };

    const handleApplyPastedTranscript = async (rawOverride?: string) => {
      if (!onImportTimedTranscript) return;
      const content = rawOverride ?? transcriptDraft;
      if (!content.trim()) {
        setTranscriptError('Pega la transcripción con tiempos o sube un archivo .srt / .txt / .vtt.');
        return;
      }
      setImportingTranscript(true);
      setTranscriptError(null);
      try {
        const res = await onImportTimedTranscript(content);
        if (!res.ok) {
          setTranscriptError(res.message);
        } else {
          setTranscriptDraft('');
          setPasteOpen(false);
        }
      } finally {
        setImportingTranscript(false);
      }
    };

    const handleTranscriptFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        setTranscriptDraft(text);
        await handleApplyPastedTranscript(text);
      } catch {
        setTranscriptError('No se pudo leer el archivo seleccionado.');
      } finally {
        event.target.value = '';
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

    const externalUrl = videoId ? buildYouTubeExternalUrl(videoId, currentTime) : youtubeUrl;
    const isSplit = layoutMode === 'split';

    const syncStatusLabel =
      syncMode === 'exact'
        ? 'Sincronizado'
        : syncMode === 'hybrid'
          ? `Ajustado (${anchoredCount})`
          : 'Ritmo estimado';

    const stickyClass = isSplit
      ? pinned
        ? 'sticky top-[62px] z-20 editorial-sticky-shadow md:top-[114px] lg:static lg:z-auto lg:shadow-none'
        : ''
      : pinned
        ? 'sticky top-[62px] z-20 editorial-sticky-shadow md:top-[114px] lg:top-[68px]'
        : '';

    return (
      <section
        aria-label="Reproductor de estudio de YouTube"
        className={`${isSplit ? 'mt-0' : 'mt-6'} rounded-[6px] border border-[var(--hairline)] bg-[var(--bg-surface)] ${stickyClass}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <Youtube className="h-4 w-4 shrink-0 text-[var(--attention)]" aria-hidden="true" />
            <span>Video de estudio</span>
            {status === 'ready' && duration > 0 ? (
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                {formatSecondsAsTimestamp(currentTime)} / {formatSecondsAsTimestamp(duration)}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {onToggleLayoutMode ? (
              <EditorialButton
                variant={isSplit ? 'subtle' : 'ghost'}
                size="xs"
                onClick={onToggleLayoutMode}
                aria-pressed={isSplit}
                aria-label={
                  isSplit
                    ? 'Cambiar a vista vertical con el video arriba del texto'
                    : 'Ver el video lado a lado junto al texto'
                }
                className="!hidden lg:!inline-flex"
              >
                {isSplit ? (
                  <>
                    <Rows2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Arriba</span>
                  </>
                ) : (
                  <>
                    <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Lado a lado</span>
                  </>
                )}
              </EditorialButton>
            ) : null}

            {status === 'ready' || status === 'loading' ? (
              <>
                <EditorialButton
                  variant="ghost"
                  size="xs"
                  onClick={() => setCompact((c) => !c)}
                  aria-pressed={compact}
                  aria-label={compact ? 'Expandir video de YouTube' : 'Compactar video de YouTube'}
                  className={isSplit ? 'lg:!hidden' : ''}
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
                </EditorialButton>

                <EditorialButton
                  variant={pinned ? 'subtle' : 'ghost'}
                  size="xs"
                  onClick={() => setPinned((p) => !p)}
                  aria-pressed={pinned}
                  aria-label={
                    pinned
                      ? 'Desfijar reproductor al desplazarse'
                      : 'Fijar reproductor arriba al desplazarse'
                  }
                  className={isSplit ? 'lg:!hidden' : ''}
                >
                  {pinned ? (
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{pinned ? 'Fijo' : 'Fijar'}</span>
                </EditorialButton>
              </>
            ) : null}

            <EditorialButton
              variant="ghost"
              size="icon-sm"
              onClick={onEditLink}
              aria-label="Cambiar enlace de YouTube"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            </EditorialButton>
            <EditorialButton
              variant="destructive"
              size="icon-sm"
              onClick={onRemoveLink}
              aria-label="Quitar video de YouTube de este texto"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </EditorialButton>
          </div>
        </div>

        <div className="space-y-3 p-4">
          {status === 'offline' ? (
            <div
              role="status"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-[6px] bg-[var(--bg-paper)] p-3 text-xs text-[var(--ink-secondary)]"
            >
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[var(--attention)]" aria-hidden="true" />
              <p>
                El video de YouTube requiere conexión a internet. Puedes seguir leyendo el texto y
                consultando tu vocabulario sin conexión.
              </p>
            </div>
          ) : null}

          {status === 'error' ? (
            <div
              role="alert"
              className="space-y-2.5 rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-3.5 text-xs text-[var(--attention-ink)]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{errorMessage || 'No se pudo cargar el video de YouTube.'}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <EditorialButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setReloadTick((n) => n + 1)}
                >
                  Reintentar
                </EditorialButton>
                <a
                  href={externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="studio-pill-btn studio-pill-primary inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-xs font-medium"
                >
                  <span>Abrir en YouTube</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </div>
          ) : null}

          <div
            className={
              status === 'loading' || status === 'ready'
                ? compact
                  ? isSplit
                    ? 'flex flex-wrap items-center gap-3.5 lg:block lg:space-y-3'
                    : 'flex flex-wrap items-center gap-3.5'
                  : 'space-y-3'
                : 'hidden'
            }
          >
            <div
              className={`relative overflow-hidden rounded-[4px] bg-[#1c1d19] ${
                compact
                  ? isSplit
                    ? 'w-28 shrink-0 aspect-video lg:w-full lg:max-h-[340px]'
                    : 'w-28 shrink-0 aspect-video'
                  : 'w-full aspect-video max-h-[340px]'
              }`}
            >
              <div ref={hostRef} className="h-full w-full" />
              {status === 'loading' ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 flex items-center justify-center gap-2 bg-[var(--bg-paper)]/92 text-xs text-[var(--ink-secondary)]"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--olive)]" aria-hidden="true" />
                  {!compact ? (
                    <span>Cargando reproductor de YouTube...</span>
                  ) : isSplit ? (
                    <span className="hidden lg:inline">Cargando reproductor de YouTube...</span>
                  ) : null}
                </div>
              ) : null}
            </div>

            {status === 'ready' ? (
              <div className="flex flex-1 flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <EditorialButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSeekDelta(-5)}
                    aria-label="Retroceder 5 segundos en el video"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>-5 s</span>
                  </EditorialButton>

                  <EditorialButton
                    variant="primary"
                    size="sm"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pausar video de YouTube' : 'Reproducir video de YouTube'}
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
                  </EditorialButton>

                  <EditorialButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleSeekDelta(5)}
                    aria-label="Adelantar 5 segundos en el video"
                  >
                    <span>+5 s</span>
                    <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </EditorialButton>

                  <div
                    role="group"
                    aria-label="Velocidad del video de YouTube"
                    className="ml-auto flex items-center gap-1"
                  >
                    {STUDY_RATES.filter((r) => availableRates.includes(r)).map((rate) => {
                      const active = Math.abs(playbackRate - rate) < 0.05;
                      return (
                        <EditorialButton
                          key={rate}
                          variant={active ? 'subtle' : 'ghost'}
                          size="xs"
                          onClick={() => handleRateChange(rate)}
                          aria-pressed={active}
                          aria-label={`Velocidad ${rate}x en YouTube`}
                          className="tabular-nums"
                        >
                          {rate}x
                        </EditorialButton>
                      );
                    })}
                  </div>
                </div>

                {/* Karaoke & Sync Controls */}
                {onToggleKaraoke || onToggleFollowVideo || onToggleSyncEditing ? (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--hairline)] pt-2.5">
                    {onToggleKaraoke ? (
                      <EditorialButton
                        variant={karaokeEnabled ? 'subtle' : 'ghost'}
                        size="xs"
                        onClick={onToggleKaraoke}
                        aria-pressed={karaokeEnabled}
                        aria-label={
                          karaokeEnabled
                            ? 'Desactivar resaltado karaoke del texto'
                            : 'Activar resaltado karaoke del texto'
                        }
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Karaoke</span>
                      </EditorialButton>
                    ) : null}

                    {onToggleFollowVideo && karaokeEnabled ? (
                      <EditorialButton
                        variant={followVideo ? 'subtle' : 'ghost'}
                        size="xs"
                        onClick={onToggleFollowVideo}
                        aria-pressed={followVideo}
                        aria-label={
                          followVideo
                            ? 'Desactivar desplazamiento automático del texto'
                            : 'Activar desplazamiento automático siguiendo el video'
                        }
                      >
                        <ListVideo className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Seguir texto</span>
                      </EditorialButton>
                    ) : null}

                    {onToggleSyncEditing && karaokeEnabled ? (
                      <EditorialButton
                        variant={syncEditing ? 'secondary' : 'ghost'}
                        size="xs"
                        onClick={onToggleSyncEditing}
                        aria-pressed={syncEditing}
                        aria-label={
                          syncEditing
                            ? 'Cerrar ajuste manual de sincronización'
                            : 'Ajustar sincronización de oraciones con el video'
                        }
                      >
                        <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{syncEditing ? 'Listo' : 'Sincronizar'}</span>
                      </EditorialButton>
                    ) : null}

                    {karaokeEnabled ? (
                      <span
                        className={`ml-auto text-[11px] font-medium ${
                          inPause
                            ? 'text-[var(--attention-ink)]'
                            : syncMode === 'exact'
                              ? 'text-[var(--btn-primary-bg)]'
                              : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        {inPause ? 'Pausa / aplausos...' : syncStatusLabel}
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {karaokeEnabled && syncMode !== 'exact' && !syncEditing && onToggleSyncEditing && onImportTimedTranscript ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-[var(--bg-paper)] px-3 py-2 text-[11.5px] text-[var(--ink-secondary)]">
                    <span>
                      Sin tiempos por oración, los aplausos o pausas desfasan el ritmo estimado.
                    </span>
                    <EditorialButton
                      variant="subtle"
                      size="xs"
                      onClick={() => {
                        onToggleSyncEditing();
                        setPasteOpen(true);
                      }}
                    >
                      <ClipboardPaste className="h-3 w-3" aria-hidden="true" />
                      <span>Cargar tiempos (Glasp / SRT)</span>
                    </EditorialButton>
                  </div>
                ) : null}

                {syncEditing && karaokeEnabled ? (
                  <div
                    role="region"
                    aria-label="Herramientas de sincronización de karaoke"
                    className="space-y-3 rounded-[6px] border border-[var(--btn-subtle-border)] bg-[var(--btn-subtle-bg)]/55 p-3 text-xs text-[var(--ink-secondary)]"
                  >
                    {/* Live offset fine-tuning */}
                    {onAdjustKaraokeOffset ? (
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[var(--btn-subtle-border)]/70 pb-2.5">
                        <span className="font-medium text-[var(--ink)]">Ajuste de desfase</span>
                        <div className="flex flex-wrap items-center gap-1">
                          <EditorialButton
                            variant="secondary"
                            size="xs"
                            onClick={() => onAdjustKaraokeOffset(-1)}
                            aria-label="Retrasar el texto 1 segundo"
                            className="!h-6 !px-2 tabular-nums"
                          >
                            -1 s
                          </EditorialButton>
                          <EditorialButton
                            variant="secondary"
                            size="xs"
                            onClick={() => onAdjustKaraokeOffset(-0.5)}
                            aria-label="Retrasar el texto medio segundo"
                            className="!h-6 !px-2 tabular-nums"
                          >
                            -0.5 s
                          </EditorialButton>
                          <EditorialButton
                            variant={Math.abs(karaokeOffsetSec) >= 0.05 ? 'subtle' : 'ghost'}
                            size="xs"
                            disabled={Math.abs(karaokeOffsetSec) < 0.05}
                            onClick={onResetKaraokeOffset}
                            aria-label="Restablecer desfase a cero"
                            title="Pulsa para volver a 0.0 s"
                            className="!h-6 !px-2 font-mono tabular-nums"
                          >
                            {karaokeOffsetSec > 0 ? `+${karaokeOffsetSec.toFixed(1)} s` : `${karaokeOffsetSec.toFixed(1)} s`}
                          </EditorialButton>
                          <EditorialButton
                            variant="secondary"
                            size="xs"
                            onClick={() => onAdjustKaraokeOffset(0.5)}
                            aria-label="Adelantar el texto medio segundo"
                            className="!h-6 !px-2 tabular-nums"
                          >
                            +0.5 s
                          </EditorialButton>
                          <EditorialButton
                            variant="secondary"
                            size="xs"
                            onClick={() => onAdjustKaraokeOffset(1)}
                            aria-label="Adelantar el texto 1 segundo"
                            className="!h-6 !px-2 tabular-nums"
                          >
                            +1 s
                          </EditorialButton>
                        </div>
                      </div>
                    ) : null}

                    <p className="leading-relaxed">
                      Pulsa <strong className="font-medium text-[var(--ink)]">«Aquí»</strong> junto a 2 o más oraciones mientras escuchas (o la tecla <kbd className="rounded-[4px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[10.5px] text-[var(--ink)]">M</kbd>) para que la app aprenda la velocidad real del hablante y elimine el desfase.
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                      <span className="font-medium text-[var(--btn-subtle-ink)] tabular-nums">
                        {anchoredCount} de {totalSentences} oraciones marcadas
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {onMarkNextSentence ? (
                          <EditorialButton
                            variant="secondary"
                            size="xs"
                            onClick={onMarkNextSentence}
                            aria-label="Marcar la siguiente oración en el segundo actual"
                          >
                            Marcar siguiente (M)
                          </EditorialButton>
                        ) : null}
                        {onImportTimedTranscript ? (
                          <EditorialButton
                            variant={pasteOpen ? 'subtle' : 'secondary'}
                            size="xs"
                            onClick={() => {
                              setPasteOpen((v) => !v);
                              setTranscriptError(null);
                            }}
                            aria-expanded={pasteOpen}
                          >
                            <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pegar tiempos</span>
                          </EditorialButton>
                        ) : null}
                        {anchoredCount > 0 && onClearSyncMarks ? (
                          <EditorialButton
                            variant="destructive"
                            size="xs"
                            onClick={onClearSyncMarks}
                          >
                            Limpiar
                          </EditorialButton>
                        ) : null}
                      </div>
                    </div>

                    {pasteOpen && onImportTimedTranscript ? (
                      <div className="space-y-2 rounded-[6px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-2.5">
                        <input
                          ref={transcriptFileInputRef}
                          type="file"
                          accept=".srt,.vtt,.txt,text/plain"
                          onChange={(e) => void handleTranscriptFileChange(e)}
                          className="sr-only"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <label
                            htmlFor="timed-transcript-input"
                            className="block text-[11.5px] font-medium text-[var(--ink)]"
                          >
                            Transcripción con tiempos (Glasp, YouTube, SRT o VTT)
                          </label>
                          <EditorialButton
                            variant="subtle"
                            size="xs"
                            disabled={importingTranscript}
                            onClick={() => transcriptFileInputRef.current?.click()}
                          >
                            <Upload className="h-3 w-3" aria-hidden="true" />
                            <span>Subir .srt / .txt</span>
                          </EditorialButton>
                        </div>
                        <textarea
                          id="timed-transcript-input"
                          rows={4}
                          value={transcriptDraft}
                          onChange={(e) => {
                            setTranscriptDraft(e.target.value);
                            setTranscriptError(null);
                          }}
                          placeholder={'(00:00) Hey, dude. I\'m all right.\n(00:05) Have you filed your income tax returns?\n— o pega el texto de Glasp / YouTube / SRT'}
                          className="w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] p-2 font-mono text-[11.5px] leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                        />
                        {transcriptError ? (
                          <p role="alert" className="text-[11.5px] text-[var(--attention-ink)]">
                            {transcriptError}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Guarda el inicio y fin exacto de cada oración: durante aplausos o silencios el karaoke espera hasta que vuelvan a hablar.
                          </p>
                        )}
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <EditorialButton
                            variant="ghost"
                            size="xs"
                            disabled={importingTranscript}
                            onClick={() => {
                              setPasteOpen(false);
                              setTranscriptError(null);
                            }}
                          >
                            Cancelar
                          </EditorialButton>
                          <EditorialButton
                            variant="primary"
                            size="xs"
                            disabled={importingTranscript}
                            onClick={() => void handleApplyPastedTranscript()}
                          >
                            {importingTranscript ? 'Alineando...' : 'Aplicar tiempos'}
                          </EditorialButton>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--ink-secondary)]">
                    <input
                      type="checkbox"
                      checked={autoPauseOnLookup}
                      onChange={(e) => setAutoPauseOnLookup(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--olive)]"
                    />
                    <span>Pausar al consultar palabra</span>
                  </label>

                  <a
                    href={externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--olive)] underline decoration-[var(--olive)]/40 underline-offset-4 hover:decoration-[var(--olive)]"
                  >
                    <span>Abrir en YouTube</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              </div>
            ) : null}
          </div>

          {!compact || isSplit ? (
            <p
              className={`${
                compact && isSplit ? 'hidden lg:block ' : ''
              }border-t border-[var(--hairline)] pt-2.5 text-[11px] leading-relaxed text-[var(--ink-muted)]`}
            >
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
