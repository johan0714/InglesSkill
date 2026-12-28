import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookPlus,
  Bookmark,
  BookmarkCheck,
  Check,
  Info,
  Loader2,
  Pause,
  Play,
  Square,
  Volume2,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import {
  CEFR_LEVELS,
  VOCAB_TYPES,
  VOCAB_TYPE_LABELS,
  type CEFRLevel,
  type DifficultWordRecord,
  type VerbRecord,
  type VocabType,
} from '../../types/domain';
import {
  lookupOnlineDictionary,
  type DictionaryLookupResult,
} from '../../services/dictionary';
import { useAppData } from '../context/AppDataContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { EditorialButton } from './ui/EditorialButton';
import { MetaPill } from './ui/MetaPill';

export type ContextPanelTarget =
  | {
      kind: 'verb';
      verb: VerbRecord;
      textoId: string;
      oracionId: string | null;
      oracionOriginal: string;
      textoTitulo?: string;
    }
  | {
      kind: 'unknown';
      word: string;
      textoId: string;
      oracionId: string;
      oracionOriginal: string;
    };

export interface SpeechActionBridge {
  available: boolean;
  unavailableReason: string | null;
  status: 'idle' | 'playing' | 'paused' | 'error';
  activeSpeechId: string | null;
  errorMessage: string | null;
  speak: (text: string, speechId: string) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

interface ContextPanelProps {
  target: ContextPanelTarget | null;
  triggerElement?: HTMLElement | null;
  speech?: SpeechActionBridge;
  renderYouGlish?: (query: string) => ReactNode;
  onClose: () => void;
}

type DictionaryState = 'idle' | 'loading' | 'ready' | 'not-found' | 'offline';

export function ContextPanel({
  target,
  triggerElement = null,
  speech,
  renderYouGlish,
  onClose,
}: ContextPanelProps) {
  const {
    findDifficultMatch,
    markAsDifficult,
    unmarkDifficult,
    addToTextVocabulary,
    showNotice,
  } = useAppData();
  const isOnline = useOnlineStatus();
  const [showYouGlish, setShowYouGlish] = useState(false);
  const [savingDifficult, setSavingDifficult] = useState(false);
  const [dictState, setDictState] = useState<DictionaryState>('idle');
  const [dictResult, setDictResult] = useState<DictionaryLookupResult | null>(null);
  const [showAddVocab, setShowAddVocab] = useState(false);
  const [vocabTranslation, setVocabTranslation] = useState('');
  const [vocabLevel, setVocabLevel] = useState<CEFRLevel>('B1');
  const [vocabType, setVocabType] = useState<VocabType>('verb');
  const [savingVocab, setSavingVocab] = useState(false);
  const [addedToVocab, setAddedToVocab] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevTargetRef = useRef<ContextPanelTarget | null>(null);

  const targetKey = target
    ? target.kind === 'verb'
      ? `v:${target.verb.id}:${target.oracionOriginal}`
      : `u:${target.word}:${target.oracionOriginal}`
    : null;

  useEffect(() => {
    setShowYouGlish(false);
    setShowAddVocab(false);
    setVocabTranslation('');
    setVocabLevel('B1');
    setVocabType(target && target.kind === 'unknown' && target.word.includes(' ') ? 'expresion' : 'verb');
    setAddedToVocab(false);
  }, [targetKey]);

  // Pre-fill manual vocabulary translation once when dictionary lookup resolves
  useEffect(() => {
    if (dictResult?.translationEs) {
      setVocabTranslation((prev) => (prev.trim() ? prev : dictResult.translationEs ?? ''));
    }
  }, [dictResult]);

  // Automatic online dictionary lookup for words not present in imported JSON
  useEffect(() => {
    if (!target || target.kind !== 'unknown') {
      setDictState('idle');
      setDictResult(null);
      return;
    }

    if (!isOnline) {
      setDictState('offline');
      setDictResult(null);
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    setDictState('loading');
    setDictResult(null);

    void lookupOnlineDictionary(target.word, controller.signal)
      .then((result) => {
        if (cancelled) return;
        if (result) {
          setDictResult(result);
          setDictState('ready');
        } else {
          setDictResult(null);
          setDictState('not-found');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setDictResult(null);
        setDictState('not-found');
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [target, isOnline]);

  useEffect(() => {
    if (target) {
      closeBtnRef.current?.focus();
    } else if (prevTargetRef.current && triggerElement) {
      triggerElement.focus();
    }
    prevTargetRef.current = target;
  }, [target, triggerElement]);

  useEffect(() => {
    if (!target) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const displayTerm = target.kind === 'verb' ? target.verb.verbo : target.word;
  const difficultRecord: DifficultWordRecord | undefined = findDifficultMatch(
    displayTerm,
    target.oracionOriginal
  );

  const termSpeechId = `panel-term-${targetKey}`;
  const isTermPlaying = speech?.activeSpeechId === termSpeechId && speech.status === 'playing';
  const isTermPaused = speech?.activeSpeechId === termSpeechId && speech.status === 'paused';

  const handleToggleDifficult = async () => {
    setSavingDifficult(true);
    try {
      if (difficultRecord) {
        await unmarkDifficult(difficultRecord.id);
      } else if (target.kind === 'verb') {
        await markAsDifficult({
          textoId: target.textoId,
          oracionId: target.oracionId,
          palabra: target.verb.verbo,
          oracionOriginal: target.oracionOriginal,
          traduccion: target.verb.es,
          tipo: target.verb.tipo,
          nivel: target.verb.nivel,
          ipa: target.verb.ipa,
        });
      } else {
        await markAsDifficult({
          textoId: target.textoId,
          oracionId: target.oracionId,
          palabra: target.word,
          oracionOriginal: target.oracionOriginal,
          traduccion: dictResult?.translationEs ?? '',
          tipo: null,
          nivel: null,
          ipa: dictResult?.ipa,
        });
      }
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo actualizar palabras difíciles.',
        'error'
      );
    } finally {
      setSavingDifficult(false);
    }
  };

  const handleSaveToVocabulary = async (event: FormEvent) => {
    event.preventDefault();
    if (target.kind !== 'unknown') return;
    const cleanEs = vocabTranslation.trim();
    if (!cleanEs) {
      showNotice('Escribe una traducción al español antes de añadirla al vocabulario.', 'error');
      return;
    }

    setSavingVocab(true);
    try {
      const examples = dictResult?.examples.slice(0, 2);
      await addToTextVocabulary(target.textoId, {
        verbo: target.word,
        es: cleanEs,
        nivel: vocabLevel,
        tipo: vocabType,
        ipa: dictResult?.ipa,
        ejemplos: examples && examples.length > 0 ? examples : undefined,
      });
      setAddedToVocab(true);
      setShowAddVocab(false);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo añadir la palabra al vocabulario.',
        'error'
      );
    } finally {
      setSavingVocab(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-end bg-[#24251F]/25 lg:items-stretch"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="context-panel-title"
        className="editorial-panel-shadow flex max-h-[88vh] w-full flex-col rounded-t-[6px] border-t border-[var(--hairline)] bg-[var(--bg-surface)] lg:h-full lg:max-h-none lg:max-w-[460px] lg:rounded-none lg:border-l lg:border-t-0"
      >
        {/* Dictionary-sheet Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] px-6 py-5">
          <div className="min-w-0">
            <h2
              id="context-panel-title"
              className="font-serif-editorial text-[1.75rem] font-medium leading-[1.15] text-[var(--ink)] break-words"
            >
              {displayTerm}
            </h2>

            {target.kind === 'verb' ? (
              <>
                <p className="mt-1.5 text-[1.05rem] font-medium text-[var(--olive)]">
                  {target.verb.es}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <MetaPill tone="neutral">{VOCAB_TYPE_LABELS[target.verb.tipo]}</MetaPill>
                  <MetaPill tone="olive">Nivel {target.verb.nivel}</MetaPill>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    {target.verb.ipa ? target.verb.ipa : 'No disponible'}
                  </span>
                </div>
              </>
            ) : (
              <>
                {dictResult?.translationEs ? (
                  <p className="mt-1.5 text-[1.05rem] font-medium text-[var(--olive)]">
                    {dictResult.translationEs}
                  </p>
                ) : null}

                {dictState === 'ready' && dictResult ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <MetaPill tone="neutral">Diccionario en línea</MetaPill>
                    {dictResult.resolvedWord.toLowerCase() !== target.word.toLowerCase() ? (
                      <MetaPill tone="olive">Forma base: {dictResult.resolvedWord}</MetaPill>
                    ) : null}
                    {dictResult.ipa ? (
                      <span className="font-mono text-xs text-[var(--ink-muted)]">
                        {dictResult.ipa}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </div>

          <EditorialButton
            ref={closeBtnRef}
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Cerrar panel de consulta"
            className="shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </EditorialButton>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Unknown word online dictionary lookup */}
          {target.kind === 'unknown' ? (
            <div className="space-y-4">
              {dictState === 'loading' ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2.5 rounded-[6px] bg-[var(--bg-paper)] px-4 py-3 text-xs text-[var(--ink-secondary)]"
                >
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--olive)]" aria-hidden="true" />
                  <span>
                    No existe una traducción importada en el texto. Buscando significado y ejemplos
                    en el diccionario...
                  </span>
                </div>
              ) : null}

              {dictState === 'offline' ? (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[6px] bg-[var(--bg-paper)] p-4 text-sm leading-relaxed text-[var(--ink-secondary)]"
                >
                  <WifiOff
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--attention)]"
                    aria-hidden="true"
                  />
                  <p>
                    No existe una traducción importada para esta palabra en el texto actual.
                    Conéctate a internet para consultar definiciones y ejemplos del diccionario en
                    línea.
                  </p>
                </div>
              ) : null}

              {dictState === 'not-found' ? (
                <div
                  role="note"
                  className="flex items-start gap-2.5 rounded-[6px] bg-[var(--bg-paper)] p-4 text-sm leading-relaxed text-[var(--ink-secondary)]"
                >
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <p>
                    No existe una traducción importada para esta palabra en el texto actual y no se
                    encontraron entradas en el diccionario en línea. Puedes escuchar su
                    pronunciación o guardarla en palabras difíciles.
                  </p>
                </div>
              ) : null}

              {dictState === 'ready' && dictResult ? (
                <>
                  {dictResult.meanings.length > 0 ? (
                    <div className="space-y-4">
                      <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                        Significado (diccionario)
                      </h3>
                      <div className="space-y-4">
                        {dictResult.meanings.map((group) => (
                          <div key={group.partOfSpeech} className="space-y-1.5">
                            <p className="text-xs font-medium text-[var(--olive)]">
                              {group.partOfSpeechEs}
                            </p>
                            <ul className="space-y-1.5 pl-4 list-disc text-[0.93rem] leading-[1.65] text-[var(--ink)]">
                              {group.definitions.map((def, idx) => (
                                <li key={idx}>{def.definition}</li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {dictResult.examples.length > 0 ? (
                    <div className="border-t border-[var(--hairline)] pt-5">
                      <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                        Oraciones de ejemplo
                      </h3>
                      <ul className="mt-2.5 space-y-2.5">
                        {dictResult.examples.map((example, idx) => (
                          <li
                            key={idx}
                            className="border-l border-[var(--hairline-strong)] pl-3.5 text-[0.92rem] leading-relaxed text-[var(--ink-secondary)]"
                          >
                            {example}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <p className="text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
                    No existe una traducción importada en el texto; esta definición orientativa
                    proviene de {dictResult.sourceLabel}. Comprueba siempre el sentido dentro de la
                    oración original.
                  </p>
                </>
              ) : null}
            </div>
          ) : null}

          <div className={target.kind === 'unknown' ? 'border-t border-[var(--hairline)] pt-5' : ''}>
            <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
              Oración original
            </h3>
            <blockquote className="mt-2 border-l-2 border-[var(--olive)] pl-4 text-[1rem] leading-[1.7] text-[var(--ink)]">
              {target.oracionOriginal}
            </blockquote>
            {target.kind === 'verb' && target.textoTitulo ? (
              <p className="mt-2 text-xs text-[var(--ink-muted)]">{target.textoTitulo}</p>
            ) : null}
          </div>

          {target.kind === 'verb' && target.verb.explicacion ? (
            <div className="border-t border-[var(--hairline)] pt-5">
              <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                Explicación contextual
              </h3>
              <p className="mt-2 text-[0.95rem] leading-[1.7] text-[var(--ink)]">
                {target.verb.explicacion}
              </p>
            </div>
          ) : null}

          {target.kind === 'verb' && target.verb.ejemplos && target.verb.ejemplos.length > 0 ? (
            <div className="border-t border-[var(--hairline)] pt-5">
              <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                Ejemplos de uso
              </h3>
              <ul className="mt-2.5 space-y-2.5">
                {target.verb.ejemplos.map((example, idx) => (
                  <li
                    key={idx}
                    className="border-l border-[var(--hairline-strong)] pl-3.5 text-[0.92rem] leading-relaxed text-[var(--ink-secondary)]"
                  >
                    {example}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Pronunciation & Difficult Save Actions */}
          <div className="space-y-3 border-t border-[var(--hairline)] pt-5">
            <div className="flex flex-wrap items-center gap-2">
              {speech ? (
                <>
                  {isTermPlaying ? (
                    <EditorialButton
                      variant="subtle"
                      onClick={speech.pause}
                      aria-label={`Pausar pronunciación de ${displayTerm}`}
                    >
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>Pausar</span>
                    </EditorialButton>
                  ) : isTermPaused ? (
                    <EditorialButton
                      variant="subtle"
                      onClick={speech.resume}
                      aria-label={`Reanudar pronunciación de ${displayTerm}`}
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Reanudar</span>
                    </EditorialButton>
                  ) : (
                    <EditorialButton
                      variant="secondary"
                      disabled={!speech.available}
                      onClick={() => speech.speak(displayTerm, termSpeechId)}
                      aria-label={`Escuchar pronunciación de ${displayTerm}`}
                    >
                      <Volume2 className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                      <span>Escuchar pronunciación</span>
                    </EditorialButton>
                  )}

                  {isTermPlaying || isTermPaused ? (
                    <EditorialButton
                      variant="ghost"
                      onClick={speech.stop}
                      aria-label="Detener reproducción"
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Detener</span>
                    </EditorialButton>
                  ) : null}
                </>
              ) : null}

              <EditorialButton
                variant={difficultRecord ? 'subtle' : 'primary'}
                disabled={savingDifficult}
                onClick={() => void handleToggleDifficult()}
              >
                {difficultRecord ? (
                  <>
                    <BookmarkCheck className="h-4 w-4 text-[var(--attention)]" aria-hidden="true" />
                    <span>Quitar de difíciles</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    <span>Guardar en difíciles</span>
                  </>
                )}
              </EditorialButton>

              {target.kind === 'unknown' ? (
                addedToVocab ? (
                  <EditorialButton variant="subtle" disabled>
                    <Check className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                    <span>Añadido a Vocabulario</span>
                  </EditorialButton>
                ) : (
                  <EditorialButton
                    variant="secondary"
                    onClick={() => {
                      if (!vocabTranslation.trim() && dictResult?.translationEs) {
                        setVocabTranslation(dictResult.translationEs);
                      }
                      setShowAddVocab((prev) => !prev);
                    }}
                    aria-expanded={showAddVocab}
                  >
                    <BookPlus className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                    <span>Añadir a Vocabulario</span>
                  </EditorialButton>
                )
              ) : null}
            </div>

            {target.kind === 'unknown' && showAddVocab && !addedToVocab ? (
              <form
                onSubmit={(e) => void handleSaveToVocabulary(e)}
                className="space-y-3 rounded-[6px] border border-[var(--hairline)] bg-[var(--bg-paper)] p-4"
              >
                <div className="space-y-1">
                  <label
                    htmlFor="panel-vocab-es"
                    className="block text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Traducción al español
                  </label>
                  <input
                    id="panel-vocab-es"
                    type="text"
                    required
                    value={vocabTranslation}
                    onChange={(e) => setVocabTranslation(e.target.value)}
                    placeholder="Ej. pizarra en blanco, superar..."
                    className="w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--olive)] focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="panel-vocab-type"
                      className="block text-xs font-medium text-[var(--ink-secondary)]"
                    >
                      Tipo
                    </label>
                    <select
                      id="panel-vocab-type"
                      value={vocabType}
                      onChange={(e) => setVocabType(e.target.value as VocabType)}
                      className="w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--olive)] focus:outline-none"
                    >
                      {VOCAB_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {VOCAB_TYPE_LABELS[type]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="panel-vocab-level"
                      className="block text-xs font-medium text-[var(--ink-secondary)]"
                    >
                      Nivel CEFR
                    </label>
                    <select
                      id="panel-vocab-level"
                      value={vocabLevel}
                      onChange={(e) => setVocabLevel(e.target.value as CEFRLevel)}
                      className="w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--olive)] focus:outline-none"
                    >
                      {CEFR_LEVELS.map((level) => (
                        <option key={level} value={level}>
                          {level}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <EditorialButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAddVocab(false)}
                  >
                    Cancelar
                  </EditorialButton>
                  <EditorialButton
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={savingVocab || !vocabTranslation.trim()}
                  >
                    {savingVocab ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <span>Guardar en Vocabulario</span>
                    )}
                  </EditorialButton>
                </div>
              </form>
            ) : null}

            {speech && !speech.available && speech.unavailableReason ? (
              <p role="status" className="text-xs text-[var(--attention-ink)]">
                {speech.unavailableReason}
              </p>
            ) : null}

            {speech && speech.status === 'error' && speech.errorMessage ? (
              <p role="alert" className="text-xs text-[var(--attention-ink)]">
                {speech.errorMessage}
              </p>
            ) : null}
          </div>

          {renderYouGlish ? (
            <div className="border-t border-[var(--hairline)] pt-5">
              {!showYouGlish ? (
                <EditorialButton
                  variant="secondary"
                  onClick={() => setShowYouGlish(true)}
                  aria-label={`Ver ejemplos reales en YouGlish para ${displayTerm}`}
                  className="w-full"
                >
                  <Youtube className="h-4 w-4 text-[var(--attention)]" aria-hidden="true" />
                  <span>Ver ejemplos en YouGlish</span>
                </EditorialButton>
              ) : (
                renderYouGlish(displayTerm)
              )}
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
