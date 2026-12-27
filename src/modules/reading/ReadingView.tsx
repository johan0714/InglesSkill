import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  BookOpen,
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
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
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
    findDifficultMatch,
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
      <div
        role="status"
        aria-live="polite"
        className="py-16 text-center text-sm text-[var(--ink-muted)]"
      >
        Cargando tu biblioteca local...
      </div>
    );
  }

  if (!activeText) {
    return (
      <EmptyState
        icon={<BookOpen className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />}
        title="Todavía no has importado ningún texto"
        description="Importa un archivo JSON con oraciones en inglés, su traducción al español y el vocabulario clave para empezar a leer y estudiar en contexto."
        action={
          <EditorialButton variant="primary" onClick={() => onOpenImport(null)}>
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>Importar JSON</span>
          </EditorialButton>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[66ch]">
      {/* Quiet Editorial Controls Strip with Clear 3-Tier Action Hierarchy */}
      <div className="space-y-4">
        {texts.length > 1 ? (
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            <label
              htmlFor="reading-text-selector"
              className="shrink-0 text-xs font-medium text-[var(--ink-muted)]"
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
              className="h-9 min-w-0 flex-1 rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
            >
              {texts.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.titulo}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-3 border-b border-[var(--hairline)] pb-4">
          {/* Reading view preferences (quiet ghost controls) */}
          <div className="flex flex-wrap items-center gap-1">
            <EditorialButton
              variant="ghost"
              size="sm"
              onClick={handleToggleTranslations}
              aria-pressed={settings.ocultarTraducciones}
            >
              {settings.ocultarTraducciones ? (
                <>
                  <Eye className="h-3.5 w-3.5 text-[var(--olive)]" aria-hidden="true" />
                  <span>Mostrar traducciones</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
                  <span>Ocultar traducciones</span>
                </>
              )}
            </EditorialButton>

            {!activeText.youtubeUrl && !editingYtLink ? (
              <EditorialButton variant="ghost" size="sm" onClick={handleOpenYtEditor}>
                <Youtube className="h-3.5 w-3.5 text-[var(--attention)]" aria-hidden="true" />
                <span>Añadir video YouTube</span>
              </EditorialButton>
            ) : null}
          </div>

          {/* Document actions: 1 primary, 1 secondary, 1 quiet destructive */}
          <div className="flex flex-wrap items-center gap-1.5">
            <EditorialButton variant="primary" size="sm" onClick={() => onOpenImport(null)}>
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Importar JSON</span>
            </EditorialButton>

            <EditorialButton
              variant="secondary"
              size="sm"
              onClick={() => onOpenImport(activeText)}
              aria-label={`Reemplazar el texto ${activeText.titulo}`}
            >
              <RefreshCw className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              <span>Reemplazar</span>
            </EditorialButton>

            <EditorialButton
              variant="destructive"
              size="sm"
              onClick={() => setConfirmDeleteOpen(true)}
              aria-label={`Eliminar el texto ${activeText.titulo}`}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Eliminar</span>
            </EditorialButton>
          </div>
        </div>

        {speech && !speech.available && speech.unavailableReason ? (
          <p
            role="status"
            className="rounded-[6px] bg-[var(--bg-subtle)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]"
          >
            {speech.unavailableReason}
          </p>
        ) : null}

        {speech && speech.status === 'error' && speech.errorMessage ? (
          <p
            role="alert"
            className="rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] px-4 py-2.5 text-xs text-[var(--attention-ink)]"
          >
            {speech.errorMessage}
          </p>
        ) : null}

        {editingYtLink ? (
          <form
            onSubmit={(e) => void handleSaveYtLink(e)}
            className="space-y-2.5 rounded-[6px] border border-[var(--hairline)] bg-[var(--bg-surface)] p-4"
          >
            <label
              htmlFor="youtube-link-input"
              className="block text-xs font-medium text-[var(--ink)]"
            >
              Enlace de YouTube para «{activeText.titulo}»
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
                className="h-9 min-w-0 flex-1 rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <EditorialButton type="submit" variant="primary" size="md" disabled={savingYt}>
                {savingYt ? 'Guardando...' : 'Guardar video'}
              </EditorialButton>
              <EditorialButton
                variant="ghost"
                size="md"
                disabled={savingYt}
                onClick={() => {
                  setEditingYtLink(false);
                  setYtFormError(null);
                }}
              >
                Cancelar
              </EditorialButton>
            </div>
            {ytFormError ? (
              <p role="alert" className="text-xs text-[var(--attention-ink)]">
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

      {/* Editorial Reading Canvas — Book-like Proportions & Typographic Hierarchy */}
      <article className="pt-9 pb-8 md:pt-12">
        <header className="mb-10 border-b border-[var(--hairline)] pb-7">
          <h1 className="font-serif-editorial text-[2rem] font-medium leading-[1.16] tracking-[-0.022em] text-[var(--ink)] sm:text-[2.35rem]">
            {activeText.titulo}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] text-[var(--ink-muted)]">
            <span>
              {paragraphs.length === 1 ? '1 párrafo' : `${paragraphs.length} párrafos`}
            </span>
            <span>
              {activeVerbs.length === 1
                ? '1 expresión anotada'
                : `${activeVerbs.length} expresiones anotadas`}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-3.5 rounded-full bg-[var(--olive)]/60"
              />
              <span>Vocabulario</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--attention)]"
              />
              <span>En difíciles</span>
            </span>
          </div>
        </header>

        <div className="space-y-12">
          {paragraphs.map(([paragraphNumber, items], pIndex) => (
            <section
              key={paragraphNumber}
              aria-label={`Párrafo ${paragraphNumber}`}
            >
              {pIndex > 0 ? (
                <div
                  aria-hidden="true"
                  className="mx-auto mb-10 h-px w-10 bg-[var(--hairline-strong)]"
                />
              ) : null}

              <div className="space-y-7">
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
                      className={`group flex items-start gap-3 sm:gap-4 transition-colors ${
                        isVideoSynced
                          ? 'rounded-[6px] border-l-2 border-[var(--olive)] bg-[var(--olive-soft)]/55 py-2 pl-3 pr-3'
                          : ''
                      }`}
                    >
                      {/* Margin-integrated quiet audio & timestamp controls */}
                      <div className="flex w-8 shrink-0 flex-col items-center gap-1 pt-1">
                        {isPlaying ? (
                          <button
                            type="button"
                            onClick={speech?.pause}
                            aria-label={`Pausar lectura de la oración: ${sentence.en}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--olive-soft)] text-[var(--olive)] hover:bg-[var(--olive-soft-strong)]"
                          >
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : isPaused ? (
                          <button
                            type="button"
                            onClick={speech?.resume}
                            aria-label={`Reanudar lectura de la oración: ${sentence.en}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--olive-soft)] text-[var(--olive)] hover:bg-[var(--olive-soft-strong)]"
                          >
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!speech || !speech.available}
                            onClick={() => speech?.speak(sentence.en, speechId)}
                            aria-label={`Escuchar oración: ${sentence.en}`}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)]/70 hover:bg-[var(--olive-soft)]/80 hover:text-[var(--olive)] group-hover:text-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <Volume2 className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
                          </button>
                        )}

                        {isPlaying || isPaused ? (
                          <button
                            type="button"
                            onClick={speech?.stop}
                            aria-label="Detener reproducción de la oración"
                            className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--attention-soft)] hover:text-[var(--attention-ink)]"
                          >
                            <Square className="h-2.5 w-2.5" aria-hidden="true" />
                          </button>
                        ) : null}

                        {canJumpInVideo && sentence.inicio !== undefined ? (
                          <button
                            type="button"
                            disabled={!isOnline}
                            onClick={() => ytPlayerRef.current?.seekToAndPlay(sentence.inicio!)}
                            aria-label={`Ir al minuto ${formatSecondsAsTimestamp(sentence.inicio)} en el video de YouTube`}
                            title="Ir a este momento en el video"
                            className="rounded-[4px] px-1 py-0.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)] hover:bg-[var(--olive-soft)] hover:text-[var(--olive)] disabled:opacity-35"
                          >
                            {formatSecondsAsTimestamp(sentence.inicio)}
                          </button>
                        ) : null}
                      </div>

                      <div className="min-w-0 flex-1">
                        <InteractiveSentence
                          sentenceId={sentence.id}
                          text={sentence.en}
                          verbs={activeVerbs}
                          activeSelection={activeMarker}
                          isSavedTerm={(term) => Boolean(findDifficultMatch(term, sentence.en))}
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
                          <p className="mt-2 text-[0.94rem] leading-[1.68] text-[var(--ink-secondary)]">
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
        title={`¿Eliminar «${activeText.titulo}»?`}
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
