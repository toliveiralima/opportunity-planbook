import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bookmark,
  BookmarkPlus,
  CheckCircle2,
  Columns3,
  Copy,
  Download,
  Eye,
  FileText,
  FilterX,
  HelpCircle,
  Layers,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ApplicationItem,
  ArchivedFilterMode,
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
  DISTRIBUTION_STAGE_LABELS,
  ELIGIBILITY_LABELS,
  evaluateEligibility,
  filterOpportunities,
  findDuplicateOpportunityPairs,
  formatDateBr,
  getDeadlineStatus,
  getTodayBrazilIso,
  GROUP_LABELS,
  isStaleVerification,
  normalizeTagInput,
  SORT_LABELS,
  sortOpportunities,
} from '../lib/domain';
import {
  BENEFIT_TEMPLATE_PRESETS,
  type BenefitTemplatePreset,
  generateOpportunitiesCsv,
  generateOpportunitiesMarkdown,
} from '../lib/exports';
import {
  createSavedFilterRecord,
  duplicateSavedFilterRecord,
  filtersMatchSaved,
  loadSavedFiltersFromStorage,
  persistSavedFiltersToStorage,
  type SavedOpportunityFilter,
  updateSavedFilterRecord,
} from '../lib/savedFilters';
import { DeadlineBadge, EligibilityBadge, WarningBadge } from '../components/StatusBadge';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { CompareOpportunitiesModal } from '../components/CompareOpportunitiesModal';
import { DuplicatesModal } from '../components/DuplicatesModal';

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
  onDuplicate: (opp: Opportunity) => void;
  onToggleFavorite: (opp: Opportunity) => void;
  onToggleArchive: (opp: Opportunity) => void;
  onBulkFavorite: (ids: string[], favorite: boolean) => void;
  onBulkArchive: (ids: string[], archived: boolean) => void;
  onBulkAddTag: (ids: string[], tag: string) => void;
  onVerifyToday: (opp: Opportunity) => void;
  onApplyBenefitPreset: (preset: BenefitTemplatePreset) => void;
  onInspect: (opp: Opportunity) => void;
  onDelete: (opp: Opportunity) => void;
  onNotify: (msg: string) => void;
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
  onDuplicate,
  onToggleFavorite,
  onToggleArchive,
  onBulkFavorite,
  onBulkArchive,
  onBulkAddTag,
  onVerifyToday,
  onApplyBenefitPreset,
  onInspect,
  onDelete,
  onNotify,
}: OpportunitiesViewProps) {
  const [presetsOpen, setPresetsOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [compareOpen, setCompareOpen] = useState(false);
  const [comparePair, setComparePair] = useState<Opportunity[] | null>(null);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [savedFilters, setSavedFilters] = useState<SavedOpportunityFilter[]>(() => {
    const res = loadSavedFiltersFromStorage();
    return res.filters;
  });
  const [savedFilterError, setSavedFilterError] = useState<string>(() => {
    const res = loadSavedFiltersFromStorage();
    return res.error || '';
  });
  const [filterEditorMode, setFilterEditorMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingFilterId, setEditingFilterId] = useState<string | null>(null);
  const [filterNameInput, setFilterNameInput] = useState('');
  const [confirmDeleteFilterId, setConfirmDeleteFilterId] = useState<string | null>(null);
  const today = getTodayBrazilIso();
  const deadlineFilter: DeadlineFilter = filters.deadline || 'all';
  const archivedMode: ArchivedFilterMode = filters.archivedMode || 'ativas';
  const stageBucket = filters.stageBucket && filters.stageBucket !== 'all' ? filters.stageBucket : null;

  const visible = useMemo(() => {
    const filtered = filterOpportunities(opportunities, filters, today, applications);
    return sortOpportunities(filtered, sortBy, profile, today);
  }, [opportunities, filters, today, applications, sortBy, profile]);

  const visibleSelectedIds = useMemo(() => {
    if (selectedIds.size === 0) return [];
    const out: string[] = [];
    for (const o of visible) {
      if (selectedIds.has(o.id)) out.push(o.id);
    }
    return out;
  }, [visible, selectedIds]);

  const allVisibleSelected = visible.length > 0 && visibleSelectedIds.length === visible.length;
  const selectedOpps = useMemo(() => {
    const idSet = new Set(visibleSelectedIds);
    return visible.filter((o) => idSet.has(o.id));
  }, [visible, visibleSelectedIds]);
  const hasUnfavoritedSelected = selectedOpps.some((o) => !o.favorite);
  const hasFavoritedSelected = selectedOpps.some((o) => o.favorite);
  const hasActiveSelected = selectedOpps.some((o) => !o.archived);
  const hasArchivedSelected = selectedOpps.some((o) => o.archived);

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visible.map((o) => o.id)));
    }
  };

  const clearSelection = () => setSelectedIds(new Set());

  const { groupCounts, activeTotal, archivedTotal, allTags } = useMemo(() => {
    const counts = { academico: 0, carreira: 0, beneficios: 0 };
    let active = 0;
    let archived = 0;
    const tagSet = new Set<string>();
    for (const o of opportunities) {
      if (o.archived) {
        archived++;
      } else {
        active++;
        counts[o.group]++;
      }
      for (const t of o.tags || []) {
        if (t.trim()) tagSet.add(t.trim());
      }
    }
    return {
      groupCounts: counts,
      activeTotal: active,
      archivedTotal: archived,
      allTags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [opportunities]);

  const duplicatePairs = useMemo(
    () => findDuplicateOpportunityPairs(opportunities),
    [opportunities],
  );

  const handleBulkTagSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeTagInput(bulkTagInput);
    if (!clean) {
      onNotify('Digite o nome de uma etiqueta antes de aplicar.');
      return;
    }
    onBulkAddTag(visibleSelectedIds, clean);
    setBulkTagInput('');
    clearSelection();
  };

  const activeSavedFilter = useMemo(
    () => savedFilters.find((sf) => filtersMatchSaved(filters, sortBy, sf)) || null,
    [savedFilters, filters, sortBy],
  );

  const commitSavedFilters = (next: SavedOpportunityFilter[]): boolean => {
    const res = persistSavedFiltersToStorage(next);
    if (!res.ok) {
      setSavedFilterError(res.message);
      onNotify(res.message);
      return false;
    }
    setSavedFilters(next);
    setSavedFilterError('');
    return true;
  };

  const openCreateSavedFilter = () => {
    setFilterEditorMode('create');
    setEditingFilterId(null);
    setFilterNameInput('');
    setConfirmDeleteFilterId(null);
    setSavedFilterError('');
  };

  const openEditSavedFilter = (sf: SavedOpportunityFilter) => {
    setFilterEditorMode('edit');
    setEditingFilterId(sf.id);
    setFilterNameInput(sf.name);
    setConfirmDeleteFilterId(null);
    setSavedFilterError('');
  };

  const handleSavedFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (filterEditorMode === 'edit' && editingFilterId) {
      const res = updateSavedFilterRecord(editingFilterId, filterNameInput, filters, sortBy, savedFilters);
      if (!res.ok) {
        setSavedFilterError(res.message);
        return;
      }
      if (commitSavedFilters(res.next)) {
        setFilterEditorMode('none');
        setEditingFilterId(null);
        setFilterNameInput('');
        onNotify(`Filtro "${res.item.name}" atualizado.`);
      }
      return;
    }
    const res = createSavedFilterRecord(filterNameInput, filters, sortBy, savedFilters);
    if (!res.ok) {
      setSavedFilterError(res.message);
      return;
    }
    if (commitSavedFilters(res.next)) {
      setFilterEditorMode('none');
      setFilterNameInput('');
      onNotify(`Filtro "${res.item.name}" salvo neste navegador.`);
    }
  };

  const handleApplySavedFilter = (sf: SavedOpportunityFilter) => {
    onChangeFilters({ ...sf.filters });
    onChangeSort(sf.sortBy);
    clearSelection();
    setConfirmDeleteFilterId(null);
    onNotify(`Filtro salvo "${sf.name}" aplicado.`);
  };

  const handleDuplicateSavedFilter = (id: string) => {
    const res = duplicateSavedFilterRecord(id, savedFilters);
    if (!res.ok) {
      setSavedFilterError(res.message);
      onNotify(res.message);
      return;
    }
    if (commitSavedFilters(res.next)) {
      onNotify(`Filtro duplicado como "${res.item.name}".`);
    }
  };

  const handleConfirmDeleteSavedFilter = (id: string) => {
    const target = savedFilters.find((f) => f.id === id);
    const next = savedFilters.filter((f) => f.id !== id);
    if (commitSavedFilters(next)) {
      setConfirmDeleteFilterId(null);
      if (editingFilterId === id) {
        setFilterEditorMode('none');
        setEditingFilterId(null);
      }
      onNotify(target ? `Filtro "${target.name}" excluído.` : 'Filtro excluído.');
    }
  };

  const eligibilityByOppId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateEligibility>>();
    for (const o of opportunities) map.set(o.id, evaluateEligibility(o.criteria));
    return map;
  }, [opportunities]);

  const eligibilityQuickCounts = useMemo(() => {
    const base =
      filters.eligibility === 'all'
        ? visible
        : filterOpportunities(opportunities, { ...filters, eligibility: 'all' }, today, applications);
    let confirmado = 0;
    let desconhecido = 0;
    for (const o of base) {
      const status = (eligibilityByOppId.get(o.id) || evaluateEligibility(o.criteria)).status;
      if (status === 'confirmado') confirmado++;
      else if (status === 'desconhecido') desconhecido++;
    }
    return { total: base.length, confirmado, desconhecido };
  }, [opportunities, filters, today, applications, visible, eligibilityByOppId]);

  const toggleQuickEligibility = (target: 'confirmado' | 'desconhecido') => {
    const next = filters.eligibility === target ? 'all' : target;
    onChangeFilters({ ...filters, eligibility: next });
  };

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

  const handleExportCsv = () => {
    if (visible.length === 0) {
      onNotify('Nenhuma oportunidade visível para exportar em CSV.');
      return;
    }
    try {
      const csv = generateOpportunitiesCsv(visible);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-oportunidades-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`CSV exportado com ${visible.length} oportunidade(s).`);
    } catch {
      onNotify('Não foi possível gerar o arquivo CSV neste navegador.');
    }
  };

  const handleExportMarkdown = () => {
    const targetList = visibleSelectedIds.length > 0 ? selectedOpps : visible;
    if (targetList.length === 0) {
      onNotify('Nenhuma oportunidade visível para exportar em Markdown.');
      return;
    }
    try {
      const md = generateOpportunitiesMarkdown(
        targetList,
        today,
        visibleSelectedIds.length > 0
          ? 'Opportunity Planbook — Oportunidades selecionadas'
          : 'Opportunity Planbook — Oportunidades filtradas',
      );
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-oportunidades-${today}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`Markdown exportado com ${targetList.length} ${targetList.length === 1 ? 'oportunidade' : 'oportunidades'}.`);
    } catch {
      onNotify('Não foi possível gerar o arquivo Markdown neste navegador.');
    }
  };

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
  if (stageBucket) {
    activeChips.push({
      key: 'stageBucket',
      label: `Etapa: ${DISTRIBUTION_STAGE_LABELS[stageBucket]}`,
      clear: () => onChangeFilters({ ...filters, stageBucket: 'all' }),
    });
  }
  if (deadlineFilter !== 'all') {
    activeChips.push({
      key: 'deadline',
      label: `Prazo: ${DEADLINE_FILTER_LABELS[deadlineFilter]}`,
      clear: () => onChangeFilters({ ...filters, deadline: 'all' }),
    });
  }
  if (filters.onlyRemote) {
    activeChips.push({
      key: 'remote',
      label: 'Apenas remoto',
      clear: () => onChangeFilters({ ...filters, onlyRemote: false }),
    });
  }
  if (filters.onlyFree) {
    activeChips.push({
      key: 'free',
      label: 'Apenas gratuito',
      clear: () => onChangeFilters({ ...filters, onlyFree: false }),
    });
  }
  if (filters.onlyFavorites) {
    activeChips.push({
      key: 'fav',
      label: 'Apenas favoritas',
      clear: () => onChangeFilters({ ...filters, onlyFavorites: false }),
    });
  }
  if (archivedMode !== 'ativas') {
    activeChips.push({
      key: 'archived',
      label: archivedMode === 'arquivadas' ? 'Somente arquivadas' : 'Incluindo arquivadas',
      clear: () => onChangeFilters({ ...filters, archivedMode: 'ativas' }),
    });
  }
  if (filters.tag) {
    activeChips.push({
      key: 'tag',
      label: `Etiqueta: #${filters.tag}`,
      clear: () => onChangeFilters({ ...filters, tag: '' }),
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
    onChangeFilters({
      group: 'all',
      eligibility: 'all',
      stageBucket: 'all',
      deadline: 'all',
      query: '',
      onlyRemote: false,
      onlyFree: false,
      onlyFavorites: false,
      archivedMode: 'ativas',
      tag: '',
    });
  };

  const titleLabel =
    filters.group === 'all'
      ? 'Oportunidades e Elegibilidade'
      : `Oportunidades — ${GROUP_LABELS[filters.group]}`;

  return (
    <>
      {/* Compact Desktop Header */}
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            {titleLabel}
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Filtros combinados, etiquetas, favoritos, arquivamento e verificação manual por evidência.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={handleExportMarkdown}
            disabled={visible.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>{visibleSelectedIds.length > 0 ? `MD (${visibleSelectedIds.length})` : 'MD'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visible.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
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
              Critérios por evidência, filtros e busca local.
            </p>
          </div>
          <div className="no-print flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportMarkdown}
              disabled={visible.length === 0}
              aria-label="Exportar Markdown"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
            >
              <FileText className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={visible.length === 0}
              aria-label="Exportar CSV"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Saved Filters Bar (visible on desktop and mobile) */}
        <section
          aria-label="Filtros salvos"
          className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card px-3 py-2.5 flex flex-col gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
              <Bookmark className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Filtros salvos:</span>
            </span>

            {savedFilters.map((sf) => {
              const isActive = activeSavedFilter?.id === sf.id;
              const isConfirming = confirmDeleteFilterId === sf.id;
              return (
                <div
                  key={sf.id}
                  className={`inline-flex items-center rounded border ${
                    isActive
                      ? 'border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-selected text-light-on-primary-container dark:text-dark-on-surface'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleApplySavedFilter(sf)}
                    className="min-h-[30px] px-2.5 text-xs font-semibold hover:opacity-85 whitespace-nowrap"
                  >
                    {sf.name}
                  </button>
                  {isConfirming ? (
                    <div className="inline-flex items-center gap-1 pr-1.5 pl-1 border-l border-light-outline-variant dark:border-dark-outline-variant">
                      <button
                        type="button"
                        onClick={() => handleConfirmDeleteSavedFilter(sf.id)}
                        className="min-h-[26px] px-1.5 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-xs font-semibold"
                      >
                        Excluir
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFilterId(null)}
                        className="min-h-[26px] px-1.5 rounded text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="inline-flex items-center pr-1 border-l border-light-outline-variant dark:border-dark-outline-variant">
                      <button
                        type="button"
                        onClick={() => openEditSavedFilter(sf)}
                        aria-label={`Renomear ou atualizar filtro ${sf.name}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-light-surface-container dark:hover:bg-dark-hover"
                      >
                        <Pencil className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateSavedFilter(sf.id)}
                        aria-label={`Duplicar filtro ${sf.name}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-light-surface-container dark:hover:bg-dark-hover"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFilterId(sf.id)}
                        aria-label={`Excluir filtro ${sf.name}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded hover:bg-light-surface-container dark:hover:bg-dark-hover text-light-error dark:text-dark-error"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {savedFilters.length === 0 && filterEditorMode === 'none' && (
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nenhum salvo ainda.
              </span>
            )}

            <button
              type="button"
              onClick={openCreateSavedFilter}
              className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded border border-dashed border-light-outline dark:border-dark-outline text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Salvar filtro</span>
            </button>
          </div>

          {filterEditorMode !== 'none' && (
            <form
              noValidate
              onSubmit={handleSavedFilterSubmit}
              className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1"
            >
              <label htmlFor="saved-filter-name" className="sr-only">
                Nome do filtro salvo
              </label>
              <input
                id="saved-filter-name"
                type="text"
                value={filterNameInput}
                onChange={(e) => {
                  setFilterNameInput(e.target.value);
                  if (savedFilterError) setSavedFilterError('');
                }}
                placeholder={
                  filterEditorMode === 'edit'
                    ? 'Novo nome (salva também filtros atuais)'
                    : 'Ex.: Remotas gratuitas urgentes'
                }
                aria-invalid={Boolean(savedFilterError)}
                className="flex-1 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card text-xs"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="min-h-[36px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover whitespace-nowrap"
                >
                  {filterEditorMode === 'edit' ? 'Atualizar filtro' : 'Guardar filtro'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFilterEditorMode('none');
                    setEditingFilterId(null);
                    setFilterNameInput('');
                    setSavedFilterError('');
                  }}
                  className="min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {savedFilterError && (
            <p role="alert" className="text-xs font-semibold text-light-error dark:text-dark-error">
              {savedFilterError}
            </p>
          )}
        </section>

        {/* Group Filter Buttons + Benefit Templates */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por grupo">
            {(
              [
                ['all', `Ativas (${activeTotal})`],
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

          <div className="flex flex-wrap items-center gap-1.5">
            {duplicatePairs.length > 0 && (
              <button
                type="button"
                onClick={() => setDuplicatesOpen(true)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded border border-light-warning/45 dark:border-dark-warning/45 bg-light-warning-container/60 dark:bg-dark-warning-container/60 text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold hover:opacity-90 whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Duplicatas ({duplicatePairs.length})</span>
              </button>
            )}
            <button
              type="button"
              aria-expanded={presetsOpen}
              onClick={() => setPresetsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
              <span>Modelos de benefícios</span>
            </button>
          </div>
        </div>

        {/* Unverified Educational Benefit Presets Drawer/Card */}
        {presetsOpen && (
          <section
            aria-label="Modelos de benefícios educacionais não verificados"
            className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-bold text-light-on-surface dark:text-dark-on-surface">
                  Atalhos para benefícios educacionais (não verificados)
                </h2>
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Todos os modelos abrem o formulário com elegibilidade Desconhecida. Nenhum benefício é marcado como ativo sem sua comprovação.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPresetsOpen(false)}
                aria-label="Fechar modelos"
                className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {BENEFIT_TEMPLATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setPresetsOpen(false);
                    onApplyBenefitPreset(preset);
                  }}
                  className="text-left p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:border-light-primary dark:hover:border-dark-primary flex flex-col gap-0.5"
                >
                  <span className="text-xs font-semibold">{preset.title}</span>
                  <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {preset.benefitLabel}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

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
                type="text"
                value={filters.query}
                onChange={(e) => onChangeFilters({ ...filters, query: e.target.value })}
                placeholder="Buscar título, etiqueta, custo ou URL... (/)"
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

          {/* Secondary Combined Filter Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={Boolean(filters.onlyFavorites)}
              onClick={() => onChangeFilters({ ...filters, onlyFavorites: !filters.onlyFavorites })}
              className={`inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border text-xs font-semibold ${
                filters.onlyFavorites
                  ? 'border-light-warning dark:border-dark-warning bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${filters.onlyFavorites ? 'fill-current' : ''}`} aria-hidden="true" />
              <span>Favoritas</span>
            </button>

            <button
              type="button"
              aria-pressed={Boolean(filters.onlyRemote)}
              onClick={() => onChangeFilters({ ...filters, onlyRemote: !filters.onlyRemote })}
              className={`min-h-[34px] px-2.5 rounded border text-xs font-semibold ${
                filters.onlyRemote
                  ? 'border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
              }`}
            >
              100% remoto
            </button>

            <button
              type="button"
              aria-pressed={Boolean(filters.onlyFree)}
              onClick={() => onChangeFilters({ ...filters, onlyFree: !filters.onlyFree })}
              className={`min-h-[34px] px-2.5 rounded border text-xs font-semibold ${
                filters.onlyFree
                  ? 'border-light-primary dark:border-dark-primary bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest'
              }`}
            >
              Gratuito
            </button>

            <select
              aria-label="Filtrar por situação de arquivamento"
              value={archivedMode}
              onChange={(e) =>
                onChangeFilters({ ...filters, archivedMode: e.target.value as ArchivedFilterMode })
              }
              className="min-h-[34px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
            >
              <option value="ativas">Situação: Ativas ({activeTotal})</option>
              <option value="arquivadas">Arquivadas ({archivedTotal})</option>
              <option value="todas">Todas ({opportunities.length})</option>
            </select>

            {allTags.length > 0 && (
              <select
                aria-label="Filtrar por etiqueta"
                value={filters.tag || ''}
                onChange={(e) => onChangeFilters({ ...filters, tag: e.target.value })}
                className="min-h-[34px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                <option value="">Etiqueta: Todas</option>
                {allTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>
            )}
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
                    className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded border border-light-primary/30 dark:border-dark-primary/35 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold hover:opacity-85"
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

        {/* Empty / Table with Quick Eligibility Filters */}
        {opportunities.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 text-center flex flex-col items-center gap-3">
            <h2 className="font-headline font-semibold text-[18px]">
              Nenhuma oportunidade cadastrada ainda
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Cadastre manualmente uma fonte oficial ou escolha um modelo de benefício acima.
            </p>
            <button
              type="button"
              onClick={() => onOpenCreate('academico')}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
            >
              Nova oportunidade
            </button>
          </section>
        ) : (
          <div className="w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest overflow-hidden">
            {/* Quick Eligibility Filter Bar inside the table card */}
            <div
              className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/70"
              role="group"
              aria-label="Filtro rápido por elegibilidade"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                  Elegibilidade:
                </span>
                <button
                  type="button"
                  aria-pressed={filters.eligibility === 'all'}
                  onClick={() => onChangeFilters({ ...filters, eligibility: 'all' })}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                    filters.eligibility === 'all'
                      ? 'border-light-primary/35 dark:border-dark-primary/40 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                  }`}
                >
                  <span>Todas</span>
                  <span className="font-mono tabular-nums opacity-80">{eligibilityQuickCounts.total}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={filters.eligibility === 'confirmado'}
                  onClick={() => toggleQuickEligibility('confirmado')}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                    filters.eligibility === 'confirmado'
                      ? 'border-light-success/40 dark:border-dark-success/45 bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:border-light-success/40 dark:hover:border-dark-success/40'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-light-success dark:text-dark-success" aria-hidden="true" />
                  <span>Confirmada</span>
                  <span className="font-mono tabular-nums opacity-80">{eligibilityQuickCounts.confirmado}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={filters.eligibility === 'desconhecido'}
                  onClick={() => toggleQuickEligibility('desconhecido')}
                  className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded border text-xs font-semibold transition-colors whitespace-nowrap ${
                    filters.eligibility === 'desconhecido'
                      ? 'border-light-warning/45 dark:border-dark-warning/45 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-light-on-surface dark:text-dark-on-surface hover:border-light-warning/45 dark:hover:border-dark-warning/45'
                  }`}
                >
                  <HelpCircle className="w-3.5 h-3.5 shrink-0 text-light-warning dark:text-dark-warning" aria-hidden="true" />
                  <span>Pendente</span>
                  <span className="font-mono tabular-nums opacity-80">{eligibilityQuickCounts.desconhecido}</span>
                </button>
              </div>
              {filters.eligibility === 'incompativel' && (
                <span className="text-xs font-medium text-light-error dark:text-dark-error">
                  Filtrando por Incompatível
                </span>
              )}
            </div>

            {visibleSelectedIds.length > 0 && (
              <div
                role="region"
                aria-label="Ações em lote"
                className="no-print flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-light-primary/25 dark:border-dark-primary/30 bg-light-primary-container/50 dark:bg-dark-primary-container"
              >
                <span className="text-xs font-semibold text-light-on-primary-container dark:text-dark-on-primary-container tabular-nums">
                  {visibleSelectedIds.length}{' '}
                  {visibleSelectedIds.length === 1 ? 'selecionada' : 'selecionadas'}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedOpps.length >= 2 && selectedOpps.length <= 3 ? (
                    <button
                      type="button"
                      onClick={() => setCompareOpen(true)}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-primary/40 dark:border-dark-primary/45 bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
                    >
                      <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Comparar ({selectedOpps.length})</span>
                    </button>
                  ) : selectedOpps.length > 3 ? (
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant px-1">
                      Selecione 2 ou 3 para comparar
                    </span>
                  ) : null}
                  {hasUnfavoritedSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        onBulkFavorite(visibleSelectedIds, true);
                        clearSelection();
                      }}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-semibold hover:border-light-warning dark:hover:border-dark-warning"
                    >
                      <Star className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning fill-current" aria-hidden="true" />
                      <span>Favoritar</span>
                    </button>
                  )}
                  {hasFavoritedSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        onBulkFavorite(visibleSelectedIds, false);
                        clearSelection();
                      }}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <Star className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remover fav.</span>
                    </button>
                  )}
                  {hasActiveSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        onBulkArchive(visibleSelectedIds, true);
                        clearSelection();
                      }}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Arquivar</span>
                    </button>
                  )}
                  {hasArchivedSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        onBulkArchive(visibleSelectedIds, false);
                        clearSelection();
                      }}
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Reativar</span>
                    </button>
                  )}
                  <form onSubmit={handleBulkTagSubmit} className="inline-flex items-center gap-1">
                    <label htmlFor="bulk-tag-input" className="sr-only">
                      Etiqueta para aplicar em lote
                    </label>
                    <input
                      id="bulk-tag-input"
                      type="text"
                      list="bulk-existing-tags"
                      value={bulkTagInput}
                      onChange={(e) => setBulkTagInput(e.target.value)}
                      placeholder="#etiqueta em lote"
                      className="min-h-[34px] w-[132px] px-2 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-mono"
                    />
                    <datalist id="bulk-existing-tags">
                      {allTags.map((tag) => (
                        <option key={tag} value={tag} />
                      ))}
                    </datalist>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap"
                    >
                      <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Aplicar</span>
                    </button>
                  </form>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="min-h-[34px] px-2 text-xs font-semibold text-light-link dark:text-dark-link hover:underline"
                  >
                    Limpar seleção
                  </button>
                </div>
              </div>
            )}

            {visible.length === 0 ? (
              <section className="p-8 text-center flex flex-col items-center gap-3">
                <FilterX className="w-8 h-8 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
                <h2 className="font-headline font-semibold text-[18px]">
                  Sem resultados para estes filtros
                </h2>
                <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Remova um filtro acima ou limpe todos para voltar à lista ativa.
                </p>
                <SpellingHint
                  term={filters.query}
                  candidates={() => filterOpportunities(opportunities, { ...filters, query: '' }, today, applications)}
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
              <>
                {/* Mobile Stacked Cards (md:hidden) */}
                <div className="md:hidden divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  <div className="no-print px-3 py-2 bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40 flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer min-h-[36px]">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        aria-label="Selecionar todas as oportunidades visíveis"
                        className="w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary"
                      />
                      <span>Selecionar todas ({visible.length})</span>
                    </label>
                  </div>
                  {visible.map((opp) => {
                    const elig = eligibilityByOppId.get(opp.id) || evaluateEligibility(opp.criteria);
                    const linkedApp = appByOppId.get(opp.id);
                    const taskCount = linkedApp?.tasks.length || 0;
                    const linkedComps = compsByOppId.get(opp.id) || [];
                    const gapCount = linkedComps.filter((c) => c.status === 'lacuna').length;
                    const isSelected = selectedId === opp.id;
                    const isChecked = selectedIds.has(opp.id);
                    const ds = getDeadlineStatus(opp.deadline, today);
                    const stale = isStaleVerification(opp.verifiedAt, today);
                    const linksSummary =
                      opp.group === 'beneficios'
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
                            .join(' · ') || 'Manual';

                    return (
                      <article
                        key={opp.id}
                        aria-selected={isSelected}
                        className={`p-3.5 flex flex-col gap-2.5 ${
                          isChecked || isSelected
                            ? 'bg-light-primary-container/25 dark:bg-dark-primary-container/45'
                            : ''
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectOne(opp.id)}
                            aria-label={`Selecionar ${opp.title}`}
                            className="no-print mt-1 w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary shrink-0"
                          />
                          <button
                            type="button"
                            aria-pressed={Boolean(opp.favorite)}
                            aria-label={opp.favorite ? `Remover ${opp.title} das favoritas` : `Favoritar ${opp.title}`}
                            onClick={() => onToggleFavorite(opp)}
                            className="no-print mt-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-warning dark:hover:text-dark-warning shrink-0"
                          >
                            <Star className={`w-4 h-4 ${opp.favorite ? 'fill-current text-light-warning dark:text-dark-warning' : ''}`} aria-hidden="true" />
                          </button>
                          <div className="min-w-0 flex-1 flex flex-col gap-1">
                            <button
                              type="button"
                              onClick={() => onInspect(opp)}
                              className="text-left font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface hover:text-light-link dark:hover:text-dark-link"
                            >
                              {opp.title}
                              {opp.archived ? ' (Arquivada)' : ''}
                            </button>
                            <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                              {opp.sourceLabel} · Verif. {formatDateBr(opp.verifiedAt)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pl-6">
                          <EligibilityBadge status={elig.status} />
                          {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                            <DeadlineBadge status={ds} />
                          )}
                          {stale && <WarningBadge label="Rever (>30d)" />}
                          {(opp.tags || []).slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>

                        <div className="grid grid-cols-2 gap-2 pl-6 text-xs">
                          <div>
                            <span className="block text-xs uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Remuneração
                            </span>
                            <span className="font-medium text-light-on-surface dark:text-dark-on-surface">
                              {opp.remunerationText}
                            </span>
                          </div>
                          <div>
                            <span className="block text-xs uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              Prazo
                            </span>
                            <span className="font-mono tabular-nums text-light-on-surface dark:text-dark-on-surface">
                              {formatDateBr(opp.deadline)}
                            </span>
                            {opp.benefitDeadline && (
                              <span className="block font-mono text-xs font-semibold text-light-warning dark:text-dark-warning">
                                Benef.: {formatDateBr(opp.benefitDeadline)}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="pl-6 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {linksSummary}
                          </span>
                          <div className="no-print flex items-center gap-1">
                            {opp.verifiedAt !== today && (
                              <button
                                type="button"
                                onClick={() => onVerifyToday(opp)}
                                aria-label={`Confirmar verificação hoje para ${opp.title}`}
                                className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2 rounded border border-light-success/40 dark:border-dark-success/45 text-light-success dark:text-dark-success text-xs font-semibold hover:bg-light-success-container/50 dark:hover:bg-dark-success-container/40"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="hidden min-[400px]:inline">Hoje</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onInspect(opp)}
                              aria-label={`Inspecionar ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              <Eye className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenEdit(opp)}
                              aria-label={`Editar ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDuplicate(opp)}
                              aria-label={`Duplicar ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              <Copy className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleArchive(opp)}
                              aria-label={opp.archived ? `Reativar ${opp.title}` : `Arquivar ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              {opp.archived ? (
                                <ArchiveRestore className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Archive className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(opp)}
                              aria-label={`Excluir ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:border-light-error dark:hover:border-dark-error"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Desktop Table (hidden md:block) */}
                <div className="hidden md:block w-full overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[820px]">
                    <caption className="sr-only">
                      Lista de oportunidades filtradas e ordenadas por {SORT_LABELS[sortBy]}
                    </caption>
                    <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                      <tr>
                        <th scope="col" className="no-print pl-4 pr-1 py-2.5 w-10">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAllVisible}
                            aria-label="Selecionar todas as oportunidades visíveis"
                            className="w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary align-middle"
                          />
                        </th>
                        <th scope="col" className="px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Oportunidade e fonte
                        </th>
                  <th scope="col" className="px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade
                  </th>
                  <th scope="col" className="px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Remuneração
                  </th>
                  <th scope="col" className="px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazo
                  </th>
                  <th scope="col" className="px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Vínculos
                  </th>
                  <th scope="col" className="no-print px-2.5 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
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
                    const isChecked = selectedIds.has(opp.id);
                    const ds = getDeadlineStatus(opp.deadline, today);
                    const stale = isStaleVerification(opp.verifiedAt, today);

                    return (
                      <tr
                        key={opp.id}
                        aria-selected={isSelected}
                        className={`transition-colors ${
                          isChecked || isSelected
                            ? 'bg-light-primary-container/35 dark:bg-dark-primary-container/45'
                            : 'hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <td className="no-print pl-4 pr-1 py-3 w-10 align-top">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectOne(opp.id)}
                            aria-label={`Selecionar ${opp.title}`}
                            className="mt-1 w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary"
                          />
                        </td>
                        <td className="px-2 py-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              aria-pressed={Boolean(opp.favorite)}
                              aria-label={opp.favorite ? `Remover ${opp.title} das favoritas` : `Favoritar ${opp.title}`}
                              onClick={() => onToggleFavorite(opp)}
                              className="mt-0.5 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-warning dark:hover:text-dark-warning shrink-0"
                            >
                              <Star className={`w-4 h-4 ${opp.favorite ? 'fill-current text-light-warning dark:text-dark-warning' : ''}`} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onInspect(opp)}
                              className="text-left font-semibold text-[13px] leading-snug text-light-on-surface dark:text-dark-on-surface hover:text-light-link dark:hover:text-dark-link"
                            >
                              {opp.title}
                              {opp.archived ? ' (Arquivada)' : ''}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pl-5">
                            <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                              {opp.sourceLabel} · Verif. {formatDateBr(opp.verifiedAt)}
                            </span>
                            {stale && <WarningBadge label="Rever (>30d)" />}
                            {(opp.tags || []).slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.2 rounded border border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant"
                              >
                                #{tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <EligibilityBadge status={elig.status} />
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex flex-col">
                          <span className="text-[12px] text-light-on-surface dark:text-dark-on-surface">
                            {opp.remunerationText}
                          </span>
                          <span
                            className={`text-xs font-semibold ${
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
                      <td className="px-2 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className="text-light-on-surface dark:text-dark-on-surface">
                            {formatDateBr(opp.deadline)}
                          </span>
                          {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                            <DeadlineBadge status={ds} />
                          )}
                        </div>
                        {opp.benefitDeadline && (
                          <span className="block text-xs font-semibold text-light-warning dark:text-dark-warning mt-0.5">
                            Benef.: {formatDateBr(opp.benefitDeadline)}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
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
                      <td className="no-print px-2.5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {opp.verifiedAt !== today && (
                            <button
                              type="button"
                              onClick={() => onVerifyToday(opp)}
                              title="Marcar verificada hoje"
                              aria-label={`Confirmar verificação hoje para ${opp.title}`}
                              className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-success/40 dark:border-dark-success/45 text-light-success dark:text-dark-success hover:bg-light-success-container/50 dark:hover:bg-dark-success-container/40"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onInspect(opp)}
                            aria-label={`Inspecionar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenEdit(opp)}
                            aria-label={`Editar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicate(opp)}
                            aria-label={`Duplicar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleArchive(opp)}
                            aria-label={opp.archived ? `Reativar ${opp.title}` : `Arquivar ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            {opp.archived ? (
                              <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(opp)}
                            aria-label={`Excluir ${opp.title}`}
                            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-error dark:hover:border-dark-error text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      <CompareOpportunitiesModal
        open={compareOpen}
        opportunities={comparePair ?? selectedOpps}
        applications={applications}
        profile={profile}
        onClose={() => {
          setCompareOpen(false);
          setComparePair(null);
        }}
        onInspect={onInspect}
      />

      <DuplicatesModal
        open={duplicatesOpen}
        pairs={duplicatePairs}
        onClose={() => setDuplicatesOpen(false)}
        onInspect={onInspect}
        onArchive={onToggleArchive}
        onComparePair={(pair) => {
          setDuplicatesOpen(false);
          setComparePair([pair.first, pair.second]);
          setCompareOpen(true);
        }}
      />
    </>
  );
}

const titleWords = new WeakMap<{ title: string }, { title: string; words: { word: string; key: string }[] }>();
const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function suggestionWords(item: { title: string }) {
  const cached = titleWords.get(item);
  if (cached && cached.title === item.title) return cached.words;
  const words = item.title
    .split(/[\s,;:()!?–—]+/)
    .map((word) => ({ word, key: fold(word) }))
    .filter(({ key }) => /^[a-z]{5,40}$/.test(key));
  if (item.title.length <= 256) titleWords.set(item, { title: item.title, words });
  return words;
}

function SpellingHint({
  term,
  candidates,
  choose,
}: {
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
    return (
      short.slice(i + 1) === long.slice(i + 1) ||
      (short[i] === long[i + 1] && short[i + 1] === long[i] && short.slice(i + 2) === long.slice(i + 2))
    );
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
    <button
      type="button"
      className="min-h-[44px] px-3 underline underline-offset-4 rounded focus-visible:outline-2"
      onClick={() => choose(suggestion)}
    >
      Você quis dizer <strong>{suggestion}</strong>?
    </button>
  );
}
