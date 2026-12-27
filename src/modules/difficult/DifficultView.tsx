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
      downloadJsonFile(
        payload,
        `palabras-dificiles-${formatBackupDateForFilename()}.json`
      );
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
      <div role="status" aria-live="polite" className="py-12 text-center text-sm text-[var(--ink-muted)]">
        Cargando palabras difíciles...
      </div>
    );
  }

  return (
    <div className="space-y-6">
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
            icon={<Bookmark className="h-5 w-5" aria-hidden="true" />}
            title="Aún no has guardado palabras difíciles"
            description="Mientras lees un texto o revisas el vocabulario, pulsa cualquier palabra o expresión y selecciona «Guardar en difíciles» para crear tu lista personal de repaso."
            action={
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Importar lista JSON</span>
              </button>
            }
          />

          {importErrors.length > 0 ? (
            <div
              role="alert"
              className="mx-auto max-w-lg rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] p-4 text-sm text-[var(--alert)]"
            >
              <div className="flex items-center gap-2 font-semibold">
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
          <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div>
              <h1 className="font-serif-editorial text-[1.5625rem] font-semibold text-[var(--ink)]">
                Palabras difíciles
              </h1>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {filteredList.length} de {difficultWords.length} guardadas para repasar. Se
                conservan aunque elimines o reemplaces el texto original.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExport()}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Exportar JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-sm font-medium text-[var(--accent)] hover:bg-[#dbece1]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Importar JSON</span>
              </button>
            </div>
          </header>

          {importErrors.length > 0 ? (
            <div
              role="alert"
              className="rounded-[6px] border border-[var(--alert)] bg-[var(--alert-soft)] p-4 text-sm text-[var(--alert)]"
            >
              <div className="flex items-center gap-2 font-semibold">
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
                className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--ink)]"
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
                className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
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
                className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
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

            <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-1 lg:grid-cols-1">
              <label htmlFor="difficult-sort" className="sr-only">
                Ordenar palabras difíciles
              </label>
              <select
                id="difficult-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
              >
                <option value="date-desc">Más recientes</option>
                <option value="date-asc">Más antiguas</option>
                <option value="alpha-asc">Alfabético (A–Z)</option>
                <option value="alpha-desc">Alfabético (Z–A)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[var(--ink-muted)]">Origen:</span>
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
                className={`rounded-[4px] border px-2.5 py-1 font-medium ${
                  originFilter === val
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredList.length === 0 ? (
            <div
              role="status"
              className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-10 text-center text-sm text-[var(--ink-muted)]"
            >
              No hay palabras difíciles que coincidan con tu búsqueda o filtros.
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)]">
              {filteredList.map((item) => {
                const isOrphan = item.origenEliminado || item.textoId === null;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className="block w-full px-4 py-4 text-left hover:bg-[var(--bg-paper)]"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                          <span className="font-serif-editorial text-[1.125rem] font-semibold text-[var(--ink)]">
                            {item.palabra}
                          </span>
                          <span className="text-sm font-medium text-[var(--accent)]">
                            {item.traduccion || 'Sin traducción importada'}
                          </span>
                        </div>
                        <time
                          dateTime={item.guardadaEn}
                          className="text-xs text-[var(--ink-muted)]"
                        >
                          {formatSavedDate(item.guardadaEn)}
                        </time>
                      </div>

                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--ink)]">
                        {item.oracionOriginal}
                      </p>

                      {item.nota ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--ink-muted)]">
                          <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                          <span>{item.nota}</span>
                        </p>
                      ) : null}

                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                        {item.tipo ? (
                          <span className="rounded-[4px] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--ink)]">
                            {VOCAB_TYPE_LABELS[item.tipo]}
                          </span>
                        ) : null}
                        {item.nivel ? (
                          <span className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent)]">
                            {item.nivel}
                          </span>
                        ) : null}
                        {isOrphan ? (
                          <span className="rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--ink-muted)]">
                            Procedente de un texto eliminado
                          </span>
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
