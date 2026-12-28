import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowDownAZ,
  ArrowUpZA,
  Bookmark,
  BookmarkCheck,
  FilePlus2,
  Library,
  Loader2,
  Search,
  Sparkles,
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
import { EditorialButton } from '../../shared/components/ui/EditorialButton';
import { MetaPill } from '../../shared/components/ui/MetaPill';
import { PageHeader } from '../../shared/components/ui/PageHeader';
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
    extractVocabularyForTexts,
    showNotice,
  } = useAppData();

  const [search, setSearch] = useState('');
  const [selectedTextId, setSelectedTextId] = useState<string>('all');
  const [selectedLevel, setSelectedLevel] = useState<CEFRLevel | 'all'>('all');
  const [selectedType, setSelectedType] = useState<VocabType | 'all'>('all');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [extracting, setExtracting] = useState(false);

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

  const handleExtractVocabulary = async (targetId?: string) => {
    setExtracting(true);
    try {
      await extractVocabularyForTexts(targetId);
    } catch (err) {
      showNotice(
        err instanceof Error ? err.message : 'No se pudo extraer el vocabulario.',
        'error'
      );
    } finally {
      setExtracting(false);
    }
  };

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="py-16 text-center text-sm text-[var(--ink-muted)]"
      >
        Cargando vocabulario...
      </div>
    );
  }

  if (verbs.length === 0) {
    if (texts.length > 0) {
      return (
        <EmptyState
          icon={<Library className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />}
          title="Tus textos aún no tienen vocabulario extraído"
          description={`Tienes ${
            texts.length === 1 ? '1 texto cargado' : `${texts.length} textos cargados`
          } sin expresiones anotadas. Extrae automáticamente el vocabulario por niveles A2–C1 ahora mismo o importa otro archivo JSON / .srt.`}
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <EditorialButton
                variant="primary"
                disabled={extracting}
                onClick={() => void handleExtractVocabulary()}
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Extrayendo vocabulario...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Extraer vocabulario automáticamente</span>
                  </>
                )}
              </EditorialButton>
              <EditorialButton variant="secondary" disabled={extracting} onClick={onOpenImport}>
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>Importar JSON / .srt</span>
              </EditorialButton>
            </div>
          }
        />
      );
    }

    return (
      <EmptyState
        icon={<Library className="h-5 w-5" strokeWidth={1.65} aria-hidden="true" />}
        title="Tu vocabulario está vacío"
        description="Importa un archivo JSON o un archivo de subtítulos (.srt / Glasp) para consultarlo, filtrarlo por nivel y escucharlo desde aquí."
        action={
          <EditorialButton variant="primary" onClick={onOpenImport}>
            <FilePlus2 className="h-4 w-4" aria-hidden="true" />
            <span>Importar JSON / .srt</span>
          </EditorialButton>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <PageHeader
        title="Vocabulario"
        description={`${filteredVerbs.length} de ${verbs.length} elementos disponibles en todos tus textos.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <EditorialButton
              variant="subtle"
              size="sm"
              disabled={extracting}
              onClick={() =>
                void handleExtractVocabulary(selectedTextId !== 'all' ? selectedTextId : undefined)
              }
            >
              {extracting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Extrayendo...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Extraer vocabulario</span>
                </>
              )}
            </EditorialButton>

            <EditorialButton
              variant="secondary"
              size="sm"
              onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
              aria-label={sortDir === 'asc' ? 'Ordenar de Z a A' : 'Ordenar de A a Z'}
            >
              {sortDir === 'asc' ? (
                <>
                  <ArrowDownAZ className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                  <span>Orden A–Z</span>
                </>
              ) : (
                <>
                  <ArrowUpZA className="h-4 w-4 text-[var(--olive)]" aria-hidden="true" />
                  <span>Orden Z–A</span>
                </>
              )}
            </EditorialButton>
          </div>
        }
      />

      {/* Clean aligned filter bar */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-2">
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
            className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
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
            className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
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
            className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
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
            className="h-9 w-full rounded-[6px] border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink)]"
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
          className="space-y-3 border-t border-[var(--hairline)] py-14 text-center text-sm text-[var(--ink-secondary)]"
        >
          <p>No hay coincidencias con los filtros seleccionados.</p>
          {selectedTextId !== 'all' &&
          !search.trim() &&
          selectedLevel === 'all' &&
          selectedType === 'all' ? (
            <div>
              <EditorialButton
                variant="primary"
                size="sm"
                disabled={extracting}
                onClick={() => void handleExtractVocabulary(selectedTextId)}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {extracting ? 'Extrayendo vocabulario...' : 'Extraer vocabulario de este texto'}
                </span>
              </EditorialButton>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          {/* Open editorial glossary list (no outer card clutter) */}
          <ul className="divide-y divide-[var(--hairline)] border-t border-b border-[var(--hairline)]">
            {visibleItems.map(({ verb, textTitle }) => {
              const ctx = resolveContextSentence(verb);
              const isDifficult = Boolean(findDifficultMatch(verb.verbo, ctx.text));

              return (
                <li
                  key={verb.id}
                  className="group flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-[var(--bg-surface)]/70 px-2 -mx-2 rounded-[6px]"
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
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="font-serif-editorial text-[1.15rem] font-medium text-[var(--ink)]">
                        {verb.verbo}
                      </span>
                      <span className="text-[0.95rem] text-[var(--olive)]">{verb.es}</span>
                      {verb.ipa ? (
                        <span className="font-mono text-xs text-[var(--ink-muted)]">{verb.ipa}</span>
                      ) : null}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                      <MetaPill tone="neutral">{VOCAB_TYPE_LABELS[verb.tipo]}</MetaPill>
                      <MetaPill tone="olive">{verb.nivel}</MetaPill>
                      {textTitle ? (
                        <span className="max-w-[30ch] truncate text-[var(--ink-muted)]">
                          {textTitle}
                        </span>
                      ) : null}
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    {speech ? (
                      <EditorialButton
                        variant="ghost"
                        size="icon"
                        disabled={!speech.available}
                        onClick={() => speech.speak(verb.verbo, `vocab-${verb.id}`)}
                        aria-label={`Escuchar pronunciación de ${verb.verbo}`}
                      >
                        <Volume2 className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
                      </EditorialButton>
                    ) : null}

                    <EditorialButton
                      variant={isDifficult ? 'subtle' : 'ghost'}
                      size="icon"
                      onClick={() => void handleToggleDifficult(verb)}
                      aria-label={
                        isDifficult
                          ? `Quitar ${verb.verbo} de palabras difíciles`
                          : `Marcar ${verb.verbo} como difícil`
                      }
                      aria-pressed={isDifficult}
                      className={
                        isDifficult
                          ? '!border-[var(--attention)]/35 !bg-[var(--attention-soft)] !text-[var(--attention-ink)]'
                          : ''
                      }
                    >
                      {isDifficult ? (
                        <BookmarkCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
                      )}
                    </EditorialButton>
                  </div>
                </li>
              );
            })}
          </ul>

          {visibleCount < filteredVerbs.length ? (
            <div className="flex justify-center pt-2">
              <EditorialButton
                variant="secondary"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
              >
                Mostrar más ({filteredVerbs.length - visibleCount} restantes)
              </EditorialButton>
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
