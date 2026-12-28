import {
  DEFAULT_SETTINGS,
  type CEFRLevel,
  type DifficultWordRecord,
  type SentenceRecord,
  type SettingsRecord,
  type TextRecord,
  type VerbRecord,
  type VocabType,
} from '../types/domain';
import type { FullBackupPayload, ImportedContentPayload } from '../types/import';
import {
  buildDifficultDedupeKey,
  createId,
  normalizeTextKey,
  normalizeWhitespace,
} from '../utils/normalize';
import { promisifyRequest, runTransaction, STORES } from './db';

export interface AppDatabaseSnapshot {
  texts: TextRecord[];
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
  difficultWords: DifficultWordRecord[];
  settings: SettingsRecord;
}

export async function loadAllData(): Promise<AppDatabaseSnapshot> {
  return runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS, STORES.DIFFICULT_WORDS, STORES.SETTINGS],
    'readonly',
    async (tx) => {
      const [texts, sentences, verbs, difficultWords, settingsRaw] = await Promise.all([
        promisifyRequest<TextRecord[]>(
          tx.objectStore(STORES.TEXTS).getAll(),
          'No se pudieron cargar los textos'
        ),
        promisifyRequest<SentenceRecord[]>(
          tx.objectStore(STORES.SENTENCES).getAll(),
          'No se pudieron cargar las oraciones'
        ),
        promisifyRequest<VerbRecord[]>(
          tx.objectStore(STORES.VERBS).getAll(),
          'No se pudo cargar el vocabulario'
        ),
        promisifyRequest<DifficultWordRecord[]>(
          tx.objectStore(STORES.DIFFICULT_WORDS).getAll(),
          'No se pudieron cargar las palabras difíciles'
        ),
        promisifyRequest<SettingsRecord | undefined>(
          tx.objectStore(STORES.SETTINGS).get('app'),
          'No se pudo cargar la configuración'
        ),
      ]);

      texts.sort((a, b) => b.importadoEn.localeCompare(a.importadoEn));
      sentences.sort((a, b) => a.parrafo - b.parrafo || a.orden - b.orden);
      difficultWords.sort((a, b) => b.guardadaEn.localeCompare(a.guardadaEn));

      return {
        texts,
        sentences,
        verbs,
        difficultWords,
        settings: settingsRaw ? { ...DEFAULT_SETTINGS, ...settingsRaw, key: 'app' } : { ...DEFAULT_SETTINGS },
      };
    },
    'No se pudieron leer los datos almacenados'
  );
}

function buildRecordsFromPayload(payload: ImportedContentPayload): {
  text: TextRecord;
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
} {
  const textoId = createId('txt');
  const tituloClean = normalizeWhitespace(payload.titulo);

  const text: TextRecord = {
    id: textoId,
    titulo: tituloClean,
    tituloNormalizado: normalizeTextKey(tituloClean),
    importadoEn: new Date().toISOString(),
  };
  if (payload.youtubeUrl) {
    text.youtubeUrl = payload.youtubeUrl;
  }

  const sentences: SentenceRecord[] = payload.oraciones.map((item, idx) => {
    const rec: SentenceRecord = {
      id: createId('sen'),
      textoId,
      en: normalizeWhitespace(item.en),
      es: normalizeWhitespace(item.es),
      parrafo: item.parrafo,
      orden: idx,
    };
    if (item.inicio !== undefined) {
      rec.inicio = item.inicio;
    }
    if (item.fin !== undefined) {
      rec.fin = item.fin;
    }
    return rec;
  });

  const seenVerbKeys = new Set<string>();
  const verbs: VerbRecord[] = [];
  for (const item of payload.verbos) {
    const cleanVerb = normalizeWhitespace(item.verbo);
    const norm = normalizeTextKey(cleanVerb);
    if (seenVerbKeys.has(norm)) continue;
    seenVerbKeys.add(norm);

    const rec: VerbRecord = {
      id: createId('vrb'),
      textoId,
      verbo: cleanVerb,
      verboNormalizado: norm,
      es: normalizeWhitespace(item.es),
      nivel: item.nivel,
      tipo: item.tipo,
    };
    if (item.ipa) rec.ipa = item.ipa;
    if (item.explicacion) rec.explicacion = item.explicacion;
    if (item.ejemplos && item.ejemplos.length > 0) rec.ejemplos = [...item.ejemplos];
    verbs.push(rec);
  }

  return { text, sentences, verbs };
}

export async function addText(payload: ImportedContentPayload): Promise<{
  text: TextRecord;
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
}> {
  const built = buildRecordsFromPayload(payload);

  await runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS],
    'readwrite',
    async (tx) => {
      const textStore = tx.objectStore(STORES.TEXTS);
      const sentenceStore = tx.objectStore(STORES.SENTENCES);
      const verbStore = tx.objectStore(STORES.VERBS);

      await promisifyRequest(textStore.add(built.text), 'No se pudo guardar el texto');
      await Promise.all(
        built.sentences.map((s) =>
          promisifyRequest(sentenceStore.add(s), 'No se pudieron guardar las oraciones')
        )
      );
      await Promise.all(
        built.verbs.map((v) =>
          promisifyRequest(verbStore.add(v), 'No se pudo guardar el vocabulario')
        )
      );
    },
    'No se pudo importar el texto'
  );

  return built;
}

async function detachDifficultWordsForText(tx: IDBTransaction, textoId: string): Promise<number> {
  const diffStore = tx.objectStore(STORES.DIFFICULT_WORDS);
  const diffIndex = diffStore.index('by_textoId');
  const affected = await promisifyRequest<DifficultWordRecord[]>(
    diffIndex.getAll(textoId),
    'No se pudieron consultar las palabras difíciles vinculadas'
  );

  await Promise.all(
    affected.map((word) => {
      const detached: DifficultWordRecord = {
        ...word,
        textoId: null,
        oracionId: null,
        origenEliminado: true,
      };
      return promisifyRequest(
        diffStore.put(detached),
        'No se pudieron preservar las palabras difíciles al actualizar el texto'
      );
    })
  );

  return affected.length;
}

async function deleteTextChildren(tx: IDBTransaction, textoId: string): Promise<void> {
  const sentenceStore = tx.objectStore(STORES.SENTENCES);
  const sentenceKeys = await promisifyRequest<IDBValidKey[]>(
    sentenceStore.index('by_textoId').getAllKeys(textoId),
    'No se pudieron localizar las oraciones del texto'
  );
  await Promise.all(
    sentenceKeys.map((k) =>
      promisifyRequest(sentenceStore.delete(k), 'No se pudieron eliminar las oraciones anteriores')
    )
  );

  const verbStore = tx.objectStore(STORES.VERBS);
  const verbKeys = await promisifyRequest<IDBValidKey[]>(
    verbStore.index('by_textoId').getAllKeys(textoId),
    'No se pudo localizar el vocabulario del texto'
  );
  await Promise.all(
    verbKeys.map((k) =>
      promisifyRequest(verbStore.delete(k), 'No se pudo eliminar el vocabulario anterior')
    )
  );
}

export async function replaceText(
  targetTextId: string,
  payload: ImportedContentPayload
): Promise<{
  text: TextRecord;
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
  preservedDifficultCount: number;
}> {
  const built = buildRecordsFromPayload(payload);

  const preservedDifficultCount = await runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS, STORES.DIFFICULT_WORDS],
    'readwrite',
    async (tx) => {
      const preserved = await detachDifficultWordsForText(tx, targetTextId);
      await deleteTextChildren(tx, targetTextId);
      await promisifyRequest(
        tx.objectStore(STORES.TEXTS).delete(targetTextId),
        'No se pudo eliminar el texto anterior'
      );

      const textStore = tx.objectStore(STORES.TEXTS);
      const sentenceStore = tx.objectStore(STORES.SENTENCES);
      const verbStore = tx.objectStore(STORES.VERBS);

      await promisifyRequest(textStore.add(built.text), 'No se pudo guardar el texto nuevo');
      await Promise.all(
        built.sentences.map((s) =>
          promisifyRequest(sentenceStore.add(s), 'No se pudieron guardar las nuevas oraciones')
        )
      );
      await Promise.all(
        built.verbs.map((v) =>
          promisifyRequest(verbStore.add(v), 'No se pudo guardar el nuevo vocabulario')
        )
      );

      return preserved;
    },
    'No se pudo reemplazar el texto'
  );

  return { ...built, preservedDifficultCount };
}

export async function deleteText(targetTextId: string): Promise<{ preservedDifficultCount: number }> {
  const preservedDifficultCount = await runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS, STORES.DIFFICULT_WORDS],
    'readwrite',
    async (tx) => {
      const preserved = await detachDifficultWordsForText(tx, targetTextId);
      await deleteTextChildren(tx, targetTextId);
      await promisifyRequest(
        tx.objectStore(STORES.TEXTS).delete(targetTextId),
        'No se pudo eliminar el texto'
      );
      return preserved;
    },
    'No se pudo eliminar el texto'
  );

  return { preservedDifficultCount };
}

export async function updateTextYouTubeUrl(
  textoId: string,
  youtubeUrl: string | null
): Promise<TextRecord> {
  return runTransaction(
    [STORES.TEXTS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.TEXTS);
      const current = await promisifyRequest<TextRecord | undefined>(
        store.get(textoId),
        'No se encontró el texto seleccionado'
      );
      if (!current) {
        throw new Error('El texto seleccionado ya no existe.');
      }
      const updated: TextRecord = { ...current };
      if (youtubeUrl && youtubeUrl.trim().length > 0) {
        updated.youtubeUrl = youtubeUrl.trim();
      } else {
        delete updated.youtubeUrl;
      }
      await promisifyRequest(store.put(updated), 'No se pudo actualizar el enlace de YouTube');
      return updated;
    },
    'No se pudo guardar el video de YouTube para este texto'
  );
}

export async function updateSentenceInicio(
  sentenceId: string,
  inicio: number | null
): Promise<SentenceRecord> {
  return runTransaction(
    [STORES.SENTENCES],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.SENTENCES);
      const current = await promisifyRequest<SentenceRecord | undefined>(
        store.get(sentenceId),
        'No se encontró la oración seleccionada'
      );
      if (!current) {
        throw new Error('La oración seleccionada ya no existe.');
      }
      const updated: SentenceRecord = { ...current };
      if (typeof inicio === 'number' && Number.isFinite(inicio) && inicio >= 0) {
        updated.inicio = Math.round(inicio * 100) / 100;
        if (updated.fin !== undefined && updated.fin <= updated.inicio) {
          delete updated.fin;
        }
      } else {
        delete updated.inicio;
        delete updated.fin;
      }
      await promisifyRequest(store.put(updated), 'No se pudo actualizar la marca de tiempo');
      return updated;
    },
    'No se pudo guardar la sincronización de la oración'
  );
}

export async function updateSentenceTimingsBatch(
  updates: { sentenceId: string; inicio: number; fin?: number }[]
): Promise<SentenceRecord[]> {
  if (updates.length === 0) return [];
  return runTransaction(
    [STORES.SENTENCES],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.SENTENCES);
      const results: SentenceRecord[] = [];
      for (const item of updates) {
        const current = await promisifyRequest<SentenceRecord | undefined>(
          store.get(item.sentenceId),
          'No se encontró una oración durante la sincronización'
        );
        if (!current) continue;
        const updated: SentenceRecord = { ...current };
        updated.inicio = Math.round(Math.max(0, item.inicio) * 100) / 100;
        if (typeof item.fin === 'number' && Number.isFinite(item.fin) && item.fin > updated.inicio) {
          updated.fin = Math.round(item.fin * 100) / 100;
        } else {
          delete updated.fin;
        }
        await promisifyRequest(store.put(updated), 'No se pudo guardar la marca de tiempo');
        results.push(updated);
      }
      return results;
    },
    'No se pudieron guardar las marcas de tiempo sincronizadas'
  );
}

export async function addVerbToText(
  textoId: string,
  input: {
    verbo: string;
    es: string;
    nivel: CEFRLevel;
    tipo: VocabType;
    ipa?: string;
    explicacion?: string;
    ejemplos?: string[];
  }
): Promise<{ record: VerbRecord; created: boolean }> {
  const cleanVerb = normalizeWhitespace(input.verbo);
  const norm = normalizeTextKey(cleanVerb);

  return runTransaction(
    [STORES.VERBS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.VERBS);
      const existingList = await promisifyRequest<VerbRecord[]>(
        store.index('by_textoId').getAll(textoId),
        'No se pudo comprobar el vocabulario existente del texto'
      );
      const existing = existingList.find((v) => v.verboNormalizado === norm);
      if (existing) {
        return { record: existing, created: false };
      }

      const record: VerbRecord = {
        id: createId('vrb'),
        textoId,
        verbo: cleanVerb,
        verboNormalizado: norm,
        es: normalizeWhitespace(input.es),
        nivel: input.nivel,
        tipo: input.tipo,
      };
      if (input.ipa && normalizeWhitespace(input.ipa).length > 0) {
        record.ipa = normalizeWhitespace(input.ipa);
      }
      if (input.explicacion && normalizeWhitespace(input.explicacion).length > 0) {
        record.explicacion = normalizeWhitespace(input.explicacion);
      }
      if (input.ejemplos && input.ejemplos.length > 0) {
        record.ejemplos = input.ejemplos
          .map((e) => normalizeWhitespace(e))
          .filter((e) => e.length > 0);
      }

      await promisifyRequest(store.add(record), 'No se pudo guardar la palabra en el vocabulario');
      return { record, created: true };
    },
    'No se pudo añadir la palabra al vocabulario'
  );
}

export async function addVerbsToTextBatch(
  textoId: string,
  items: {
    verbo: string;
    es: string;
    nivel: CEFRLevel;
    tipo: VocabType;
    ipa?: string;
    explicacion?: string;
    ejemplos?: string[];
  }[]
): Promise<{ added: VerbRecord[]; skipped: number }> {
  if (items.length === 0) return { added: [], skipped: 0 };

  return runTransaction(
    [STORES.VERBS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.VERBS);
      const existingList = await promisifyRequest<VerbRecord[]>(
        store.index('by_textoId').getAll(textoId),
        'No se pudo comprobar el vocabulario existente del texto'
      );
      const seenNorms = new Set(existingList.map((v) => v.verboNormalizado));
      const added: VerbRecord[] = [];
      let skipped = 0;

      for (const item of items) {
        const cleanVerb = normalizeWhitespace(item.verbo);
        const norm = normalizeTextKey(cleanVerb);
        if (!cleanVerb || !norm || seenNorms.has(norm)) {
          skipped += 1;
          continue;
        }
        seenNorms.add(norm);

        const record: VerbRecord = {
          id: createId('vrb'),
          textoId,
          verbo: cleanVerb,
          verboNormalizado: norm,
          es: normalizeWhitespace(item.es),
          nivel: item.nivel,
          tipo: item.tipo,
        };
        if (item.ipa && normalizeWhitespace(item.ipa).length > 0) {
          record.ipa = normalizeWhitespace(item.ipa);
        }
        if (item.explicacion && normalizeWhitespace(item.explicacion).length > 0) {
          record.explicacion = normalizeWhitespace(item.explicacion);
        }
        if (item.ejemplos && item.ejemplos.length > 0) {
          const cleanEjemplos = item.ejemplos
            .map((e) => normalizeWhitespace(e))
            .filter((e) => e.length > 0);
          if (cleanEjemplos.length > 0) {
            record.ejemplos = cleanEjemplos;
          }
        }

        await promisifyRequest(store.add(record), 'No se pudo guardar el vocabulario extraído');
        added.push(record);
      }

      return { added, skipped };
    },
    'No se pudo guardar el vocabulario extraído del texto'
  );
}

export async function clearTextSentenceInicios(textoId: string): Promise<SentenceRecord[]> {
  return runTransaction(
    [STORES.SENTENCES],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.SENTENCES);
      const matching = await promisifyRequest<SentenceRecord[]>(
        store.index('by_textoId').getAll(textoId),
        'No se pudieron consultar las oraciones del texto'
      );
      const updatedList: SentenceRecord[] = [];
      for (const sentence of matching) {
        if (sentence.inicio === undefined && sentence.fin === undefined) continue;
        const cleaned: SentenceRecord = { ...sentence };
        delete cleaned.inicio;
        delete cleaned.fin;
        await promisifyRequest(store.put(cleaned), 'No se pudo limpiar la marca de tiempo');
        updatedList.push(cleaned);
      }
      return updatedList;
    },
    'No se pudieron borrar las marcas de sincronización'
  );
}

export interface SaveDifficultWordInput {
  textoId: string | null;
  oracionId: string | null;
  palabra: string;
  oracionOriginal: string;
  traduccion: string;
  tipo: VocabType | null;
  nivel: CEFRLevel | null;
  ipa?: string;
  nota?: string;
}

export async function saveDifficultWord(
  input: SaveDifficultWordInput
): Promise<{ record: DifficultWordRecord; created: boolean }> {
  const palabra = normalizeWhitespace(input.palabra);
  const oracionOriginal = normalizeWhitespace(input.oracionOriginal);
  const dedupeKey = buildDifficultDedupeKey(palabra, oracionOriginal);

  return runTransaction(
    [STORES.DIFFICULT_WORDS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.DIFFICULT_WORDS);
      const existing = await promisifyRequest<DifficultWordRecord | undefined>(
        store.index('by_dedupeKey').get(dedupeKey),
        'No se pudo verificar si la palabra ya estaba guardada'
      );

      if (existing) {
        return { record: existing, created: false };
      }

      const record: DifficultWordRecord = {
        id: createId('diff'),
        textoId: input.textoId,
        oracionId: input.oracionId,
        palabra,
        oracionOriginal,
        traduccion: normalizeWhitespace(input.traduccion),
        tipo: input.tipo,
        nivel: input.nivel,
        guardadaEn: new Date().toISOString(),
        origenEliminado: input.textoId === null,
        dedupeKey,
      };
      if (input.ipa && normalizeWhitespace(input.ipa).length > 0) {
        record.ipa = normalizeWhitespace(input.ipa);
      }
      if (input.nota && input.nota.trim().length > 0) {
        record.nota = input.nota.trim();
      }

      await promisifyRequest(store.add(record), 'No se pudo guardar la palabra difícil');
      return { record, created: true };
    },
    'No se pudo guardar la palabra en difíciles'
  );
}

export async function updateDifficultWordNote(
  id: string,
  nota: string
): Promise<DifficultWordRecord> {
  return runTransaction(
    [STORES.DIFFICULT_WORDS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.DIFFICULT_WORDS);
      const current = await promisifyRequest<DifficultWordRecord | undefined>(
        store.get(id),
        'No se encontró la palabra difícil'
      );
      if (!current) {
        throw new Error('La palabra difícil seleccionada ya no existe.');
      }
      const trimmed = nota.trim();
      const updated: DifficultWordRecord = { ...current };
      if (trimmed.length > 0) {
        updated.nota = trimmed;
      } else {
        delete updated.nota;
      }
      await promisifyRequest(store.put(updated), 'No se pudo actualizar la nota');
      return updated;
    },
    'No se pudo guardar la nota personal'
  );
}

export async function deleteDifficultWord(id: string): Promise<void> {
  await runTransaction(
    [STORES.DIFFICULT_WORDS],
    'readwrite',
    async (tx) => {
      await promisifyRequest(
        tx.objectStore(STORES.DIFFICULT_WORDS).delete(id),
        'No se pudo eliminar la palabra difícil'
      );
    },
    'No se pudo eliminar el registro'
  );
}

export async function mergeImportedDifficultWords(
  records: DifficultWordRecord[]
): Promise<{ added: number; skipped: number }> {
  return runTransaction(
    [STORES.DIFFICULT_WORDS, STORES.TEXTS],
    'readwrite',
    async (tx) => {
      const diffStore = tx.objectStore(STORES.DIFFICULT_WORDS);
      const dedupeIndex = diffStore.index('by_dedupeKey');
      const textsStore = tx.objectStore(STORES.TEXTS);
      const existingTexts = await promisifyRequest<TextRecord[]>(
        textsStore.getAll(),
        'No se pudieron comprobar los textos existentes'
      );
      const validTextIds = new Set(existingTexts.map((t) => t.id));

      let added = 0;
      let skipped = 0;
      const insertedInTx = new Set<string>();

      for (const item of records) {
        if (insertedInTx.has(item.dedupeKey)) {
          skipped += 1;
          continue;
        }
        const existing = await promisifyRequest<DifficultWordRecord | undefined>(
          dedupeIndex.get(item.dedupeKey),
          'No se pudo comprobar duplicados'
        );
        if (existing) {
          skipped += 1;
          continue;
        }

        const hasValidParent = item.textoId !== null && validTextIds.has(item.textoId);
        const toInsert: DifficultWordRecord = {
          ...item,
          id: createId('diff'),
          textoId: hasValidParent ? item.textoId : null,
          oracionId: hasValidParent ? item.oracionId : null,
          origenEliminado: hasValidParent ? false : item.origenEliminado,
        };

        await promisifyRequest(diffStore.add(toInsert), 'No se pudo importar la palabra difícil');
        insertedInTx.add(item.dedupeKey);
        added += 1;
      }

      return { added, skipped };
    },
    'No se pudieron importar las palabras difíciles'
  );
}

export async function saveSettings(partial: Partial<Omit<SettingsRecord, 'key'>>): Promise<SettingsRecord> {
  return runTransaction(
    [STORES.SETTINGS],
    'readwrite',
    async (tx) => {
      const store = tx.objectStore(STORES.SETTINGS);
      const current = await promisifyRequest<SettingsRecord | undefined>(
        store.get('app'),
        'No se pudo leer la configuración actual'
      );
      const merged: SettingsRecord = {
        ...DEFAULT_SETTINGS,
        ...current,
        ...partial,
        key: 'app',
      };
      await promisifyRequest(store.put(merged), 'No se pudo guardar la configuración');
      return merged;
    },
    'No se pudo actualizar la configuración'
  );
}

export async function clearAllData(): Promise<void> {
  await runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS, STORES.DIFFICULT_WORDS, STORES.SETTINGS],
    'readwrite',
    async (tx) => {
      await Promise.all([
        promisifyRequest(tx.objectStore(STORES.TEXTS).clear(), 'Error al limpiar textos'),
        promisifyRequest(tx.objectStore(STORES.SENTENCES).clear(), 'Error al limpiar oraciones'),
        promisifyRequest(tx.objectStore(STORES.VERBS).clear(), 'Error al limpiar vocabulario'),
        promisifyRequest(
          tx.objectStore(STORES.DIFFICULT_WORDS).clear(),
          'Error al limpiar palabras difíciles'
        ),
        promisifyRequest(tx.objectStore(STORES.SETTINGS).clear(), 'Error al limpiar configuración'),
      ]);
    },
    'No se pudieron eliminar todos los datos locales'
  );
}

export async function restoreFullBackup(backup: FullBackupPayload): Promise<void> {
  await runTransaction(
    [STORES.TEXTS, STORES.SENTENCES, STORES.VERBS, STORES.DIFFICULT_WORDS, STORES.SETTINGS],
    'readwrite',
    async (tx) => {
      const textStore = tx.objectStore(STORES.TEXTS);
      const sentenceStore = tx.objectStore(STORES.SENTENCES);
      const verbStore = tx.objectStore(STORES.VERBS);
      const diffStore = tx.objectStore(STORES.DIFFICULT_WORDS);
      const settingsStore = tx.objectStore(STORES.SETTINGS);

      await Promise.all([
        promisifyRequest(textStore.clear(), 'Error al limpiar textos'),
        promisifyRequest(sentenceStore.clear(), 'Error al limpiar oraciones'),
        promisifyRequest(verbStore.clear(), 'Error al limpiar vocabulario'),
        promisifyRequest(diffStore.clear(), 'Error al limpiar palabras difíciles'),
        promisifyRequest(settingsStore.clear(), 'Error al limpiar configuración'),
      ]);

      await Promise.all([
        ...backup.texts.map((t) => promisifyRequest(textStore.put(t), 'Error al restaurar texto')),
        ...backup.sentences.map((s) =>
          promisifyRequest(sentenceStore.put(s), 'Error al restaurar oración')
        ),
        ...backup.verbs.map((v) =>
          promisifyRequest(verbStore.put(v), 'Error al restaurar vocabulario')
        ),
        ...backup.difficultWords.map((d) =>
          promisifyRequest(diffStore.put(d), 'Error al restaurar palabra difícil')
        ),
        promisifyRequest(
          settingsStore.put({ ...DEFAULT_SETTINGS, ...backup.settings, key: 'app' }),
          'Error al restaurar configuración'
        ),
      ]);
    },
    'No se pudo restaurar el respaldo completo. No se modificó ningún dato.'
  );
}
