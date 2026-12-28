import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  addText,
  addVerbToText,
  addVerbsToTextBatch,
  clearAllData,
  clearTextSentenceInicios,
  deleteDifficultWord,
  deleteText,
  loadAllData,
  mergeImportedDifficultWords,
  replaceText,
  restoreFullBackup,
  saveDifficultWord,
  saveSettings,
  updateDifficultWordNote,
  updateSentenceInicio,
  updateSentenceTimingsBatch,
  updateTextYouTubeUrl,
  type SaveDifficultWordInput,
} from '../../database/repositories';
import { extractCuratedVocabularyFromSentences } from '../../services/curated-cefr-lexicon';
import {
  enrichSubtitlesWithGemini,
  getStoredGeminiApiKey,
} from '../../services/gemini-enrichment';
import {
  DEFAULT_SETTINGS,
  type DifficultWordRecord,
  type SentenceRecord,
  type SettingsRecord,
  type TextRecord,
  type VerbRecord,
} from '../../types/domain';
import type { FullBackupPayload, ImportedContentPayload } from '../../types/import';
import { buildDifficultDedupeKey } from '../../utils/normalize';

export interface ToastNotice {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

interface AppDataContextValue {
  loading: boolean;
  dbError: string | null;
  texts: TextRecord[];
  activeTextId: string | null;
  sentences: SentenceRecord[];
  verbs: VerbRecord[];
  difficultWords: DifficultWordRecord[];
  settings: SettingsRecord;
  notice: ToastNotice | null;
  setActiveTextId: (id: string | null) => void;
  showNotice: (message: string, tone?: 'info' | 'error') => void;
  clearNotice: () => void;
  reloadAll: () => Promise<void>;
  importNewText: (payload: ImportedContentPayload) => Promise<TextRecord>;
  replaceExistingText: (
    targetTextId: string,
    payload: ImportedContentPayload
  ) => Promise<{ text: TextRecord; preservedDifficultCount: number }>;
  removeText: (targetTextId: string) => Promise<{ preservedDifficultCount: number }>;
  setTextYouTubeUrl: (textoId: string, youtubeUrl: string | null) => Promise<TextRecord>;
  setSentenceInicio: (sentenceId: string, inicio: number | null) => Promise<SentenceRecord>;
  applySentenceTimings: (
    updates: { sentenceId: string; inicio: number; fin?: number }[]
  ) => Promise<SentenceRecord[]>;
  addToTextVocabulary: (
    textoId: string,
    input: {
      verbo: string;
      es: string;
      nivel: VerbRecord['nivel'];
      tipo: VerbRecord['tipo'];
      ipa?: string;
      explicacion?: string;
      ejemplos?: string[];
    }
  ) => Promise<{ record: VerbRecord; created: boolean }>;
  extractVocabularyForTexts: (
    targetTextId?: string,
    options?: { silent?: boolean }
  ) => Promise<{ addedCount: number; usedGemini: boolean }>;
  clearTextSyncMarks: (textoId: string) => Promise<void>;
  markAsDifficult: (
    input: SaveDifficultWordInput
  ) => Promise<{ record: DifficultWordRecord; created: boolean }>;
  unmarkDifficult: (id: string) => Promise<void>;
  editDifficultNote: (id: string, nota: string) => Promise<DifficultWordRecord>;
  importDifficultWords: (
    records: DifficultWordRecord[]
  ) => Promise<{ added: number; skipped: number }>;
  updateSettings: (partial: Partial<Omit<SettingsRecord, 'key'>>) => Promise<SettingsRecord>;
  restoreBackup: (backup: FullBackupPayload) => Promise<void>;
  wipeAllData: () => Promise<void>;
  findDifficultMatch: (palabra: string, oracionOriginal: string) => DifficultWordRecord | undefined;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

const ACTIVE_TEXT_STORAGE_KEY = 'ingles_active_text_id';

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);
  const [texts, setTexts] = useState<TextRecord[]>([]);
  const [sentences, setSentences] = useState<SentenceRecord[]>([]);
  const [verbs, setVerbs] = useState<VerbRecord[]>([]);
  const [difficultWords, setDifficultWords] = useState<DifficultWordRecord[]>([]);
  const [settings, setSettings] = useState<SettingsRecord>({ ...DEFAULT_SETTINGS });
  const [activeTextId, setActiveTextIdState] = useState<string | null>(null);
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  const showNotice = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setNotice({ id: Date.now(), message, tone });
  }, []);

  const clearNotice = useCallback(() => {
    setNotice(null);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => {
      setNotice((current) => (current?.id === notice.id ? null : current));
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const setActiveTextId = useCallback((id: string | null) => {
    setActiveTextIdState(id);
    try {
      if (id) {
        window.localStorage.setItem(ACTIVE_TEXT_STORAGE_KEY, id);
      } else {
        window.localStorage.removeItem(ACTIVE_TEXT_STORAGE_KEY);
      }
    } catch {
      // ignore storage unavailability
    }
  }, []);

  const reloadAll = useCallback(async (preferredTextId?: string | null) => {
    try {
      setDbError(null);
      const snapshot = await loadAllData();
      setTexts(snapshot.texts);
      setSentences(snapshot.sentences);
      setVerbs(snapshot.verbs);
      setDifficultWords(snapshot.difficultWords);
      setSettings(snapshot.settings);

      setActiveTextIdState((currentId) => {
        const storedId = (() => {
          try {
            return window.localStorage.getItem(ACTIVE_TEXT_STORAGE_KEY);
          } catch {
            return null;
          }
        })();
        const candidate = preferredTextId ?? currentId ?? storedId;
        if (candidate && snapshot.texts.some((t) => t.id === candidate)) {
          return candidate;
        }
        return snapshot.texts[0]?.id ?? null;
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Ocurrió un error inesperado al cargar la base de datos local.';
      setDbError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  const importNewText = useCallback(
    async (payload: ImportedContentPayload) => {
      const result = await addText(payload);
      await reloadAll(result.text.id);
      setActiveTextId(result.text.id);
      showNotice(`Se importó "${result.text.titulo}".`);
      return result.text;
    },
    [reloadAll, setActiveTextId, showNotice]
  );

  const replaceExistingText = useCallback(
    async (targetTextId: string, payload: ImportedContentPayload) => {
      const result = await replaceText(targetTextId, payload);
      await reloadAll(result.text.id);
      setActiveTextId(result.text.id);
      const preservedMsg =
        result.preservedDifficultCount > 0
          ? ` Se conservaron ${result.preservedDifficultCount} palabra(s) difícil(es).`
          : '';
      showNotice(`Se reemplazó "${result.text.titulo}".${preservedMsg}`);
      return {
        text: result.text,
        preservedDifficultCount: result.preservedDifficultCount,
      };
    },
    [reloadAll, setActiveTextId, showNotice]
  );

  const removeText = useCallback(
    async (targetTextId: string) => {
      const target = texts.find((t) => t.id === targetTextId);
      const result = await deleteText(targetTextId);
      await reloadAll(null);
      const preservedMsg =
        result.preservedDifficultCount > 0
          ? ` Se conservaron ${result.preservedDifficultCount} palabra(s) difícil(es) de forma independiente.`
          : '';
      showNotice(`Texto "${target?.titulo ?? ''}" eliminado.${preservedMsg}`);
      return result;
    },
    [texts, reloadAll, showNotice]
  );

  const setTextYouTubeUrl = useCallback(
    async (textoId: string, youtubeUrl: string | null) => {
      const updated = await updateTextYouTubeUrl(textoId, youtubeUrl);
      setTexts((prev) => prev.map((t) => (t.id === textoId ? updated : t)));
      showNotice(
        youtubeUrl
          ? 'Video de YouTube vinculado a este texto.'
          : 'Enlace de YouTube desvinculado de este texto.'
      );
      return updated;
    },
    [showNotice]
  );

  const setSentenceInicio = useCallback(
    async (sentenceId: string, inicio: number | null) => {
      const updated = await updateSentenceInicio(sentenceId, inicio);
      setSentences((prev) => prev.map((s) => (s.id === sentenceId ? updated : s)));
      return updated;
    },
    []
  );

  const applySentenceTimings = useCallback(
    async (updates: { sentenceId: string; inicio: number; fin?: number }[]) => {
      const saved = await updateSentenceTimingsBatch(updates);
      if (saved.length > 0) {
        const byId = new Map(saved.map((s) => [s.id, s]));
        setSentences((prev) => prev.map((s) => byId.get(s.id) ?? s));
      }
      return saved;
    },
    []
  );

  const addToTextVocabulary = useCallback(
    async (
      textoId: string,
      input: {
        verbo: string;
        es: string;
        nivel: VerbRecord['nivel'];
        tipo: VerbRecord['tipo'];
        ipa?: string;
        explicacion?: string;
        ejemplos?: string[];
      }
    ) => {
      const result = await addVerbToText(textoId, input);
      if (result.created) {
        setVerbs((prev) => [...prev, result.record]);
        showNotice(`«${result.record.verbo}» (${result.record.nivel}) añadida a Vocabulario.`);
      } else {
        showNotice(`«${result.record.verbo}» ya existía en el vocabulario de este texto.`);
      }
      return result;
    },
    [showNotice]
  );

  const extractVocabularyForTexts = useCallback(
    async (
      targetTextId?: string,
      options?: { silent?: boolean }
    ): Promise<{ addedCount: number; usedGemini: boolean }> => {
      const targetTexts =
        targetTextId && targetTextId !== 'all'
          ? texts.filter((t) => t.id === targetTextId)
          : texts;

      if (targetTexts.length === 0) {
        return { addedCount: 0, usedGemini: false };
      }

      const geminiKey = getStoredGeminiApiKey();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      const newlyAddedAll: VerbRecord[] = [];
      let usedGeminiAny = false;

      for (const text of targetTexts) {
        const textSentences = sentences.filter((s) => s.textoId === text.id);
        if (textSentences.length === 0) continue;

        let candidates = extractCuratedVocabularyFromSentences(textSentences);

        if (geminiKey && online) {
          try {
            const grouped = textSentences.map((s) => ({
              en: s.en,
              parrafo: s.parrafo,
              inicio: s.inicio ?? 0,
              fin: s.fin ?? (s.inicio ?? 0) + 2,
            }));
            const gemRes = await enrichSubtitlesWithGemini(grouped, geminiKey, {
              translate: false,
            });
            if (gemRes.verbs.length > 0) {
              candidates = gemRes.verbs;
              usedGeminiAny = true;
            }
          } catch {
            // Fall back cleanly to curated A2–C1 lexicon
          }
        }

        if (candidates.length === 0) continue;
        const batchRes = await addVerbsToTextBatch(text.id, candidates);
        if (batchRes.added.length > 0) {
          newlyAddedAll.push(...batchRes.added);
        }
      }

      if (newlyAddedAll.length > 0) {
        setVerbs((prev) => [...prev, ...newlyAddedAll]);
      }

      if (!options?.silent) {
        if (newlyAddedAll.length > 0) {
          const suffix = usedGeminiAny ? ' (enriquecido con Gemini)' : ' (glosario A2–C1)';
          showNotice(
            `Se extrajeron ${newlyAddedAll.length} expresiones de vocabulario${suffix}.`
          );
        } else {
          showNotice(
            'No se encontraron nuevas expresiones sin añadir. Puedes tocar cualquier palabra en Lectura y pulsar «Añadir a Vocabulario».'
          );
        }
      }

      return { addedCount: newlyAddedAll.length, usedGemini: usedGeminiAny };
    },
    [texts, sentences, showNotice]
  );

  const clearTextSyncMarks = useCallback(
    async (textoId: string) => {
      const updated = await clearTextSentenceInicios(textoId);
      if (updated.length > 0) {
        const byId = new Map(updated.map((s) => [s.id, s]));
        setSentences((prev) => prev.map((s) => byId.get(s.id) ?? s));
        showNotice('Se limpiaron las marcas de sincronización de este texto.');
      }
    },
    [showNotice]
  );

  const markAsDifficult = useCallback(
    async (input: SaveDifficultWordInput) => {
      const result = await saveDifficultWord(input);
      if (result.created) {
        setDifficultWords((prev) => [result.record, ...prev]);
        showNotice(`"${result.record.palabra}" guardada en palabras difíciles.`);
      } else {
        showNotice(`"${result.record.palabra}" ya estaba en palabras difíciles.`);
      }
      return result;
    },
    [showNotice]
  );

  const unmarkDifficult = useCallback(
    async (id: string) => {
      const existing = difficultWords.find((d) => d.id === id);
      await deleteDifficultWord(id);
      setDifficultWords((prev) => prev.filter((d) => d.id !== id));
      if (existing) {
        showNotice(`"${existing.palabra}" eliminada de palabras difíciles.`);
      }
    },
    [difficultWords, showNotice]
  );

  const editDifficultNote = useCallback(
    async (id: string, nota: string) => {
      const updated = await updateDifficultWordNote(id, nota);
      setDifficultWords((prev) => prev.map((d) => (d.id === id ? updated : d)));
      showNotice('Nota personal actualizada.');
      return updated;
    },
    [showNotice]
  );

  const importDifficultWords = useCallback(
    async (records: DifficultWordRecord[]) => {
      const result = await mergeImportedDifficultWords(records);
      await reloadAll();
      const summary =
        result.skipped > 0
          ? `Se importaron ${result.added} palabra(s) difícil(es) y se omitieron ${result.skipped} duplicada(s).`
          : `Se importaron ${result.added} palabra(s) difícil(es).`;
      showNotice(summary);
      return result;
    },
    [reloadAll, showNotice]
  );

  const updateSettings = useCallback(
    async (partial: Partial<Omit<SettingsRecord, 'key'>>) => {
      const updated = await saveSettings(partial);
      setSettings(updated);
      return updated;
    },
    []
  );

  const restoreBackup = useCallback(
    async (backup: FullBackupPayload) => {
      await restoreFullBackup(backup);
      await reloadAll(backup.texts[0]?.id ?? null);
      showNotice('Respaldo restaurado correctamente.');
    },
    [reloadAll, showNotice]
  );

  const wipeAllData = useCallback(async () => {
    await clearAllData();
    setActiveTextId(null);
    await reloadAll(null);
    showNotice('Se eliminaron todos los datos almacenados en este dispositivo.');
  }, [reloadAll, setActiveTextId, showNotice]);

  const difficultByKey = useMemo(() => {
    const map = new Map<string, DifficultWordRecord>();
    for (const item of difficultWords) {
      map.set(item.dedupeKey, item);
    }
    return map;
  }, [difficultWords]);

  const findDifficultMatch = useCallback(
    (palabra: string, oracionOriginal: string) => {
      return difficultByKey.get(buildDifficultDedupeKey(palabra, oracionOriginal));
    },
    [difficultByKey]
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      loading,
      dbError,
      texts,
      activeTextId,
      sentences,
      verbs,
      difficultWords,
      settings,
      notice,
      setActiveTextId,
      showNotice,
      clearNotice,
      reloadAll: () => reloadAll(),
      importNewText,
      replaceExistingText,
      removeText,
      setTextYouTubeUrl,
      setSentenceInicio,
      applySentenceTimings,
      addToTextVocabulary,
      extractVocabularyForTexts,
      clearTextSyncMarks,
      markAsDifficult,
      unmarkDifficult,
      editDifficultNote,
      importDifficultWords,
      updateSettings,
      restoreBackup,
      wipeAllData,
      findDifficultMatch,
    }),
    [
      loading,
      dbError,
      texts,
      activeTextId,
      sentences,
      verbs,
      difficultWords,
      settings,
      notice,
      setActiveTextId,
      showNotice,
      clearNotice,
      reloadAll,
      importNewText,
      replaceExistingText,
      removeText,
      setTextYouTubeUrl,
      setSentenceInicio,
      applySentenceTimings,
      addToTextVocabulary,
      extractVocabularyForTexts,
      clearTextSyncMarks,
      markAsDifficult,
      unmarkDifficult,
      editDifficultNote,
      importDifficultWords,
      updateSettings,
      restoreBackup,
      wipeAllData,
      findDifficultMatch,
    ]
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) {
    throw new Error('useAppData debe utilizarse dentro de AppDataProvider.');
  }
  return ctx;
}
