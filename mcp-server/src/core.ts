import fs from 'node:fs';
import path from 'node:path';
import {
  CEFR_LEVELS,
  VOCAB_TYPES,
  type CEFRLevel,
  type VerbRecord,
  type VocabType,
} from '../../src/types/domain';
import type {
  ImportedContentPayload,
  ImportedSentenceInput,
  ImportedVerbInput,
  ValidationErrorItem,
} from '../../src/types/import';
import {
  alignTranscriptToSentences,
} from '../../src/services/transcript-aligner';
import {
  deriveCleanTitleFromFilename,
  groupSubtitleCuesIntoSentences as groupSubtitleCuesShared,
  type DetectedPauseGap,
  type GroupedSubtitleSentence,
  type ParsedSubtitleResult,
} from '../../src/services/subtitle-importer';
import { normalizeYouTubeUrl } from '../../src/services/youtube';
import { sentenceContainsVerb, tokenizeWords } from '../../src/utils/expression-matcher';
import {
  parseAndValidateContentJson,
  parseAndValidateFullBackupJson,
  validateContentJson,
} from '../../src/utils/json-validator';
import { normalizeTextKey, normalizeWhitespace } from '../../src/utils/normalize';

const CEFR_ORDER: Record<CEFRLevel, number> = {
  A1: 0,
  A2: 1,
  B1: 2,
  B2: 3,
  C1: 4,
  C2: 5,
};

export { deriveCleanTitleFromFilename };
export type { DetectedPauseGap, GroupedSubtitleSentence, ParsedSubtitleResult };

export interface VocabularyAuditEntry {
  verbo: string;
  es: string;
  nivel: CEFRLevel;
  tipo: VocabType;
  matchesCount: number;
  sampleSentence?: string;
}

export interface UnmatchedVerbWarning {
  verbo: string;
  nivel: CEFRLevel;
  tipo: VocabType;
  suggestion?: string;
}

export interface OrganizedVocabularyReport {
  sortedVerbs: ImportedVerbInput[];
  countsByLevel: Record<CEFRLevel, number>;
  countsByType: Record<VocabType, number>;
  byLevel: Record<CEFRLevel, ImportedVerbInput[]>;
  matchedVerbs: VocabularyAuditEntry[];
  unmatchedVerbs: UnmatchedVerbWarning[];
}

export function groupSubtitleCuesIntoSentences(
  rawSubtitles: string,
  options?: {
    sourceFilePath?: string;
    maxWordsPerSentence?: number;
    pauseSplitSeconds?: number;
    sentencesPerParagraph?: number;
  }
): ParsedSubtitleResult {
  return groupSubtitleCuesShared(rawSubtitles, {
    sourceFileName: options?.sourceFilePath,
    maxWordsPerSentence: options?.maxWordsPerSentence,
    pauseSplitSeconds: options?.pauseSplitSeconds,
    sentencesPerParagraph: options?.sentencesPerParagraph,
  });
}

function findClosestSurfaceHint(
  sentences: Pick<ImportedSentenceInput, 'en'>[],
  verbText: string
): string | undefined {
  const verbTokens = tokenizeWords(verbText);
  if (verbTokens.length === 0) return undefined;
  const firstStem = verbTokens[0]!.norm.slice(0, Math.min(4, verbTokens[0]!.norm.length));
  if (firstStem.length < 3) return undefined;

  for (const sentence of sentences) {
    const tokens = tokenizeWords(sentence.en);
    for (let i = 0; i < tokens.length; i += 1) {
      if (!tokens[i]!.norm.startsWith(firstStem)) continue;
      if (verbTokens.length === 1) {
        return tokens[i]!.raw;
      }
      const lastTarget = verbTokens[verbTokens.length - 1]!.norm;
      const lookEnd = Math.min(tokens.length - 1, i + verbTokens.length + 2);
      for (let j = i + 1; j <= lookEnd; j += 1) {
        if (tokens[j]!.norm === lastTarget || tokens[j]!.norm.startsWith(lastTarget.slice(0, 3))) {
          return sentence.en.slice(tokens[i]!.start, tokens[j]!.end);
        }
      }
    }
  }
  return undefined;
}

/**
 * Deduplicates, sorts by CEFR level (A1 -> C2) then alphabetically, and verifies
 * every vocabulary entry against the exact multi-word expression matcher used by the PWA.
 */
export function auditAndOrganizeVocabulary(
  sentences: Pick<ImportedSentenceInput, 'en'>[],
  verbs: ImportedVerbInput[]
): OrganizedVocabularyReport {
  const seen = new Set<string>();
  const deduped: ImportedVerbInput[] = [];

  for (const item of verbs) {
    const clean = normalizeWhitespace(item.verbo);
    const key = normalizeTextKey(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const copy: ImportedVerbInput = {
      verbo: clean,
      es: normalizeWhitespace(item.es),
      nivel: item.nivel,
      tipo: item.tipo,
    };
    if (item.ipa && normalizeWhitespace(item.ipa)) copy.ipa = normalizeWhitespace(item.ipa);
    if (item.explicacion && normalizeWhitespace(item.explicacion)) {
      copy.explicacion = normalizeWhitespace(item.explicacion);
    }
    if (item.ejemplos && item.ejemplos.length > 0) {
      copy.ejemplos = item.ejemplos.map((e) => normalizeWhitespace(e)).filter(Boolean);
    }
    deduped.push(copy);
  }

  deduped.sort((a, b) => {
    const lvlDiff = CEFR_ORDER[a.nivel] - CEFR_ORDER[b.nivel];
    if (lvlDiff !== 0) return lvlDiff;
    return a.verbo.localeCompare(b.verbo, 'en', { sensitivity: 'base' });
  });

  const countsByLevel: Record<CEFRLevel, number> = {
    A1: 0,
    A2: 0,
    B1: 0,
    B2: 0,
    C1: 0,
    C2: 0,
  };
  const countsByType: Record<VocabType, number> = {
    verb: 0,
    phrasal: 0,
    expresion: 0,
  };
  const byLevel: Record<CEFRLevel, ImportedVerbInput[]> = {
    A1: [],
    A2: [],
    B1: [],
    B2: [],
    C1: [],
    C2: [],
  };

  const matchedVerbs: VocabularyAuditEntry[] = [];
  const unmatchedVerbs: UnmatchedVerbWarning[] = [];

  for (let i = 0; i < deduped.length; i += 1) {
    const v = deduped[i]!;
    countsByLevel[v.nivel] += 1;
    countsByType[v.tipo] += 1;
    byLevel[v.nivel].push(v);

    const probeRecord: VerbRecord = {
      id: `audit-${i}`,
      textoId: 'audit',
      verbo: v.verbo,
      verboNormalizado: normalizeTextKey(v.verbo),
      es: v.es,
      nivel: v.nivel,
      tipo: v.tipo,
    };

    let matchesCount = 0;
    let sampleSentence: string | undefined;
    for (const s of sentences) {
      if (sentenceContainsVerb(s.en, probeRecord)) {
        matchesCount += 1;
        if (!sampleSentence) sampleSentence = s.en;
      }
    }

    if (matchesCount > 0) {
      matchedVerbs.push({
        verbo: v.verbo,
        es: v.es,
        nivel: v.nivel,
        tipo: v.tipo,
        matchesCount,
        sampleSentence,
      });
    } else {
      unmatchedVerbs.push({
        verbo: v.verbo,
        nivel: v.nivel,
        tipo: v.tipo,
        suggestion: findClosestSurfaceHint(sentences, v.verbo),
      });
    }
  }

  return {
    sortedVerbs: deduped,
    countsByLevel,
    countsByType,
    byLevel,
    matchedVerbs,
    unmatchedVerbs,
  };
}

export interface InspectStudyJsonReport {
  ok: boolean;
  kind: 'content' | 'full-backup' | 'invalid';
  filePath: string;
  titulo?: string;
  youtubeUrl?: string;
  sentencesCount?: number;
  timedSentencesCount?: number;
  verbsCount?: number;
  countsByLevel?: Record<CEFRLevel, number>;
  countsByType?: Record<VocabType, number>;
  unmatchedVerbs?: UnmatchedVerbWarning[];
  backupSummary?: {
    textsCount: number;
    sentencesCount: number;
    verbsCount: number;
    difficultWordsCount: number;
  };
  errors: ValidationErrorItem[];
  warnings: string[];
}

export function inspectStudyJsonFile(filePath: string): InspectStudyJsonReport {
  const resolved = path.resolve(filePath);
  const raw = fs.readFileSync(resolved, 'utf8');

  const contentResult = parseAndValidateContentJson(raw);
  if (contentResult.ok && contentResult.data) {
    const data = contentResult.data;
    const timedSentencesCount = data.oraciones.filter((s) => typeof s.inicio === 'number').length;
    const audit = auditAndOrganizeVocabulary(data.oraciones, data.verbos);
    return {
      ok: true,
      kind: 'content',
      filePath: resolved,
      titulo: data.titulo,
      youtubeUrl: data.youtubeUrl,
      sentencesCount: data.oraciones.length,
      timedSentencesCount,
      verbsCount: audit.sortedVerbs.length,
      countsByLevel: audit.countsByLevel,
      countsByType: audit.countsByType,
      unmatchedVerbs: audit.unmatchedVerbs,
      errors: [],
      warnings: contentResult.warnings,
    };
  }

  const backupResult = parseAndValidateFullBackupJson(raw);
  if (backupResult.ok && backupResult.data) {
    const { payload, summary } = backupResult.data;
    const countsByLevel: Record<CEFRLevel, number> = {
      A1: 0,
      A2: 0,
      B1: 0,
      B2: 0,
      C1: 0,
      C2: 0,
    };
    const countsByType: Record<VocabType, number> = {
      verb: 0,
      phrasal: 0,
      expresion: 0,
    };
    for (const v of payload.verbs) {
      if ((CEFR_LEVELS as readonly string[]).includes(v.nivel)) countsByLevel[v.nivel] += 1;
      if ((VOCAB_TYPES as readonly string[]).includes(v.tipo)) countsByType[v.tipo] += 1;
    }
    return {
      ok: true,
      kind: 'full-backup',
      filePath: resolved,
      backupSummary: {
        textsCount: summary.textsCount,
        sentencesCount: summary.sentencesCount,
        verbsCount: summary.verbsCount,
        difficultWordsCount: summary.difficultWordsCount,
      },
      countsByLevel,
      countsByType,
      errors: [],
      warnings: backupResult.warnings,
    };
  }

  return {
    ok: false,
    kind: 'invalid',
    filePath: resolved,
    errors: contentResult.errors,
    warnings: contentResult.warnings,
  };
}

export function saveValidatedStudyJson(
  payload: ImportedContentPayload,
  outputPath: string
): {
  ok: true;
  outputPath: string;
  titulo: string;
  sentencesCount: number;
  timedSentencesCount: number;
  audit: OrganizedVocabularyReport;
  warnings: string[];
} | {
  ok: false;
  errors: ValidationErrorItem[];
  warnings: string[];
} {
  const validation = validateContentJson(payload);
  if (!validation.ok || !validation.data) {
    return {
      ok: false,
      errors: validation.errors,
      warnings: validation.warnings,
    };
  }

  const audit = auditAndOrganizeVocabulary(validation.data.oraciones, validation.data.verbos);
  const finalPayload: ImportedContentPayload = {
    titulo: validation.data.titulo,
    ...(validation.data.youtubeUrl ? { youtubeUrl: validation.data.youtubeUrl } : {}),
    oraciones: validation.data.oraciones,
    verbos: audit.sortedVerbs,
  };

  const resolved = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, JSON.stringify(finalPayload, null, 2) + '\n', 'utf8');

  return {
    ok: true,
    outputPath: resolved,
    titulo: finalPayload.titulo,
    sentencesCount: finalPayload.oraciones.length,
    timedSentencesCount: finalPayload.oraciones.filter((s) => typeof s.inicio === 'number').length,
    audit,
    warnings: validation.warnings,
  };
}

export function alignStudyJsonWithSubtitles(params: {
  jsonPath: string;
  subtitlePath?: string;
  subtitleText?: string;
  youtubeUrl?: string;
  outputPath?: string;
}): {
  ok: true;
  outputPath?: string;
  titulo: string;
  cueCount: number;
  matchedCount: number;
  totalSentences: number;
  youtubeUrl?: string;
} | {
  ok: false;
  error: string;
  errors?: ValidationErrorItem[];
} {
  const resolvedJson = path.resolve(params.jsonPath);
  const rawJson = fs.readFileSync(resolvedJson, 'utf8');
  const parsed = parseAndValidateContentJson(rawJson);
  if (!parsed.ok || !parsed.data) {
    return {
      ok: false,
      error: 'El archivo JSON de entrada contiene errores de validación.',
      errors: parsed.errors,
    };
  }

  const rawSubs = params.subtitlePath
    ? fs.readFileSync(path.resolve(params.subtitlePath), 'utf8')
    : (params.subtitleText ?? '');
  if (!rawSubs.trim()) {
    return { ok: false, error: 'Proporciona subtitlePath o subtitleText con marcas de tiempo.' };
  }

  let normalizedYt = parsed.data.youtubeUrl;
  if (params.youtubeUrl) {
    const cleanYt = normalizeYouTubeUrl(params.youtubeUrl);
    if (!cleanYt) {
      return { ok: false, error: 'La URL de YouTube proporcionada no es válida.' };
    }
    normalizedYt = cleanYt;
  }

  const probeSentences = parsed.data.oraciones.map((s, idx) => ({ id: String(idx), en: s.en }));
  const aligned = alignTranscriptToSentences(probeSentences, rawSubs);
  if (aligned.cueCount === 0) {
    return { ok: false, error: 'No se detectaron marcas de tiempo válidas en los subtítulos.' };
  }
  if (aligned.matchedCount === 0) {
    return {
      ok: false,
      error: `Se detectaron ${aligned.cueCount} marcas de tiempo, pero ninguna coincidió con «${parsed.data.titulo}».`,
    };
  }

  const byIndex = new Map(aligned.updates.map((u) => [Number(u.sentenceId), u]));
  const updatedSentences: ImportedSentenceInput[] = parsed.data.oraciones.map((s, idx) => {
    const match = byIndex.get(idx);
    if (!match) return { ...s };
    const next: ImportedSentenceInput = {
      en: s.en,
      es: s.es,
      parrafo: s.parrafo,
      inicio: match.inicio,
    };
    if (match.fin !== undefined) {
      next.fin = match.fin;
    }
    return next;
  });

  const updatedPayload: ImportedContentPayload = {
    titulo: parsed.data.titulo,
    ...(normalizedYt ? { youtubeUrl: normalizedYt } : {}),
    oraciones: updatedSentences,
    verbos: parsed.data.verbos,
  };

  let savedPath: string | undefined;
  if (params.outputPath) {
    const saved = saveValidatedStudyJson(updatedPayload, params.outputPath);
    if (!saved.ok) {
      return {
        ok: false,
        error: 'Error al validar el JSON sincronizado.',
        errors: saved.errors,
      };
    }
    savedPath = saved.outputPath;
  }

  return {
    ok: true,
    outputPath: savedPath,
    titulo: updatedPayload.titulo,
    cueCount: aligned.cueCount,
    matchedCount: aligned.matchedCount,
    totalSentences: aligned.totalSentences,
    youtubeUrl: normalizedYt,
  };
}
