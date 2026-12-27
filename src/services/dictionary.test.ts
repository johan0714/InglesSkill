import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildWordLookupCandidates,
  clearDictionaryCacheForTests,
  lookupOnlineDictionary,
} from './dictionary';

describe('dictionary online service', () => {
  beforeEach(() => {
    clearDictionaryCacheForTests();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  afterEach(() => {
    clearDictionaryCacheForTests();
    vi.restoreAllMocks();
  });

  it('genera candidatos de forma base para palabras flexionadas (plural, -ing, -ed)', () => {
    expect(buildWordLookupCandidates('slates')).toContain('slate');
    expect(buildWordLookupCandidates('enforcing')).toContain('enforce');
    expect(buildWordLookupCandidates('stories')).toContain('story');
    expect(buildWordLookupCandidates("model's")).toEqual(['model']);
  });

  it('combina definiciones, ejemplos reales, IPA por lema base y traducción orientativa al español', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/entries/en/slates')) {
        return new Response(
          JSON.stringify([
            {
              word: 'slates',
              meanings: [
                {
                  partOfSpeech: 'noun',
                  definitions: [
                    {
                      definition: 'Plural of slate; a smooth surface used for writing.',
                      example: 'Put it on my slate – I will pay you next week.',
                    },
                  ],
                },
              ],
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('/entries/en/slate')) {
        return new Response(
          JSON.stringify([
            {
              word: 'slate',
              phonetic: '/sleɪt/',
              meanings: [
                {
                  partOfSpeech: 'noun',
                  definitions: [{ definition: 'A fine-grained rock or writing tablet.' }],
                },
              ],
            },
          ]),
          { status: 200 }
        );
      }
      if (url.includes('mymemory') && url.includes('q=slate')) {
        return new Response(
          JSON.stringify({
            responseStatus: 200,
            responseData: { translatedText: 'pizarra' },
          }),
          { status: 200 }
        );
      }
      return new Response('', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupOnlineDictionary('slates');
    expect(res).not.toBeNull();
    expect(res?.ipa).toBe('/sleɪt/');
    expect(res?.translationEs).toBe('pizarra');
    expect(res?.meanings[0]?.partOfSpeechEs).toBe('Sustantivo');
    expect(res?.examples).toEqual(['Put it on my slate – I will pay you next week.']);

    // Second call uses in-memory cache without firing new fetches
    const callsBefore = fetchMock.mock.calls.length;
    const cached = await lookupOnlineDictionary('slates');
    expect(cached).toEqual(res);
    expect(fetchMock.mock.calls.length).toBe(callsBefore);
  });

  it('no realiza peticiones cuando el navegador está sin conexión', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupOnlineDictionary('slates');
    expect(res).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('devuelve null sin inventar nada cuando la palabra no existe y descarta avisos de cuota', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('mymemory')) {
        return new Response(
          JSON.stringify({
            responseStatus: 200,
            responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' },
          }),
          { status: 200 }
        );
      }
      return new Response('', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await lookupOnlineDictionary('xyznotaword');
    expect(res).toBeNull();
  });
});
