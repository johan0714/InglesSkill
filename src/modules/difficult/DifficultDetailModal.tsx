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
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { MetaPill } from '../../shared/components/ui/MetaPill';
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
        className="fixed inset-0 z-40 flex items-end justify-end bg-[#24251F]/25 lg:items-stretch"
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-labelledby="difficult-detail-title"
          className="editorial-panel-shadow flex max-h-[88vh] w-full flex-col rounded-t-[6px] border-t border-[var(--hairline)] bg-[var(--bg-surface)] lg:h-full lg:max-h-none lg:max-w-[460px] lg:rounded-none lg:border-l lg:border-t-0"
        >
          <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] px-6 py-5">
            <div className="min-w-0">
              <h2
                id="difficult-detail-title"
                className="font-serif-editorial text-[1.75rem] font-medium leading-[1.15] text-[var(--ink)] break-words"
              >
                {record.palabra}
              </h2>
              <p className="mt-1.5 text-[1.05rem] font-medium text-[var(--olive)]">
                {record.traduccion || 'Sin traducción importada'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <MetaPill tone="neutral">
                  {record.tipo ? VOCAB_TYPE_LABELS[record.tipo] : 'Sin clasificar'}
                </MetaPill>
                <MetaPill tone="olive">
                  {record.nivel ? `Nivel ${record.nivel}` : 'Nivel no especificado'}
                </MetaPill>
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  {record.ipa ? record.ipa : 'No disponible'}
                </span>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Cerrar detalle de palabra difícil"
              className="shrink-0 rounded-[6px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
            {isOrphan ? (
              <div className="flex items-center gap-2 rounded-[6px] bg-[var(--attention-soft)] px-3.5 py-2.5 text-xs text-[var(--attention-ink)]">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Procedente de un texto eliminado o reemplazado (registro independiente).</span>
              </div>
            ) : null}

            <div>
              <h3 className="font-sans text-[12px] font-medium text-[var(--ink-muted)]">
                Oración original
              </h3>
              <blockquote className="mt-2 border-l-2 border-[var(--olive)] pl-4 text-[1rem] leading-[1.7] text-[var(--ink)]">
                {record.oracionOriginal}
              </blockquote>
            </div>

            {speech ? (
              <div className="flex flex-wrap items-center gap-2">
                {isPlaying ? (
                  <EditorialButton
                    variant="subtle"
                    onClick={speech.pause}
                    aria-label={`Pausar pronunciación de ${record.palabra}`}
                  >
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    <span>Pausar</span>
                  </EditorialButton>
                ) : isPaused ? (
                  <EditorialButton
                    variant="subtle"
                    onClick={speech.resume}
                    aria-label={`Reanudar pronunciación de ${record.palabra}`}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Reanudar</span>
                  </EditorialButton>
                ) : (
                  <EditorialButton
                    variant="secondary"
                    disabled={!speech.available}
                    onClick={() => speech.speak(record.palabra, speechId)}
                    aria-label={`Escuchar pronunciación de ${record.palabra}`}
                  >
                    <Volume2 className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                    <span>Escuchar palabra</span>
                  </EditorialButton>
                )}

                <EditorialButton
                  variant="ghost"
                  disabled={!speech.available}
                  onClick={() => speech.speak(record.oracionOriginal, `difficult-sent-${record.id}`)}
                  aria-label="Escuchar oración original"
                >
                  <Volume2 className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                  <span>Escuchar oración</span>
                </EditorialButton>

                {isPlaying || isPaused ? (
                  <EditorialButton
                    variant="ghost"
                    onClick={speech.stop}
                    aria-label="Detener reproducción"
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Detener</span>
                  </EditorialButton>
                ) : null}
              </div>
            ) : null}

            <div className="border-t border-[var(--hairline)] pt-5">
              <label
                htmlFor="difficult-note-textarea"
                className="block text-[12px] font-medium text-[var(--ink-muted)]"
              >
                Nota personal
              </label>
              <textarea
                id="difficult-note-textarea"
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Añade un recordatorio de uso, ejemplo propio o truco de memoria..."
                className="mt-2 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] p-3 text-sm leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <div className="mt-2.5 flex justify-end">
                <EditorialButton
                  variant="primary"
                  size="sm"
                  disabled={savingNote || noteDraft.trim() === (record.nota ?? '')}
                  onClick={() => void handleSaveNote()}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{savingNote ? 'Guardando...' : 'Guardar nota'}</span>
                </EditorialButton>
              </div>
            </div>

            {renderYouGlish ? (
              <div className="border-t border-[var(--hairline)] pt-5">
                {!showYouGlish ? (
                  <EditorialButton
                    variant="secondary"
                    onClick={() => setShowYouGlish(true)}
                    aria-label={`Ver ejemplos en YouGlish para ${record.palabra}`}
                    className="w-full"
                  >
                    <Youtube className="h-4 w-4 text-[var(--attention)]" aria-hidden="true" />
                    <span>Ver ejemplos en YouGlish</span>
                  </EditorialButton>
                ) : (
                  renderYouGlish(record.palabra)
                )}
              </div>
            ) : null}

            <div className="border-t border-[var(--hairline)] pt-5">
              <EditorialButton
                variant="destructive"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Eliminar de palabras difíciles</span>
              </EditorialButton>
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`¿Eliminar «${record.palabra}»?`}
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
