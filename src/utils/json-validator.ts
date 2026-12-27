import {
  CEFR_LEVELS,
  DEFAULT_SETTINGS,
  SPEECH_SPEEDS,
  VOCAB_TYPES,
  YOUGLISH_ACCENTS,
  type CEFRLevel,
  type DifficultWordRecord,
  type SentenceRecord,
  type SettingsRecord,
  type SpeechSpeed,
  type TextRecord,
  type VerbRecord,
  type VocabType,
  type YouGlishAccent,
} from '../types/domain';
import type {
  FullBackupPayload,
  FullBackupSummary,
  ImportedContentPayload,
  ImportedSentenceInput,
  ImportedVerbInput,
  ValidationErrorItem,
  ValidationResult,
} from '../types/import';
import {
  normalizeYouTubeUrl,
  parseTimestampToSeconds,
} from '../services/youtube';
import {
  buildDifficultDedupeKey,
  createId,
  normalizeTextKey,
  normalizeWhitespace,
} from './normalize';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCEFRLevel(value: unknown): value is CEFRLevel {
  return typeof value === 'string' && (CEFR_LEVELS as readonly string[]).includes(value);
}

function isVocabType(value: unknown): value is VocabType {
  return typeof value === 'string' && (VOCAB_TYPES as readonly string[]).includes(value);
}

function isSpeechSpeed(value: unknown): value is SpeechSpeed {
  return typeof value === 'number' && (SPEECH_SPEEDS as readonly number[]).includes(value);
}

function isYouGlishAccent(value: unknown): value is YouGlishAccent {
  return typeof value === 'string' && (YOUGLISH_ACCENTS as readonly string[]).includes(value);
}

function parseJsonString(rawText: string): { ok: true; value: unknown } | { ok: false; error: ValidationErrorItem } {
  if (!rawText || rawText.trim().length === 0) {
    return {
      ok: false,
      error: {
        campo: 'archivo',
        motivo: 'El archivo está vacío. Selecciona un archivo JSON con contenido.',
      },
    };
  }

  try {
    return { ok: true, value: JSON.parse(rawText) };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Sintaxis inválida';
    return {
      ok: false,
      error: {
        campo: 'json',
        motivo: `El archivo no contiene un JSON válido (${detail}).`,
      },
    };
  }
}

export function validateContentJson(raw: unknown): ValidationResult<ImportedContentPayload> {
  const errors: ValidationErrorItem[] = [];
  const warnings: string[] = [];

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      errors: [
        {
          campo: 'raíz',
          motivo: 'El JSON debe ser un objeto con las propiedades "titulo", "oraciones" y "verbos".',
        },
      ],
      warnings,
    };
  }

  // titulo
  let titulo = '';
  if (typeof raw.titulo !== 'string' || normalizeWhitespace(raw.titulo).length === 0) {
    errors.push({
      campo: 'titulo',
      motivo: 'Es obligatorio y debe ser un texto no vacío.',
    });
  } else {
    titulo = normalizeWhitespace(raw.titulo);
  }

  // youtubeUrl (opcional)
  let youtubeUrl: string | undefined;
  if (raw.youtubeUrl !== undefined && raw.youtubeUrl !== null) {
    if (typeof raw.youtubeUrl !== 'string') {
      errors.push({
        campo: 'youtubeUrl',
        motivo: 'Si se incluye, debe ser una URL válida de YouTube en formato texto.',
      });
    } else if (raw.youtubeUrl.trim().length > 0) {
      const normalizedYt = normalizeYouTubeUrl(raw.youtubeUrl);
      if (!normalizedYt) {
        errors.push({
          campo: 'youtubeUrl',
          motivo:
            'No es un enlace válido de YouTube (acepta youtube.com/watch?v=... o youtu.be/...).',
        });
      } else {
        youtubeUrl = normalizedYt;
      }
    }
  }

  // oraciones
  const oraciones: ImportedSentenceInput[] = [];
  if (!Array.isArray(raw.oraciones)) {
    errors.push({
      campo: 'oraciones',
      motivo: 'Es obligatorio y debe ser una lista de oraciones.',
    });
  } else if (raw.oraciones.length === 0) {
    errors.push({
      campo: 'oraciones',
      motivo: 'Debe contener al menos una oración.',
    });
  } else {
    raw.oraciones.forEach((item, index) => {
      const prefix = `oraciones[${index}]`;
      if (!isPlainObject(item)) {
        errors.push({
          campo: prefix,
          motivo: 'Cada oración debe ser un objeto con los campos "en", "es" y "parrafo".',
        });
        return;
      }

      const enValid = typeof item.en === 'string' && normalizeWhitespace(item.en).length > 0;
      const esValid = typeof item.es === 'string' && normalizeWhitespace(item.es).length > 0;
      const parrafoValid =
        typeof item.parrafo === 'number' && Number.isInteger(item.parrafo) && item.parrafo >= 1;

      if (!enValid) {
        errors.push({
          campo: `${prefix}.en`,
          motivo: 'Es obligatorio y debe ser un texto en inglés no vacío.',
        });
      }
      if (!esValid) {
        errors.push({
          campo: `${prefix}.es`,
          motivo: 'Es obligatorio y debe ser una traducción al español no vacía.',
        });
      }
      if (!parrafoValid) {
        errors.push({
          campo: `${prefix}.parrafo`,
          motivo: 'Es obligatorio y debe ser un número entero mayor o igual a 1.',
        });
      }

      let inicio: number | undefined;
      if (item.inicio !== undefined && item.inicio !== null && item.inicio !== '') {
        const parsedTime = parseTimestampToSeconds(item.inicio);
        if (parsedTime === null) {
          errors.push({
            campo: `${prefix}.inicio`,
            motivo:
              'Si se incluye, debe ser un número de segundos mayor o igual a 0 o un tiempo "MM:SS".',
          });
        } else {
          inicio = parsedTime;
        }
      }

      let fin: number | undefined;
      if (item.fin !== undefined && item.fin !== null && item.fin !== '') {
        const parsedEnd = parseTimestampToSeconds(item.fin);
        if (parsedEnd === null) {
          errors.push({
            campo: `${prefix}.fin`,
            motivo:
              'Si se incluye, debe ser un número de segundos mayor o igual a 0 o un tiempo "MM:SS".',
          });
        } else {
          fin = parsedEnd;
        }
      }

      if (enValid && esValid && parrafoValid) {
        const sentenceInput: ImportedSentenceInput = {
          en: normalizeWhitespace(item.en as string),
          es: normalizeWhitespace(item.es as string),
          parrafo: item.parrafo as number,
        };
        if (inicio !== undefined) {
          sentenceInput.inicio = inicio;
        }
        if (fin !== undefined && (inicio === undefined || fin > inicio)) {
          sentenceInput.fin = fin;
        }
        oraciones.push(sentenceInput);
      }
    });
  }

  // verbos
  const verbos: ImportedVerbInput[] = [];
  if (!Array.isArray(raw.verbos)) {
    errors.push({
      campo: 'verbos',
      motivo: 'Es obligatorio y debe ser una lista de vocabulario (puede estar vacía).',
    });
  } else {
    const seenKeys = new Set<string>();
    let duplicateCount = 0;

    raw.verbos.forEach((item, index) => {
      const prefix = `verbos[${index}]`;
      if (!isPlainObject(item)) {
        errors.push({
          campo: prefix,
          motivo: 'Cada elemento de vocabulario debe ser un objeto válido.',
        });
        return;
      }

      const verboValid = typeof item.verbo === 'string' && normalizeWhitespace(item.verbo).length > 0;
      const esValid = typeof item.es === 'string' && normalizeWhitespace(item.es).length > 0;
      const nivelValid = isCEFRLevel(item.nivel);
      const tipoValid = isVocabType(item.tipo);

      if (!verboValid) {
        errors.push({
          campo: `${prefix}.verbo`,
          motivo: 'Es obligatorio y debe ser una palabra o expresión no vacía.',
        });
      }
      if (!esValid) {
        errors.push({
          campo: `${prefix}.es`,
          motivo: 'Es obligatorio y debe ser una traducción al español no vacía.',
        });
      }
      if (!nivelValid) {
        errors.push({
          campo: `${prefix}.nivel`,
          motivo: `Valor no válido. Debe ser uno de: ${CEFR_LEVELS.join(', ')}.`,
        });
      }
      if (!tipoValid) {
        errors.push({
          campo: `${prefix}.tipo`,
          motivo: `Valor no válido. Debe ser uno de: ${VOCAB_TYPES.join(', ')}.`,
        });
      }

      // Optional enrichment fields: never invent values; reject wrong types.
      let ipa: string | undefined;
      if (item.ipa !== undefined && item.ipa !== null) {
        if (typeof item.ipa !== 'string') {
          errors.push({
            campo: `${prefix}.ipa`,
            motivo: 'Si se incluye, debe ser una cadena de texto con la transcripción IPA.',
          });
        } else {
          const cleanIpa = normalizeWhitespace(item.ipa);
          if (cleanIpa.length > 0) {
            ipa = cleanIpa;
          }
        }
      }

      let explicacion: string | undefined;
      if (item.explicacion !== undefined && item.explicacion !== null) {
        if (typeof item.explicacion !== 'string') {
          errors.push({
            campo: `${prefix}.explicacion`,
            motivo: 'Si se incluye, debe ser una cadena de texto.',
          });
        } else {
          const cleanExp = normalizeWhitespace(item.explicacion);
          if (cleanExp.length > 0) {
            explicacion = cleanExp;
          }
        }
      }

      let ejemplos: string[] | undefined;
      if (item.ejemplos !== undefined && item.ejemplos !== null) {
        if (!Array.isArray(item.ejemplos)) {
          errors.push({
            campo: `${prefix}.ejemplos`,
            motivo: 'Si se incluye, debe ser una lista de oraciones de ejemplo.',
          });
        } else {
          const validExamples: string[] = [];
          item.ejemplos.forEach((ex, exIdx) => {
            if (typeof ex !== 'string' || normalizeWhitespace(ex).length === 0) {
              errors.push({
                campo: `${prefix}.ejemplos[${exIdx}]`,
                motivo: 'Cada ejemplo debe ser un texto no vacío.',
              });
            } else {
              validExamples.push(normalizeWhitespace(ex));
            }
          });
          if (validExamples.length > 0) {
            ejemplos = validExamples;
          }
        }
      }

      if (verboValid && esValid && nivelValid && tipoValid) {
        const verboClean = normalizeWhitespace(item.verbo as string);
        const key = normalizeTextKey(verboClean);
        if (seenKeys.has(key)) {
          duplicateCount += 1;
          return;
        }
        seenKeys.add(key);

        const entry: ImportedVerbInput = {
          verbo: verboClean,
          es: normalizeWhitespace(item.es as string),
          nivel: item.nivel as CEFRLevel,
          tipo: item.tipo as VocabType,
        };
        if (ipa) entry.ipa = ipa;
        if (explicacion) entry.explicacion = explicacion;
        if (ejemplos) entry.ejemplos = ejemplos;
        verbos.push(entry);
      }
    });

    if (duplicateCount > 0) {
      warnings.push(
        duplicateCount === 1
          ? 'Se omitió 1 entrada repetida en "verbos" para evitar duplicados.'
          : `Se omitieron ${duplicateCount} entradas repetidas en "verbos" para evitar duplicados.`
      );
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const contentData: ImportedContentPayload = { titulo, oraciones, verbos };
  if (youtubeUrl) {
    contentData.youtubeUrl = youtubeUrl;
  }

  return {
    ok: true,
    data: contentData,
    errors: [],
    warnings,
  };
}

export function parseAndValidateContentJson(rawText: string): ValidationResult<ImportedContentPayload> {
  const parsed = parseJsonString(rawText);
  if (!parsed.ok) {
    return { ok: false, errors: [parsed.error], warnings: [] };
  }
  return validateContentJson(parsed.value);
}

function validateDifficultWordItem(
  item: unknown,
  prefix: string,
  errors: ValidationErrorItem[]
): DifficultWordRecord | null {
  if (!isPlainObject(item)) {
    errors.push({ campo: prefix, motivo: 'Debe ser un objeto válido de palabra difícil.' });
    return null;
  }

  const palabraValid = typeof item.palabra === 'string' && normalizeWhitespace(item.palabra).length > 0;
  const oracionValid =
    typeof item.oracionOriginal === 'string' && normalizeWhitespace(item.oracionOriginal).length > 0;
  const traduccionValid = typeof item.traduccion === 'string';
  const tipoValid = item.tipo === null || isVocabType(item.tipo);
  const nivelValid = item.nivel === null || isCEFRLevel(item.nivel);
  const textoIdValid = item.textoId === undefined || item.textoId === null || typeof item.textoId === 'string';
  const oracionIdValid =
    item.oracionId === undefined || item.oracionId === null || typeof item.oracionId === 'string';

  if (!palabraValid) {
    errors.push({ campo: `${prefix}.palabra`, motivo: 'Es obligatorio y debe ser un texto no vacío.' });
  }
  if (!oracionValid) {
    errors.push({
      campo: `${prefix}.oracionOriginal`,
      motivo: 'Es obligatorio y debe ser un texto no vacío.',
    });
  }
  if (!traduccionValid) {
    errors.push({
      campo: `${prefix}.traduccion`,
      motivo: 'Debe ser una cadena de texto (puede estar vacía si no hubo traducción importada).',
    });
  }
  if (!tipoValid) {
    errors.push({
      campo: `${prefix}.tipo`,
      motivo: `Debe ser null o uno de: ${VOCAB_TYPES.join(', ')}.`,
    });
  }
  if (!nivelValid) {
    errors.push({
      campo: `${prefix}.nivel`,
      motivo: `Debe ser null o uno de: ${CEFR_LEVELS.join(', ')}.`,
    });
  }
  if (!textoIdValid) {
    errors.push({ campo: `${prefix}.textoId`, motivo: 'Debe ser texto o null.' });
  }
  if (!oracionIdValid) {
    errors.push({ campo: `${prefix}.oracionId`, motivo: 'Debe ser texto o null.' });
  }

  let ipa: string | undefined;
  if (item.ipa !== undefined && item.ipa !== null) {
    if (typeof item.ipa !== 'string') {
      errors.push({ campo: `${prefix}.ipa`, motivo: 'Si existe, debe ser texto.' });
    } else if (normalizeWhitespace(item.ipa).length > 0) {
      ipa = normalizeWhitespace(item.ipa);
    }
  }

  let nota: string | undefined;
  if (item.nota !== undefined && item.nota !== null) {
    if (typeof item.nota !== 'string') {
      errors.push({ campo: `${prefix}.nota`, motivo: 'Si existe, debe ser texto.' });
    } else if (item.nota.trim().length > 0) {
      nota = item.nota.trim();
    }
  }

  let guardadaEn = new Date().toISOString();
  if (item.guardadaEn !== undefined) {
    if (typeof item.guardadaEn !== 'string' || Number.isNaN(Date.parse(item.guardadaEn))) {
      errors.push({
        campo: `${prefix}.guardadaEn`,
        motivo: 'Debe ser una fecha válida en formato ISO.',
      });
    } else {
      guardadaEn = item.guardadaEn;
    }
  }

  if (!palabraValid || !oracionValid || !traduccionValid || !tipoValid || !nivelValid || !textoIdValid || !oracionIdValid) {
    return null;
  }

  const palabra = normalizeWhitespace(item.palabra as string);
  const oracionOriginal = normalizeWhitespace(item.oracionOriginal as string);
  const textoId = typeof item.textoId === 'string' && item.textoId.length > 0 ? item.textoId : null;
  const oracionId = typeof item.oracionId === 'string' && item.oracionId.length > 0 ? item.oracionId : null;

  const record: DifficultWordRecord = {
    id: typeof item.id === 'string' && item.id.trim().length > 0 ? item.id.trim() : createId('diff'),
    textoId,
    oracionId,
    palabra,
    oracionOriginal,
    traduccion: normalizeWhitespace(item.traduccion as string),
    tipo: item.tipo as VocabType | null,
    nivel: item.nivel as CEFRLevel | null,
    guardadaEn,
    origenEliminado: typeof item.origenEliminado === 'boolean' ? item.origenEliminado : textoId === null,
    dedupeKey: buildDifficultDedupeKey(palabra, oracionOriginal),
  };

  if (ipa) record.ipa = ipa;
  if (nota) record.nota = nota;
  return record;
}

export function parseAndValidateDifficultWordsJson(
  rawText: string
): ValidationResult<DifficultWordRecord[]> {
  const parsed = parseJsonString(rawText);
  if (!parsed.ok) {
    return { ok: false, errors: [parsed.error], warnings: [] };
  }

  const raw = parsed.value;
  const errors: ValidationErrorItem[] = [];
  const warnings: string[] = [];

  let list: unknown[];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (isPlainObject(raw) && raw.type === 'difficult-words' && Array.isArray(raw.difficultWords)) {
    list = raw.difficultWords;
  } else {
    return {
      ok: false,
      errors: [
        {
          campo: 'raíz',
          motivo:
            'El archivo debe ser una exportación válida de palabras difíciles ("type": "difficult-words" con lista "difficultWords") o una lista JSON de registros.',
        },
      ],
      warnings,
    };
  }

  if (list.length === 0) {
    return {
      ok: false,
      errors: [{ campo: 'difficultWords', motivo: 'La lista de palabras difíciles está vacía.' }],
      warnings,
    };
  }

  const records: DifficultWordRecord[] = [];
  const seen = new Set<string>();
  let duplicatesInFile = 0;

  list.forEach((item, index) => {
    const record = validateDifficultWordItem(item, `difficultWords[${index}]`, errors);
    if (record) {
      if (seen.has(record.dedupeKey)) {
        duplicatesInFile += 1;
        return;
      }
      seen.add(record.dedupeKey);
      records.push(record);
    }
  });

  if (duplicatesInFile > 0) {
    warnings.push(
      `Se omitieron ${duplicatesInFile} registro(s) duplicado(s) dentro del archivo importado.`
    );
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  return { ok: true, data: records, errors: [], warnings };
}

export function parseAndValidateFullBackupJson(
  rawText: string
): ValidationResult<{ payload: FullBackupPayload; summary: FullBackupSummary }> {
  const parsed = parseJsonString(rawText);
  if (!parsed.ok) {
    return { ok: false, errors: [parsed.error], warnings: [] };
  }

  const raw = parsed.value;
  const errors: ValidationErrorItem[] = [];
  const warnings: string[] = [];

  if (!isPlainObject(raw)) {
    return {
      ok: false,
      errors: [{ campo: 'raíz', motivo: 'El respaldo debe ser un objeto JSON válido.' }],
      warnings,
    };
  }

  if (raw.type !== 'full-backup') {
    errors.push({
      campo: 'type',
      motivo: 'El archivo no corresponde a un respaldo completo ("type" debe ser "full-backup").',
    });
  }

  if (raw.schemaVersion !== 1) {
    errors.push({
      campo: 'schemaVersion',
      motivo: 'Versión de esquema no compatible (se esperaba 1).',
    });
  }

  const exportedAt =
    typeof raw.exportedAt === 'string' && !Number.isNaN(Date.parse(raw.exportedAt))
      ? raw.exportedAt
      : new Date().toISOString();

  // Validate texts
  const texts: TextRecord[] = [];
  const textIds = new Set<string>();
  if (!Array.isArray(raw.texts)) {
    errors.push({ campo: 'texts', motivo: 'Debe ser una lista de textos.' });
  } else {
    raw.texts.forEach((item, idx) => {
      const p = `texts[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push({ campo: p, motivo: 'Cada texto debe ser un objeto.' });
        return;
      }
      if (typeof item.id !== 'string' || item.id.trim().length === 0) {
        errors.push({ campo: `${p}.id`, motivo: 'Es obligatorio y debe ser texto no vacío.' });
        return;
      }
      if (typeof item.titulo !== 'string' || normalizeWhitespace(item.titulo).length === 0) {
        errors.push({ campo: `${p}.titulo`, motivo: 'Es obligatorio y debe ser texto no vacío.' });
        return;
      }
      if (typeof item.importadoEn !== 'string' || Number.isNaN(Date.parse(item.importadoEn))) {
        errors.push({ campo: `${p}.importadoEn`, motivo: 'Debe ser una fecha ISO válida.' });
        return;
      }
      if (textIds.has(item.id)) {
        errors.push({ campo: `${p}.id`, motivo: `Identificador duplicado: "${item.id}".` });
        return;
      }
      textIds.add(item.id);
      const cleanTitle = normalizeWhitespace(item.titulo);
      const textEntry: TextRecord = {
        id: item.id,
        titulo: cleanTitle,
        tituloNormalizado: normalizeTextKey(cleanTitle),
        importadoEn: item.importadoEn,
      };
      if (typeof item.youtubeUrl === 'string' && item.youtubeUrl.trim().length > 0) {
        const normalizedYt = normalizeYouTubeUrl(item.youtubeUrl);
        if (!normalizedYt) {
          errors.push({
            campo: `${p}.youtubeUrl`,
            motivo: 'Contiene una URL de YouTube no válida.',
          });
          return;
        }
        textEntry.youtubeUrl = normalizedYt;
      }
      texts.push(textEntry);
    });
  }

  // Validate sentences
  const sentences: SentenceRecord[] = [];
  if (!Array.isArray(raw.sentences)) {
    errors.push({ campo: 'sentences', motivo: 'Debe ser una lista de oraciones.' });
  } else {
    raw.sentences.forEach((item, idx) => {
      const p = `sentences[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push({ campo: p, motivo: 'Cada oración debe ser un objeto.' });
        return;
      }
      if (typeof item.id !== 'string' || item.id.trim().length === 0) {
        errors.push({ campo: `${p}.id`, motivo: 'Es obligatorio.' });
        return;
      }
      if (typeof item.textoId !== 'string' || !textIds.has(item.textoId)) {
        errors.push({
          campo: `${p}.textoId`,
          motivo: 'Debe corresponder a un texto existente dentro del respaldo.',
        });
        return;
      }
      if (typeof item.en !== 'string' || normalizeWhitespace(item.en).length === 0) {
        errors.push({ campo: `${p}.en`, motivo: 'Es obligatorio.' });
        return;
      }
      if (typeof item.es !== 'string' || normalizeWhitespace(item.es).length === 0) {
        errors.push({ campo: `${p}.es`, motivo: 'Es obligatorio.' });
        return;
      }
      if (typeof item.parrafo !== 'number' || !Number.isInteger(item.parrafo) || item.parrafo < 1) {
        errors.push({ campo: `${p}.parrafo`, motivo: 'Debe ser un entero mayor o igual a 1.' });
        return;
      }
      const orden = typeof item.orden === 'number' && Number.isInteger(item.orden) ? item.orden : idx;
      const sentenceRec: SentenceRecord = {
        id: item.id,
        textoId: item.textoId,
        en: normalizeWhitespace(item.en),
        es: normalizeWhitespace(item.es),
        parrafo: item.parrafo,
        orden,
      };
      if (item.inicio !== undefined && item.inicio !== null) {
        const parsedTime = parseTimestampToSeconds(item.inicio);
        if (parsedTime === null) {
          errors.push({
            campo: `${p}.inicio`,
            motivo: 'Debe ser un número de segundos mayor o igual a 0.',
          });
          return;
        }
        sentenceRec.inicio = parsedTime;
      }
      if (item.fin !== undefined && item.fin !== null) {
        const parsedEnd = parseTimestampToSeconds(item.fin);
        if (parsedEnd === null) {
          errors.push({
            campo: `${p}.fin`,
            motivo: 'Debe ser un número de segundos mayor o igual a 0.',
          });
          return;
        }
        if (sentenceRec.inicio === undefined || parsedEnd > sentenceRec.inicio) {
          sentenceRec.fin = parsedEnd;
        }
      }
      sentences.push(sentenceRec);
    });
  }

  // Validate verbs
  const verbs: VerbRecord[] = [];
  const verbCompositeKeys = new Set<string>();
  if (!Array.isArray(raw.verbs)) {
    errors.push({ campo: 'verbs', motivo: 'Debe ser una lista de vocabulario.' });
  } else {
    raw.verbs.forEach((item, idx) => {
      const p = `verbs[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push({ campo: p, motivo: 'Cada elemento de vocabulario debe ser un objeto.' });
        return;
      }
      if (typeof item.id !== 'string' || item.id.trim().length === 0) {
        errors.push({ campo: `${p}.id`, motivo: 'Es obligatorio.' });
        return;
      }
      if (typeof item.textoId !== 'string' || !textIds.has(item.textoId)) {
        errors.push({
          campo: `${p}.textoId`,
          motivo: 'Debe corresponder a un texto existente dentro del respaldo.',
        });
        return;
      }
      if (typeof item.verbo !== 'string' || normalizeWhitespace(item.verbo).length === 0) {
        errors.push({ campo: `${p}.verbo`, motivo: 'Es obligatorio.' });
        return;
      }
      if (typeof item.es !== 'string' || normalizeWhitespace(item.es).length === 0) {
        errors.push({ campo: `${p}.es`, motivo: 'Es obligatorio.' });
        return;
      }
      if (!isCEFRLevel(item.nivel)) {
        errors.push({
          campo: `${p}.nivel`,
          motivo: `Nivel inválido. Valores permitidos: ${CEFR_LEVELS.join(', ')}.`,
        });
        return;
      }
      if (!isVocabType(item.tipo)) {
        errors.push({
          campo: `${p}.tipo`,
          motivo: `Tipo inválido. Valores permitidos: ${VOCAB_TYPES.join(', ')}.`,
        });
        return;
      }
      const cleanVerb = normalizeWhitespace(item.verbo);
      const norm = normalizeTextKey(cleanVerb);
      const composite = `${item.textoId}::${norm}`;
      if (verbCompositeKeys.has(composite)) {
        warnings.push(`Se omitió un verbo duplicado en el respaldo ("${cleanVerb}").`);
        return;
      }
      verbCompositeKeys.add(composite);

      const rec: VerbRecord = {
        id: item.id,
        textoId: item.textoId,
        verbo: cleanVerb,
        verboNormalizado: norm,
        es: normalizeWhitespace(item.es),
        nivel: item.nivel,
        tipo: item.tipo,
      };
      if (typeof item.ipa === 'string' && normalizeWhitespace(item.ipa).length > 0) {
        rec.ipa = normalizeWhitespace(item.ipa);
      }
      if (typeof item.explicacion === 'string' && normalizeWhitespace(item.explicacion).length > 0) {
        rec.explicacion = normalizeWhitespace(item.explicacion);
      }
      if (Array.isArray(item.ejemplos)) {
        const cleanExamples = item.ejemplos
          .filter((e): e is string => typeof e === 'string' && normalizeWhitespace(e).length > 0)
          .map((e) => normalizeWhitespace(e));
        if (cleanExamples.length > 0) {
          rec.ejemplos = cleanExamples;
        }
      }
      verbs.push(rec);
    });
  }

  // Validate difficultWords
  const difficultWords: DifficultWordRecord[] = [];
  const diffKeys = new Set<string>();
  if (!Array.isArray(raw.difficultWords)) {
    errors.push({ campo: 'difficultWords', motivo: 'Debe ser una lista de palabras difíciles.' });
  } else {
    raw.difficultWords.forEach((item, idx) => {
      const rec = validateDifficultWordItem(item, `difficultWords[${idx}]`, errors);
      if (rec) {
        if (rec.textoId !== null && !textIds.has(rec.textoId)) {
          rec.textoId = null;
          rec.oracionId = null;
          rec.origenEliminado = true;
        }
        if (diffKeys.has(rec.dedupeKey)) {
          return;
        }
        diffKeys.add(rec.dedupeKey);
        difficultWords.push(rec);
      }
    });
  }

  // Validate settings
  let settings: SettingsRecord = { ...DEFAULT_SETTINGS };
  if (raw.settings !== undefined) {
    if (!isPlainObject(raw.settings)) {
      errors.push({ campo: 'settings', motivo: 'Debe ser un objeto de configuración.' });
    } else {
      const s = raw.settings;
      if (typeof s.ocultarTraducciones !== 'boolean') {
        errors.push({ campo: 'settings.ocultarTraducciones', motivo: 'Debe ser booleano.' });
      }
      if (!isSpeechSpeed(s.velocidadVoz)) {
        errors.push({
          campo: 'settings.velocidadVoz',
          motivo: `Velocidad inválida. Valores permitidos: ${SPEECH_SPEEDS.join(', ')}.`,
        });
      }
      if (s.vozSeleccionada !== null && typeof s.vozSeleccionada !== 'string') {
        errors.push({ campo: 'settings.vozSeleccionada', motivo: 'Debe ser texto o null.' });
      }
      if (!isYouGlishAccent(s.acentoYouGlish)) {
        errors.push({
          campo: 'settings.acentoYouGlish',
          motivo: `Acento inválido. Valores permitidos: ${YOUGLISH_ACCENTS.join(', ')}.`,
        });
      }
      if (errors.length === 0) {
        settings = {
          key: 'app',
          ocultarTraducciones: s.ocultarTraducciones as boolean,
          velocidadVoz: s.velocidadVoz as SpeechSpeed,
          vozSeleccionada: s.vozSeleccionada as string | null,
          acentoYouGlish: s.acentoYouGlish as YouGlishAccent,
        };
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const payload: FullBackupPayload = {
    app: 'ingles-estudio-personal',
    type: 'full-backup',
    schemaVersion: 1,
    exportedAt,
    texts,
    sentences,
    verbs,
    difficultWords,
    settings,
  };

  const summary: FullBackupSummary = {
    textsCount: texts.length,
    sentencesCount: sentences.length,
    verbsCount: verbs.length,
    difficultWordsCount: difficultWords.length,
    exportedAt,
  };

  return { ok: true, data: { payload, summary }, errors: [], warnings };
}
