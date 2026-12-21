import { useState, useRef } from 'react';
import {
  X,
  Plus,
  Trash2,
  ExternalLink,
  CheckCircle2,
  HelpCircle,
  XCircle,
  ArrowRight,
  Pencil,
} from 'lucide-react';
import type {
  CriterionStatus,
  EligibilityCriterion,
  EligibilityProfile,
  Opportunity,
} from '../types';
import {
  calculatePriority,
  evaluateEligibility,
  formatDateBr,
  getDeadlineStatus,
  getTodayIso,
  GROUP_LABELS,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge } from './StatusBadge';
import { useFocusTrap } from '../lib/useFocusTrap';

interface OpportunityDrawerProps {
  opportunity: Opportunity | null;
  profile: EligibilityProfile;
  linkedAppExists: boolean;
  onClose: () => void;
  onUpdateOpportunity: (updated: Opportunity) => void;
  onEditOpportunity: (opp: Opportunity) => void;
  onPromoteToApplication: (opp: Opportunity) => void;
  onDeleteOpportunity: (opp: Opportunity) => void;
}

export function OpportunityDrawer({
  opportunity,
  profile,
  linkedAppExists,
  onClose,
  onUpdateOpportunity,
  onEditOpportunity,
  onPromoteToApplication,
  onDeleteOpportunity,
}: OpportunityDrawerProps) {
  const [newCritLabel, setNewCritLabel] = useState('');
  const [newCritRequired, setNewCritRequired] = useState(true);
  const [newCritEvidence, setNewCritEvidence] = useState('');
  const [newCritStatus, setNewCritStatus] = useState<CriterionStatus>('desconhecido');

  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(Boolean(opportunity), drawerRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!opportunity) return null;

  const eligibility = evaluateEligibility(opportunity.criteria);
  const priority = calculatePriority(opportunity, profile);
  const deadlineInfo = getDeadlineStatus(opportunity.deadline);

  const handleCriterionStatus = (criterionId: string, status: CriterionStatus) => {
    const today = getTodayIso();
    const nextCriteria = opportunity.criteria.map((c) =>
      c.id === criterionId ? { ...c, status, verifiedAt: today } : c,
    );
    onUpdateOpportunity({
      ...opportunity,
      criteria: nextCriteria,
      verifiedAt: today,
      updatedAt: new Date().toISOString(),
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
    const nextCriteria = opportunity.criteria.filter((c) => c.id !== criterionId);
    onUpdateOpportunity({
      ...opportunity,
      criteria: nextCriteria,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddCriterion = () => {
    const label = newCritLabel.trim();
    if (!label) return;
    const newItem: EligibilityCriterion = {
      id: `crit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label,
      required: newCritRequired,
      status: newCritStatus,
      evidence: newCritEvidence.trim() || 'Pendente de evidência.',
      verifiedAt: newCritStatus === 'desconhecido' ? undefined : getTodayIso(),
    };
    onUpdateOpportunity({
      ...opportunity,
      criteria: [...opportunity.criteria, newItem],
      updatedAt: new Date().toISOString(),
    });
    setNewCritLabel('');
    setNewCritEvidence('');
    setNewCritRequired(true);
    setNewCritStatus('desconhecido');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-ink/50 flex justify-end"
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
        className="w-full max-w-xl h-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-l border-light-outline-variant dark:border-dark-outline-variant flex flex-col"
      >
        {/* Header */}
        <div className="p-6 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-primary dark:text-dark-primary">
              Inspeção de elegibilidade · {GROUP_LABELS[opportunity.group]}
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
              <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Prazo: {formatDateBr(opportunity.deadline)}
              </span>
              {opportunity.benefitDeadline && (
                <span className="font-mono text-xs text-light-warning dark:text-dark-warning tabular-nums">
                  Benefício: {formatDateBr(opportunity.benefitDeadline)}
                </span>
              )}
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
              <a
                href={opportunity.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-xs text-light-link dark:text-dark-link inline-flex items-center gap-1 break-all hover:underline"
              >
                <span>{opportunity.sourceLabel}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </a>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                Verificado em {formatDateBr(opportunity.verifiedAt)}
              </span>
            </div>

            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1">
              <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Remuneração e formato
              </span>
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
            </div>
          </div>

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
                  <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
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
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-semibold text-[16px] text-light-on-surface dark:text-dark-on-surface">
                Critérios por evidência ({opportunity.criteria.length})
              </h3>
              <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                {eligibility.confirmedRequiredCount}/{eligibility.totalRequiredCount} obrigatórios confirmados
              </span>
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
                              className="rounded border-light-outline text-light-primary"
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

                    {/* Three-state toggle buttons */}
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
                      className="rounded border-light-outline text-light-primary"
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
