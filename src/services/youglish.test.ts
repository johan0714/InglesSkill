import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAlternativeQueries,
  buildYouGlishExternalUrl,
  describeYouGlishErrorCode,
  loadYouGlishAPI,
  resetYouGlishLoaderForTests,
  YOUGLISH_SCRIPT_SELECTOR,
  YOUGLISH_SCRIPT_URL,
} from './youglish';

describe('youglish service', () => {
  beforeEach(() => {
    resetYouGlishLoaderForTests();
    document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR).forEach((el) => el.remove());
    delete window.YG;
    delete window.onYouglishAPIReady;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    resetYouGlishLoaderForTests();
    document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR).forEach((el) => el.remove());
    delete window.YG;
    delete window.onYouglishAPIReady;
  });

  it('no inyecta ningún script hasta que loadYouGlishAPI es invocado bajo demanda y evita duplicados', async () => {
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);

    const p1 = loadYouGlishAPI(5000);
    const p2 = loadYouGlishAPI(5000);

    const scripts = document.querySelectorAll<HTMLScriptElement>(YOUGLISH_SCRIPT_SELECTOR);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.src).toBe(YOUGLISH_SCRIPT_URL);

    const fakeYG = {
      Widget: vi.fn(),
      PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } as const,
      Error: { PLAYER: 1, OUTDATED_BROWSER: 2, TIMEOUT: 3 } as const,
    };
    window.YG = fakeYG;
    window.onYouglishAPIReady?.();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(fakeYG);
    expect(r2).toBe(fakeYG);
  });

  it('rechaza inmediatamente sin inyectar script cuando no hay conexión', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    await expect(loadYouGlishAPI()).rejects.toThrow(/requiere conexión/i);
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);
  });

  it('gestiona error de carga del script permitiendo reintentar después', async () => {
    const p1 = loadYouGlishAPI(5000);
    const script = document.querySelector<HTMLScriptElement>(YOUGLISH_SCRIPT_SELECTOR);
    script?.onerror?.(new Event('error'));

    await expect(p1).rejects.toThrow(/No se pudo cargar/i);
    expect(document.querySelectorAll(YOUGLISH_SCRIPT_SELECTOR)).toHaveLength(0);
  });

  it('codifica correctamente la URL externa fallback con el acento oficial', () => {
    expect(buildYouGlishExternalUrl('a good grasp of', 'us')).toBe(
      'https://youglish.com/pronounce/a%20good%20grasp%20of/english/us'
    );
    expect(buildYouGlishExternalUrl("don't give up", 'aus')).toBe(
      "https://youglish.com/pronounce/don't%20give%20up/english/aus"
    );
  });

  it('propone búsquedas alternativas explícitas sin alterar la consulta original', () => {
    const opts = buildAlternativeQueries('a good grasp of');
    expect(opts.map((o) => o.query)).toContain('good grasp');
    expect(opts.map((o) => o.query)).toContain('grasp');

    expect(buildAlternativeQueries('grasp')).toEqual([]);
  });

  it('traduce códigos de error documentados de YouGlish a mensajes en español', () => {
    expect(describeYouGlishErrorCode(1)).toMatch(/reproductor/i);
    expect(describeYouGlishErrorCode(2)).toMatch(/navegador/i);
    expect(describeYouGlishErrorCode(3)).toMatch(/tiempo de espera/i);
  });
});
