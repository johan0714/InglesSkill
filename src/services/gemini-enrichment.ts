import {
  CEFR_LEVELS,
  VOCAB_TYPES,
  type CEFRLevel,
  type VocabType,
} from '../types/domain';
import type { ImportedVerbInput } from '../types/import';
import { sentenceContainsVerb } from '../utils/expression-matcher';
import { normalizeTextKey, normalizeWhitespace } from '../utils/normalize';
import { extractCuratedVocabularyFromSentences } from './curated-cefr-lexicon';
import type { GroupedSubtitleSentence } from './subtitle-importer';

const GEMINI_KEY_STORAGE = 'ingles_gemini_api_key';
const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const CEFR_ORDER: Record<CEFRLevel, number> = {
  A1: 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  C2: 5,
};

export function getStoredGeminiApiKey(): string {
  try {
    return window.localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveStoredGeminiApiKey(key: string): void {
  const clean = key.trim();
  try {
    if (clean) {
      window.localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    } else {
      window.localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // ignore storage restriction
  }
}

export function hasStoredGeminiApiKey(): boolean {
  return getStoredGeminiApiKey().length > 0;
}

interface GeminiChunkResponse {
  translations?: unknown;
  verbs?: unknown;
}

function isCEFRLevel(value: unknown): value is CEFRLevel {
  return typeof value === 'string' && (CEFR_LEVELS as readonly string[]).includes(value);
}

function isVocabType(value: unknown): value is VocabType {
  return typeof value === 'string' && (VOCAB_TYPES as readonly string[]).includes(value);
}

function parseJsonFromGeminiText(raw: string): GeminiChunkResponse | null {
  const clean = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(clean) as GeminiChunkResponse;
  } catch {
    return null;
  }
}

/**
 * Optionally enriches grouped SRT sentences using the user's personal Gemini API key
 * (stored strictly locally in localStorage, never included in backup exports).
 * Translates sentences naturally into Spanish and curates CEFR-leveled vocabulary,
 * keeping ONLY vocabulary entries that literally appear in the text.
 */
export async function enrichSubtitlesWithGemini(
  sentences: GroupedSubtitleSentence[],
  apiKey: string,
  options?: {
    translate: boolean;
    onProgress?: (label: string, completed: number, total: number) => void;
    signal?: AbortSignal;
  }
): Promise<{
  translations: string[];
  verbs: ImportedVerbInput[];
}> {
  const CHUNK_SIZE = 32;
  const totalChunks = Math.max(1, Math.ceil(sentences.length / CHUNK_SIZE));
  const translations = new Array<string>(sentences.length).fill('');
  const rawCandidateVerbs: ImportedVerbInput[] = [];

  for (let c = 0; c < totalChunks; c += 1) {
    if (options?.signal?.aborted) {
      throw new Error('Operación cancelada.');
    }

    const startIdx = c * CHUNK_SIZE;
    const chunk = sentences.slice(startIdx, startIdx + CHUNK_SIZE);
    options?.onProgress?.(
      `Analizando bloque ${c + 1} de ${totalChunks} con Gemini...`,
      c,
      totalChunks
    );

    const promptLines = [
      'Eres un profesor experto de inglés para hispanohablantes (nivel A2–B1 avanzando a B2).',
      'Analiza estas oraciones numeradas de un video en inglés y responde EXCLUSIVAMENTE con un objeto JSON válido con esta forma:',
      options?.translate
        ? '{ "translations": ["traducción 0", "traducción 1", ...], "verbs": [{ "verbo": "...", "es": "...", "nivel": "A2|B1|B2|C1", "tipo": "verb|phrasal|expresion", "explicacion": "...", "ejemplos": ["..."] }] }'
        : '{ "verbs": [{ "verbo": "...", "es": "...", "nivel": "A2|B1|B2|C1", "tipo": "verb|phrasal|expresion", "explicacion": "...", "ejemplos": ["..."] }] }',
      'Reglas estrictas:',
      options?.translate
        ? `- "translations" debe tener EXACTAMENTE ${chunk.length} cadenas en español natural en el mismo orden.`
        : '- Omite "translations".',
      '- "verbs": extrae entre 6 y 14 verbos, phrasal verbs y expresiones útiles que aparezcan LITERALMENTE en estas oraciones (usa la forma exacta que aparece en la oración, ej. "kicked me off" o "cracking up").',
      '- Traducción "es" contextual (nunca literal).',
      '- Nivel CEFR riguroso: A1, A2, B1, B2, C1 o C2. Tipo exacto: verb, phrasal o expresion.',
      '- NO incluyas el campo "ipa".',
      '',
      'Oraciones:',
      ...chunk.map((s, idx) => `${idx}: ${s.en}`),
    ];

    const res = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options?.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptLines.join('\n') }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini respondió con estado HTTP ${res.status}.`);
    }

    const body = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = body.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = parseJsonFromGeminiText(rawText);
    if (!parsed) {
      throw new Error('La respuesta de Gemini no devolvió un JSON legible.');
    }

    if (options?.translate) {
      if (!Array.isArray(parsed.translations) || parsed.translations.length !== chunk.length) {
        throw new Error('Gemini no devolvió el número exacto de traducciones.');
      }
      for (let i = 0; i < chunk.length; i += 1) {
        const t = parsed.translations[i];
        translations[startIdx + i] =
          typeof t === 'string' && t.trim().length > 0 ? normalizeWhitespace(t) : 'Sin traducción';
      }
    }

    if (Array.isArray(parsed.verbs)) {
      for (const item of parsed.verbs) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (
          typeof rec.verbo !== 'string' ||
          !normalizeWhitespace(rec.verbo) ||
          typeof rec.es !== 'string' ||
          !normalizeWhitespace(rec.es) ||
          !isCEFRLevel(rec.nivel) ||
          !isVocabType(rec.tipo)
        ) {
          continue;
        }
        const entry: ImportedVerbInput = {
          verbo: normalizeWhitespace(rec.verbo),
          es: normalizeWhitespace(rec.es),
          nivel: rec.nivel,
          tipo: rec.tipo,
        };
        if (typeof rec.explicacion === 'string' && normalizeWhitespace(rec.explicacion)) {
          entry.explicacion = normalizeWhitespace(rec.explicacion);
        }
        if (Array.isArray(rec.ejemplos)) {
          const cleanEx = rec.ejemplos
            .filter((e): e is string => typeof e === 'string' && normalizeWhitespace(e).length > 0)
            .map((e) => normalizeWhitespace(e))
            .slice(0, 2);
          if (cleanEx.length > 0) entry.ejemplos = cleanEx;
        }
        rawCandidateVerbs.push(entry);
      }
    }

    options?.onProgress?.(
      `Bloque ${c + 1} de ${totalChunks} completado`,
      c + 1,
      totalChunks
    );
  }

  // Strictly verify every AI verb literally matches at least one sentence, then merge with curated lexicon
  const verified: ImportedVerbInput[] = [];
  const seenKeys = new Set<string>();
  const curatedFallback = extractCuratedVocabularyFromSentences(sentences);

  for (const candidate of [...rawCandidateVerbs, ...curatedFallback]) {
    const key = normalizeTextKey(candidate.verbo);
    if (!key || seenKeys.has(key)) continue;

    const appearsInText = sentences.some((s) =>
      sentenceContainsVerb(s.en, {
        id: `gem-${key}`,
        textoId: 'gem',
        verbo: candidate.verbo,
        verboNormalizado: key,
        es: candidate.es,
        nivel: candidate.nivel,
        tipo: candidate.tipo,
      })
    );
    if (!appearsInText) continue;

    seenKeys.add(key);
    verified.push(candidate);
  }

  verified.sort((a, b) => {
    const lvl = CEFR_ORDER[a.nivel] - CEFR_ORDER[b.nivel];
    if (lvl !== 0) return lvl;
    return a.verbo.localeCompare(b.verbo, 'en', { sensitivity: 'base' });
  });

  return { translations, verbs: verified };
}
