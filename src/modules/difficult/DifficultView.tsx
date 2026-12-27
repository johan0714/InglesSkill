import { useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  AlertCircle,
  Bookmark,
  Download,
  Search,
  StickyNote,
  Upload,
} from 'lucide-react';
import {
  createDifficultWordsExportPayload,
  downloadJsonFile,
  formatBackupDateForFilename,
} from '../../database/backup';
import {
  CEFR_LEVELS,
  VOCAB_TYPES,
  VOCAB_TYPE_LABELS,
  type CEFRLevel,
  type DifficultWordRecord,
  type VocabType,
} from '../../types/domain';
import type { ValidationErrorItem } from '../../types/import';
import type { SpeechActionBridge } from '../../shared/components/ContextPanel';
import { EmptyState } from '../../shared/components/EmptyState';
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { MetaPill } from '../../shared/components/ui/MetaPill';
import { PageHeader } from '../../shared/components/ui/PageHeader';
import { useAppData } from '../../shared/context/AppDataContext';
import { parseAndValidateDifficultWordsJson } from '../../utils/json-validator';
import { normalizeTextKey } from '../../utils/normalize';
import { DifficultDetailModal } from './DifficultDetailModal';

interface DifficultViewProps {
  speech?: SpeechActionBridge;
  renderYouGlish?: (query: string) => ReactNode;
}

type SortOption = 'date-desc' | 'date-asc' | 'alpha-asc' | 'alpha-desc';
type OriginFilter = 'all' | 'active' | 'deleted';

function formatSavedDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function DifficultView({ speech, renderYouGlish }: DifficultViewProps) {
  const { loading, difficultWords, importDifficultWords, showNotice } = useAppData();
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<CEFRLevel | 'all' | 'none'>('all');
  const [typeFilter, setTypeFilter] = useState<VocabType | 'all' | 'none'>('all');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('date-desc');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<ValidationErrorItem[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedRecord = useMemo<DifficultWordRecord | null>(
    () => difficultWords.find((d) => d.id === selectedId) ?? null,
    [difficultWords, selectedId]
  );

  const filteredList = useMemo(() => {
    const q = normalizeTextKey(search);
    const items = difficultWords.filter((item) => {
      if (levelFilter === 'none' && item.nivel !== null) return false;
      if (levelFilter !== 'all' && levelFilter !== 'none' && item.nivel !== levelFilter) {
        return false;
      }
      if (typeFilter === 'none' && item.tipo !== null) return false;
      if (typeFilter !== 'all' && typeFilter !== 'none' && item.tipo !== typeFilter) {
        return false;
      }
      const isDeletedOrigin = item.origenEliminado || item.textoId === null;
      if (originFilter === 'deleted' && !isDeletedOrigin) return false;
      if (originFilter === 'active' && isDeletedOrigin) return false;

      if (q) {
        const haystack = normalizeTextKey(
          `${item.palabra} ${item.traduccion} ${item.oracionOriginal} ${item.nota ?? ''}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    items.sort((a, b) => {
      switch (sortBy) {
        case 'date-desc':
          return b.guardadaEn.localeCompare(a.guardadaEn);
        case 'date-asc':
          return a.guardadaEn.localeCompare(b.guardadaEn);
        case 'alpha-asc':
          return a.palabra.localeCompare(b.palabra, 'en', { sensitivity: 'base' });
        case 'alpha-desc':
          return b.palabra.localeCompare(a.palabra, 'en', { sensitivity: 'base' });
      }
    });

    return items;
  }, [difficultWords, search, levelFilter, typeFilter, originFilter, sortBy]);

  const handleExport = async () => {
    try {
      const payload = await createDifficultWordsExportPayload();
      downloadJsonFile(payload, `palabras-dificiles-${formatBackupDateForFilename()}.json`);
      showNotice('Palabras difíciles exportadas en formato JSON.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'No se pudo exportar el archivo.', 'error');
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportErrors([]);
    try {
      const raw = await file.text();
      const validation = parseAndValidateDifficultWordsJson(raw);
      if (!validation.ok || !validation.data) {
        setImportErrors(validation.errors);
        return;
      }
      await importDifficultWords(validation.data);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudieron importar las palabras difíciles.',
        'error'
      );
    } finally {
      event.target.value = '';
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="py-16 text-center text-sm text-[var(--ink-muted)]"
      >
        Cargando palabras difíciles...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
        className="sr-only"
      />

      {difficultWords.length === 0 ? (
        <div className="space-y-4">
          <EmptyState
            icon={<Bookmark className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />}
            title="Aún no has guardado palabras difíciles"
            description="Mientras lees un texto o revisas el vocabulario, pulsa cualquier palabra o expresión y selecciona «Guardar en difíciles» para crear tu lista personal de repaso."
            action={
              <EditorialButton
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Importar lista JSON</span>
              </EditorialButton>
            }
          />

          {importErrors.length > 0 ? (
            <div
              role="alert"
              className="mx-auto max-w-lg rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-4 text-sm text-[var(--attention-ink)]"
            >
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>No se pudo importar el archivo</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {importErrors.map((e, i) => (
                  <li key={i}>
                    <strong>{e.campo}:</strong> {e.motivo}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <PageHeader
            title="Palabras difíciles"
            description={`${filteredList.length} de ${difficultWords.length} guardadas para repasar. Se conservan de forma independiente aunque elimines o reemplaces el texto original.`}
            actions={
              <>
                <EditorialButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleExport()}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exportar JSON</span>
                </EditorialButton>
                <EditorialButton
                  variant="subtle"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Importar JSON</span>
                </EditorialButton>
              </>
            }
          />

          {importErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-[6px] border border-[var(--attention)]/35 bg-[var(--attention-soft)] p-4 text-sm text-[var(--attention-ink)]"
            >
              <div className="flex items-center gap-2 font-medium">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Errores en el archivo de palabras difíciles</span>
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {importErrors.map((e, i) => (
                  <li key={i}>
                    <strong>{e.campo}:</strong> {e.motivo}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <label htmlFor="difficult-search" className="sr-only">
                  Buscar en palabras difíciles
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <input
                  id="difficult-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar palabra, oración o nota..."
                  className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
              </div>

              <div>
                <label htmlFor="difficult-level" className="sr-only">
                  Filtrar por nivel
                </label>
                <select
                  id="difficult-level"
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value as CEFRLevel | 'all' | 'none')}
                  className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="all">Todos los niveles</option>
                  {CEFR_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      Nivel {l}
                    </option>
                  ))}
                  <option value="none">Sin nivel</option>
                </select>
              </div>

              <div>
                <label htmlFor="difficult-type" className="sr-only">
                  Filtrar por tipo
                </label>
                <select
                  id="difficult-type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as VocabType | 'all' | 'none')}
                  className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="all">Todos los tipos</option>
                  {VOCAB_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {VOCAB_TYPE_LABELS[t]}
                    </option>
                  ))}
                  <option value="none">Sin clasificar</option>
                </select>
              </div>

              <div>
                <label htmlFor="difficult-sort" className="sr-only">
                  Ordenar palabras difíciles
                </label>
                <select
                  id="difficult-sort"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="date-desc">Más recientes</option>
                  <option value="date-asc">Más antiguas</option>
                  <option value="alpha-asc">Alfabético (A–Z)</option>
                  <option value="alpha-desc">Alfabético (Z–A)</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="mr-1 text-[var(--ink-muted)]">Origen:</span>
              {(
                [
                  ['all', 'Todas'],
                  ['active', 'De textos activos'],
                  ['deleted', 'De texto eliminado'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setOriginFilter(val)}
                  aria-pressed={originFilter === val}
                  className={`h-7 rounded-[4px] px-2.5 font-medium ${
                    originFilter === val
                      ? 'bg-[var(--olive-soft)] text-[var(--olive)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {filteredList.length === 0 ? (
            <div
              role="status"
              className="border-t border-[var(--hairline)] py-14 text-center text-sm text-[var(--ink-secondary)]"
            >
              No hay palabras difíciles que coincidan con tu búsqueda o filtros.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--hairline)] border-t border-b border-[var(--hairline)]">
              {filteredList.map((item) => {
                const isOrphan = item.origenEliminado || item.textoId === null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="block w-full rounded-[6px] px-2 py-5 -mx-2 text-left hover:bg-[var(--bg-surface)]/75"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="font-serif-editorial text-[1.2rem] font-medium text-[var(--ink)]">
                            {item.palabra}
                          </span>
                          <span className="text-[0.95rem] font-medium text-[var(--olive)]">
                            {item.traduccion || 'Sin traducción importada'}
                          </span>
                        </div>
                        <time
                          dateTime={item.guardadaEn}
                          className="text-xs tabular-nums text-[var(--ink-muted)]"
                        >
                          {formatSavedDate(item.guardadaEn)}
                        </time>
                      </div>

                      <p className="mt-2 text-[0.94rem] leading-relaxed text-[var(--ink-secondary)]">
                        {item.oracionOriginal}
                      </p>

                      {item.nota ? (
                        <p className="mt-2.5 flex items-start gap-1.5 text-xs text-[var(--ink-secondary)]">
                          <StickyNote
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--attention)]"
                            aria-hidden="true"
                          />
                          <span>{item.nota}</span>
                        </p>
                      ) : null}

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {item.tipo ? (
                          <MetaPill tone="neutral">{VOCAB_TYPE_LABELS[item.tipo]}</MetaPill>
                        ) : null}
                        {item.nivel ? <MetaPill tone="olive">{item.nivel}</MetaPill> : null}
                        {isOrphan ? (
                          <MetaPill tone="attention">Procedente de un texto eliminado</MetaPill>
                        ) : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      <DifficultDetailModal
        record={selectedRecord}
        speech={speech}
        renderYouGlish={renderYouGlish}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
}
