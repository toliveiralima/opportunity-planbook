import { randomSuffix } from '../lib/randomSuffix';
import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Copy,
  ExternalLink,
  HelpCircle,
  KanbanSquare,
  Pencil,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ApplicationItem,
  CriterionStatus,
  EligibilityCriterion,
  EligibilityProfile,
  Opportunity,
  RemunerationStatus,
} from '../types';
import {
  appendChangeHistory,
  APPLICATION_STAGE_LABELS,
  calculatePriority,
  evaluateEligibility,
  formatDateBr,
  formatOpportunitySummaryText,
  getDeadlineStatus,
  getTodayBrazilIso,
  GROUP_LABELS,
  isStaleVerification,
  isValidHttpUrl,
  isValidIsoDate,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge, WarningBadge } from './StatusBadge';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  buildCriteriaFromTemplate,
  CRITERIA_TEMPLATE_PRESETS,
} from '../lib/workflows';

interface OpportunityDrawerProps {
  opportunity: Opportunity | null;
  profile: EligibilityProfile;
  linkedApp?: ApplicationItem | null;
  linkedAppExists: boolean;
  onClose: () => void;
  onUpdateOpportunity: (updated: Opportunity) => void;
  onCriterionRemoved?: (oppId: string, removed: EligibilityCriterion, index: number) => void;
  onEditOpportunity: (opp: Opportunity) => void;
  onDuplicateOpportunity: (opp: Opportunity) => void;
  onToggleFavorite: (opp: Opportunity) => void;
  onToggleArchive: (opp: Opportunity) => void;
  onVerifyToday: (opp: Opportunity) => void;
  onPromoteToApplication: (opp: Opportunity) => void;
  onToggleTask?: (appId: string, taskId: string) => void;
  onOpenApplications?: () => void;
  onDeleteOpportunity: (opp: Opportunity) => void;
  onNotify?: (msg: string) => void;
}

export function OpportunityDrawer({
  opportunity,
  profile,
  linkedApp = null,
  linkedAppExists,
  onClose,
  onUpdateOpportunity,
  onCriterionRemoved,
  onEditOpportunity,
  onDuplicateOpportunity,
  onToggleFavorite,
  onToggleArchive,
  onVerifyToday,
  onPromoteToApplication,
  onToggleTask,
  onOpenApplications,
  onDeleteOpportunity,
  onNotify,
}: OpportunityDrawerProps) {
  const [newCritLabel, setNewCritLabel] = useState('');
  const [newCritRequired, setNewCritRequired] = useState(true);
  const [newCritEvidence, setNewCritEvidence] = useState('');
  const [newCritStatus, setNewCritStatus] = useState<CriterionStatus>('desconhecido');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  const [quickEditOpen, setQuickEditOpen] = useState(false);
  const [draftDeadline, setDraftDeadline] = useState('');
  const [draftBenefitDeadline, setDraftBenefitDeadline] = useState('');
  const [draftRemText, setDraftRemText] = useState('');
  const [draftRemStatus, setDraftRemStatus] = useState<RemunerationStatus>('desconhecida');
  const [quickEditError, setQuickEditError] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setQuickEditOpen(false);
    setQuickEditError('');
    setCopiedSummary(false);
    if (opportunity) {
      setDraftDeadline(opportunity.deadline || '');
      setDraftBenefitDeadline(opportunity.benefitDeadline || '');
      setDraftRemText(opportunity.remunerationText || '');
      setDraftRemStatus(opportunity.remunerationStatus);
    }
  }, [opportunity?.id]);

  useFocusTrap(Boolean(opportunity), drawerRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!opportunity) return null;

  const today = getTodayBrazilIso();
  const eligibility = evaluateEligibility(opportunity.criteria);
  const priority = calculatePriority(opportunity, profile, today);
  const deadlineInfo = getDeadlineStatus(opportunity.deadline, today);
  const stale = isStaleVerification(opportunity.verifiedAt, today);

  const handleCriterionStatus = (criterionId: string, status: CriterionStatus) => {
    const target = opportunity.criteria.find((c) => c.id === criterionId);
    const nowIso = new Date().toISOString();
    const nextCriteria = opportunity.criteria.map((c) =>
      c.id === criterionId ? { ...c, status, verifiedAt: today } : c,
    );
    const statusLabel =
      status === 'confirmado'
        ? 'Confirmado'
        : status === 'incompativel'
          ? 'Incompatível'
          : 'Desconhecido';
    onUpdateOpportunity({
      ...opportunity,
      criteria: nextCriteria,
      verifiedAt: today,
      changeHistory: appendChangeHistory(
        opportunity.changeHistory,
        `Critério "${target?.label || ''}" alterado para ${statusLabel}.`,
        nowIso,
      ),
      updatedAt: nowIso,
    });
  };

  const handleCriterionField = (
    criterionId: string,
    field: 'evidence' | 'source' | 'required',
    value: string | boolean,
  ) => {
    const nextCriteria = opportunity.criteria.map((c) =>
      c.id === criterionId ? { ...c, [field]: value } : c,
    );
    onUpdateOpportunity({
      ...opportunity,
      criteria: nextCriteria,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleRemoveCriterion = (criterionId: string) => {
    const index = opportunity.criteria.findIndex((c) => c.id === criterionId);
    const removed = index >= 0 ? opportunity.criteria[index] : null;
    const nextCriteria = opportunity.criteria.filter((c) => c.id !== criterionId);
    const nowIso = new Date().toISOString();
    onUpdateOpportunity({
      ...opportunity,
      criteria: nextCriteria,
      changeHistory: removed
        ? appendChangeHistory(opportunity.changeHistory, `Critério removido: ${removed.label}`, nowIso)
        : opportunity.changeHistory,
      updatedAt: nowIso,
    });
    if (removed && onCriterionRemoved) {
      onCriterionRemoved(opportunity.id, removed, index);
    }
  };

  const handleAddCriterion = () => {
    const label = newCritLabel.trim();
    if (!label) return;
    const nowIso = new Date().toISOString();
    const newItem: EligibilityCriterion = {
      id: `crit-${Date.now()}-${randomSuffix()}`,
      label,
      required: newCritRequired,
      status: newCritStatus,
      evidence: newCritEvidence.trim() || 'Pendente de evidência.',
      verifiedAt: newCritStatus === 'desconhecido' ? undefined : today,
    };
    onUpdateOpportunity({
      ...opportunity,
      criteria: [...opportunity.criteria, newItem],
      changeHistory: appendChangeHistory(opportunity.changeHistory, `Critério adicionado: ${label}`, nowIso),
      updatedAt: nowIso,
    });
    setNewCritLabel('');
    setNewCritEvidence('');
    setNewCritRequired(true);
    setNewCritStatus('desconhecido');
  };

  const openQuickEdit = () => {
    setDraftDeadline(opportunity.deadline || '');
    setDraftBenefitDeadline(opportunity.benefitDeadline || '');
    setDraftRemText(opportunity.remunerationText || '');
    setDraftRemStatus(opportunity.remunerationStatus);
    setQuickEditError('');
    setQuickEditOpen(true);
  };

  const handleSaveQuickEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draftDeadline && !isValidIsoDate(draftDeadline)) {
      setQuickEditError('Informe uma data de prazo válida.');
      return;
    }
    if (draftBenefitDeadline && !isValidIsoDate(draftBenefitDeadline)) {
      setQuickEditError('Informe uma data válida para o prazo do benefício.');
      return;
    }
    const nowIso = new Date().toISOString();
    const cleanRemText = draftRemText.trim() || 'Não informada';
    onUpdateOpportunity({
      ...opportunity,
      deadline: draftDeadline,
      benefitDeadline: draftBenefitDeadline || undefined,
      remunerationText: cleanRemText,
      remunerationStatus: draftRemStatus,
      changeHistory: appendChangeHistory(
        opportunity.changeHistory,
        'Prazo e/ou remuneração atualizados no painel lateral.',
        nowIso,
      ),
      updatedAt: nowIso,
    });
    setQuickEditOpen(false);
    setQuickEditError('');
    onNotify?.('Prazo e remuneração atualizados.');
  };

  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const handleCopySummary = async () => {
    const summary = formatOpportunitySummaryText(opportunity, profile, today);
    try {
      await navigator.clipboard.writeText(summary);
      setCopiedSummary(true);
      onNotify?.('Resumo e link oficial copiados.');
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedSummary(false);
      }, 2000);
    } catch {
      onNotify?.('Não foi possível copiar automaticamente neste navegador.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={drawerRef}
        tabIndex={-1}
        className="w-full max-w-xl h-full bg-light-surface-container-lowest dark:bg-dark-modal border-l border-light-outline-variant dark:border-dark-outline-variant flex flex-col"
      >
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-primary dark:text-dark-primary">
              Inspeção de elegibilidade · {GROUP_LABELS[opportunity.group]}
              {opportunity.archived ? ' · Arquivada' : ''}
            </span>
            <h2
              id="drawer-title"
              className="font-headline font-bold text-[22px] leading-tight text-light-on-surface dark:text-dark-on-surface"
            >
              {opportunity.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <EligibilityBadge status={eligibility.status} />
              {(deadlineInfo.severity === 'critical' || deadlineInfo.severity === 'overdue') && (
                <DeadlineBadge status={deadlineInfo} />
              )}
              {stale && <WarningBadge label="Verificação antiga (>30d)" />}
              <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Prazo: {formatDateBr(opportunity.deadline)}
              </span>
              {opportunity.benefitDeadline && (
                <span className="font-mono text-xs text-light-warning dark:text-dark-warning tabular-nums">
                  Benefício: {formatDateBr(opportunity.benefitDeadline)}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-2">
              <button
                type="button"
                aria-pressed={Boolean(opportunity.favorite)}
                onClick={() => onToggleFavorite(opportunity)}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border text-xs font-semibold ${
                  opportunity.favorite
                    ? 'border-light-warning dark:border-dark-warning bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
                    : 'border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${opportunity.favorite ? 'fill-current' : ''}`} aria-hidden="true" />
                <span>{opportunity.favorite ? 'Favorita' : 'Favoritar'}</span>
              </button>
              <button
                type="button"
                onClick={() => onVerifyToday(opportunity)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Confirmar revisão hoje</span>
              </button>
              <button
                type="button"
                onClick={() => onDuplicateOpportunity(opportunity)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Duplicar</span>
              </button>
              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                {copiedSummary ? (
                  <Check className="w-3.5 h-3.5 text-light-success dark:text-dark-success" aria-hidden="true" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedSummary ? 'Copiado' : 'Copiar resumo'}</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleArchive(opportunity)}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                {opportunity.archived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reativar</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Arquivar</span>
                  </>
                )}
              </button>
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar painel"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-5">
          {/* Source & Remuneration summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1">
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Fonte e verificação
              </span>
              {isValidHttpUrl(opportunity.url) ? (
                <a
                  href={opportunity.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-light-link dark:text-dark-link inline-flex items-center gap-1 break-all underline underline-offset-2 hover:opacity-85"
                >
                  <span>{opportunity.sourceLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              ) : (
                <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                  {opportunity.sourceLabel || 'URL inválida ou não informada'}
                </span>
              )}
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                Verificado em {formatDateBr(opportunity.verifiedAt)}
              </span>
            </div>

            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Prazo e remuneração
                </span>
                {!quickEditOpen && (
                  <button
                    type="button"
                    onClick={openQuickEdit}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-light-link dark:text-dark-link hover:underline"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    <span>Editar rápido</span>
                  </button>
                )}
              </div>
              {quickEditOpen ? (
                <form onSubmit={handleSaveQuickEdit} className="flex flex-col gap-2 pt-1">
                  <label className="flex flex-col gap-0.5 text-xs">
                    <span className="font-semibold">Prazo principal</span>
                    <input
                      type="date"
                      value={draftDeadline}
                      onChange={(e) => {
                        setDraftDeadline(e.target.value);
                        if (quickEditError) setQuickEditError('');
                      }}
                      className="min-h-[36px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-mono text-xs"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-xs">
                    <span className="font-semibold">Prazo do benefício (opcional)</span>
                    <input
                      type="date"
                      value={draftBenefitDeadline}
                      onChange={(e) => {
                        setDraftBenefitDeadline(e.target.value);
                        if (quickEditError) setQuickEditError('');
                      }}
                      className="min-h-[36px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface font-mono text-xs"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-xs">
                    <span className="font-semibold">Remuneração / benefício</span>
                    <input
                      type="text"
                      value={draftRemText}
                      onChange={(e) => setDraftRemText(e.target.value)}
                      placeholder="Ex.: R$ 2.100/mês ou Isenção"
                      className="min-h-[36px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-xs"
                    />
                  </label>
                  <label className="flex flex-col gap-0.5 text-xs">
                    <span className="font-semibold">Status do valor</span>
                    <select
                      value={draftRemStatus}
                      onChange={(e) => setDraftRemStatus(e.target.value as RemunerationStatus)}
                      className="min-h-[36px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-xs font-semibold"
                    >
                      <option value="confirmada">Confirmada</option>
                      <option value="estimada">Estimada</option>
                      <option value="desconhecida">Desconhecida</option>
                    </select>
                  </label>
                  {quickEditError && (
                    <p role="alert" className="text-xs font-semibold text-light-error dark:text-dark-error">
                      {quickEditError}
                    </p>
                  )}
                  <div className="flex items-center justify-end gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickEditOpen(false);
                        setQuickEditError('');
                      }}
                      className="min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="min-h-[34px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
                    >
                      Salvar
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <span className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {opportunity.remunerationText || 'Não informada'}
                  </span>
                  <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Status:{' '}
                    {opportunity.remunerationStatus === 'confirmada'
                      ? 'Confirmada'
                      : opportunity.remunerationStatus === 'estimada'
                        ? 'Estimada'
                        : 'Desconhecida'}{' '}
                    · {opportunity.isRemote === true ? 'Remoto' : opportunity.isRemote === false ? 'Presencial/Híbrido' : 'Formato desconhecido'}
                  </span>
                  {opportunity.costsText && (
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Custos/condições: {opportunity.costsText}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Linked Application & Tasks Preview */}
          {linkedApp && (
            <section
              aria-label="Candidatura vinculada"
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3.5 flex flex-col gap-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <KanbanSquare className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-bold text-light-on-surface dark:text-dark-on-surface">
                    Candidatura vinculada · {APPLICATION_STAGE_LABELS[linkedApp.stage] || linkedApp.stage}
                  </h3>
                </div>
                {onOpenApplications && (
                  <button
                    type="button"
                    onClick={onOpenApplications}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-light-link dark:text-dark-link hover:underline shrink-0"
                  >
                    <span>Ver no quadro</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                <span>Prazo da candidatura: {formatDateBr(linkedApp.deadline)}</span>
                <span>
                  Tarefas: {linkedApp.tasks.filter((t) => t.done).length}/{linkedApp.tasks.length}
                </span>
              </div>
              {linkedApp.nextStep && (
                <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong className="text-light-on-surface dark:text-dark-on-surface">Próximo passo:</strong>{' '}
                  {linkedApp.nextStep}
                </p>
              )}
              {linkedApp.tasks.length > 0 && (
                <ul className="flex flex-col gap-1 border-t border-light-outline-variant dark:border-dark-outline-variant pt-2">
                  {linkedApp.tasks.map((task) => (
                    <li key={task.id}>
                      <label className="flex items-start gap-2 cursor-pointer text-xs">
                        <input
                          type="checkbox"
                          checked={task.done}
                          disabled={!onToggleTask}
                          onChange={() => onToggleTask?.(linkedApp.id, task.id)}
                          className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                        />
                        <span
                          className={
                            task.done
                              ? 'line-through text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              : 'text-light-on-surface dark:text-dark-on-surface'
                          }
                        >
                          {task.label}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {((opportunity.tags && opportunity.tags.length > 0) ||
            (opportunity.requiredDocs && opportunity.requiredDocs.length > 0)) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {opportunity.tags && opportunity.tags.length > 0 && (
                <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1.5">
                  <span className="font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Etiquetas
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {opportunity.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low font-mono text-xs"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {opportunity.requiredDocs && opportunity.requiredDocs.length > 0 && (
                <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1.5">
                  <span className="font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Documentação necessária
                  </span>
                  <ul className="list-disc pl-4 flex flex-col gap-0.5 text-light-on-surface dark:text-dark-on-surface">
                    {opportunity.requiredDocs.map((doc) => (
                      <li key={doc}>{doc}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Explainable Priority Box */}
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                Por que esta prioridade?
              </span>
              <span
                className={`font-mono text-xs tabular-nums font-semibold ${
                  priority.blocked
                    ? 'text-light-warning dark:text-dark-warning'
                    : 'text-light-primary dark:text-dark-primary'
                }`}
              >
                {priority.blocked ? `Bloqueado (${priority.score}/100)` : `Prioridade ${priority.score}/100`}
              </span>
            </div>
            <p className="text-[13px] leading-[19px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {priority.explanation}
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant text-center">
              {(
                [
                  ['Prazo', priority.components.prazo],
                  ['Compat.', priority.components.compatibilidade],
                  ['Valor', priority.components.valor],
                  ['Esforço', priority.components.esforco],
                  ['Conf.', priority.components.confianca],
                ] as const
              ).map(([label, val]) => (
                <div key={label} className="flex flex-col">
                  <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {label}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Criteria List */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-[16px] text-light-on-surface dark:text-dark-on-surface">
                Critérios por evidência ({opportunity.criteria.length})
              </h3>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                {eligibility.confirmedRequiredCount}/{eligibility.totalRequiredCount} obrigatórios confirmados
              </span>
            </div>

            {/* Apply ready criteria template */}
            <div className="no-print rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-2.5 flex flex-wrap items-center gap-2">
              <label htmlFor="drawer-criteria-tpl" className="sr-only">
                Aplicar modelo pronto de critérios
              </label>
              <select
                id="drawer-criteria-tpl"
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="flex-1 min-w-[200px] min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-input text-xs font-semibold"
              >
                <option value="">Aplicar modelo de critérios por tipo de edital...</option>
                {CRITERIA_TEMPLATE_PRESETS.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedTemplateId}
                onClick={() => {
                  if (!selectedTemplateId) return;
                  const additions = buildCriteriaFromTemplate(selectedTemplateId, opportunity.criteria);
                  if (additions.length === 0) {
                    onNotify?.('Todos os critérios deste modelo já existem nesta oportunidade.');
                    setSelectedTemplateId('');
                    return;
                  }
                  const tpl = CRITERIA_TEMPLATE_PRESETS.find((t) => t.id === selectedTemplateId);
                  const nowIso = new Date().toISOString();
                  onUpdateOpportunity({
                    ...opportunity,
                    criteria: [...opportunity.criteria, ...additions],
                    changeHistory: appendChangeHistory(
                      opportunity.changeHistory,
                      `Modelo "${tpl?.label || selectedTemplateId}" aplicado (+${additions.length} critérios).`,
                      nowIso,
                    ),
                    updatedAt: nowIso,
                  });
                  onNotify?.(`${additions.length} critérios adicionados como Desconhecido.`);
                  setSelectedTemplateId('');
                }}
                className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Aplicar modelo</span>
              </button>
            </div>

            {opportunity.criteria.length === 0 ? (
              <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded p-4">
                Nenhum critério cadastrado. Sem requisitos obrigatórios confirmados, esta oportunidade permanece como Desconhecido.
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {opportunity.criteria.map((c) => (
                  <div
                    key={c.id}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex flex-col gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {c.label}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <label className="inline-flex items-center gap-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={c.required}
                              onChange={(e) => handleCriterionField(c.id, 'required', e.target.checked)}
                              className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                            />
                            <span>Obrigatório</span>
                          </label>
                          {c.verifiedAt && (
                            <span className="font-mono tabular-nums">· Verificado {formatDateBr(c.verifiedAt)}</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCriterion(c.id)}
                        aria-label={`Remover critério ${c.label}`}
                        className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error hover:bg-light-error-container/40 dark:hover:bg-dark-error-container/30 shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5" role="group" aria-label={`Status de ${c.label}`}>
                      <button
                        type="button"
                        aria-pressed={c.status === 'confirmado'}
                        onClick={() => handleCriterionStatus(c.id, 'confirmado')}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded text-xs font-semibold border transition-colors ${
                          c.status === 'confirmado'
                            ? 'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border-light-success dark:border-dark-success'
                            : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Confirmado</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={c.status === 'desconhecido'}
                        onClick={() => handleCriterionStatus(c.id, 'desconhecido')}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded text-xs font-semibold border transition-colors ${
                          c.status === 'desconhecido'
                            ? 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border-light-warning dark:border-dark-warning'
                            : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Desconhecido</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={c.status === 'incompativel'}
                        onClick={() => handleCriterionStatus(c.id, 'incompativel')}
                        className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2.5 rounded text-xs font-semibold border transition-colors ${
                          c.status === 'incompativel'
                            ? 'bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border-light-error dark:border-dark-error'
                            : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                        }`}
                      >
                        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Incompatível</span>
                      </button>
                    </div>

                    <input
                      type="text"
                      value={c.evidence}
                      onChange={(e) => handleCriterionField(c.id, 'evidence', e.target.value)}
                      placeholder="Evidência ou trecho do edital..."
                      aria-label={`Evidência para ${c.label}`}
                      className="w-full min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-xs text-light-on-surface dark:text-dark-on-surface"
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Add New Criterion */}
            <div className="rounded border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex flex-col gap-2.5 bg-light-surface-container-low dark:bg-dark-surface-container-low">
              <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                Adicionar novo critério
              </span>
              <input
                type="text"
                value={newCritLabel}
                onChange={(e) => setNewCritLabel(e.target.value)}
                aria-label="Descrição do novo critério"
                placeholder="Ex.: Residência no Brasil ou domínio do idioma"
                className="w-full min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
              <input
                type="text"
                value={newCritEvidence}
                onChange={(e) => setNewCritEvidence(e.target.value)}
                aria-label="Evidência ou fonte do novo critério (opcional)"
                placeholder="Evidência / fonte (opcional)"
                className="w-full min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCritRequired}
                      onChange={(e) => setNewCritRequired(e.target.checked)}
                      className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                    />
                    <span>Obrigatório</span>
                  </label>
                  <select
                    value={newCritStatus}
                    onChange={(e) => setNewCritStatus(e.target.value as CriterionStatus)}
                    aria-label="Status inicial do critério"
                    className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                  >
                    <option value="desconhecido">Desconhecido</option>
                    <option value="confirmado">Confirmado</option>
                    <option value="incompativel">Incompatível</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleAddCriterion}
                  disabled={!newCritLabel.trim()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold border border-light-primary/20 dark:border-dark-primary/25 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Adicionar</span>
                </button>
              </div>
            </div>
          </div>

          {opportunity.notes && (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong className="block text-light-on-surface dark:text-dark-on-surface mb-1">
                Observações
              </strong>
              {opportunity.notes}
            </div>
          )}

          {opportunity.changeHistory && opportunity.changeHistory.length > 0 && (
            <details className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-xs">
              <summary className="cursor-pointer px-3.5 py-2.5 font-semibold text-light-on-surface dark:text-dark-on-surface">
                Histórico de alterações ({opportunity.changeHistory.length})
              </summary>
              <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant border-t border-light-outline-variant dark:border-dark-outline-variant px-3.5">
                {opportunity.changeHistory.map((h, i) => (
                  <li key={`${h.at}-${i}`} className="py-2 flex flex-col gap-0.5">
                    <span className="text-light-on-surface dark:text-dark-on-surface">{h.summary}</span>
                    <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {new Date(h.at).toLocaleString('pt-BR')}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2 shrink-0 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onEditOpportunity(opportunity)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteOpportunity(opportunity)}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded border border-light-error dark:border-dark-error text-light-error dark:text-dark-error text-xs font-semibold hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/30"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Excluir</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            {!linkedAppExists && (
              <button
                type="button"
                onClick={() => onPromoteToApplication(opportunity)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold"
              >
                <span>Criar candidatura</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
            >
              Concluir revisão
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
