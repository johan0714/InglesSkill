import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildYouTubeExternalUrl,
  describeYouTubeErrorCode,
  extractYouTubeVideoId,
  findActiveSentenceIdAtTime,
  formatSecondsAsTimestamp,
  loadYouTubeIframeAPI,
  normalizeYouTubeUrl,
  parseTimestampToSeconds,
  resetYouTubeLoaderForTests,
  YOUTUBE_IFRAME_API_SELECTOR,
  YOUTUBE_IFRAME_API_URL,
} from './youtube';

describe('youtube service', () => {
  beforeEach(() => {
    resetYouTubeLoaderForTests();
    document.querySelectorAll(YOUTUBE_IFRAME_API_SELECTOR).forEach((el) => el.remove());
    delete window.YT;
    delete window.onYouTubeIframeAPIReady;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    resetYouTubeLoaderForTests();
    document.querySelectorAll(YOUTUBE_IFRAME_API_SELECTOR).forEach((el) => el.remove());
    delete window.YT;
    delete window.onYouTubeIframeAPIReady;
  });

  it('extrae correctamente el ID de distintos formatos válidos de YouTube y rechaza hosts externos', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://m.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(extractYouTubeVideoId('javascript:alert(1)')).toBeNull();
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=short')).toBeNull();

    expect(normalizeYouTubeUrl('https://youtu.be/dQw4w9WgXcQ')).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );
    expect(buildYouTubeExternalUrl('dQw4w9WgXcQ', 75.8)).toBe(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75s'
    );
  });

  it('parsea marcas de tiempo numéricas y MM:SS / HH:MM:SS y formatea correctamente', () => {
    expect(parseTimestampToSeconds(0)).toBe(0);
    expect(parseTimestampToSeconds(14.5)).toBe(14.5);
    expect(parseTimestampToSeconds('1:14')).toBe(74);
    expect(parseTimestampToSeconds('01:02:05')).toBe(3725);
    expect(parseTimestampToSeconds(-5)).toBeNull();
    expect(parseTimestampToSeconds('1:75')).toBeNull();
    expect(parseTimestampToSeconds('abc')).toBeNull();

    expect(formatSecondsAsTimestamp(74)).toBe('1:14');
    expect(formatSecondsAsTimestamp(3725)).toBe('1:02:05');
  });

  it('encuentra la oración activa correcta según el segundo actual del video', () => {
    const list = [
      { id: 's1', inicio: 0 },
      { id: 's2', inicio: 12 },
      { id: 's3', inicio: 25.5 },
      { id: 's4' },
    ];
    expect(findActiveSentenceIdAtTime(list, 5)).toBe('s1');
    expect(findActiveSentenceIdAtTime(list, 12)).toBe('s2');
    expect(findActiveSentenceIdAtTime(list, 25.4)).toBe('s3');
    expect(findActiveSentenceIdAtTime(list, 40)).toBe('s3');
  });

  it('carga la API de YouTube bajo demanda una sola vez y la bloquea sin conexión', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await expect(loadYouTubeIframeAPI()).rejects.toThrow(/requiere conexión/i);
    expect(document.querySelectorAll(YOUTUBE_IFRAME_API_SELECTOR)).toHaveLength(0);

    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    const p1 = loadYouTubeIframeAPI(5000);
    const p2 = loadYouTubeIframeAPI(5000);

    const scripts = document.querySelectorAll<HTMLScriptElement>(YOUTUBE_IFRAME_API_SELECTOR);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.src).toBe(YOUTUBE_IFRAME_API_URL);

    const fakeYT = {
      Player: vi.fn(),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const,
    };
    window.YT = fakeYT;
    window.onYouTubeIframeAPIReady?.();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(fakeYT);
    expect(r2).toBe(fakeYT);
  });

  it('traduce errores oficiales de YouTube (incluyendo inserción bloqueada 101/150)', () => {
    expect(describeYouTubeErrorCode(101)).toMatch(/desactivó la reproducción incrustada/i);
    expect(describeYouTubeErrorCode(150)).toMatch(/desactivó la reproducción incrustada/i);
    expect(describeYouTubeErrorCode(100)).toMatch(/privado/i);
  });
});
