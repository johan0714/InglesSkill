import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Pause,
  Play,
  Save,
  Square,
  Trash2,
  Volume2,
  X,
  Youtube,
} from 'lucide-react';
import {
  VOCAB_TYPE_LABELS,
  type DifficultWordRecord,
} from '../../types/domain';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import type { SpeechActionBridge } from '../../shared/components/ContextPanel';
import { useAppData } from '../../shared/context/AppDataContext';

interface DifficultDetailModalProps {
  record: DifficultWordRecord | null;
  speech?: SpeechActionBridge;
  renderYouGlish?: (query: string) => ReactNode;
  onClose: () => void;
}

export function DifficultDetailModal({
  record,
  speech,
  renderYouGlish,
  onClose,
}: DifficultDetailModalProps) {
  const { editDifficultNote, unmarkDifficult, showNotice } = useAppData();
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [showYouGlish, setShowYouGlish] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!record) return;
    setNoteDraft(record.nota ?? '');
    setShowYouGlish(false);
    setConfirmDelete(false);
    closeBtnRef.current?.focus();
  }, [record?.id]);

  useEffect(() => {
    if (!record || confirmDelete) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [record, confirmDelete, onClose]);

  if (!record) return null;

  const speechId = `difficult-term-${record.id}`;
  const isPlaying = speech?.activeSpeechId === speechId && speech.status === 'playing';
  const isPaused = speech?.activeSpeechId === speechId && speech.status === 'paused';
  const isOrphan = record.origenEliminado || record.textoId === null;

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      await editDifficultNote(record.id, noteDraft);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo guardar la nota.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await unmarkDifficult(record.id);
      setConfirmDelete(false);
      onClose();
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo eliminar el registro.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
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
          aria-labelledby="difficult-detail-title"
          className="editorial-panel-shadow flex max-h-[88vh] w-full flex-col rounded-t-[6px] border-t border-[var(--border)] bg-[var(--bg-surface)] lg:max-h-none lg:h-full lg:max-w-[460px] lg:rounded-none lg:border-l lg:border-t-0"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
            <div className="min-w-0">
              <h2
                id="difficult-detail-title"
                className="font-serif-editorial text-[1.5625rem] font-semibold leading-tight text-[var(--ink)] break-words"
              >
                {record.palabra}
              </h2>
              <p className="mt-1 text-[1.05rem] font-medium text-[var(--accent)]">
                {record.traduccion || 'Sin traducción importada'}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Cerrar detalle de palabra difícil"
              className="shrink-0 rounded-[4px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
            {isOrphan ? (
              <div className="flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--ink)]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--alert)]" aria-hidden="true" />
                <span>Procedente de un texto eliminado o reemplazado (registro independiente).</span>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink)]">
                Tipo: {record.tipo ? VOCAB_TYPE_LABELS[record.tipo] : 'Sin clasificar'}
              </span>
              <span className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">
                {record.nivel ? `Nivel ${record.nivel}` : 'Nivel no especificado'}
              </span>
            </div>

            <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-paper)] px-4 py-3">
              <p className="text-xs font-medium text-[var(--ink-muted)]">
                Transcripción fonética (IPA)
              </p>
              <p className="mt-1 font-mono text-sm text-[var(--ink)]">
                {record.ipa ? record.ipa : 'No disponible'}
              </p>
            </div>

            <div>
              <h3 className="font-sans text-xs font-semibold text-[var(--ink-muted)]">
                Oración original
              </h3>
              <blockquote className="mt-1.5 border-l-2 border-[var(--accent)] pl-3.5 text-[0.98rem] leading-relaxed text-[var(--ink)]">
                {record.oracionOriginal}
              </blockquote>
            </div>

            {/* Pronunciation controls */}
            {speech ? (
              <div className="flex flex-wrap items-center gap-2">
                {isPlaying ? (
                  <button
                    type="button"
                    onClick={speech.pause}
                    aria-label={`Pausar pronunciación de ${record.palabra}`}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-sm font-medium text-[var(--accent)]"
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pausar</span>
                  </button>
                ) : isPaused ? (
                  <button
                    type="button"
                    onClick={speech.resume}
                    aria-label={`Reanudar pronunciación de ${record.palabra}`}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-sm font-medium text-[var(--accent)]"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Reanudar</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!speech.available}
                    onClick={() => speech.speak(record.palabra, speechId)}
                    aria-label={`Escuchar pronunciación de ${record.palabra}`}
                    className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                  >
                    <Volume2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                    <span>Escuchar palabra</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={!speech.available}
                  onClick={() => speech.speak(record.oracionOriginal, `difficult-sent-${record.id}`)}
                  aria-label="Escuchar oración original"
                  className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
                >
                  <Volume2 className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                  <span>Escuchar oración</span>
                </button>

                {isPlaying || isPaused ? (
                  <button
                    type="button"
                    onClick={speech.stop}
                    aria-label="Detener reproducción"
                    className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] px-3 py-2 text-sm text-[var(--ink-muted)]"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Detener</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {/* Editable Note */}
            <div className="border-t border-[var(--border)] pt-4">
              <label
                htmlFor="difficult-note-textarea"
                className="block text-xs font-semibold text-[var(--ink-muted)]"
              >
                Nota personal
              </label>
              <textarea
                id="difficult-note-textarea"
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Añade un recordatorio de uso, ejemplo propio o truco de memoria..."
                className="mt-1.5 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] p-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70"
              />
              <div className="mt-2 flex justify-end">
                <button
                  type="button"
                  disabled={savingNote || noteDraft.trim() === (record.nota ?? '')}
                  onClick={() => void handleSaveNote()}
                  className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingNote ? 'Guardando...' : 'Guardar nota'}</span>
                </button>
              </div>
            </div>

            {/* YouGlish on demand */}
            {renderYouGlish ? (
              <div className="border-t border-[var(--border)] pt-4">
                {!showYouGlish ? (
                  <button
                    type="button"
                    onClick={() => setShowYouGlish(true)}
                    aria-label={`Ver ejemplos en YouGlish para ${record.palabra}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
                  >
                    <Youtube className="h-4 w-4 text-[var(--alert)]" aria-hidden="true" />
                    <span>Ver ejemplos en YouGlish</span>
                  </button>
                ) : (
                  renderYouGlish(record.palabra)
                )}
              </div>
            ) : null}

            {/* Delete */}
            <div className="border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--alert)] px-3.5 py-2 text-sm font-medium text-[var(--alert)] hover:bg-[var(--alert-soft)]"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Eliminar de palabras difíciles</span>
              </button>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`¿Eliminar "${record.palabra}"?`}
        description="Esta palabra difícil y su nota personal se eliminarán de tu lista de repaso."
        confirmLabel="Eliminar"
        danger
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
