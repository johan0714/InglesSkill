import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractCuratedVocabularyFromSentences } from './curated-cefr-lexicon';
import {
  enrichSubtitlesWithGemini,
  getStoredGeminiApiKey,
  hasStoredGeminiApiKey,
  saveStoredGeminiApiKey,
} from './gemini-enrichment';
import {
  deriveCleanTitleFromFilename,
  groupSubtitleCuesIntoSentences,
  translateSentencesWithMyMemory,
} from './subtitle-importer';

const SAMPLE_SRT = `1
00:00:00,200 --> 00:00:02,600
I used to figure out these puzzles on my own.

2
00:00:02,700 --> 00:00:11,000
[Applause]

3
00:00:11,100 --> 00:00:14,400
Everybody was cracking up when we looked back at that story.
`;

describe('subtitle-importer & curated CEFR lexicon', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('derives a clean human title from Glasp / YouTube .srt filenames', () => {
    expect(
      deriveCleanTitleFromFilename(
        '(2967) Leonardo DiCaprio Got A Shocking Look At Lassie Letterman - YouTube - transcript (English (auto-generated)).srt'
      )
    ).toBe('Leonardo DiCaprio Got A Shocking Look At Lassie Letterman');

    expect(deriveCleanTitleFromFilename('my_favorite_talk.vtt')).toBe('my favorite talk');
  });

  it('groups SRT cues into sentences, preserves exact inicio/fin, and isolates applause pauses', () => {
    const parsed = groupSubtitleCuesIntoSentences(SAMPLE_SRT, {
      sourceFileName: '(12) Comedy Clip - YouTube - transcript (English).srt',
    });

    expect(parsed.suggestedTitle).toBe('Comedy Clip');
    expect(parsed.sentences).toHaveLength(2);
    expect(parsed.sentences[0]).toEqual({
      en: 'I used to figure out these puzzles on my own.',
      parrafo: 1,
      inicio: 0.2,
      fin: 2.6,
    });
    expect(parsed.sentences[1]).toEqual({
      en: 'Everybody was cracking up when we looked back at that story.',
      parrafo: 2,
      inicio: 11.1,
      fin: 14.4,
    });
    expect(parsed.pauses).toHaveLength(1);
    expect(parsed.pauses[0]?.reason).toBe('applause-or-non-speech');
    expect(parsed.pauses[0]?.duration).toBeGreaterThanOrEqual(8);
  });

  it('extracts only literally matching curated A2–C1 entries sorted by CEFR level', () => {
    const parsed = groupSubtitleCuesIntoSentences(SAMPLE_SRT);
    const verbs = extractCuratedVocabularyFromSentences(parsed.sentences);

    const terms = verbs.map((v) => v.verbo.toLowerCase());
    expect(terms).toContain('used to');
    expect(terms).toContain('figure out');
    expect(terms).toContain('cracking up');
    // Must not invent unmatched terms from the lexicon
    expect(terms).not.toContain('get over');
    expect(terms).not.toContain('carry out');

    // Sorted from lower CEFR level to higher CEFR level
    const levels = verbs.map((v) => v.nivel);
    const rank = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 } as const;
    for (let i = 1; i < levels.length; i += 1) {
      expect(rank[levels[i]!]).toBeGreaterThanOrEqual(rank[levels[i - 1]!]);
    }
  });

  it('translates sentences via MyMemory and reports progress cleanly', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      const translatedText = url.includes('puzzles')
        ? 'Solía resolver estos acertijos por mi cuenta.'
        : 'Todos se morían de risa cuando recordamos esa historia.';
      return new Response(
        JSON.stringify({ responseStatus: 200, responseData: { translatedText } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const parsed = groupSubtitleCuesIntoSentences(SAMPLE_SRT);
    const progressCalls: Array<[number, number]> = [];
    const result = await translateSentencesWithMyMemory(parsed.sentences, {
      onProgress: (done, total) => progressCalls.push([done, total]),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.translatedCount).toBe(2);
    expect(result.translations[0]).toBe('Solía resolver estos acertijos por mi cuenta.');
    expect(result.translations[1]).toBe('Todos se morían de risa cuando recordamos esa historia.');
    expect(progressCalls[progressCalls.length - 1]).toEqual([2, 2]);
  });

  it('falls back cleanly when offline without throwing', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const parsed = groupSubtitleCuesIntoSentences(SAMPLE_SRT);
    const result = await translateSentencesWithMyMemory(parsed.sentences);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.translatedCount).toBe(0);
    expect(result.translations[0]).toContain('sin conexión');
  });

  it('stores and removes the optional Gemini API key strictly in localStorage', () => {
    expect(hasStoredGeminiApiKey()).toBe(false);
    saveStoredGeminiApiKey('  AIzaTestKey123  ');
    expect(hasStoredGeminiApiKey()).toBe(true);
    expect(getStoredGeminiApiKey()).toBe('AIzaTestKey123');
    saveStoredGeminiApiKey('');
    expect(hasStoredGeminiApiKey()).toBe(false);
    expect(getStoredGeminiApiKey()).toBe('');
  });

  it('enriches with Gemini, filters out hallucinated non-literal verbs, and merges curated fallback', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      translations: [
                        'Antes resolvía estos acertijos solo.',
                        'Todos se partían de risa al recordar esa historia.',
                      ],
                      verbs: [
                        {
                          verbo: 'on my own',
                          es: 'por mi cuenta / solo',
                          nivel: 'B1',
                          tipo: 'expresion',
                          explicacion: 'Hacer algo sin ayuda de nadie.',
                        },
                        {
                          verbo: 'completely invented phrase',
                          es: 'frase inventada',
                          nivel: 'C1',
                          tipo: 'expresion',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const parsed = groupSubtitleCuesIntoSentences(SAMPLE_SRT);
    const res = await enrichSubtitlesWithGemini(parsed.sentences, 'AIzaMockKey', {
      translate: true,
    });

    expect(res.translations).toEqual([
      'Antes resolvía estos acertijos solo.',
      'Todos se partían de risa al recordar esa historia.',
    ]);

    const terms = res.verbs.map((v) => v.verbo.toLowerCase());
    expect(terms).toContain('on my own');
    expect(terms).toContain('used to');
    expect(terms).toContain('cracking up');
    // Hallucinated entry not literally in text must be stripped
    expect(terms).not.toContain('completely invented phrase');
  });
});
