import { useMemo } from 'react';
import {
  Plus,
  Search,
  Contrast,
  FilterX,
  Eye,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ApplicationItem,
  Competency,
  CriterionStatus,
  DeadlineFilter,
  EligibilityProfile,
  Opportunity,
  OpportunityFilters,
  OpportunityGroup,
  OpportunitySort,
  ThemePreference,
} from '../types';
import {
  DEADLINE_FILTER_LABELS,
  ELIGIBILITY_LABELS,
  evaluateEligibility,
  filterOpportunities,
  formatDateBr,
  getDeadlineStatus,
  GROUP_LABELS,
  SORT_LABELS,
  sortOpportunities,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge } from '../components/StatusBadge';

interface OpportunitiesViewProps {
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  profile: EligibilityProfile;
  filters: OpportunityFilters;
  onChangeFilters: (next: OpportunityFilters) => void;
  sortBy: OpportunitySort;
  onChangeSort: (next: OpportunitySort) => void;
  selectedId: string | null;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  theme: ThemePreference;
  onToggleTheme: () => void;
  onOpenCreate: (group?: OpportunityGroup) => void;
  onOpenEdit: (opp: Opportunity) => void;
  onInspect: (opp: Opportunity) => void;
  onDelete: (opp: Opportunity) => void;
}

export function OpportunitiesView({
  opportunities,
  applications,
  competencies,
  profile,
  filters,
  onChangeFilters,
  sortBy,
  onChangeSort,
  selectedId,
  searchInputRef,
  theme,
  onToggleTheme,
  onOpenCreate,
  onOpenEdit,
  onInspect,
  onDelete,
}: OpportunitiesViewProps) {
  const deadlineFilter: DeadlineFilter = filters.deadline || 'all';

  const visible = useMemo(() => {
    const filtered = filterOpportunities(opportunities, filters);
    return sortOpportunities(filtered, sortBy, profile);
  }, [opportunities, filters, sortBy, profile]);

  const groupCounts = useMemo(() => {
    const counts = { academico: 0, carreira: 0, beneficios: 0 };
    for (const o of opportunities) counts[o.group]++;
    return counts;
  }, [opportunities]);

  const eligibilityByOppId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateEligibility>>();
    for (const o of opportunities) map.set(o.id, evaluateEligibility(o.criteria));
    return map;
  }, [opportunities]);

  const appByOppId = useMemo(() => {
    const map = new Map<string, ApplicationItem>();
    for (const a of applications) {
      if (a.opportunityId && !map.has(a.opportunityId)) map.set(a.opportunityId, a);
    }
    return map;
  }, [applications]);

  const compsByOppId = useMemo(() => {
    const map = new Map<string, Competency[]>();
    for (const c of competencies) {
      for (const oid of c.linkedOpportunityIds) {
        const list = map.get(oid);
        if (list) list.push(c);
        else map.set(oid, [c]);
      }
    }
    return map;
  }, [competencies]);

  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.group !== 'all') {
    activeChips.push({
      key: 'group',
      label: `Grupo: ${GROUP_LABELS[filters.group]}`,
      clear: () => onChangeFilters({ ...filters, group: 'all' }),
    });
  }
  if (filters.eligibility !== 'all') {
    activeChips.push({
      key: 'eligibility',
      label: `Elegibilidade: ${ELIGIBILITY_LABELS[filters.eligibility]}`,
      clear: () => onChangeFilters({ ...filters, eligibility: 'all' }),
    });
  }
  if (deadlineFilter !== 'all') {
    activeChips.push({
      key: 'deadline',
      label: `Prazo: ${DEADLINE_FILTER_LABELS[deadlineFilter]}`,
      clear: () => onChangeFilters({ ...filters, deadline: 'all' }),
    });
  }
  if (filters.query.trim()) {
    activeChips.push({
      key: 'query',
      label: `Busca: "${filters.query.trim()}"`,
      clear: () => onChangeFilters({ ...filters, query: '' }),
    });
  }

  const clearFilters = () => {
    onChangeFilters({ group: 'all', eligibility: 'all', deadline: 'all', query: '' });
  };

  const titleLabel =
    filters.group === 'all'
      ? 'Oportunidades e Elegibilidade'
      : `Oportunidades — ${GROUP_LABELS[filters.group]}`;

  const themeToggleLabel =
    theme === 'dark'
      ? 'Alternar para modo claro'
      : theme === 'light'
        ? 'Alternar para modo escuro'
        : 'Alternar tema (atualmente seguindo o sistema)';

  return (
    <>
      {/* Compact Desktop Header */}
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            {titleLabel}
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Filtros por grupo, elegibilidade e prazo, com ordenação local e seleção preservada.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeToggleLabel}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            <Contrast className="w-4 h-4" aria-hidden="true" />
            <span>Tema</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCreate(filters.group === 'all' ? 'academico' : filters.group)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Nova oportunidade</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4">
        {/* Mobile Title + Primary CTA */}
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">{titleLabel}</h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Critérios por evidência e busca local.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenCreate(filters.group === 'all' ? 'academico' : filters.group)}
            aria-label="Nova oportunidade"
            className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shrink-0"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Group Filter Buttons */}
        <div className="no-print flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por grupo">
          {(
            [
              ['all', `Todos (${opportunities.length})`],
              ['academico', `Acadêmico (${groupCounts.academico})`],
              ['carreira', `Carreira e renda (${groupCounts.carreira})`],
              ['beneficios', `Benefícios (${groupCounts.beneficios})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              aria-pressed={filters.group === val}
              onClick={() => onChangeFilters({ ...filters, group: val })}
              className={`min-h-[40px] px-3 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                filters.group === val
                  ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                  : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Compact Filter & Sort Toolbar */}
        <div className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] gap-2">
            <label className="relative flex items-center">
              <span className="sr-only">Buscar oportunidades</span>
              <Search
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={filters.query}
                onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
                placeholder="Buscar título, fonte ou URL... (/)"
                className="w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-8 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs text-light-on-surface dark:text-dark-on-surface"
              />
              {filters.query && (
                <button
                  type="button"
                  onClick={() => onChangeFilters({ ...filters, query: '' })}
                  aria-label="Limpar busca"
                  className="absolute right-1.5 inline-flex items-center justify-center w-7 h-7 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </label>

            <label className="flex flex-col">
              <span className="sr-only">Filtrar por elegibilidade</span>
              <select
                aria-label="Filtrar por elegibilidade"
                value={filters.eligibility}
                onChange={(e) =>
                  onChangeFilters({ ...filters, eligibility: e.target.value as 'all' | CriterionStatus })
                }
                className="min-h-[44px] sm:min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                <option value="all">Elegibilidade: Todas</option>
                <option value="confirmado">Confirmado</option>
                <option value="desconhecido">Desconhecido (pendente)</option>
                <option value="incompativel">Incompatível</option>
              </select>
            </label>

            <label className="flex flex-col">
              <span className="sr-only">Filtrar por prazo</span>
              <select
                aria-label="Filtrar por prazo"
                value={deadlineFilter}
                onChange={(e) =>
                  onChangeFilters({ ...filters, deadline: e.target.value as DeadlineFilter })
                }
                className="min-h-[44px] sm:min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                {(Object.keys(DEADLINE_FILTER_LABELS) as DeadlineFilter[]).map((k) => (
                  <option key={k} value={k}>
                    {DEADLINE_FILTER_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col">
              <span className="sr-only">Ordenar oportunidades</span>
              <select
                aria-label="Ordenar oportunidades"
                value={sortBy}
                onChange={(e) => onChangeSort(e.target.value as OpportunitySort)}
                className="min-h-[44px] sm:min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                {(Object.keys(SORT_LABELS) as OpportunitySort[]).map((k) => (
                  <option key={k} value={k}>
                    Ordenar: {SORT_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Count + Removable Active Filter Chips */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              role="status"
              aria-live="polite"
              className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              {visible.length} de {opportunities.length} {opportunities.length === 1 ? 'oportunidade' : 'oportunidades'}
            </span>

            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.clear}
                    aria-label={`Remover filtro ${chip.label}`}
                    className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded border border-light-primary/30 dark:border-dark-primary/35 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-[11px] font-semibold hover:opacity-85"
                  >
                    <span>{chip.label}</span>
                    <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-[30px] px-2 text-xs font-semibold text-light-link dark:text-dark-link hover:underline"
                >
                  Limpar filtros
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Empty / No Results State */}
        {opportunities.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 text-center flex flex-col items-center gap-3">
            <h2 className="font-headline font-semibold text-[18px]">
              Nenhuma oportunidade cadastrada ainda
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Cadastre manualmente uma fonte oficial ou capture um link em Gerenciamento.
            </p>
            <button
              type="button"
              onClick={() => onOpenCreate('academico')}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
            >
              Nova oportunidade
            </button>
          </section>
        ) : visible.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 text-center flex flex-col items-center gap-3">
            <FilterX className="w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
            <h2 className="font-headline font-semibold text-[18px]">
              Sem resultados para estes filtros
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Remova um filtro acima ou limpe todos para voltar à lista completa.
            </p>
            <SpellingHint
              term={filters.query}
              candidates={() => filterOpportunities(opportunities, { ...filters, query: '' })}
              choose={(word) => onChangeFilters({ ...filters, query: word })}
            />
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
            >
              Limpar filtros
            </button>
          </section>
        ) : (
          <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <caption className="sr-only">
                Lista de oportunidades filtradas e ordenadas por {SORT_LABELS[sortBy]}
              </caption>
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Oportunidade e fonte
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Remuneração
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazo
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Vínculos
                  </th>
                  <th scope="col" className="no-print px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visible.map((opp) => {
                  const elig = eligibilityByOppId.get(opp.id) || evaluateEligibility(opp.criteria);
                  const linkedApp = appByOppId.get(opp.id);
                  const taskCount = linkedApp?.tasks.length || 0;
                  const linkedComps = compsByOppId.get(opp.id) || [];
                  const gapCount = linkedComps.filter((c) => c.status === 'lacuna').length;
                  const isSelected = selectedId === opp.id;
                  const ds = getDeadlineStatus(opp.deadline);

                  return (
                    <tr
                      key={opp.id}
                      aria-selected={isSelected}
                      className={`transition-colors ${
                        isSelected
                          ? 'bg-light-primary-container/35 dark:bg-dark-primary-container/35'
                          : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <button
                            type="button"
                            onClick={() => onInspect(opp)}
                            className="text-left font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface hover:text-light-link dark:hover:text-dark-link"
                          >
                            {opp.title}
                          </button>
                          <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {opp.sourceLabel} · Verif. {formatDateBr(opp.verifiedAt)}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <EligibilityBadge status={elig.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="text-[13px] text-light-on-surface dark:text-dark-on-surface">
                            {opp.remunerationText}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              opp.remunerationStatus === 'estimada'
                                ? 'text-light-warning dark:text-dark-warning'
                                : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
                            }`}
                          >
                            {opp.remunerationStatus === 'confirmada'
                              ? 'Confirmada'
                              : opp.remunerationStatus === 'estimada'
                                ? 'Estimada'
                                : 'Desconhecida'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-light-on-surface dark:text-dark-on-surface">
                            {formatDateBr(opp.deadline)}
                          </span>
                          {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                            <DeadlineBadge status={ds} />
                          )}
                        </div>
                        {opp.benefitDeadline && (
                          <span className="block text-[11px] font-semibold text-light-warning dark:text-dark-warning mt-0.5">
                            Benef.: {formatDateBr(opp.benefitDeadline)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                        {opp.group === 'beneficios'
                          ? 'Prazo separado'
                          : [
                              taskCount > 0 ? `${taskCount} ${taskCount === 1 ? 'tarefa' : 'tarefas'}` : null,
                              linkedComps.length > 0
                                ? gapCount > 0
                                  ? `${gapCount} ${gapCount === 1 ? 'lacuna' : 'lacunas'}`
                                  : `${linkedComps.length} ${linkedComps.length === 1 ? 'comp.' : 'comps.'}`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Manual'}
                      </td>
                      <td className="no-print px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onInspect(opp)}
                            aria-label={`Inspecionar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Eye className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEdit(opp)}
                            aria-label={`Editar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(opp)}
                            aria-label={`Excluir ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-error dark:hover:border-dark-error text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}

// Reutiliza palavras apenas enquanto o registro existir e o título não mudar.
const titleWords = new WeakMap<{ title: string }, { title: string; words: { word: string; key: string }[] }>();
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function suggestionWords(item: { title: string }) {
  const cached = titleWords.get(item);
  if (cached && cached.title === item.title) return cached.words;
  const words = item.title.split(/[\s,;:()!?–—]+/)
    .map(word => ({ word, key: fold(word) }))
    .filter(({ key }) => /^[a-z]{5,40}$/.test(key));
  if (item.title.length <= 256) titleWords.set(item, { title: item.title, words });
  return words;
}

// Sugestão opcional apenas para palavras inteiras. Não amplia a lista de resultados.
function SpellingHint({ term, candidates, choose }: {
  term: string;
  candidates: () => ReadonlyArray<{ title: string }>;
  choose: (word: string) => void;
}) {
  const query = fold(term.trim());
  if (!/^[a-z]{5,40}$/.test(query)) return null;

  function oneEdit(word: string) {
    if (Math.abs(word.length - query.length) > 1) return false;
    const [short, long] = word.length < query.length ? [word, query] : [query, word];
    let i = 0;
    while (i < short.length && short[i] === long[i]) i++;
    if (short.length !== long.length) return short.slice(i) === long.slice(i + 1);
    if (i === short.length) return false;
    return short.slice(i + 1) === long.slice(i + 1) ||
      (short[i] === long[i + 1] && short[i + 1] === long[i] && short.slice(i + 2) === long.slice(i + 2));
  }

  let suggestion = '';
  let suggestionKey = '';
  for (const item of candidates()) {
    for (const { word, key } of suggestionWords(item)) {
      if (!oneEdit(key)) continue;
      if (suggestion && suggestionKey !== key) return null;
      suggestionKey = key;
      suggestion = word;
    }
  }
  if (!suggestion) return null;
  return (
    <button type="button" className="min-h-[44px] px-3 underline underline-offset-4 rounded focus-visible:outline-2"
      onClick={() => choose(suggestion)}>
      Você quis dizer <strong>{suggestion}</strong>?
    </button>
  );
}
