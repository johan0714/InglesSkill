import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Download,
  Info,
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
  SPEECH_SPEEDS,
  YOUGLISH_ACCENTS,
  YOUGLISH_ACCENT_LABELS,
  type SpeechSpeed,
  type YouGlishAccent,
} from '../../types/domain';
import type { FullBackupPayload, FullBackupSummary, ValidationErrorItem } from '../../types/import';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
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
    <div className="mx-auto max-w-2xl space-y-8">
      <header className="border-b border-[var(--border)] pb-4">
        <h1 className="font-serif-editorial text-[1.5625rem] font-semibold text-[var(--ink)]">
          Configuración
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Ajusta tus preferencias de lectura, pronunciación y copias de seguridad locales.
        </p>
      </header>

      {/* Lectura */}
      <section aria-labelledby="settings-reading-heading" className="space-y-4">
        <h2
          id="settings-reading-heading"
          className="font-serif-editorial text-[1.15rem] font-semibold text-[var(--ink)]"
        >
          Lectura
        </h2>
        <div className="flex items-center justify-between gap-4 rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] px-4 py-3.5">
          <div>
            <p className="text-sm font-medium text-[var(--ink)]">Ocultar traducciones por defecto</p>
            <p className="text-xs text-[var(--ink-muted)]">
              Útil para practicar comprensión lectora antes de comprobar el significado en español.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.ocultarTraducciones}
            aria-label="Ocultar traducciones por defecto"
            onClick={() => void handleToggleTranslations()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
              settings.ocultarTraducciones
                ? 'border-[var(--accent)] bg-[var(--accent)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]'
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
      </section>

      {/* Pronunciación SpeechSynthesis */}
      <section aria-labelledby="settings-speech-heading" className="space-y-4 border-t border-[var(--border)] pt-6">
        <h2
          id="settings-speech-heading"
          className="font-serif-editorial text-[1.15rem] font-semibold text-[var(--ink)]"
        >
          Pronunciación (SpeechSynthesis)
        </h2>

        <div className="space-y-4 rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div>
            <label
              htmlFor="settings-voice-select"
              className="block text-sm font-medium text-[var(--ink)]"
            >
              Voz en inglés
            </label>
            {speech.voices.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <select
                  id="settings-voice-select"
                  value={speech.selectedVoice?.voiceURI ?? ''}
                  onChange={(e) => void handleVoiceChange(e.target.value)}
                  className="min-w-0 flex-1 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 py-2 text-sm text-[var(--ink)]"
                >
                  {speech.voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} — {v.regionLabel} ({v.lang})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() =>
                    speech.speak(
                      'I used to work as a painter and learned a lot.',
                      'settings-voice-preview'
                    )
                  }
                  aria-label="Probar voz seleccionada"
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
                >
                  <Volume2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                  <span>Probar</span>
                </button>
              </div>
            ) : (
              <p role="status" className="mt-1.5 text-xs text-[var(--alert)]">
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
              {SPEECH_SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => void handleSpeedChange(spd)}
                  aria-pressed={settings.velocidadVoz === spd}
                  className={`rounded-[6px] border px-3.5 py-1.5 text-sm font-medium ${
                    settings.velocidadVoz === spd
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                      : 'border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--ink)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* YouGlish */}
      <section aria-labelledby="settings-youglish-heading" className="space-y-4 border-t border-[var(--border)] pt-6">
        <h2
          id="settings-youglish-heading"
          className="font-serif-editorial text-[1.15rem] font-semibold text-[var(--ink)]"
        >
          YouGlish
        </h2>

        <div className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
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
            className="mt-1.5 w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-paper)] px-3 py-2 text-sm text-[var(--ink)] sm:max-w-xs"
          >
            {YOUGLISH_ACCENTS.map((acc) => (
              <option key={acc} value={acc}>
                {YOUGLISH_ACCENT_LABELS[acc]}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* Copias de seguridad y almacenamiento */}
      <section aria-labelledby="settings-backup-heading" className="space-y-4 border-t border-[var(--border)] pt-6">
        <h2
          id="settings-backup-heading"
          className="font-serif-editorial text-[1.15rem] font-semibold text-[var(--ink)]"
        >
          Almacenamiento y copias de seguridad
        </h2>

        <div className="space-y-4 rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-start gap-2.5 rounded-[6px] bg-[var(--bg-subtle)] p-3 text-xs leading-relaxed text-[var(--ink-muted)]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <p>
              Todos tus datos se guardan localmente en este navegador mediante IndexedDB (
              {texts.length} texto(s), {verbs.length} entrada(s) de vocabulario y{' '}
              {difficultWords.length} palabra(s) difícil(es)). IndexedDB{' '}
              <strong className="text-[var(--ink)]">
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
            <button
              type="button"
              onClick={() => void handleExportFullBackup()}
              className="inline-flex items-center gap-2 rounded-[6px] bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Exportar estado completo</span>
            </button>

            <button
              type="button"
              onClick={() => backupFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Importar respaldo completo</span>
            </button>
          </div>

          {backupErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] p-3.5 text-xs text-[var(--alert)]"
            >
              <div className="flex items-center gap-1.5 font-semibold">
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
      <section aria-labelledby="settings-danger-heading" className="space-y-3 border-t border-[var(--border)] pt-6">
        <h2
          id="settings-danger-heading"
          className="font-serif-editorial text-[1.15rem] font-semibold text-[var(--alert)]"
        >
          Eliminar todos los datos
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[var(--alert)]/40 bg-[var(--bg-surface)] p-4">
          <p className="max-w-md text-xs leading-relaxed text-[var(--ink-muted)]">
            Borra permanentemente todos los textos importados, oraciones, vocabulario, palabras
            difíciles y preferencias almacenadas en este navegador. Exporta un respaldo antes si
            deseas conservarlos.
          </p>
          <button
            type="button"
            onClick={() => setConfirmWipeOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--alert)] px-3.5 py-2 text-sm font-medium text-[var(--alert)] hover:bg-[var(--alert)] hover:text-white"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            <span>Eliminar todos los datos</span>
          </button>
        </div>
      </section>

      {/* Restore Backup Confirmation */}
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
          <div className="space-y-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg-paper)] p-3.5 text-sm">
            <p className="text-xs font-semibold text-[var(--ink-muted)]">
              Resumen de datos a importar
            </p>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <dt className="text-[var(--ink-muted)]">Textos</dt>
                <dd className="font-semibold text-[var(--ink)]">
                  {pendingBackup.summary.textsCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Oraciones</dt>
                <dd className="font-semibold text-[var(--ink)]">
                  {pendingBackup.summary.sentencesCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Vocabulario</dt>
                <dd className="font-semibold text-[var(--ink)]">
                  {pendingBackup.summary.verbsCount}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--ink-muted)]">Palabras difíciles</dt>
                <dd className="font-semibold text-[var(--ink)]">
                  {pendingBackup.summary.difficultWordsCount}
                </dd>
              </div>
            </dl>
            {pendingBackup.warnings.length > 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                {pendingBackup.warnings.join(' ')}
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>

      {/* Wipe All Data Confirmation */}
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
