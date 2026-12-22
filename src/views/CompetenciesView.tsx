import { randomSuffix } from '../lib/randomSuffix';
import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ExternalLink, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  Competency,
  CompetencyLevel,
  CompetencyStatus,
  FormErrorItem,
  Opportunity,
  ThemePreference,
} from '../types';
import {
  COMPETENCY_LEVEL_LABELS,
  type CompetencySortOption,
  filterAndSortCompetencies,
  formatDateBr,
  getTodayBrazilIso,
  isValidHttpUrl,
  isValidIsoDate,
  validateUrlInput,
} from '../lib/domain';
import { SuccessBadge, WarningBadge } from '../components/StatusBadge';
import { ErrorSummary } from '../components/ErrorSummary';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useFocusTrap } from '../lib/useFocusTrap';

interface CompetenciesViewProps {
  competencies: Competency[];
  opportunities: Opportunity[];
  theme: ThemePreference;
  onToggleTheme: () => void;
  onSaveCompetency: (comp: Competency, isNew: boolean) => void;
  onUpdateCompetencyProgress?: (comp: Competency, progress: number) => void;
  onInspectOpportunity?: (opp: Opportunity) => void;
  onDeleteCompetency: (id: string) => void;
}

export function CompetenciesView({
  competencies,
  opportunities,
  theme,
  onToggleTheme,
  onSaveCompetency,
  onUpdateCompetencyProgress,
  onInspectOpportunity,
  onDeleteCompetency,
}: CompetenciesViewProps) {
  const [filter, setFilter] = useState<'all' | CompetencyStatus>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | CompetencyLevel>('all');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<CompetencySortOption>('nome');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Competency | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Competency | null>(null);

  const [name, setName] = useState('');
  const [status, setStatus] = useState<CompetencyStatus>('comprovada');
  const [level, setLevel] = useState<CompetencyLevel>('intermediario');
  const [evidence, setEvidence] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [certifications, setCertifications] = useState('');
  const [goal, setGoal] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [planProgress, setPlanProgress] = useState(0);
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<FormErrorItem[]>([]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const initialSnapshotRef = useRef<string>('');

  const nameRef = useRef<HTMLInputElement | null>(null);
  const evidenceRef = useRef<HTMLInputElement | null>(null);
  const evidenceUrlRef = useRef<HTMLInputElement | null>(null);
  const editModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLDivElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const restoreFocus = () => {
    const target = modalTriggerRef.current;
    modalTriggerRef.current = null;
    if (target && target.isConnected) {
      window.requestAnimationFrame(() => {
        if (target.isConnected) target.focus();
      });
    }
  };

  const currentSnapshot = JSON.stringify({
    name,
    status,
    level,
    evidence,
    evidenceUrl,
    certifications,
    goal,
    targetDate,
    planProgress,
    linkedIds,
  });

  const isFormDirty = modalOpen && currentSnapshot !== initialSnapshotRef.current;

  const closeEditModal = () => {
    if (isFormDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    setModalOpen(false);
    restoreFocus();
  };

  const closeDeleteModal = () => {
    setConfirmDelete(null);
    restoreFocus();
  };

  useFocusTrap(modalOpen, editModalRef, {
    onEscape: closeEditModal,
    initialFocusRef: nameRef,
  });

  useFocusTrap(Boolean(confirmDelete), deleteModalRef, {
    onEscape: closeDeleteModal,
    initialFocusRef: deleteCancelRef,
  });

  const errorFor = (fieldId: string) => errors.find((e) => e.fieldId === fieldId)?.message || '';
  const clearFieldError = (fieldId: string) => {
    setErrors((prev) => (prev.some((e) => e.fieldId === fieldId) ? prev.filter((e) => e.fieldId !== fieldId) : prev));
  };

  const { evidencedCount, gapCount, linkedOppCount, avgProgress } = useMemo(() => {
    const evidenced = competencies.filter((c) => c.status === 'comprovada').length;
    const sumProg = competencies.reduce((acc, c) => acc + (c.planProgress ?? (c.status === 'comprovada' ? 100 : 0)), 0);
    return {
      evidencedCount: evidenced,
      gapCount: competencies.length - evidenced,
      linkedOppCount: new Set(competencies.flatMap((c) => c.linkedOpportunityIds)).size,
      avgProgress: competencies.length > 0 ? Math.round(sumProg / competencies.length) : 0,
    };
  }, [competencies]);

  const oppById = useMemo(() => {
    const map = new Map<string, Opportunity>();
    for (const o of opportunities) map.set(o.id, o);
    return map;
  }, [opportunities]);

  const handleInlineProgress = (comp: Competency, nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)));
    if (onUpdateCompetencyProgress) {
      onUpdateCompetencyProgress(comp, clamped);
    } else {
      onSaveCompetency({ ...comp, planProgress: clamped, updatedAt: new Date().toISOString() }, false);
    }
  };

  const hasActiveFilters = filter !== 'all' || levelFilter !== 'all' || query.trim().length > 0;

  const clearCompetencyFilters = () => {
    setFilter('all');
    setLevelFilter('all');
    setQuery('');
  };

  const visible = useMemo(
    () =>
      filterAndSortCompetencies(competencies, {
        status: filter,
        level: levelFilter,
        query,
        sort: sortBy,
      }),
    [competencies, filter, levelFilter, query, sortBy],
  );

  const openCreate = () => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditing(null);
    setName('');
    setStatus('comprovada');
    setLevel('intermediario');
    setEvidence('');
    setEvidenceUrl('');
    setCertifications('');
    setGoal('');
    setTargetDate('');
    setPlanProgress(0);
    setLinkedIds([]);
    setErrors([]);
    setConfirmDiscard(false);
    initialSnapshotRef.current = JSON.stringify({
      name: '',
      status: 'comprovada',
      level: 'intermediario',
      evidence: '',
      evidenceUrl: '',
      certifications: '',
      goal: '',
      targetDate: '',
      planProgress: 0,
      linkedIds: [],
    });
    setModalOpen(true);
  };

  const openEdit = (comp: Competency, focusEvidence = false) => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    const nextStatus = focusEvidence ? 'comprovada' : comp.status;
    const nextLevel = comp.level || 'intermediario';
    const nextEvidence = comp.status === 'lacuna' && focusEvidence ? '' : comp.evidence;
    const nextEvidenceUrl = comp.evidenceUrl || '';
    const nextCerts = comp.certifications || '';
    const nextGoal = comp.goal || '';
    const nextTargetDate = comp.targetDate || '';
    const nextProgress = comp.planProgress ?? (comp.status === 'comprovada' ? 100 : 0);
    setEditing(comp);
    setName(comp.name);
    setStatus(nextStatus);
    setLevel(nextLevel);
    setEvidence(nextEvidence);
    setEvidenceUrl(nextEvidenceUrl);
    setCertifications(nextCerts);
    setGoal(nextGoal);
    setTargetDate(nextTargetDate);
    setPlanProgress(nextProgress);
    setLinkedIds(comp.linkedOpportunityIds);
    setErrors([]);
    setConfirmDiscard(false);
    initialSnapshotRef.current = JSON.stringify({
      name: comp.name,
      status: nextStatus,
      level: nextLevel,
      evidence: nextEvidence,
      evidenceUrl: nextEvidenceUrl,
      certifications: nextCerts,
      goal: nextGoal,
      targetDate: nextTargetDate,
      planProgress: nextProgress,
      linkedIds: comp.linkedOpportunityIds,
    });
    setModalOpen(true);
    if (focusEvidence) {
      window.requestAnimationFrame(() => evidenceRef.current?.focus());
    }
  };

  const toggleLinkedOpp = (oppId: string) => {
    setLinkedIds((prev) =>
      prev.includes(oppId) ? prev.filter((id) => id !== oppId) : [...prev, oppId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const found: FormErrorItem[] = [];
    if (!name.trim()) {
      found.push({ fieldId: 'comp-name-input', message: 'Preencha o nome da competência.' });
    }
    if (evidenceUrl.trim()) {
      const check = validateUrlInput(evidenceUrl);
      if (!check.valid) {
        found.push({
          fieldId: 'comp-evidence-url-input',
          message: check.error || 'Informe uma URL de evidência válida (http:// ou https://).',
        });
      }
    }
    if (status === 'comprovada' && !evidence.trim() && !evidenceUrl.trim()) {
      found.push({
        fieldId: 'comp-evidence-input',
        message: 'Para marcar como Comprovada, informe uma evidência ou URL de referência.',
      });
    }
    if (targetDate && !isValidIsoDate(targetDate)) {
      found.push({
        fieldId: 'comp-target-date-input',
        message: 'A data meta informada é inválida.',
      });
    }
    if (found.length > 0) {
      setErrors(found);
      return;
    }
    setErrors([]);

    const saved: Competency = {
      id: editing?.id || `comp-${Date.now()}-${randomSuffix()}`,
      name: name.trim(),
      status,
      level,
      evidence:
        evidence.trim() || (status === 'lacuna' ? 'Sem evidência registrada ainda' : evidenceUrl.trim()),
      evidenceUrl: evidenceUrl.trim() || undefined,
      certifications: certifications.trim() || undefined,
      goal: goal.trim() || undefined,
      targetDate: targetDate || undefined,
      planProgress: Math.max(0, Math.min(100, Math.round(planProgress))),
      verifiedAt: status === 'comprovada' ? getTodayBrazilIso() : editing?.verifiedAt,
      linkedOpportunityIds: linkedIds,
      updatedAt: new Date().toISOString(),
    };

    onSaveCompetency(saved, !editing);
    setModalOpen(false);
    restoreFocus();
  };

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            Competências e Evidências
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Níveis de domínio, certificações, metas, progresso e vínculos com oportunidades.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Registrar evidência</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4">
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">
              Competências
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Níveis, evidências e metas de desenvolvimento.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            aria-label="Registrar evidência"
            className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shrink-0"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Compact KPI Strip */}
        <section
          aria-label="Resumo de competências"
          className="rounded-md overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-outline-variant dark:bg-dark-outline-variant grid grid-cols-2 sm:grid-cols-4 gap-px"
        >
          <div className="p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Com evidência
            </span>
            <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums text-light-success dark:text-dark-success">
              {evidencedCount}
            </span>
          </div>
          <div className="p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Lacunas abertas
            </span>
            <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums text-light-warning dark:text-dark-warning">
              {gapCount}
            </span>
          </div>
          <div className="p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Progresso médio
            </span>
            <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums text-light-primary dark:text-dark-primary">
              {avgProgress}%
            </span>
          </div>
          <div className="p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Vínculos
            </span>
            <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums">
              {linkedOppCount}
            </span>
          </div>
        </section>

        {/* Filter & Search Bar */}
        <div className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar competências">
              {(
                [
                  ['all', `Todas (${competencies.length})`],
                  ['comprovada', `Comprovadas (${evidencedCount})`],
                  ['lacuna', `Lacunas (${gapCount})`],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={filter === val}
                  onClick={() => setFilter(val)}
                  className={`min-h-[38px] px-3 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                    filter === val
                      ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                      : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container dark:hover:bg-dark-surface-container'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span role="status" aria-live="polite" className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {visible.length} de {competencies.length}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_1fr] gap-2">
            <label className="relative flex items-center">
              <span className="sr-only">Buscar competências</span>
              <Search
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar competência, evidência ou meta..."
                className="w-full min-h-[40px] pl-9 pr-8 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs text-light-on-surface dark:text-dark-on-surface"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Limpar busca de competências"
                  className="absolute right-1.5 inline-flex items-center justify-center w-7 h-7 rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </label>

            <label className="flex flex-col">
              <span className="sr-only">Filtrar por nível</span>
              <select
                aria-label="Filtrar por nível"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as 'all' | CompetencyLevel)}
                className="min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                <option value="all">Nível: Todos</option>
                {(Object.keys(COMPETENCY_LEVEL_LABELS) as CompetencyLevel[]).map((lv) => (
                  <option key={lv} value={lv}>
                    Nível: {COMPETENCY_LEVEL_LABELS[lv]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col">
              <span className="sr-only">Ordenar competências</span>
              <select
                aria-label="Ordenar competências"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as CompetencySortOption)}
                className="min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
              >
                <option value="nome">Ordenar: Nome (A–Z)</option>
                <option value="meta">Ordenar: Data meta</option>
                <option value="progresso_desc">Ordenar: Maior progresso</option>
                <option value="progresso_asc">Ordenar: Menor progresso</option>
              </select>
            </label>
          </div>
        </div>

        {/* Semantic Matrix Table (desktop) + Stacked Cards (mobile) */}
        <div className="w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest overflow-hidden">
          {visible.length === 0 ? (
            <div className="p-8 text-center flex flex-col items-center gap-3">
              <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nenhuma competência encontrada neste filtro.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearCompetencyFilters}
                  className="min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile Stacked Cards */}
              <div className="md:hidden divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visible.map((c) => {
                  const linkedOpps = c.linkedOpportunityIds
                    .map((id) => oppById.get(id))
                    .filter((o): o is Opportunity => Boolean(o));
                  const prog = c.planProgress ?? (c.status === 'comprovada' ? 100 : 0);

                  return (
                    <article key={c.id} className="p-3.5 flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <h2 className="font-semibold text-[15px] leading-snug break-words">{c.name}</h2>
                          <span className="block text-xs font-semibold text-light-primary dark:text-dark-primary mt-0.5">
                            Nível: {COMPETENCY_LEVEL_LABELS[c.level || 'intermediario']}
                          </span>
                        </div>
                        <div className="shrink-0">
                          {c.status === 'comprovada' ? (
                            <SuccessBadge label="Comprovada" />
                          ) : (
                            <WarningBadge label="Lacuna" />
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col gap-1 text-xs">
                        <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                          {c.evidence}
                          {c.verifiedAt ? ` · Verificado ${formatDateBr(c.verifiedAt)}` : ''}
                        </span>
                        {c.certifications && (
                          <span className="text-xs text-light-on-surface dark:text-dark-on-surface">
                            Cert.: {c.certifications}
                          </span>
                        )}
                        {c.evidenceUrl && isValidHttpUrl(c.evidenceUrl) && (
                          <a
                            href={c.evidenceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-xs text-light-link dark:text-dark-link hover:underline break-all"
                          >
                            <span>{c.evidenceUrl}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                          </a>
                        )}
                      </div>

                      {linkedOpps.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {linkedOpps.map((opp) =>
                            onInspectOpportunity ? (
                              <button
                                key={opp.id}
                                type="button"
                                onClick={() => onInspectOpportunity(opp)}
                                className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-xs font-medium text-light-link dark:text-dark-link hover:border-light-primary dark:hover:border-dark-primary text-left max-w-full"
                              >
                                <span className="truncate">{opp.title}</span>
                                <ArrowUpRight className="w-3 h-3 shrink-0" aria-hidden="true" />
                              </button>
                            ) : (
                              <span
                                key={opp.id}
                                className="px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-full"
                              >
                                {opp.title}
                              </span>
                            ),
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Registro manual
                        </span>
                      )}

                      <div className="rounded border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low/50 dark:bg-dark-surface-container-low/50 p-2.5 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <label htmlFor={`comp-mob-prog-${c.id}`} className="font-sans font-semibold text-light-on-surface dark:text-dark-on-surface">
                            Progresso do plano
                          </label>
                          <span className="font-bold text-light-primary dark:text-dark-primary">{prog}%</span>
                        </div>
                        <input
                          id={`comp-mob-prog-${c.id}`}
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={prog}
                          aria-label={`Progresso de ${c.name}`}
                          onChange={(e) => handleInlineProgress(c, Number(e.target.value))}
                          className="no-print w-full accent-light-primary dark:accent-dark-primary cursor-pointer"
                        />
                        {c.goal && (
                          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Meta: {c.goal}
                            {c.targetDate ? ` (${formatDateBr(c.targetDate)})` : ''}
                          </span>
                        )}
                      </div>

                      <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        {c.status === 'lacuna' ? (
                          <button
                            type="button"
                            onClick={() => openEdit(c, true)}
                            className="min-h-[38px] px-3 rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-semibold text-xs"
                          >
                            Anexar evidência
                          </button>
                        ) : (
                          <span />
                        )}
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={`Editar ${c.name}`}
                            className="inline-flex items-center justify-center gap-1 min-h-[38px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Editar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              modalTriggerRef.current = document.activeElement as HTMLElement | null;
                              setConfirmDelete(c);
                            }}
                            aria-label={`Excluir ${c.name}`}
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

              {/* Desktop Matrix Table */}
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <caption className="sr-only">Matriz de competências, níveis, evidências e metas</caption>
                  <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                    <tr>
                      <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Competência e nível
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Situação
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Evidência / Certificações
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Plano e progresso
                      </th>
                      <th scope="col" className="no-print px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {visible.map((c) => {
                      const linkedOpps = c.linkedOpportunityIds
                        .map((id) => oppById.get(id))
                        .filter((o): o is Opportunity => Boolean(o));
                      const prog = c.planProgress ?? (c.status === 'comprovada' ? 100 : 0);

                      return (
                        <tr key={c.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                          <td className="px-4 py-3 align-top">
                            <span className="font-semibold text-[14px] block">{c.name}</span>
                            <span className="text-xs font-semibold text-light-primary dark:text-dark-primary">
                              Nível: {COMPETENCY_LEVEL_LABELS[c.level || 'intermediario']}
                            </span>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {linkedOpps.length > 0 ? (
                                linkedOpps.map((opp) =>
                                  onInspectOpportunity ? (
                                    <button
                                      key={opp.id}
                                      type="button"
                                      onClick={() => onInspectOpportunity(opp)}
                                      className="block text-xs font-medium text-light-link dark:text-dark-link hover:underline text-left"
                                    >
                                      {opp.title}
                                      <ArrowUpRight className="inline w-3 h-3 ml-0.5 align-text-bottom" aria-hidden="true" />
                                    </button>
                                  ) : (
                                    <span
                                      key={opp.id}
                                      className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant"
                                    >
                                      {opp.title}
                                    </span>
                                  ),
                                )
                              ) : (
                                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Registro manual
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 align-top">
                            {c.status === 'comprovada' ? (
                              <SuccessBadge label="Comprovada" />
                            ) : (
                              <WarningBadge label="Lacuna" />
                            )}
                          </td>
                          <td className="px-4 py-3 align-top">
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                                {c.evidence}
                                {c.verifiedAt ? ` · Verificado ${formatDateBr(c.verifiedAt)}` : ''}
                              </span>
                              {c.certifications && (
                                <span className="text-xs text-light-on-surface dark:text-dark-on-surface">
                                  Cert.: {c.certifications}
                                </span>
                              )}
                              {c.evidenceUrl && isValidHttpUrl(c.evidenceUrl) && (
                                <a
                                  href={c.evidenceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-mono text-xs text-light-link dark:text-dark-link hover:underline break-all"
                                >
                                  <span>{c.evidenceUrl}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs min-w-[200px] align-top">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                                <label htmlFor={`comp-prog-${c.id}`} className="font-sans font-medium">
                                  Progresso
                                </label>
                                <span className="font-semibold text-light-primary dark:text-dark-primary">
                                  {prog}%
                                </span>
                              </div>
                              <input
                                id={`comp-prog-${c.id}`}
                                type="range"
                                min={0}
                                max={100}
                                step={5}
                                value={prog}
                                aria-label={`Progresso de ${c.name}`}
                                onChange={(e) => handleInlineProgress(c, Number(e.target.value))}
                                className="no-print w-full accent-light-primary dark:accent-dark-primary cursor-pointer"
                              />
                              <div className="hidden print:block h-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container overflow-hidden">
                                <div className="h-full bg-light-primary dark:bg-dark-primary" style={{ width: `${prog}%` }} />
                              </div>
                              {c.goal && (
                                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Meta: {c.goal}
                                  {c.targetDate ? ` (${formatDateBr(c.targetDate)})` : ''}
                                </span>
                              )}
                              {c.status === 'lacuna' && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(c, true)}
                                  className="no-print self-start mt-1 min-h-[32px] px-2.5 rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-semibold text-xs"
                                >
                                  Anexar evidência
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="no-print px-4 py-3 align-top">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEdit(c)}
                                aria-label={`Editar ${c.name}`}
                                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                              >
                                <Pencil className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  modalTriggerRef.current = document.activeElement as HTMLElement | null;
                                  setConfirmDelete(c);
                                }}
                                aria-label={`Excluir ${c.name}`}
                                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:border-light-error dark:hover:border-dark-error"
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
            </>
          )}
        </div>
      </main>

      {/* Add/Edit Competency Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comp-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
        >
          <form
            ref={editModalRef}
            tabIndex={-1}
            noValidate
            onSubmit={handleSubmit}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="comp-modal-title" className="font-headline font-bold text-[18px]">
                {editing ? 'Editar competência / plano' : 'Registrar evidência'}
              </h2>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Fechar"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {confirmDiscard && (
              <div
                role="alert"
                className="rounded border border-light-warning/50 dark:border-dark-warning/60 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
              >
                <span>Há alterações não salvas nesta competência. Descartar?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="min-h-[36px] px-3 rounded border border-current/30"
                  >
                    Continuar editando
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscard(false);
                      setModalOpen(false);
                      restoreFocus();
                    }}
                    className="min-h-[36px] px-3 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            )}

            <ErrorSummary
              errors={errors}
              onJumpToField={(fieldId) => {
                if (fieldId === 'comp-name-input') nameRef.current?.focus();
                else if (fieldId === 'comp-evidence-input') evidenceRef.current?.focus();
                else if (fieldId === 'comp-evidence-url-input') evidenceUrlRef.current?.focus();
              }}
            />

            <label htmlFor="comp-name-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Competência *</span>
              <input
                id="comp-name-input"
                ref={nameRef}
                type="text"
                value={name}
                aria-invalid={Boolean(errorFor('comp-name-input'))}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError('comp-name-input');
                }}
                placeholder="Ex.: Design instrucional acessível"
                className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Situação</span>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CompetencyStatus)}
                  className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm font-semibold"
                >
                  <option value="comprovada">Comprovada (com evidência)</option>
                  <option value="lacuna">Lacuna (pendente)</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Nível de domínio</span>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value as CompetencyLevel)}
                  className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm font-semibold"
                >
                  {(Object.keys(COMPETENCY_LEVEL_LABELS) as CompetencyLevel[]).map((lv) => (
                    <option key={lv} value={lv}>
                      {COMPETENCY_LEVEL_LABELS[lv]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label htmlFor="comp-evidence-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Descrição da evidência</span>
              <input
                id="comp-evidence-input"
                ref={evidenceRef}
                type="text"
                value={evidence}
                onChange={(e) => {
                  setEvidence(e.target.value);
                  clearFieldError('comp-evidence-input');
                }}
                placeholder="Ex.: Estudo de caso publicado ou repositório"
                className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
            </label>

            <label htmlFor="comp-evidence-url-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">URL da evidência (opcional)</span>
              <input
                id="comp-evidence-url-input"
                ref={evidenceUrlRef}
                type="text"
                inputMode="url"
                spellCheck={false}
                value={evidenceUrl}
                onChange={(e) => {
                  setEvidenceUrl(e.target.value);
                  clearFieldError('comp-evidence-url-input');
                }}
                placeholder="https://repositorio.exemplo.org/projeto"
                className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Certificações (opcional)</span>
              <input
                type="text"
                value={certifications}
                onChange={(e) => setCertifications(e.target.value)}
                placeholder="Ex.: AZ-900, curso concluído em 2026"
                className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Meta do plano de desenvolvimento</span>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="Ex.: Concluir projeto prático até o fim do semestre"
                  className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
                />
              </label>
              <label htmlFor="comp-target-date-input" className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Data meta</span>
                <input
                  id="comp-target-date-input"
                  type="date"
                  value={targetDate}
                  onChange={(e) => {
                    setTargetDate(e.target.value);
                    clearFieldError('comp-target-date-input');
                  }}
                  className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs font-semibold">
                <label htmlFor="competency-plan-progress">Progresso do plano</label>
                <span className="font-mono tabular-nums">{planProgress}%</span>
              </div>
              <input
                id="competency-plan-progress"
                type="range"
                aria-valuetext={`${planProgress}%`}
                min={0}
                max={100}
                step={5}
                value={planProgress}
                onChange={(e) => setPlanProgress(Number(e.target.value))}
                className="w-full accent-light-primary dark:accent-dark-primary"
              />
            </div>

            {opportunities.length > 0 && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-xs font-semibold">Vincular oportunidades</legend>
                <div className="max-h-[120px] overflow-y-auto border border-light-outline-variant dark:border-dark-outline-variant rounded p-2 flex flex-col gap-1">
                  {opportunities.map((o) => (
                    <label key={o.id} className="flex items-center gap-2 text-xs cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={linkedIds.includes(o.id)}
                        onChange={() => toggleLinkedOpp(o.id)}
                        className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                      />
                      <span className="truncate">{o.title}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={closeEditModal}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Delete Competency Confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-comp-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDeleteModal();
          }}
        >
          <div
            ref={deleteModalRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
          >
            <h2 id="del-comp-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
              Excluir competência?
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong>{confirmDelete.name}</strong> será removida da matriz. Você poderá desfazer logo após pela notificação.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                ref={deleteCancelRef}
                type="button"
                onClick={closeDeleteModal}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteCompetency(confirmDelete.id);
                  closeDeleteModal();
                }}
                className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
