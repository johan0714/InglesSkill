import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Bookmark,
  BookmarkCheck,
  FilePlus2,
  Library,
  Search,
  Volume2,
} from 'lucide-react';
import {
  CEFR_LEVELS,
  VOCAB_TYPES,
  VOCAB_TYPE_LABELS,
  type CEFRLevel,
  type VerbRecord,
  type VocabType,
} from '../../types/domain';
import {
  ContextPanel,
  type ContextPanelTarget,
  type SpeechActionBridge,
} from '../../shared/components/ContextPanel';
import { EmptyState } from '../../shared/components/EmptyState';
import { useAppData } from '../../shared/context/AppDataContext';
import { sentenceContainsVerb } from '../../utils/expression-matcher';
import { normalizeTextKey } from '../../utils/normalize';

interface VocabularyViewProps {
  onOpenImport: () => void;
  speech?: SpeechActionBridge;
  renderYouGlish?: (query: string) => ReactNode;
}

const PAGE_SIZE = 60;

export function VocabularyView({ onOpenImport, speech, renderYouGlish }: VocabularyViewProps) {
  const {
    loading,
    texts,
    sentences,
    verbs,
    findDifficultMatch,
    markAsDifficult,
    unmarkDifficult,
    showNotice,
  } = useAppData();

  const [search, setSearch] = useState('');
  const [selectedTextId, setSelectedTextId] = useState<string>('all');
  const [selectedLevel, setSelectedLevel] = useState<CEFRLevel | 'all'>('all');
  const [selectedType, setSelectedType] = useState<VocabType | 'all'>('all');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [panelTarget, setPanelTarget] = useState<ContextPanelTarget | null>(null);
  const [triggerEl, setTriggerEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [search, selectedTextId, selectedLevel, selectedType, sortDir]);

  const textTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of texts) map.set(t.id, t.titulo);
    return map;
  }, [texts]);

  const sentencesByText = useMemo(() => {
    const map = new Map<string, typeof sentences>();
    for (const s of sentences) {
      const list = map.get(s.textoId);
      if (list) list.push(s);
      else map.set(s.textoId, [s]);
    }
    return map;
  }, [sentences]);

  // Precomputed normalized fields for high performance with hundreds/thousands of records
  const indexedVerbs = useMemo(() => {
    return verbs.map((v) => ({
      verb: v,
      searchKey: `${v.verboNormalizado} ${normalizeTextKey(v.es)}`,
      sortKey: v.verboNormalizado,
      textTitle: textTitleMap.get(v.textoId) ?? '',
    }));
  }, [verbs, textTitleMap]);

  const filteredVerbs = useMemo(() => {
    const query = normalizeTextKey(search);
    const list = indexedVerbs.filter((item) => {
      if (selectedTextId !== 'all' && item.verb.textoId !== selectedTextId) return false;
      if (selectedLevel !== 'all' && item.verb.nivel !== selectedLevel) return false;
      if (selectedType !== 'all' && item.verb.tipo !== selectedType) return false;
      if (query && !item.searchKey.includes(query)) return false;
      return true;
    });

    list.sort((a, b) => {
      const cmp = a.sortKey.localeCompare(b.sortKey, 'en');
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [indexedVerbs, search, selectedTextId, selectedLevel, selectedType, sortDir]);

  const visibleItems = useMemo(
    () => filteredVerbs.slice(0, visibleCount),
    [filteredVerbs, visibleCount]
  );

  const resolveContextSentence = (verb: VerbRecord): { oracionId: string | null; text: string } => {
    const list = sentencesByText.get(verb.textoId) ?? [];
    const found = list.find((s) => sentenceContainsVerb(s.en, verb));
    if (found) return { oracionId: found.id, text: found.en };
    if (verb.ejemplos && verb.ejemplos[0]) {
      return { oracionId: null, text: verb.ejemplos[0] };
    }
    return {
      oracionId: null,
      text: list[0]?.en ?? verb.verbo,
    };
  };

  const handleToggleDifficult = async (verb: VerbRecord) => {
    const ctx = resolveContextSentence(verb);
    const existing = findDifficultMatch(verb.verbo, ctx.text);
    try {
      if (existing) {
        await unmarkDifficult(existing.id);
      } else {
        await markAsDifficult({
          textoId: verb.textoId,
          oracionId: ctx.oracionId,
          palabra: verb.verbo,
          oracionOriginal: ctx.text,
          traduccion: verb.es,
          tipo: verb.tipo,
          nivel: verb.nivel,
          ipa: verb.ipa,
        });
      }
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo actualizar palabras difíciles.',
        'error'
      );
    }
  };

  if (loading) {
    return (
      <div role="status" aria-live="polite" className="py-12 text-center text-sm text-[var(--ink-muted)]">
        Cargando vocabulario...
      </div>
    );
  }

  if (verbs.length === 0) {
    return (
      <EmptyState
        icon={<Library className="h-5 w-5" aria-hidden="true" />}
        title="Tu vocabulario está vacío"
        description="Importa un archivo JSON con textos y vocabulario para consultarlo, filtrarlo por nivel y escucharlo desde aquí."
        action={
          <button
            type="button"
            onClick={onOpenImport}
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
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="font-serif-editorial text-[1.5625rem] font-semibold text-[var(--ink)]">
            Vocabulario
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {filteredVerbs.length} de {verbs.length} elementos disponibles en todos tus textos.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
          aria-label={sortDir === 'asc' ? 'Ordenar de Z a A' : 'Ordenar de A a Z'}
          className="inline-flex items-center gap-1.5 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
        >
          {sortDir === 'asc' ? (
            <>
              <ArrowDownAZ className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Orden A–Z</span>
            </>
          ) : (
            <>
              <ArrowUpZA className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Orden Z–A</span>
            </>
          )}
        </button>
      </header>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <label htmlFor="vocab-search" className="sr-only">
            Buscar palabra o traducción
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <input
            id="vocab-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar palabra o traducción..."
            className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div>
          <label htmlFor="vocab-filter-text" className="sr-only">
            Filtrar por texto
          </label>
          <select
            id="vocab-filter-text"
            value={selectedTextId}
            onChange={(e) => setSelectedTextId(e.target.value)}
            className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
          >
            <option value="all">Todos los textos</option>
            {texts.map((t) => (
              <option key={t.id} value={t.id}>
                {t.titulo}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="vocab-filter-level" className="sr-only">
            Filtrar por nivel
          </label>
          <select
            id="vocab-filter-level"
            value={selectedLevel}
            onChange={(e) => setSelectedLevel(e.target.value as CEFRLevel | 'all')}
            className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
          >
            <option value="all">Todos los niveles</option>
            {CEFR_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>
                Nivel {lvl}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="vocab-filter-type" className="sr-only">
            Filtrar por tipo
          </label>
          <select
            id="vocab-filter-type"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as VocabType | 'all')}
            className="w-full rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--ink)]"
          >
            <option value="all">Todos los tipos</option>
            {VOCAB_TYPES.map((type) => (
              <option key={type} value={type}>
                {VOCAB_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filteredVerbs.length === 0 ? (
        <div
          role="status"
          className="rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] px-6 py-10 text-center text-sm text-[var(--ink-muted)]"
        >
          No hay coincidencias con los filtros seleccionados.
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[var(--border)] rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)]">
            {visibleItems.map(({ verb, textTitle }) => {
              const ctx = resolveContextSentence(verb);
              const isDifficult = Boolean(findDifficultMatch(verb.verbo, ctx.text));

              return (
                <li
                  key={verb.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 hover:bg-[var(--bg-paper)]"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      setTriggerEl(e.currentTarget);
                      setPanelTarget({
                        kind: 'verb',
                        verb,
                        textoId: verb.textoId,
                        oracionId: ctx.oracionId,
                        oracionOriginal: ctx.text,
                        textoTitulo: textTitle,
                      });
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className="font-serif-editorial text-[1.08rem] font-semibold text-[var(--ink)]">
                        {verb.verbo}
                      </span>
                      <span className="text-sm text-[var(--accent)]">{verb.es}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <span className="rounded-[4px] bg-[var(--bg-subtle)] px-2 py-0.5 font-medium text-[var(--ink)]">
                        {VOCAB_TYPE_LABELS[verb.tipo]}
                      </span>
                      <span className="rounded-[4px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent)]">
                        {verb.nivel}
                      </span>
                      {verb.ipa ? <span className="font-mono">{verb.ipa}</span> : null}
                      {textTitle ? <span className="truncate max-w-[24ch]">{textTitle}</span> : null}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {speech ? (
                      <button
                        type="button"
                        disabled={!speech.available}
                        onClick={() => speech.speak(verb.verbo, `vocab-${verb.id}`)}
                        aria-label={`Escuchar pronunciación de ${verb.verbo}`}
                        className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45"
                      >
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => void handleToggleDifficult(verb)}
                      aria-label={
                        isDifficult
                          ? `Quitar ${verb.verbo} de palabras difíciles`
                          : `Marcar ${verb.verbo} como difícil`
                      }
                      aria-pressed={isDifficult}
                      className={`flex h-8 w-8 items-center justify-center rounded-[6px] border ${
                        isDifficult
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                      }`}
                    >
                      {isDifficult ? (
                        <BookmarkCheck className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {visibleCount < filteredVerbs.length ? (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-subtle)]"
              >
                Mostrar más ({filteredVerbs.length - visibleCount} restantes)
              </button>
            </div>
          ) : null}
        </>
      )}

      <ContextPanel
        target={panelTarget}
        triggerElement={triggerEl}
        speech={speech}
        renderYouGlish={renderYouGlish}
        onClose={() => setPanelTarget(null)}
      />
    </div>
  );
}
