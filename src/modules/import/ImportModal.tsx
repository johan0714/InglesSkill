import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, CheckCircle2, FileJson, Upload, X } from 'lucide-react';
import type { TextRecord } from '../../types/domain';
import type { ImportedContentPayload, ValidationErrorItem } from '../../types/import';
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { useAppData } from '../../shared/context/AppDataContext';
import { parseAndValidateContentJson } from '../../utils/json-validator';
import { normalizeTextKey } from '../../utils/normalize';

interface ImportModalProps {
  open: boolean;
  replaceTarget?: TextRecord | null;
  onClose: () => void;
  onImported?: () => void;
}

export function ImportModal({
  open,
  replaceTarget = null,
  onClose,
  onImported,
}: ImportModalProps) {
  const { texts, importNewText, replaceExistingText, showNotice } = useAppData();
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [errors, setErrors] = useState<ValidationErrorItem[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [parsedPayload, setParsedPayload] = useState<ImportedContentPayload | null>(null);
  const [duplicateText, setDuplicateText] = useState<TextRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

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
      setRawJson('');
      setFileName(null);
      setErrors([]);
      setWarnings([]);
      setParsedPayload(null);
      setDuplicateText(null);
      setSubmitting(false);
    }
  }, [open]);

  if (!open) return null;

  const validateTextContent = (content: string) => {
    setRawJson(content);
    setDuplicateText(null);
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

  const handleConfirmImport = () => {
    const result = parseAndValidateContentJson(rawJson);
    setErrors(result.errors);
    setWarnings(result.warnings);
    if (!result.ok || !result.data) {
      setParsedPayload(null);
      return;
    }

    const payload = result.data;
    setParsedPayload(payload);

    if (replaceTarget) {
      void executeReplace(replaceTarget.id, payload);
      return;
    }

    const normalizedTitle = normalizeTextKey(payload.titulo);
    const matchingExisting = texts.find((t) => t.tituloNormalizado === normalizedTitle);
    if (matchingExisting) {
      setDuplicateText(matchingExisting);
      return;
    }

    void executeAdd(payload);
  };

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
              {replaceTarget ? `Reemplazar «${replaceTarget.titulo}»` : 'Importar texto en JSON'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink-secondary)]">
              {replaceTarget
                ? 'Las oraciones y el vocabulario anteriores se sustituirán. Tus palabras difíciles se conservarán intactas.'
                : 'Selecciona un archivo JSON con título, oraciones y vocabulario para añadirlo a tu biblioteca local.'}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Cerrar ventana de importación"
            className="rounded-[6px] p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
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

          {duplicateText && parsedPayload ? (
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
                  onClick={() => void executeReplace(duplicateText.id, parsedPayload)}
                >
                  Reemplazar existente
                </EditorialButton>
                <EditorialButton
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => void executeAdd(parsedPayload)}
                >
                  Añadir como nuevo
                </EditorialButton>
                <EditorialButton
                  variant="ghost"
                  disabled={submitting}
                  onClick={() => setDuplicateText(null)}
                >
                  Cancelar
                </EditorialButton>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[var(--hairline)] px-6 py-4">
          <EditorialButton variant="secondary" disabled={submitting} onClick={onClose}>
            Cancelar
          </EditorialButton>
          {!duplicateText ? (
            <EditorialButton
              variant="primary"
              disabled={submitting || rawJson.trim().length === 0}
              onClick={handleConfirmImport}
            >
              {submitting
                ? 'Importando...'
                : replaceTarget
                  ? 'Confirmar reemplazo'
                  : 'Importar texto'}
            </EditorialButton>
          ) : null}
        </div>
      </div>
    </div>
  );
}
