const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export const YOUTUBE_IFRAME_API_URL = 'https://www.youtube.com/iframe_api';
export const YOUTUBE_IFRAME_API_SELECTOR = 'script[data-youtube-iframe-api="true"]';

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  let candidate: string | null = null;

  if (host === 'youtu.be' || host === 'www.youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
    candidate = seg;
  } else {
    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    if (parsed.pathname === '/watch' || parsed.searchParams.has('v')) {
      candidate = parsed.searchParams.get('v');
    } else if (
      pathSegments.length >= 2 &&
      (pathSegments[0] === 'embed' ||
        pathSegments[0] === 'shorts' ||
        pathSegments[0] === 'live' ||
        pathSegments[0] === 'v')
    ) {
      candidate = pathSegments[1] ?? null;
    }
  }

  if (!candidate || !VIDEO_ID_REGEX.test(candidate)) {
    return null;
  }

  return candidate;
}

export function normalizeYouTubeUrl(input: string): string | null {
  const id = extractYouTubeVideoId(input);
  if (!id) return null;
  return `https://www.youtube.com/watch?v=${id}`;
}

export function buildYouTubeExternalUrl(videoId: string, startSeconds?: number): string {
  const base = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  if (typeof startSeconds === 'number' && Number.isFinite(startSeconds) && startSeconds > 0) {
    return `${base}&t=${Math.floor(startSeconds)}s`;
  }
  return base;
}

/**
 * Parses a non-negative timestamp in seconds (number) or "MM:SS" / "HH:MM:SS" string.
 * Returns null if invalid.
 */
export function parseTimestampToSeconds(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    return Math.round(value * 100) / 100;
  }

  if (typeof value === 'string') {
    const clean = value.trim();
    if (!clean) return null;

    if (/^\d+(?:\.\d+)?$/.test(clean)) {
      const n = Number(clean);
      return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
    }

    const parts = clean.split(':');
    if (parts.length !== 2 && parts.length !== 3) return null;
    if (!parts.every((p) => /^\d+(?:\.\d+)?$/.test(p))) return null;

    if (parts.length === 2) {
      const minutes = Number(parts[0]);
      const seconds = Number(parts[1]);
      if (seconds >= 60) return null;
      return Math.round((minutes * 60 + seconds) * 100) / 100;
    }

    const hours = Number(parts[0]);
    const minutes = Number(parts[1]);
    const seconds = Number(parts[2]);
    if (minutes >= 60 || seconds >= 60) return null;
    return Math.round((hours * 3600 + minutes * 60 + seconds) * 100) / 100;
  }

  return null;
}

export function formatSecondsAsTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function findActiveSentenceIdAtTime(
  sentences: { id: string; inicio?: number }[],
  currentTimeSeconds: number
): string | null {
  if (!Number.isFinite(currentTimeSeconds) || currentTimeSeconds < 0) return null;

  let activeId: string | null = null;
  let bestStart = -1;

  for (const s of sentences) {
    if (typeof s.inicio !== 'number' || !Number.isFinite(s.inicio)) continue;
    if (s.inicio <= currentTimeSeconds + 0.15 && s.inicio >= bestStart) {
      bestStart = s.inicio;
      activeId = s.id;
    }
  }

  return activeId;
}

export function describeYouTubeErrorCode(code: number): string {
  switch (code) {
    case 2:
      return 'El identificador del video de YouTube no es válido.';
    case 5:
      return 'El reproductor HTML5 de YouTube encontró un error al reproducir este video.';
    case 100:
      return 'El video de YouTube no fue encontrado o es privado.';
    case 101:
    case 150:
      return 'El propietario de este video desactivó la reproducción incrustada fuera de YouTube. Puedes abrirlo directamente en YouTube.';
    default:
      return 'No se pudo cargar el reproductor de YouTube en este momento.';
  }
}

export interface YTPlayerInstance {
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  setPlaybackRate(suggestedRate: number): void;
  getAvailablePlaybackRates(): number[];
  destroy(): void;
}

export interface YTNamespace {
  Player: new (
    elementOrId: string | HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onPlaybackRateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: -1;
    ENDED: 0;
    PLAYING: 1;
    PAUSED: 2;
    BUFFERING: 3;
    CUED: 5;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytLoadPromise: Promise<YTNamespace> | null = null;

export function loadYouTubeIframeAPI(timeoutMs = 10000): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube solo está disponible en el navegador.'));
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(
      new Error('El reproductor de YouTube requiere conexión a internet.')
    );
  }

  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }

  if (ytLoadPromise) {
    return ytLoadPromise;
  }

  ytLoadPromise = new Promise<YTNamespace>((resolve, reject) => {
    let settled = false;

    const fail = (message: string, timerId: number) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timerId);
      ytLoadPromise = null;
      reject(new Error(message));
    };

    const succeed = (timerId: number) => {
      if (settled) return;
      if (window.YT && typeof window.YT.Player === 'function') {
        settled = true;
        window.clearTimeout(timerId);
        resolve(window.YT);
      } else {
        fail('La API oficial de YouTube no se inicializó correctamente.', timerId);
      }
    };

    const timerId = window.setTimeout(() => {
      fail(
        'YouTube tardó demasiado en cargar. Comprueba tu conexión o ábrelo directamente en YouTube.',
        timerId
      );
    }, timeoutMs);

    const previousReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReady === 'function') {
        try {
          previousReady();
        } catch {
          // ignore external callback error
        }
      }
      succeed(timerId);
    };

    const existing = document.querySelector<HTMLScriptElement>(YOUTUBE_IFRAME_API_SELECTOR);
    if (existing) {
      if (window.YT && typeof window.YT.Player === 'function') {
        succeed(timerId);
      }
      return;
    }

    const script = document.createElement('script');
    script.src = YOUTUBE_IFRAME_API_URL;
    script.async = true;
    script.setAttribute('data-youtube-iframe-api', 'true');
    script.onerror = () => {
      script.remove();
      fail(
        'No se pudo cargar la API de YouTube. Revisa tu conexión o si un bloqueador impide cargar YouTube.',
        timerId
      );
    };
    document.head.appendChild(script);
  });

  return ytLoadPromise;
}

export function resetYouTubeLoaderForTests(): void {
  ytLoadPromise = null;
}
