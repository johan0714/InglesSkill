import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileJson,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { extractCuratedVocabularyFromSentences } from '../../services/curated-cefr-lexicon';
import {
  enrichSubtitlesWithGemini,
  getStoredGeminiApiKey,
} from '../../services/gemini-enrichment';
import {
  groupSubtitleCuesIntoSentences,
  translateSentencesWithMyMemory,
} from '../../services/subtitle-importer';
import { normalizeYouTubeUrl } from '../../services/youtube';
import type { TextRecord } from '../../types/domain';
import type {
  ImportedContentPayload,
  ImportedSentenceInput,
  ImportedVerbInput,
  ValidationErrorItem,
} from '../../types/import';
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { useAppData } from '../../shared/context/AppDataContext';
import { useOnlineStatus } from '../../shared/hooks/useOnlineStatus';
import { parseAndValidateContentJson } from '../../utils/json-validator';
import { normalizeTextKey } from '../../utils/normalize';

interface ImportModalProps {
  open: boolean;
  replaceTarget?: TextRecord | null;
  onClose: () => void;
  onImported?: () => void;
}

type ImportTabMode = 'json' | 'srt';

export function ImportModal({
  open,
  replaceTarget = null,
  onClose,
  onImported,
}: ImportModalProps) {
  const { texts, importNewText, replaceExistingText, showNotice } = useAppData();
  const isOnline = useOnlineStatus();

  const [mode, setMode] = useState<ImportTabMode>('json');

  // JSON tab state
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationErrorItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [parsedPayload, setParsedPayload] = useState<ImportedContentPayload | null>(null);

  // SRT / Glasp tab state
  const [rawSubtitles, setRawSubtitles] = useState('');
  const [srtFileName, setSrtFileName] = useState<string | null>(null);
  const [srtTitle, setSrtTitle] = useState('');
  const [srtYoutubeUrl, setSrtYoutubeUrl] = useState('');
  const [autoTranslate, setAutoTranslate] = useState(true);
  const [srtError, setSrtError] = useState<string | null>(null);
  const [progressInfo, setProgressInfo] = useState<{ label: string; pct: number } | null>(null);

  const [duplicateText, setDuplicateText] = useState<TextRecord | null>(null);
  const [pendingPayload, setPendingPayload] = useState<ImportedContentPayload | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const srtFileInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const hasGeminiKey = useMemo(() => (open ? getStoredGeminiApiKey().length > 0 : false), [open]);

  const parsedSubtitles = useMemo(() => {
    if (!rawSubtitles.trim()) return null;
    return groupSubtitleCuesIntoSentences(rawSubtitles, {
      sourceFileName: srtFileName ?? undefined,
    });
  }, [rawSubtitles, srtFileName]);

  const curatedPreviewVerbs = useMemo(() => {
    if (!parsedSubtitles || parsedSubtitles.sentences.length === 0) return [];
    return extractCuratedVocabularyFromSentences(parsedSubtitles.sentences);
  }, [parsedSubtitles]);

  useEffect(() => {
    if (!open) return;
    closeBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
      setMode('json');
      setRawJson('');
      setFileName(null);
      setErrors([]);
      setWarnings([]);
      setParsedPayload(null);
      setRawSubtitles('');
      setSrtFileName(null);
      setSrtTitle('');
      setSrtYoutubeUrl('');
      setAutoTranslate(true);
      setSrtError(null);
      setProgressInfo(null);
      setDuplicateText(null);
      setPendingPayload(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const validateTextContent = (content: string) => {
    setRawJson(content);
    setDuplicateText(null);
    setPendingPayload(null);
    if (!content.trim()) {
      setErrors([]);
      setWarnings([]);
      setParsedPayload(null);
      return;
    }

    const result = parseAndValidateContentJson(content);
    setErrors(result.errors);
    setWarnings(result.warnings);
    setParsedPayload(result.ok && result.data ? result.data : null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    try {
      const content = await file.text();
      validateTextContent(content);
    } catch {
      setErrors([{ campo: 'archivo', motivo: 'No se pudo leer el archivo seleccionado.' }]);
      setParsedPayload(null);
    } finally {
      event.target.value = '';
    }
  };

  const handleSrtFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSrtError(null);
    setDuplicateText(null);
    setPendingPayload(null);
    try {
      const content = await file.text();
      setSrtFileName(file.name);
      setRawSubtitles(content);
      const preview = groupSubtitleCuesIntoSentences(content, { sourceFileName: file.name });
      if (preview.sentences.length === 0) {
        setSrtError(
          'No se detectaron subtítulos con marcas de tiempo válidas en ese archivo (.srt, .vtt o .txt de Glasp).'
        );
      } else {
        setSrtTitle((prev) => prev.trim() || preview.suggestedTitle);
      }
    } catch {
      setSrtError('No se pudo leer el archivo de subtítulos seleccionado.');
    } finally {
      event.target.value = '';
    }
  };

  const executeAdd = async (payload: ImportedContentPayload) => {
    setSubmitting(true);
    try {
      await importNewText(payload);
      onImported?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo importar el texto.';
      showNotice(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const executeReplace = async (targetId: string, payload: ImportedContentPayload) => {
    setSubmitting(true);
    try {
      await replaceExistingText(targetId, payload);
      onImported?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo reemplazar el texto.';
      showNotice(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const finalizePayload = (payload: ImportedContentPayload) => {
    if (replaceTarget) {
      void executeReplace(replaceTarget.id, payload);
      return;
    }

    const normalizedTitle = normalizeTextKey(payload.titulo);
    const matchingExisting = texts.find((t) => t.tituloNormalizado === normalizedTitle);
    if (matchingExisting) {
      setPendingPayload(payload);
      setDuplicateText(matchingExisting);
      return;
    }

    void executeAdd(payload);
  };

  const handleConfirmJsonImport = () => {
    const result = parseAndValidateContentJson(rawJson);
    setErrors(result.errors);
    setWarnings(result.warnings);
    if (!result.ok || !result.data) {
      setParsedPayload(null);
      return;
    }

    setParsedPayload(result.data);
    finalizePayload(result.data);
  };

  const handleConfirmSrtImport = async () => {
    setSrtError(null);
    if (!parsedSubtitles || parsedSubtitles.sentences.length === 0) {
      setSrtError(
        'Sube un archivo .srt / .vtt / .txt de Glasp o pega subtítulos con marcas de tiempo válidas.'
      );
      return;
    }

    const cleanTitle = srtTitle.trim() || parsedSubtitles.suggestedTitle;
    if (!cleanTitle) {
      setSrtError('Escribe un título para esta lectura.');
      return;
    }

    let normalizedYt: string | undefined;
    if (srtYoutubeUrl.trim()) {
      const cleanYt = normalizeYouTubeUrl(srtYoutubeUrl.trim());
      if (!cleanYt) {
        setSrtError(
          'El enlace de YouTube no es válido. Usa una URL como https://www.youtube.com/watch?v=... o déjalo vacío.'
        );
        return;
      }
      normalizedYt = cleanYt;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setProgressInfo({ label: 'Preparando oraciones y tiempos de karaoke...', pct: 8 });

    try {
      let translations: string[] = parsedSubtitles.sentences.map(() =>
        autoTranslate ? 'Sin traducción disponible' : 'Traducción oculta (importado desde subtítulos)'
      );
      let verbs: ImportedVerbInput[] = curatedPreviewVerbs;

      const geminiKey = getStoredGeminiApiKey();
      let usedGemini = false;

      if (geminiKey && isOnline) {
        try {
          const geminiRes = await enrichSubtitlesWithGemini(parsedSubtitles.sentences, geminiKey, {
            translate: autoTranslate,
            signal: controller.signal,
            onProgress: (label, done, total) => {
              const pct = Math.min(92, Math.round(12 + (done / Math.max(1, total)) * 80));
              setProgressInfo({ label, pct });
            },
          });
          if (autoTranslate) {
            translations = geminiRes.translations;
          }
          verbs = geminiRes.verbs;
          usedGemini = true;
        } catch (gemErr) {
          if (controller.signal.aborted) return;
          const detail = gemErr instanceof Error ? gemErr.message : 'Error de conexión';
          showNotice(
            `Gemini no respondió (${detail}). Se usó traducción automática y glosario curado A2–C1.`,
            'info'
          );
        }
      }

      if (!usedGemini && autoTranslate) {
        setProgressInfo({ label: 'Traduciendo oraciones al español...', pct: 15 });
        const trRes = await translateSentencesWithMyMemory(parsedSubtitles.sentences, {
          signal: controller.signal,
          onProgress: (done, total) => {
            const pct = Math.min(92, Math.round(15 + (done / Math.max(1, total)) * 77));
            setProgressInfo({
              label: `Traduciendo oraciones (${done} de ${total})...`,
              pct,
            });
          },
        });
        if (controller.signal.aborted) return;
        translations = trRes.translations;
      }

      setProgressInfo({ label: 'Organizando vocabulario por niveles CEFR...', pct: 96 });

      const oraciones: ImportedSentenceInput[] = parsedSubtitles.sentences.map((s, idx) => ({
        en: s.en,
        es: translations[idx] || 'Sin traducción disponible',
        parrafo: s.parrafo,
        inicio: s.inicio,
        fin: s.fin,
      }));

      const payload: ImportedContentPayload = {
        titulo: cleanTitle,
        ...(normalizedYt ? { youtubeUrl: normalizedYt } : {}),
        oraciones,
        verbos: verbs,
      };

      setProgressInfo(null);
      setSubmitting(false);
      finalizePayload(payload);
    } catch (err) {
      if (!controller.signal.aborted) {
        setSrtError(
          err instanceof Error ? err.message : 'No se pudieron procesar los subtítulos.'
        );
      }
      setProgressInfo(null);
      setSubmitting(false);
    } finally {
      abortRef.current = null;
    }
  };

  const activeDuplicatePayload = pendingPayload ?? parsedPayload;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24251F]/30 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-modal-title"
        className="editorial-dialog-shadow flex max-h-[90vh] w-full max-w-2xl flex-col rounded-[6px] border border-[var(--hairline)] bg-[var(--bg-surface)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--hairline)] px-6 py-5">
          <div>
            <h2
              id="import-modal-title"
              className="font-serif-editorial text-[1.4rem] font-medium leading-tight text-[var(--ink)]"
            >
              {replaceTarget
                ? `Reemplazar «${replaceTarget.titulo}»`
                : mode === 'srt'
                  ? 'Importar desde subtítulos (.srt / Glasp)'
                  : 'Importar texto en JSON'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {replaceTarget
                ? 'Las oraciones y el vocabulario anteriores se sustituirán. Tus palabras difíciles se conservarán intactas.'
                : mode === 'srt'
                  ? 'Sube un archivo .srt, .vtt o .txt de Glasp: se sincronizan automáticamente el karaoke, las traducciones y el vocabulario por niveles.'
                  : 'Selecciona un archivo JSON con título, oraciones y vocabulario para añadirlo a tu biblioteca local.'}
            </p>
          </div>
          <EditorialButton
            ref={closeBtnRef}
            variant="ghost"
            size="icon"
            disabled={submitting}
            onClick={onClose}
            aria-label="Cerrar ventana de importación"
            className="shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </EditorialButton>
        </div>

        {/* Mode switcher: JSON vs Subtitles (.srt / Glasp) */}
        <div
          role="tablist"
          aria-label="Formato de importación"
          className="flex flex-wrap items-center gap-2 border-b border-[var(--hairline)] bg-[var(--bg-paper)]/70 px-6 py-3"
        >
          <EditorialButton
            role="tab"
            aria-selected={mode === 'json'}
            variant={mode === 'json' ? 'primary' : 'ghost'}
            size="sm"
            disabled={submitting}
            onClick={() => {
              setMode('json');
              setDuplicateText(null);
              setPendingPayload(null);
            }}
          >
            <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Archivo JSON</span>
          </EditorialButton>

          <EditorialButton
            role="tab"
            aria-selected={mode === 'srt'}
            variant={mode === 'srt' ? 'primary' : 'ghost'}
            size="sm"
            disabled={submitting}
            onClick={() => {
              setMode('srt');
              setDuplicateText(null);
              setPendingPayload(null);
            }}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Desde subtítulos (.srt / Glasp)</span>
          </EditorialButton>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          {mode === 'json' ? (
            <>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="sr-only"
                  id="json-file-input"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <EditorialButton
                    variant="subtle"
                    disabled={submitting}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Seleccionar archivo JSON</span>
                  </EditorialButton>
                  {fileName ? (
                    <span className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-secondary)]">
                      <FileJson className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                      <span>{fileName}</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div>
                <label
                  htmlFor="json-textarea-input"
                  className="block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Contenido JSON (también puedes pegarlo directamente)
                </label>
                <textarea
                  id="json-textarea-input"
                  rows={8}
                  value={rawJson}
                  onChange={(e) => validateTextContent(e.target.value)}
                  placeholder='{"titulo": "...", "oraciones": [...], "verbos": [...]}'
                  spellCheck={false}
                  className="mt-2 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] p-3.5 font-mono text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              {errors.length > 0 ? (
                <div
                  role="alert"
                  className="rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-4 text-sm text-[var(--attention-ink)]"
                >
                  <div className="flex items-center gap-2 font-medium">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Se encontraron errores de validación</span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                    {errors.map((err, idx) => (
                      <li key={`${err.campo}-${idx}`}>
                        <strong className="font-semibold">{err.campo}:</strong> {err.motivo}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {warnings.length > 0 ? (
                <div
                  role="status"
                  className="rounded-[6px] bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--ink-secondary)]"
                >
                  {warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              ) : null}

              {parsedPayload && errors.length === 0 ? (
                <div
                  role="status"
                  className="rounded-[6px] border border-[var(--olive-border)] bg-[var(--olive-soft)] p-4 text-sm text-[var(--ink)]"
                >
                  <div className="flex items-center gap-2 font-medium text-[var(--olive)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Estructura válida lista para importar</span>
                  </div>
                  <dl className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Título</dt>
                      <dd className="font-medium text-[var(--ink)]">{parsedPayload.titulo}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Oraciones</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {parsedPayload.oraciones.length}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Vocabulario</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {parsedPayload.verbos.length}
                      </dd>
                    </div>
                  </dl>
                  {parsedPayload.youtubeUrl ? (
                    <p className="mt-2.5 text-xs text-[var(--olive)]">
                      Incluye video de YouTube vinculado
                      {parsedPayload.oraciones.some((o) => typeof o.inicio === 'number')
                        ? ' y marcas de tiempo en oraciones.'
                        : '.'}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div>
                <input
                  ref={srtFileInputRef}
                  type="file"
                  accept=".srt,.vtt,.txt,text/plain"
                  onChange={(e) => void handleSrtFileChange(e)}
                  className="sr-only"
                  id="srt-file-input"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <EditorialButton
                    variant="subtle"
                    disabled={submitting}
                    onClick={() => srtFileInputRef.current?.click()}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Subir .srt / .vtt / .txt</span>
                  </EditorialButton>
                  {srtFileName ? (
                    <span className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-secondary)]">
                      <FileText className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                      <span className="max-w-[34ch] truncate">{srtFileName}</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="srt-title-input"
                    className="block text-xs font-medium text-[var(--ink-muted)]"
                  >
                    Título de la lectura
                  </label>
                  <input
                    id="srt-title-input"
                    type="text"
                    disabled={submitting}
                    value={srtTitle}
                    onChange={(e) => {
                      setSrtTitle(e.target.value);
                      setSrtError(null);
                    }}
                    placeholder="Se completa automáticamente al subir el .srt"
                    className="mt-1.5 h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="srt-youtube-input"
                    className="block text-xs font-medium text-[var(--ink-muted)]"
                  >
                    Enlace de YouTube (opcional)
                  </label>
                  <input
                    id="srt-youtube-input"
                    type="url"
                    disabled={submitting}
                    value={srtYoutubeUrl}
                    onChange={(e) => {
                      setSrtYoutubeUrl(e.target.value);
                      setSrtError(null);
                    }}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="mt-1.5 h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="srt-textarea-input"
                  className="block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Contenido .srt / .vtt / transcripción con tiempos (Glasp o YouTube)
                </label>
                <textarea
                  id="srt-textarea-input"
                  rows={5}
                  disabled={submitting}
                  value={rawSubtitles}
                  onChange={(e) => {
                    setRawSubtitles(e.target.value);
                    setSrtError(null);
                    setDuplicateText(null);
                    setPendingPayload(null);
                  }}
                  placeholder={'1\n00:00:00,160 --> 00:00:02,320\nhey dude i\'m all right how are you'}
                  spellCheck={false}
                  className="mt-1.5 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-paper)] p-3 font-mono text-xs leading-relaxed text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              <div className="space-y-2 rounded-[6px] bg-[var(--bg-paper)] p-3.5 text-xs text-[var(--ink-secondary)]">
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[var(--ink)]">
                  <input
                    type="checkbox"
                    disabled={submitting || !isOnline}
                    checked={autoTranslate && isOnline}
                    onChange={(e) => setAutoTranslate(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[var(--btn-primary-bg)]"
                  />
                  <span>Traducir automáticamente las oraciones al español</span>
                </label>
                <p className="flex items-start gap-1.5 leading-relaxed text-[var(--ink-muted)]">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--btn-primary-bg)]" aria-hidden="true" />
                  <span>
                    {hasGeminiKey && isOnline
                      ? 'Clave personal de Gemini activa: traducirá con mayor naturalidad y clasificará vocabulario específico por niveles A1–C2.'
                      : 'Modo sin clave: agrupa tiempos exactos de karaoke, traduce en línea (MyMemory) y extrae automáticamente expresiones A2–C1 del glosario curado.'}
                  </span>
                </p>
              </div>

              {srtError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-3.5 text-xs text-[var(--attention-ink)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{srtError}</span>
                </div>
              ) : null}

              {parsedSubtitles && parsedSubtitles.sentences.length > 0 && !progressInfo ? (
                <div
                  role="status"
                  className="rounded-[6px] border border-[var(--olive-border)] bg-[var(--olive-soft)] p-4 text-sm text-[var(--ink)]"
                >
                  <div className="flex items-center gap-2 font-medium text-[var(--olive)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Subtítulos listos con sincronización exacta para karaoke</span>
                  </div>
                  <dl className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Oraciones</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {parsedSubtitles.sentences.length}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Párrafos</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {parsedSubtitles.sentences[parsedSubtitles.sentences.length - 1]?.parrafo ?? 1}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Pausas/aplausos</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {parsedSubtitles.pauses.length}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[var(--ink-secondary)]">Vocabulario A2–C1</dt>
                      <dd className="font-medium tabular-nums text-[var(--ink)]">
                        {curatedPreviewVerbs.length}
                        {hasGeminiKey && isOnline ? '+' : ''}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}

              {progressInfo ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="space-y-2 rounded-[6px] border border-[var(--btn-subtle-border)] bg-[var(--btn-subtle-bg)]/60 p-4 text-xs text-[var(--btn-subtle-ink)]"
                >
                  <div className="flex items-center justify-between gap-2 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>{progressInfo.label}</span>
                    </span>
                    <span className="tabular-nums">{progressInfo.pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full bg-[var(--btn-primary-bg)] transition-[width] duration-150"
                      style={{ width: `${progressInfo.pct}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </>
          )}

          {duplicateText && activeDuplicatePayload ? (
            <div
              role="alert"
              className="rounded-[6px] border border-[var(--attention)]/40 bg-[var(--bg-paper)] p-4"
            >
              <p className="font-medium text-[var(--ink)]">
                Ya existe un texto con el título «{duplicateText.titulo}»
              </p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Elige si deseas reemplazar el texto existente (conservando todas tus palabras
                difíciles) o añadirlo como un texto adicional.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <EditorialButton
                  variant="primary"
                  disabled={submitting}
                  onClick={() => void executeReplace(duplicateText.id, activeDuplicatePayload)}
                >
                  Reemplazar existente
                </EditorialButton>
                <EditorialButton
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => void executeAdd(activeDuplicatePayload)}
                >
                  Añadir como nuevo
                </EditorialButton>
                <EditorialButton
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => {
                    setDuplicateText(null);
                    setPendingPayload(null);
                  }}
                >
                  Cancelar
                </EditorialButton>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--hairline)] px-6 py-4">
          <EditorialButton
            variant="secondary"
            onClick={() => {
              if (submitting) {
                abortRef.current?.abort();
                setSubmitting(false);
                setProgressInfo(null);
                return;
              }
              onClose();
            }}
          >
            Cancelar
          </EditorialButton>
          {!duplicateText ? (
            mode === 'json' ? (
              <EditorialButton
                variant="primary"
                disabled={submitting || rawJson.trim().length === 0}
                onClick={handleConfirmJsonImport}
              >
                {submitting
                  ? 'Importando...'
                  : replaceTarget
                    ? 'Confirmar reemplazo'
                    : 'Importar texto'}
              </EditorialButton>
            ) : (
              <EditorialButton
                variant="primary"
                disabled={
                  submitting || !parsedSubtitles || parsedSubtitles.sentences.length === 0
                }
                onClick={() => void handleConfirmSrtImport()}
              >
                {submitting
                  ? 'Procesando subtítulos...'
                  : replaceTarget
                    ? 'Reemplazar desde subtítulos'
                    : 'Importar y organizar'}
              </EditorialButton>
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
