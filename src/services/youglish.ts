import type { YouGlishAccent } from '../types/domain';
import type { YouGlishNamespace } from '../types/youglish';
import { normalizeWhitespace } from '../utils/normalize';

export const YOUGLISH_SCRIPT_URL = 'https://youglish.com/public/emb/widget.js';
export const YOUGLISH_SCRIPT_SELECTOR = 'script[data-youglish-sdk="true"]';
export const YOUTUBE_TERMS_URL = 'https://www.youtube.com/t/terms';
export const GOOGLE_PRIVACY_URL = 'https://policies.google.com/privacy';
export const YOUGLISH_HOME_URL = 'https://youglish.com';

// Official YG.Widget bitmask components (verified from https://youglish.com/api/doc/js-api)
export const YG_COMPONENTS = {
  SEARCH_BOX: 1,
  ACCENT_PANEL: 2,
  TITLE: 4,
  CAPTION: 8,
  SPEED_CONTROLS: 16,
  CONTROL_BUTTONS: 64,
} as const;

let scriptLoadPromise: Promise<YouGlishNamespace> | null = null;

/**
 * Lazily loads the official YouGlish JavaScript API script (`widget.js`) once on demand.
 * Prevents duplicate script injection and handles network/timeout failures cleanly.
 */
export function loadYouGlishAPI(timeoutMs = 10000): Promise<YouGlishNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouGlish solo está disponible en el navegador.'));
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return Promise.reject(
      new Error('YouGlish requiere conexión a internet. Estás trabajando sin conexión.')
    );
  }

  if (window.YG && typeof window.YG.Widget === 'function') {
    return Promise.resolve(window.YG);
  }

  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise<YouGlishNamespace>((resolve, reject) => {
    let settled = false;

    const cleanup = (timerId: number) => {
      window.clearTimeout(timerId);
    };

    const fail = (message: string, timerId: number) => {
      if (settled) return;
      settled = true;
      cleanup(timerId);
      scriptLoadPromise = null;
      reject(new Error(message));
    };

    const succeed = (timerId: number) => {
      if (settled) return;
      if (window.YG && typeof window.YG.Widget === 'function') {
        settled = true;
        cleanup(timerId);
        resolve(window.YG);
      } else {
        fail('La API oficial de YouGlish no se inicializó correctamente.', timerId);
      }
    };

    const timerId = window.setTimeout(() => {
      fail(
        'YouGlish tardó demasiado en responder. Comprueba tu conexión o ábrelo en el sitio oficial.',
        timerId
      );
    }, timeoutMs);

    const previousReady = window.onYouglishAPIReady;
    window.onYouglishAPIReady = () => {
      if (typeof previousReady === 'function') {
        try {
          previousReady();
        } catch {
          // ignore external callback errors
        }
      }
      succeed(timerId);
    };

    const existingScript = document.querySelector<HTMLScriptElement>(YOUGLISH_SCRIPT_SELECTOR);
    if (existingScript) {
      if (window.YG && typeof window.YG.Widget === 'function') {
        succeed(timerId);
      }
      return;
    }

    const script = document.createElement('script');
    script.src = YOUGLISH_SCRIPT_URL;
    script.async = true;
    script.charset = 'utf-8';
    script.setAttribute('data-youglish-sdk', 'true');

    script.onerror = () => {
      script.remove();
      fail(
        'No se pudo cargar el widget de YouGlish. Puede estar bloqueado por tu red o navegador.',
        timerId
      );
    };

    document.head.appendChild(script);
  });

  return scriptLoadPromise;
}

/**
 * For automated tests only: resets internal singleton state cleanly.
 */
export function resetYouGlishLoaderForTests(): void {
  scriptLoadPromise = null;
}

/**
 * Encodes a query into the official YouGlish web search URL for external fallback.
 */
export function buildYouGlishExternalUrl(query: string, accent: YouGlishAccent): string {
  const clean = normalizeWhitespace(query);
  const encoded = encodeURIComponent(clean);
  return `https://youglish.com/pronounce/${encoded}/english/${accent}`;
}

export function describeYouGlishErrorCode(code: number): string {
  switch (code) {
    case 1:
      return 'El reproductor de video de YouGlish reportó un error al cargar este ejemplo.';
    case 2:
      return 'Este navegador no cumple los requisitos técnicos del widget de YouGlish.';
    case 3:
      return 'La consulta a YouGlish excedió el tiempo de espera. Inténtalo de nuevo o ábrelo en youglish.com.';
    default:
      return 'No se pudieron cargar ejemplos de YouGlish en este momento.';
  }
}

const FUNCTION_WORDS = new Set([
  'a',
  'an',
  'the',
  'to',
  'of',
  'in',
  'on',
  'at',
  'for',
  'with',
  'by',
  'from',
  'into',
  'onto',
  'about',
  'my',
  'your',
  'his',
  'her',
  'its',
  'our',
  'their',
  'some',
  'any',
  'be',
  'is',
  'are',
  'was',
  'were',
  'been',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'one',
  'oneself',
  'someone',
  'something',
]);

export interface AlternativeSearchOption {
  label: string;
  query: string;
}

/**
 * Builds explicit, transparent alternative search suggestions when a full multi-word expression
 * yields zero results on YouGlish. Never modifies the active query silently.
 */
export function buildAlternativeQueries(query: string): AlternativeSearchOption[] {
  const clean = normalizeWhitespace(query);
  const words = clean.split(' ').filter(Boolean);
  if (words.length <= 1) return [];

  const options: AlternativeSearchOption[] = [];
  const seen = new Set<string>([clean.toLowerCase()]);

  // 1. Shorter expression: drop leading/trailing function words or take core 2-word phrase
  let start = 0;
  let end = words.length - 1;
  while (start < end && FUNCTION_WORDS.has(words[start]!.toLowerCase())) {
    start += 1;
  }
  while (end > start && FUNCTION_WORDS.has(words[end]!.toLowerCase())) {
    end -= 1;
  }

  const trimmedPhrase = words.slice(start, end + 1).join(' ');
  if (trimmedPhrase && !seen.has(trimmedPhrase.toLowerCase()) && trimmedPhrase.includes(' ')) {
    seen.add(trimmedPhrase.toLowerCase());
    options.push({
      label: `Buscar expresión más corta: "${trimmedPhrase}"`,
      query: trimmedPhrase,
    });
  } else if (words.length >= 3) {
    const firstTwo = words.slice(0, 2).join(' ');
    if (!seen.has(firstTwo.toLowerCase())) {
      seen.add(firstTwo.toLowerCase());
      options.push({
        label: `Buscar expresión más corta: "${firstTwo}"`,
        query: firstTwo,
      });
    }
  }

  // 2. Main content word (longest non-function word, fallback to first word)
  const contentWords = words.filter((w) => !FUNCTION_WORDS.has(w.toLowerCase()));
  const pool = contentWords.length > 0 ? contentWords : words;
  const mainWord = [...pool].sort((a, b) => b.length - a.length)[0];

  if (mainWord && !seen.has(mainWord.toLowerCase())) {
    seen.add(mainWord.toLowerCase());
    options.push({
      label: `Buscar palabra principal: "${mainWord}"`,
      query: mainWord,
    });
  }

  return options;
}
