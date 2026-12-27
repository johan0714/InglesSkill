import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookOpen,
  Clock,
  Eye,
  EyeOff,
  FilePlus2,
  Pause,
  Play,
  RefreshCw,
  Square,
  Trash2,
  Volume2,
  Youtube,
} from 'lucide-react';
import type { SentenceRecord, TextRecord } from '../../types/domain';
import {
  findActiveSentenceIdAtTime,
  formatSecondsAsTimestamp,
  normalizeYouTubeUrl,
} from '../../services/youtube';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import {
  ContextPanel,
  type ContextPanelTarget,
  type SpeechActionBridge,
} from '../../shared/components/ContextPanel';
import { EmptyState } from '../../shared/components/EmptyState';
import { useAppData } from '../../shared/context/AppDataContext';
import { useOnlineStatus } from '../../shared/hooks/useOnlineStatus';
import {
  InteractiveSentence,
  type ActiveSelectionMarker,
} from './InteractiveSentence';
import {
  YouTubeStudyPlayer,
  type YouTubeStudyPlayerHandle,
} from './YouTubeStudyPlayer';

interface ReadingViewProps {
  onOpenImport: (replaceTarget?: TextRecord | null) => void;
  speech?: SpeechActionBridge;
  renderYouGlish?: (query: string) => ReactNode;
}

export function ReadingView({ onOpenImport, speech, renderYouGlish }: ReadingViewProps) {
  const {
    loading,
    texts,
    activeTextId,
    setActiveTextId,
    sentences,
    verbs,
    settings,
    updateSettings,
    removeText,
    setTextYouTubeUrl,
    showNotice,
  } = useAppData();

  const isOnline = useOnlineStatus();
  const [panelTarget, setPanelTarget] = useState<ContextPanelTarget | null>(null);
  const [activeMarker, setActiveMarker] = useState<ActiveSelectionMarker | null>(null);
  const [triggerEl, setTriggerEl] = useState<HTMLElement | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // YouTube study video link editor & optional sentence timestamp sync
  const [editingYtLink, setEditingYtLink] = useState(false);
  const [ytDraft, setYtDraft] = useState('');
  const [ytFormError, setYtFormError] = useState<string | null>(null);
  const [savingYt, setSavingYt] = useState(false);
  const [activeSyncedSentenceId, setActiveSyncedSentenceId] = useState<string | null>(null);
  const ytPlayerRef = useRef<YouTubeStudyPlayerHandle | null>(null);

  const activeText = useMemo(
    () => texts.find((t) => t.id === activeTextId) ?? texts[0] ?? null,
    [texts, activeTextId]
  );

  const activeSentences = useMemo(() => {
    if (!activeText) return [];
    return sentences
      .filter((s) => s.textoId === activeText.id)
      .sort((a, b) => a.parrafo - b.parrafo || a.orden - b.orden);
  }, [sentences, activeText]);

  const activeVerbs = useMemo(() => {
    if (!activeText) return [];
    return verbs.filter((v) => v.textoId === activeText.id);
  }, [verbs, activeText]);

  const hasSyncedSentences = useMemo(
    () => activeSentences.some((s) => typeof s.inicio === 'number'),
    [activeSentences]
  );

  useEffect(() => {
    setEditingYtLink(false);
    setYtFormError(null);
    setActiveSyncedSentenceId(null);
  }, [activeText?.id]);

  const handleOpenYtEditor = () => {
    setYtDraft(activeText?.youtubeUrl ?? '');
    setYtFormError(null);
    setEditingYtLink(true);
  };

  const handleSaveYtLink = async (event: FormEvent) => {
    event.preventDefault();
    if (!activeText) return;
    const trimmed = ytDraft.trim();
    if (!trimmed) {
      setYtFormError('Pega un enlace válido de YouTube (youtube.com/watch?v=... o youtu.be/...).');
      return;
    }
    const normalized = normalizeYouTubeUrl(trimmed);
    if (!normalized) {
      setYtFormError(
        'Enlace no reconocido. Usa una URL de YouTube válida, por ejemplo https://www.youtube.com/watch?v=...'
      );
      return;
    }

    setSavingYt(true);
    try {
      await setTextYouTubeUrl(activeText.id, normalized);
      setEditingYtLink(false);
      setYtFormError(null);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo guardar el enlace de YouTube.',
        'error'
      );
    } finally {
      setSavingYt(false);
    }
  };

  const handleRemoveYtLink = async () => {
    if (!activeText) return;
    try {
      await setTextYouTubeUrl(activeText.id, null);
      setActiveSyncedSentenceId(null);
      setEditingYtLink(false);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo quitar el video de YouTube.',
        'error'
      );
    }
  };

  const paragraphs = useMemo(() => {
    const groups = new Map<number, SentenceRecord[]>();
    for (const s of activeSentences) {
      const bucket = groups.get(s.parrafo);
      if (bucket) {
        bucket.push(s);
      } else {
        groups.set(s.parrafo, [s]);
      }
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [activeSentences]);

  const handleToggleTranslations = () => {
    void updateSettings({ ocultarTraducciones: !settings.ocultarTraducciones }).catch((err) => {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo guardar la preferencia.',
        'error'
      );
    });
  };

  const handleConfirmDelete = async () => {
    if (!activeText) return;
    setDeleting(true);
    try {
      await removeText(activeText.id);
      setPanelTarget(null);
      setActiveMarker(null);
      setConfirmDeleteOpen(false);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo eliminar el texto.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="py-12 text-center text-sm text-[var(--ink-muted)]">
        Cargando tu biblioteca local...
      </div>
    );
  }

  if (!activeText) {
    return (
      <EmptyState
        icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
        title="Todavía no has importado ningún texto"
        description="Importa un archivo JSON con oraciones en inglés, su traducción al español y el vocabulario clave para empezar a leer y estudiar en contexto."
        action={
          <button
            type="button"
            onClick={() => onOpenImport(null)}
            className="inline-flex items-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>Importar JSON</span>
          </button>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[68ch]">
      {/* Reading Controls Bar */}
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-5">
        {texts.length > 1 ? (
          <div>
            <label
              htmlFor="reading-text-selector"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              Texto seleccionado ({texts.length} disponibles)
            </label>
            <select
              id="reading-text-selector"
              value={activeText.id}
              onChange={(e) => {
                setActiveTextId(e.target.value);
                setPanelTarget(null);
                setActiveMarker(null);
              }}
              className="mt-1 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              {texts.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.titulo}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleTranslations}
              aria-pressed={settings.ocultarTraducciones}
              className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
            >
              {settings.ocultarTraducciones ? (
                <>
                  <Eye className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Mostrar traducciones</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                  <span>Ocultar traducciones</span>
                </>
              )}
            </button>

            {!activeText.youtubeUrl && !editingYtLink ? (
              <button
                type="button"
                onClick={handleOpenYtEditor}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
              >
                <Youtube className="h-4 w-4 text-[var(--alert)]" aria-hidden="true" />
                <span>Añadir video YouTube</span>
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenImport(null)}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <FilePlus2 className="h-4 w-4" aria-hidden="true" />
              <span>Importar JSON</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenImport(activeText)}
              aria-label={`Reemplazar el texto ${activeText.titulo}`}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reemplazar</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(true)}
              aria-label={`Eliminar el texto ${activeText.titulo}`}
              className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--alert)] hover:border-[var(--alert)] hover:bg-[var(--alert-soft)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Eliminar</span>
            </button>
          </div>
        </div>

        {speech && !speech.available && speech.unavailableReason ? (
          <p
            role="status"
            className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs text-[var(--ink-muted)]"
          >
            {speech.unavailableReason}
          </p>
        ) : null}

        {speech && speech.status === 'error' && speech.errorMessage ? (
          <p
            role="alert"
            className="rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] px-3.5 py-2 text-xs text-[var(--alert)]"
          >
            {speech.errorMessage}
          </p>
        ) : null}

        {editingYtLink ? (
          <form
            onSubmit={(e) => void handleSaveYtLink(e)}
            className="space-y-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5"
          >
            <label
              htmlFor="youtube-link-input"
              className="block text-xs font-semibold text-[var(--ink)]"
            >
              Enlace de YouTube para "{activeText.titulo}"
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="youtube-link-input"
                type="url"
                value={ytDraft}
                onChange={(e) => {
                  setYtDraft(e.target.value);
                  setYtFormError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=..."
                className="min-w-0 flex-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 py-1.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70"
              />
              <button
                type="submit"
                disabled={savingYt}
                className="rounded-[6px] bg-[var(--accent)] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savingYt ? 'Guardando...' : 'Guardar video'}
              </button>
              <button
                type="button"
                disabled={savingYt}
                onClick={() => {
                  setEditingYtLink(false);
                  setYtFormError(null);
                }}
                className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
              >
                Cancelar
              </button>
            </div>
            {ytFormError ? (
              <p role="alert" className="text-xs text-[var(--alert)]">
                {ytFormError}
              </p>
            ) : (
              <p className="text-xs text-[var(--ink-muted)]">
                Queda guardado en este dispositivo junto a este texto para escucharlo mientras lees.
              </p>
            )}
          </form>
        ) : null}
      </div>

      {/* Study YouTube Video Player (Option B + C) */}
      {activeText.youtubeUrl ? (
        <YouTubeStudyPlayer
          ref={ytPlayerRef}
          youtubeUrl={activeText.youtubeUrl}
          hasSyncedSentences={hasSyncedSentences}
          onTimeUpdate={(seconds) => {
            if (!hasSyncedSentences) return;
            setActiveSyncedSentenceId(findActiveSentenceIdAtTime(activeSentences, seconds));
          }}
          onEditLink={handleOpenYtEditor}
          onRemoveLink={() => void handleRemoveYtLink()}
        />
      ) : null}

      {/* Editorial Reading Canvas */}
      <article className="pt-7">
        <header className="mb-8">
          <h1 className="font-serif-editorial text-[1.953rem] font-semibold leading-tight text-[var(--ink)]">
            {activeText.titulo}
          </h1>
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Pulsa cualquier palabra o expresión subrayada para ver su significado en contexto y
            escuchar su pronunciación.
          </p>
        </header>

        <div className="space-y-9">
          {paragraphs.map(([paragraphNumber, items], pIndex) => (
            <section
              key={paragraphNumber}
              aria-label={`Párrafo ${paragraphNumber}`}
              className={pIndex > 0 ? 'border-t border-[var(--border)] pt-7' : ''}
            >
              <div className="space-y-5">
                {items.map((sentence) => {
                  const speechId = `sentence-${sentence.id}`;
                  const isPlaying =
                    speech?.activeSpeechId === speechId && speech.status === 'playing';
                  const isPaused =
                    speech?.activeSpeechId === speechId && speech.status === 'paused';
                  const isVideoSynced =
                    activeSyncedSentenceId !== null && activeSyncedSentenceId === sentence.id;
                  const canJumpInVideo =
                    Boolean(activeText.youtubeUrl) && typeof sentence.inicio === 'number';

                  return (
                    <div
                      key={sentence.id}
                      data-video-active={isVideoSynced ? 'true' : 'false'}
                      className={`group flex items-start gap-3 transition-colors ${
                        isVideoSynced
                          ? 'rounded-[4px] border-l-2 border-[var(--accent)] bg-[var(--accent-soft)]/45 py-1.5 pl-3 pr-2'
                          : ''
                      }`}
                    >
                      <div className="flex shrink-0 flex-col items-center gap-1 pt-1">
                        {isPlaying ? (
                          <button
                            type="button"
                            onClick={speech?.pause}
                            aria-label={`Pausar lectura de la oración: ${sentence.en}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          >
                            <Pause className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : isPaused ? (
                          <button
                            type="button"
                            onClick={speech?.resume}
                            aria-label={`Reanudar lectura de la oración: ${sentence.en}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                          >
                            <Play className="h-4 w-4" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!speech || !speech.available}
                            onClick={() => speech?.speak(sentence.en, speechId)}
                            aria-label={`Escuchar oración: ${sentence.en}`}
                            className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            <Volume2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        )}

                        {isPlaying || isPaused ? (
                          <button
                            type="button"
                            onClick={speech?.stop}
                            aria-label="Detener reproducción de la oración"
                            className="flex h-7 w-8 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--alert)]"
                          >
                            <Square className="h-3 w-3" aria-hidden="true" />
                          </button>
                        ) : null}

                        {canJumpInVideo && sentence.inicio !== undefined ? (
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() => ytPlayerRef.current?.seekToAndPlay(sentence.inicio!)}
                            aria-label={`Ir al minuto ${formatSecondsAsTimestamp(sentence.inicio)} en el video de YouTube`}
                            title="Ir a este momento en el video"
                            className="inline-flex items-center gap-0.5 rounded-[4px] border border-[var(--border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45"
                          >
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{formatSecondsAsTimestamp(sentence.inicio)}</span>
                          </button>
                        ) : null}
                      </div>

                      <div className="min-w-0 flex-1">
                        <InteractiveSentence
                          sentenceId={sentence.id}
                          text={sentence.en}
                          verbs={activeVerbs}
                          activeSelection={activeMarker}
                          onSelectVerb={(seg, el) => {
                            ytPlayerRef.current?.pauseForLookup();
                            setTriggerEl(el);
                            setActiveMarker({
                              sentenceId: sentence.id,
                              start: seg.start,
                              end: seg.end,
                            });
                            setPanelTarget({
                              kind: 'verb',
                              verb: seg.verb,
                              textoId: activeText.id,
                              oracionId: sentence.id,
                              oracionOriginal: sentence.en,
                              textoTitulo: activeText.titulo,
                            });
                          }}
                          onSelectPlainWord={(seg, el) => {
                            ytPlayerRef.current?.pauseForLookup();
                            setTriggerEl(el);
                            setActiveMarker({
                              sentenceId: sentence.id,
                              start: seg.start,
                              end: seg.end,
                            });
                            setPanelTarget({
                              kind: 'unknown',
                              word: seg.text,
                              textoId: activeText.id,
                              oracionId: sentence.id,
                              oracionOriginal: sentence.en,
                            });
                          }}
                        />

                        {!settings.ocultarTraducciones ? (
                          <p className="mt-1.5 text-[0.95rem] leading-relaxed text-[var(--ink-muted)]">
                            {sentence.es}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </article>

      <ContextPanel
        target={panelTarget}
        triggerElement={triggerEl}
        speech={speech}
        renderYouGlish={renderYouGlish}
        onClose={() => {
          setPanelTarget(null);
          setActiveMarker(null);
          ytPlayerRef.current?.resumeAfterLookup();
        }}
      />

      <ConfirmDialog
        open={confirmDeleteOpen}
        title={`¿Eliminar "${activeText.titulo}"?`}
        description="Se eliminarán este texto, sus oraciones y su vocabulario asociado. Todas las palabras que guardaste en «Palabras difíciles» se conservarán intactas."
        confirmLabel="Eliminar texto"
        danger
        busy={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
