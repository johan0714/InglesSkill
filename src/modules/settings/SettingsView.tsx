import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Download,
  Info,
  KeyRound,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  createFullBackupPayload,
  downloadJsonFile,
  formatBackupDateForFilename,
} from '../../database/backup';
import {
  getStoredGeminiApiKey,
  saveStoredGeminiApiKey,
} from '../../services/gemini-enrichment';
import {
  SPEECH_SPEEDS,
  YOUGLISH_ACCENTS,
  YOUGLISH_ACCENT_LABELS,
  type SpeechSpeed,
  type YouGlishAccent,
} from '../../types/domain';
import type { FullBackupPayload, FullBackupSummary, ValidationErrorItem } from '../../types/import';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { PageHeader } from '../../shared/components/ui/PageHeader';
import { useAppData } from '../../shared/context/AppDataContext';
import type { UseSpeechResult } from '../../shared/hooks/useSpeech';
import { parseAndValidateFullBackupJson } from '../../utils/json-validator';

interface SettingsViewProps {
  speech: UseSpeechResult;
}

export function SettingsView({ speech }: SettingsViewProps) {
  const {
    texts,
    verbs,
    difficultWords,
    settings,
    updateSettings,
    restoreBackup,
    wipeAllData,
    showNotice,
  } = useAppData();

  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [backupErrors, setBackupErrors] = useState<ValidationErrorItem[]>([]);
  const [pendingBackup, setPendingBackup] = useState<{
    payload: FullBackupPayload;
    summary: FullBackupSummary;
    warnings: string[];
  } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [confirmWipeOpen, setConfirmWipeOpen] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [geminiKeyDraft, setGeminiKeyDraft] = useState(() => getStoredGeminiApiKey());
  const [hasGeminiKey, setHasGeminiKey] = useState(() => getStoredGeminiApiKey().length > 0);

  const handleToggleTranslations = async () => {
    try {
      await updateSettings({ ocultarTraducciones: !settings.ocultarTraducciones });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo guardar el ajuste.', 'error');
    }
  };

  const handleVoiceChange = async (voiceURI: string) => {
    try {
      await updateSettings({ vozSeleccionada: voiceURI || null });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo guardar la voz.', 'error');
    }
  };

  const handleSpeedChange = async (velocidadVoz: SpeechSpeed) => {
    try {
      await updateSettings({ velocidadVoz });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo guardar la velocidad.', 'error');
    }
  };

  const handleAccentChange = async (acentoYouGlish: YouGlishAccent) => {
    try {
      await updateSettings({ acentoYouGlish });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo guardar el acento.', 'error');
    }
  };

  const handleExportFullBackup = async () => {
    try {
      const payload = await createFullBackupPayload();
      downloadJsonFile(payload, `respaldo-ingles-${formatBackupDateForFilename()}.json`);
      showNotice('Respaldo completo exportado en formato JSON.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo exportar el respaldo.', 'error');
    }
  };

  const handleSelectBackupFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBackupErrors([]);
    try {
      const raw = await file.text();
      const validation = parseAndValidateFullBackupJson(raw);
      if (!validation.ok || !validation.data) {
        setBackupErrors(validation.errors);
        return;
      }
      setPendingBackup({
        payload: validation.data.payload,
        summary: validation.data.summary,
        warnings: validation.warnings,
      });
    } catch {
      setBackupErrors([{ campo: 'archivo', motivo: 'No se pudo leer el archivo seleccionado.' }]);
    } finally {
      event.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingBackup) return;
    setRestoring(true);
    try {
      await restoreBackup(pendingBackup.payload);
      setPendingBackup(null);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo restaurar el respaldo completo.',
        'error'
      );
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmWipe = async () => {
    setWiping(true);
    try {
      await wipeAllData();
      setConfirmWipeOpen(false);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudieron eliminar los datos locales.',
        'error'
      );
    } finally {
      setWiping(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <PageHeader
        title="Configuración"
        description="Ajusta tus preferencias de lectura, pronunciación y copias de seguridad locales."
      />

      {/* Lectura */}
      <section
        aria-labelledby="settings-reading-heading"
        className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-reading-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]"
          >
            Lectura
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Controla cómo se presentan las traducciones al abrir un texto.
          </p>
        </div>

        <div className="md:col-span-2">
          <div className="flex items-start justify-between gap-4 py-1">
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">
                Ocultar traducciones por defecto
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                Útil para practicar comprensión lectora antes de comprobar el significado en español.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.ocultarTraducciones}
              aria-label="Ocultar traducciones por defecto"
              onClick={() => void handleToggleTranslations()}
              className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                settings.ocultarTraducciones
                  ? 'border-[var(--olive)] bg-[var(--olive)]'
                  : 'border-[var(--hairline-strong)] bg-[var(--bg-subtle)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                  settings.ocultarTraducciones ? 'translate-x-5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Pronunciación SpeechSynthesis */}
      <section
        aria-labelledby="settings-speech-heading"
        className="grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-8 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-speech-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]"
          >
            Pronunciación
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Voces disponibles en este dispositivo mediante SpeechSynthesis.
          </p>
        </div>

        <div className="space-y-6 md:col-span-2">
          <div>
            <label
              htmlFor="settings-voice-select"
              className="block text-sm font-medium text-[var(--ink)]"
            >
              Voz en inglés
            </label>
            {speech.voices.length > 0 ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  id="settings-voice-select"
                  value={speech.selectedVoice?.voiceURI ?? ''}
                  onChange={(e) => void handleVoiceChange(e.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
                >
                  {speech.voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} — {v.regionLabel} ({v.lang})
                    </option>
                  ))}
                </select>
                <EditorialButton
                  variant="secondary"
                  onClick={() =>
                    speech.speak(
                      'I used to work as a painter and learned a lot.',
                      'settings-voice-preview'
                    )
                  }
                  aria-label="Probar voz seleccionada"
                >
                  <Volume2 className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                  <span>Probar</span>
                </EditorialButton>
              </div>
            ) : (
              <p role="status" className="mt-2 text-xs text-[var(--attention-ink)]">
                {speech.unavailableReason ||
                  'No hay voces en inglés disponibles en este navegador o dispositivo.'}
              </p>
            )}
          </div>

          <div>
            <p className="text-sm font-medium text-[var(--ink)]">Velocidad de reproducción</p>
            <div
              role="group"
              aria-label="Seleccionar velocidad de reproducción"
              className="mt-2 flex flex-wrap gap-2"
            >
              {SPEECH_SPEEDS.map((spd) => {
                const active = settings.velocidadVoz === spd;
                return (
                  <EditorialButton
                    key={spd}
                    variant={active ? 'primary' : 'secondary'}
                    size="md"
                    onClick={() => void handleSpeedChange(spd)}
                    aria-pressed={active}
                    className="tabular-nums"
                  >
                    {spd}x
                  </EditorialButton>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* YouGlish */}
      <section
        aria-labelledby="settings-youglish-heading"
        className="grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-8 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-youglish-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]"
          >
            YouGlish
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Variante de inglés por defecto al consultar ejemplos reales.
          </p>
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="settings-youglish-accent"
            className="block text-sm font-medium text-[var(--ink)]"
          >
            Acento preferido para ejemplos reales
          </label>
          <select
            id="settings-youglish-accent"
            value={settings.acentoYouGlish}
            onChange={(e) => void handleAccentChange(e.target.value as YouGlishAccent)}
            className="mt-2 h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)] sm:max-w-xs"
          >
            {YOUGLISH_ACCENTS.map((acc) => (
              <option key={acc} value={acc}>
                {YOUGLISH_ACCENT_LABELS[acc]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Enriquecimiento opcional con Gemini al subir .srt */}
      <section
        aria-labelledby="settings-gemini-heading"
        className="grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-8 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-gemini-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]"
          >
            Subtítulos (.srt) y Gemini
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Opcional. Mejora traducciones y clasifica vocabulario específico por niveles A1–C2 al
            subir un archivo .srt.
          </p>
        </div>

        <div className="space-y-3 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="settings-gemini-key"
              className="block text-sm font-medium text-[var(--ink)]"
            >
              Clave personal de Gemini API (Google AI Studio)
            </label>
            <span
              className={`text-xs font-medium ${
                hasGeminiKey ? 'text-[var(--olive)]' : 'text-[var(--ink-muted)]'
              }`}
            >
              {hasGeminiKey ? 'Configurada en este dispositivo' : 'Sin clave (usa glosario curado)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              id="settings-gemini-key"
              type="password"
              autoComplete="off"
              value={geminiKeyDraft}
              onChange={(e) => setGeminiKeyDraft(e.target.value)}
              placeholder="AIza..."
              className="h-9 min-w-0 flex-1 rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            <EditorialButton
              variant="secondary"
              size="md"
              disabled={geminiKeyDraft.trim().length === 0}
              onClick={() => {
                saveStoredGeminiApiKey(geminiKeyDraft);
                setHasGeminiKey(true);
                showNotice('Clave personal de Gemini guardada solo en este dispositivo.');
              }}
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>Guardar clave</span>
            </EditorialButton>
            {hasGeminiKey ? (
              <EditorialButton
                variant="destructive"
                size="md"
                onClick={() => {
                  saveStoredGeminiApiKey('');
                  setGeminiKeyDraft('');
                  setHasGeminiKey(false);
                  showNotice('Clave personal de Gemini eliminada de este dispositivo.');
                }}
              >
                Quitar
              </EditorialButton>
            ) : null}
          </div>

          <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
            Se almacena únicamente en este navegador y{' '}
            <strong className="font-medium text-[var(--ink)]">
              nunca se incluye al exportar respaldos JSON
            </strong>
            . Sin clave, al subir un .srt la app funciona igualmente con tiempos exactos, traducción
            en línea y glosario curado A2–C1.
          </p>
        </div>
      </section>

      {/* Copias de seguridad y almacenamiento */}
      <section
        aria-labelledby="settings-backup-heading"
        className="grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-8 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-backup-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]"
          >
            Almacenamiento y copias de seguridad
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            {texts.length} texto(s), {verbs.length} vocablos y {difficultWords.length} difíciles
            guardados en este dispositivo.
          </p>
        </div>

        <div className="space-y-4 md:col-span-2">
          <div className="flex items-start gap-2.5 rounded-[6px] bg-[var(--bg-subtle)] p-3.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--olive)]" aria-hidden="true" />
            <p>
              Todos tus datos se guardan localmente en este navegador mediante IndexedDB. IndexedDB{' '}
              <strong className="font-medium text-[var(--ink)]">
                no garantiza copias de seguridad automáticas
              </strong>
              : exporta un respaldo JSON regularmente para proteger tu progreso o trasladarlo a otro
              navegador o dispositivo.
            </p>
          </div>

          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectBackupFile}
            className="sr-only"
          />

          <div className="flex flex-wrap gap-2.5">
            <EditorialButton variant="primary" onClick={() => void handleExportFullBackup()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Exportar estado completo</span>
            </EditorialButton>

            <EditorialButton
              variant="secondary"
              onClick={() => backupFileInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Importar respaldo completo</span>
            </EditorialButton>
          </div>

          {backupErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-3.5 text-xs text-[var(--attention-ink)]"
            >
              <div className="flex items-center gap-1.5 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>El archivo de respaldo no es válido y no se aplicó ningún cambio</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {backupErrors.map((e, i) => (
                  <li key={i}>
                    <strong>{e.campo}:</strong> {e.motivo}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>

      {/* Zona destructiva */}
      <section
        aria-labelledby="settings-danger-heading"
        className="grid grid-cols-1 gap-4 border-t border-[var(--hairline)] pt-8 md:grid-cols-3 md:gap-8"
      >
        <div>
          <h2
            id="settings-danger-heading"
            className="font-serif-editorial text-[1.15rem] font-medium text-[var(--attention-ink)]"
          >
            Eliminar todos los datos
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            Restablece por completo el almacenamiento local.
          </p>
        </div>

        <div className="space-y-3 md:col-span-2">
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Borra permanentemente todos los textos importados, oraciones, vocabulario, palabras
            difíciles y preferencias almacenadas en este navegador. Exporta un respaldo antes si
            deseas conservarlos.
          </p>
          <EditorialButton
            variant="destructive"
            onClick={() => setConfirmWipeOpen(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Eliminar todos los datos</span>
          </EditorialButton>
        </div>
      </section>

      <ConfirmDialog
        open={pendingBackup !== null}
        title="¿Restaurar respaldo completo?"
        description="Esta acción sustituirá los datos actuales de este navegador por el contenido del respaldo seleccionado."
        confirmLabel="Confirmar restauración"
        busy={restoring}
        onConfirm={() => void handleConfirmRestore()}
        onCancel={() => setPendingBackup(null)}
      >
        {pendingBackup ? (
          <div className="space-y-2 rounded-[6px] bg-[var(--bg-paper)] p-4 text-sm">
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              Resumen de datos a importar
            </p>
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[var(--ink-muted)]">Textos</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">
                  {pendingBackup.summary.textsCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Oraciones</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">
                  {pendingBackup.summary.sentencesCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Vocabulario</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">
                  {pendingBackup.summary.verbsCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Palabras difíciles</dt>
                <dd className="font-semibold tabular-nums text-[var(--ink)]">
                  {pendingBackup.summary.difficultWordsCount}
                </dd>
              </div>
            </dl>
            {pendingBackup.warnings.length > 0 ? (
              <p className="text-xs text-[var(--ink-secondary)]">
                {pendingBackup.warnings.join(' ')}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmWipeOpen}
        title="¿Eliminar todos los datos locales?"
        description="Se borrarán permanentemente todos tus textos, vocabulario, palabras difíciles, notas y configuración de este dispositivo. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar todo"
        danger
        busy={wiping}
        onConfirm={() => void handleConfirmWipe()}
        onCancel={() => setConfirmWipeOpen(false)}
      />
    </div>
  );
}
