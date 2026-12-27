import { normalizeApostrophes, normalizeWhitespace } from '../utils/normalize';

export interface DictionaryDefinitionItem {
  definition: string;
  example?: string;
}

export interface DictionaryMeaningGroup {
  partOfSpeech: string;
  partOfSpeechEs: string;
  definitions: DictionaryDefinitionItem[];
}

export interface DictionaryLookupResult {
  queriedWord: string;
  resolvedWord: string;
  translationEs?: string;
  ipa?: string;
  meanings: DictionaryMeaningGroup[];
  examples: string[];
  sourceLabel: string;
}

const FREE_DICTIONARY_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const MYMEMORY_BASE = 'https://api.mymemory.translated.net/get';

const PART_OF_SPEECH_ES: Record<string, string> = {
  noun: 'Sustantivo',
  verb: 'Verbo',
  adjective: 'Adjetivo',
  adverb: 'Adverbio',
  pronoun: 'Pronombre',
  preposition: 'Preposición',
  conjunction: 'Conjunción',
  interjection: 'Interjección',
  determiner: 'Determinante',
  exclamation: 'Exclamación',
};

interface RawFreeDictEntry {
  word?: string;
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings?: {
    partOfSpeech?: string;
    definitions?: {
      definition?: string;
      example?: string;
    }[];
  }[];
}

interface RawMyMemoryResponse {
  responseStatus?: number;
  responseData?: {
    translatedText?: string;
  };
}

const sessionCache = new Map<string, DictionaryLookupResult | null>();

export function clearDictionaryCacheForTests(): void {
  sessionCache.clear();
}

export function translatePartOfSpeech(pos: string): string {
  const key = pos.toLowerCase().trim();
  return PART_OF_SPEECH_ES[key] ?? pos;
}

/**
 * Generates ordered base-form lookup candidates for inflected English words
 * (e.g., "slates" -> ["slates", "slate"], "enforcing" -> ["enforcing", "enforc", "enforce"]).
 */
export function buildWordLookupCandidates(rawWord: string): string[] {
  const clean = normalizeWhitespace(normalizeApostrophes(rawWord))
    .toLowerCase()
    .replace(/^[^a-z]+|[^a-z']+$/g, '')
    .replace(/'s$/, '');

  if (!clean) return [];

  const candidates: string[] = [clean];
  const pushUnique = (value: string) => {
    if (value.length >= 2 && !candidates.includes(value)) {
      candidates.push(value);
    }
  };

  if (clean.endsWith('ies') && clean.length > 4) {
    pushUnique(`${clean.slice(0, -3)}y`);
  }
  if (clean.endsWith('es') && clean.length > 3) {
    pushUnique(clean.slice(0, -1)); // slates -> slate
    pushUnique(clean.slice(0, -2)); // boxes -> box
  }
  if (
    clean.endsWith('s') &&
    !clean.endsWith('ss') &&
    !clean.endsWith('us') &&
    !clean.endsWith('is') &&
    clean.length > 3
  ) {
    pushUnique(clean.slice(0, -1));
  }
  if (clean.endsWith('ied') && clean.length > 4) {
    pushUnique(`${clean.slice(0, -3)}y`);
  }
  if (clean.endsWith('ed') && clean.length > 4) {
    pushUnique(clean.slice(0, -1)); // enforced -> enforce
    pushUnique(clean.slice(0, -2)); // learned -> learn
  }
  if (clean.endsWith('ing') && clean.length > 5) {
    const stem = clean.slice(0, -3);
    pushUnique(`${stem}e`); // enforcing -> enforce
    pushUnique(stem); // learning -> learn
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      pushUnique(stem.slice(0, -1)); // running -> run
    }
  }

  return candidates;
}

function extractFreeDictData(entries: RawFreeDictEntry[]): {
  word: string;
  ipa?: string;
  meanings: DictionaryMeaningGroup[];
  examples: string[];
} | null {
  if (!Array.isArray(entries) || entries.length === 0) return null;

  let ipa: string | undefined;
  const meaningsMap = new Map<string, DictionaryMeaningGroup>();
  const examples: string[] = [];
  const seenExamples = new Set<string>();
  const resolvedWord = entries[0]?.word ? normalizeWhitespace(entries[0].word) : '';

  for (const entry of entries) {
    if (!ipa) {
      const direct = entry.phonetic ? normalizeWhitespace(entry.phonetic) : '';
      const nested = entry.phonetics?.find((p) => typeof p.text === 'string' && p.text.trim())?.text;
      const candidate = direct || (nested ? normalizeWhitespace(nested) : '');
      if (candidate) ipa = candidate;
    }

    if (!Array.isArray(entry.meanings)) continue;
    for (const m of entry.meanings) {
      if (!m.partOfSpeech || !Array.isArray(m.definitions)) continue;
      const posKey = m.partOfSpeech.toLowerCase().trim();
      let group = meaningsMap.get(posKey);
      if (!group) {
        if (meaningsMap.size >= 3) continue;
        group = {
          partOfSpeech: posKey,
          partOfSpeechEs: translatePartOfSpeech(posKey),
          definitions: [],
        };
        meaningsMap.set(posKey, group);
      }

      for (const def of m.definitions) {
        const cleanDef = typeof def.definition === 'string' ? normalizeWhitespace(def.definition) : '';
        const cleanEx = typeof def.example === 'string' ? normalizeWhitespace(def.example) : '';

        if (cleanEx && examples.length < 4 && !seenExamples.has(cleanEx.toLowerCase())) {
          seenExamples.add(cleanEx.toLowerCase());
          examples.push(cleanEx);
        }

        if (cleanDef && group.definitions.length < 2) {
          const duplicateDef = group.definitions.some(
            (d) => d.definition.toLowerCase() === cleanDef.toLowerCase()
          );
          if (!duplicateDef) {
            const item: DictionaryDefinitionItem = { definition: cleanDef };
            if (cleanEx) item.example = cleanEx;
            group.definitions.push(item);
          }
        }
      }
    }
  }

  const meanings = Array.from(meaningsMap.values()).filter((g) => g.definitions.length > 0);
  if (meanings.length === 0 && !ipa) return null;

  return {
    word: resolvedWord,
    ipa,
    meanings,
    examples,
  };
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function fetchFreeDictionary(
  word: string,
  signal?: AbortSignal
): Promise<ReturnType<typeof extractFreeDictData>> {
  try {
    const res = await fetchWithTimeout(
      `${FREE_DICTIONARY_BASE}/${encodeURIComponent(word)}`,
      6500,
      signal
    );
    if (!res.ok) return null;
    const json = (await res.json()) as RawFreeDictEntry[];
    return extractFreeDictData(json);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return null;
  }
}

function sanitizeSpanishTranslation(raw: string, sourceWord: string): string | undefined {
  const clean = normalizeWhitespace(raw);
  if (!clean) return undefined;
  if (/MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID/i.test(clean)) return undefined;
  if (clean.toLowerCase() === sourceWord.toLowerCase()) return undefined;
  // Normalize shouting ALL-CAPS single translations returned occasionally by MT
  if (clean.length > 2 && clean === clean.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(clean)) {
    return clean.charAt(0) + clean.slice(1).toLowerCase();
  }
  return clean;
}

async function fetchSpanishReferenceTranslation(
  word: string,
  signal?: AbortSignal
): Promise<string | undefined> {
  try {
    const res = await fetchWithTimeout(
      `${MYMEMORY_BASE}?q=${encodeURIComponent(word)}&langpair=en|es`,
      6500,
      signal
    );
    if (!res.ok) return undefined;
    const json = (await res.json()) as RawMyMemoryResponse;
    if (json.responseStatus && json.responseStatus !== 200) return undefined;
    const text = json.responseData?.translatedText;
    return typeof text === 'string' ? sanitizeSpanishTranslation(text, word) : undefined;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted) {
      throw err;
    }
    return undefined;
  }
}

/**
 * Looks up an English word online using Free Dictionary API + MyMemory reference translation.
 * Uses lemma fallback when inflected forms miss IPA/meanings, caches per session in memory,
 * and never invents definitions, examples, or IPA.
 */
export async function lookupOnlineDictionary(
  rawWord: string,
  signal?: AbortSignal
): Promise<DictionaryLookupResult | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return null;
  }

  const candidates = buildWordLookupCandidates(rawWord);
  if (candidates.length === 0) return null;

  const primaryKey = candidates[0]!;
  if (sessionCache.has(primaryKey)) {
    return sessionCache.get(primaryKey) ?? null;
  }

  let dictData: ReturnType<typeof extractFreeDictData> = null;
  let resolvedCandidate = primaryKey;

  for (let i = 0; i < candidates.length && i < 3; i++) {
    const candidate = candidates[i]!;
    const result = await fetchFreeDictionary(candidate, signal);
    if (signal?.aborted) return null;

    if (result) {
      if (!dictData) {
        dictData = result;
        resolvedCandidate = result.word || candidate;
      } else {
        // Enrich missing IPA or examples from base lemma (e.g., "slates" -> "slate" adds /sleɪt/)
        if (!dictData.ipa && result.ipa) {
          dictData.ipa = result.ipa;
          resolvedCandidate = result.word || candidate;
        }
        if (dictData.examples.length === 0 && result.examples.length > 0) {
          dictData.examples = result.examples;
        }
      }

      if (dictData.ipa && dictData.meanings.length > 0) {
        break;
      }
    }
  }

  // Prefer translating the resolved base lemma (e.g. "slate" -> "pizarra") for cleaner Spanish meaning
  const translationTarget = resolvedCandidate || primaryKey;
  let translationEs = await fetchSpanishReferenceTranslation(translationTarget, signal);
  if (signal?.aborted) return null;

  if (!translationEs && translationTarget !== primaryKey) {
    translationEs = await fetchSpanishReferenceTranslation(primaryKey, signal);
    if (signal?.aborted) return null;
  }

  if (!dictData && !translationEs) {
    sessionCache.set(primaryKey, null);
    return null;
  }

  const sources: string[] = [];
  if (dictData) sources.push('Free Dictionary');
  if (translationEs) sources.push('MyMemory');

  const finalResult: DictionaryLookupResult = {
    queriedWord: normalizeWhitespace(rawWord),
    resolvedWord: dictData?.word || resolvedCandidate,
    translationEs,
    ipa: dictData?.ipa,
    meanings: dictData?.meanings ?? [],
    examples: dictData?.examples ?? [],
    sourceLabel: sources.join(' · '),
  };

  sessionCache.set(primaryKey, finalResult);
  return finalResult;
}
