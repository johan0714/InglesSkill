import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Info,
  Pause,
  Play,
  Square,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import {
  VOCAB_TYPE_LABELS,
  type DifficultWordRecord,
  type VerbRecord,
} from '../../types/domain';
import { useAppData } from '../context/AppDataContext';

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

export function ContextPanel({
  target,
  triggerElement = null,
  speech,
  renderYouGlish,
  onClose,
}: ContextPanelProps) {
  const { findDifficultMatch, markAsDifficult, unmarkDifficult, showNotice } = useAppData();
  const [showYouGlish, setShowYouGlish] = useState(false);
  const [savingDifficult, setSavingDifficult] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevTargetRef = useRef<ContextPanelTarget | null>(null);

  const targetKey = target
    ? target.kind === 'verb'
      ? `v:${target.verb.id}:${target.oracionOriginal}`
      : `u:${target.word}:${target.oracionOriginal}`
    : null;

  useEffect(() => {
    setShowYouGlish(false);
  }, [targetKey]);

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
          traduccion: '',
          tipo: null,
          nivel: null,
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

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-end bg-black/25 lg:items-stretch"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="context-panel-title"
        className="editorial-panel-shadow flex max-h-[88vh] w-full flex-col rounded-t-[6px] border-t border-[var(--border)] bg-[var(--bg-surface)] lg:max-h-none lg:h-full lg:max-w-[460px] lg:rounded-none lg:border-l lg:border-t-0"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="context-panel-title"
              className="font-serif-editorial text-[1.5625rem] font-semibold leading-tight text-[var(--ink)] break-words"
            >
              {displayTerm}
            </h2>
            {target.kind === 'verb' ? (
              <p className="mt-1 text-[1.05rem] font-medium text-[var(--accent)]">
                {target.verb.es}
              </p>
            ) : null}
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de consulta"
            className="shrink-0 rounded-[4px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
          {target.kind === 'verb' ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]">
                  Tipo: {VOCAB_TYPE_LABELS[target.verb.tipo]}
                </span>
                <span className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
                  Nivel {target.verb.nivel}
                </span>
              </div>

              <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-paper)] px-4 py-3">
                <p className="text-xs font-medium text-[var(--ink-muted)]">
                  Transcripción fonética (IPA)
                </p>
                <p className="mt-1 font-mono text-sm text-[var(--ink)]">
                  {target.verb.ipa ? target.verb.ipa : 'No disponible'}
                </p>
              </div>
            </>
          ) : (
            <div
              role="note"
              className="flex items-start gap-2.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 text-sm text-[var(--ink-muted)]"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <p>
                No existe una traducción importada para esta palabra en el texto actual. Puedes
                escuchar su pronunciación o guardarla en palabras difíciles para repasarla más
                tarde.
              </p>
            </div>
          )}

          <div>
            <h3 className="font-sans text-xs font-semibold text-[var(--ink-muted)]">
              Oración original
            </h3>
            <blockquote className="mt-1.5 border-l-2 border-[var(--accent)] pl-3.5 text-[0.98rem] leading-relaxed text-[var(--ink)]">
              {target.oracionOriginal}
            </blockquote>
            {target.kind === 'verb' && target.textoTitulo ? (
              <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                Texto: {target.textoTitulo}
              </p>
            ) : null}
          </div>

          {target.kind === 'verb' && target.verb.explicacion ? (
            <div>
              <h3 className="font-sans text-xs font-semibold text-[var(--ink-muted)]">
                Explicación contextual
              </h3>
              <p className="mt-1.5 text-[0.95rem] leading-relaxed text-[var(--ink)]">
                {target.verb.explicacion}
              </p>
            </div>
          ) : null}

          {target.kind === 'verb' && target.verb.ejemplos && target.verb.ejemplos.length > 0 ? (
            <div>
              <h3 className="font-sans text-xs font-semibold text-[var(--ink-muted)]">
                Ejemplos de uso
              </h3>
              <ul className="mt-2 space-y-2">
                {target.verb.ejemplos.map((example, idx) => (
                  <li
                    key={idx}
                    className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-paper)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--ink)]"
                  >
                    {example}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Pronunciation & Save Actions */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {speech ? (
                <>
                  {isTermPlaying ? (
                    <button
                      type="button"
                      onClick={speech.pause}
                      aria-label={`Pausar pronunciación de ${displayTerm}`}
                      className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-sm font-medium text-[var(--accent)]"
                    >
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>Pausar</span>
                    </button>
                  ) : isTermPaused ? (
                    <button
                      type="button"
                      onClick={speech.resume}
                      aria-label={`Reanudar pronunciación de ${displayTerm}`}
                      className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-sm font-medium text-[var(--accent)]"
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Reanudar</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!speech.available}
                      onClick={() => speech.speak(displayTerm, termSpeechId)}
                      aria-label={`Escuchar pronunciación de ${displayTerm}`}
                      className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Volume2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                      <span>Escuchar pronunciación</span>
                    </button>
                  )}

                  {isTermPlaying || isTermPaused ? (
                    <button
                      type="button"
                      onClick={speech.stop}
                      aria-label="Detener reproducción"
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
                    >
                      <Square className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Detener</span>
                    </button>
                  ) : null}
                </>
              ) : null}

              <button
                type="button"
                disabled={savingDifficult}
                onClick={() => void handleToggleDifficult()}
                className={`inline-flex items-center gap-2 rounded-[6px] px-3.5 py-2 text-sm font-medium disabled:opacity-50 ${
                  difficultRecord
                    ? 'border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[#dbece1]'
                    : 'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]'
                }`}
              >
                {difficultRecord ? (
                  <>
                    <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Quitar de difíciles</span>
                  </>
                ) : (
                  <>
                    <Bookmark className="h-4 w-4" aria-hidden="true" />
                    <span>Guardar en difíciles</span>
                  </>
                )}
              </button>
            </div>

            {speech && !speech.available && speech.unavailableReason ? (
              <p role="status" className="text-xs text-[var(--alert)]">
                {speech.unavailableReason}
              </p>
            ) : null}

            {speech && speech.status === 'error' && speech.errorMessage ? (
              <p role="alert" className="text-xs text-[var(--alert)]">
                {speech.errorMessage}
              </p>
            ) : null}
          </div>

          {target.kind === 'verb' && renderYouGlish ? (
            <div className="border-t border-[var(--border)] pt-4">
              {!showYouGlish ? (
                <button
                  type="button"
                  onClick={() => setShowYouGlish(true)}
                  aria-label={`Ver ejemplos reales en YouGlish para ${displayTerm}`}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
                >
                  <Youtube className="h-4 w-4 text-[var(--alert)]" aria-hidden="true" />
                  <span>Ver ejemplos en YouGlish</span>
                </button>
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
