import { useRef } from 'react';
import { ExternalLink, Eye, Star, X } from 'lucide-react';
import type { ApplicationItem, EligibilityProfile, Opportunity } from '../types';
import {
  APPLICATION_STAGE_LABELS,
  calculatePriority,
  evaluateEligibility,
  formatDateBr,
  getDeadlineStatus,
  getPendingRequiredCriteria,
  getTodayBrazilIso,
  GROUP_LABELS,
  isValidHttpUrl,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge } from './StatusBadge';
import { useFocusTrap } from '../lib/useFocusTrap';

interface CompareOpportunitiesModalProps {
  open: boolean;
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  profile: EligibilityProfile;
  onClose: () => void;
  onInspect: (opp: Opportunity) => void;
}

export function CompareOpportunitiesModal({
  open,
  opportunities,
  applications,
  profile,
  onClose,
  onInspect,
}: CompareOpportunitiesModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(open, modalRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!open || opportunities.length < 2) return null;

  const today = getTodayBrazilIso();
  const appByOppId = new Map<string, ApplicationItem>();
  for (const app of applications) {
    if (app.opportunityId && !appByOppId.has(app.opportunityId)) {
      appByOppId.set(app.opportunityId, app);
    }
  }

  const enriched = opportunities.slice(0, 3).map((opp) => ({
    opp,
    elig: evaluateEligibility(opp.criteria),
    priority: calculatePriority(opp, profile, today),
    deadlineStatus: getDeadlineStatus(opp.deadline, today),
    pendingRequired: getPendingRequiredCriteria(opp.criteria),
    linkedApp: appByOppId.get(opp.id),
  }));

  const gridColsClass = enriched.length === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compare-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        className="w-full max-w-5xl max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-4 sm:p-5 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-light-outline-variant dark:border-dark-outline-variant pb-3">
          <div>
            <h2 id="compare-modal-title" className="font-headline font-bold text-[18px] leading-snug">
              Comparar oportunidades ({enriched.length})
            </h2>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              Visão lado a lado de elegibilidade, prioridade, prazos, remuneração e pendências.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar comparação"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className={`grid grid-cols-1 ${gridColsClass} gap-3`}>
          {enriched.map(({ opp, elig, priority, deadlineStatus, pendingRequired, linkedApp }) => (
            <article
              key={opp.id}
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/45 dark:bg-dark-card p-3.5 flex flex-col gap-3 min-w-0"
            >
              <div className="flex flex-col gap-1 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {GROUP_LABELS[opp.group]}
                  </span>
                  {opp.favorite && (
                    <Star
                      className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning fill-current shrink-0"
                      aria-label="Favorita"
                    />
                  )}
                </div>
                <h3 className="font-headline font-bold text-[15px] leading-snug break-words">
                  {opp.title}
                </h3>
                <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                  {opp.sourceLabel}
                </span>
              </div>

              <dl className="flex flex-col gap-2.5 text-xs flex-1">
                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade
                  </dt>
                  <dd className="flex flex-col items-start gap-1">
                    <EligibilityBadge status={elig.status} />
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {elig.confirmedRequiredCount}/{elig.totalRequiredCount} obrigatórios confirmados
                    </span>
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prioridade
                  </dt>
                  <dd
                    className={`font-mono font-bold tabular-nums ${
                      priority.blocked
                        ? 'text-light-warning dark:text-dark-warning'
                        : 'text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    {priority.blocked ? `Bloqueado · ${priority.score}/100` : `${priority.score}/100`}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazo
                  </dt>
                  <dd className="flex flex-col items-start gap-1 font-mono tabular-nums">
                    <span>{formatDateBr(opp.deadline)}</span>
                    {(deadlineStatus.severity === 'critical' ||
                      deadlineStatus.severity === 'overdue' ||
                      deadlineStatus.severity === 'soon') && (
                      <DeadlineBadge status={deadlineStatus} />
                    )}
                    {opp.benefitDeadline && (
                      <span className="text-xs text-light-warning dark:text-dark-warning">
                        Benefício: {formatDateBr(opp.benefitDeadline)}
                      </span>
                    )}
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Remuneração / Custo
                  </dt>
                  <dd className="flex flex-col gap-0.5">
                    <span>{opp.remunerationText || 'Não informada'}</span>
                    <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {opp.isFree === true ? 'Gratuito' : opp.isFree === false ? opp.costsText || 'Com custo' : 'Custo a confirmar'}
                    </span>
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Formato e esforço
                  </dt>
                  <dd>
                    {opp.isRemote === true ? '100% remoto' : opp.isRemote === false ? 'Presencial/Híbrido' : 'Formato a confirmar'}
                    {' · Esforço '}
                    {opp.effort === 'baixo' ? 'baixo' : opp.effort === 'medio' ? 'médio' : 'alto'}
                  </dd>
                </div>

                <div className="flex flex-col gap-0.5">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Candidatura vinculada
                  </dt>
                  <dd>
                    {linkedApp
                      ? `${APPLICATION_STAGE_LABELS[linkedApp.stage]} (${linkedApp.tasks.filter((t) => !t.done).length} pend.)`
                      : 'Sem candidatura'}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Requisitos pendentes ({pendingRequired.length})
                  </dt>
                  <dd className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {pendingRequired.length === 0
                      ? 'Nenhum requisito obrigatório pendente.'
                      : pendingRequired
                          .slice(0, 3)
                          .map((c) => c.label)
                          .join(' · ')}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInspect(opp);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Inspecionar</span>
                </button>
                {isValidHttpUrl(opp.url) && (
                  <a
                    href={opp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Abrir fonte oficial de ${opp.title}`}
                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                  >
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
