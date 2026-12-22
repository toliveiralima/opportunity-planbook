import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Brain,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  HelpCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import type { ApplicationItem, Competency, Opportunity, ViewRoute } from '../types';
import { formatDateBr, getTodayBrazilIso } from '../lib/domain';
import { buildWeeklyReviewSummary, type WeeklyReviewBucketKey } from '../lib/workflows';
import { useFocusTrap } from '../lib/useFocusTrap';

interface WeeklyReviewModalProps {
  open: boolean;
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  onClose: () => void;
  onInspectOpportunity: (opp: Opportunity) => void;
  onVerifyToday: (opp: Opportunity) => void;
  onToggleTask: (appId: string, taskId: string) => void;
  onNavigate: (route: ViewRoute) => void;
}

interface ReviewStepMeta {
  key: WeeklyReviewBucketKey;
  title: string;
  subtitle: string;
  count: number;
}

export function WeeklyReviewModal({
  open,
  opportunities,
  applications,
  competencies,
  onClose,
  onInspectOpportunity,
  onVerifyToday,
  onToggleTask,
  onNavigate,
}: WeeklyReviewModalProps) {
  const today = getTodayBrazilIso();
  const summary = useMemo(
    () => buildWeeklyReviewSummary(opportunities, applications, competencies, today),
    [opportunities, applications, competencies, today],
  );

  const steps: ReviewStepMeta[] = useMemo(
    () => [
      {
        key: 'deadlines',
        title: '1. Prazos críticos (até 7 dias)',
        subtitle: 'Decida o que precisa de ação imediata antes do vencimento.',
        count: summary.deadlines.length,
      },
      {
        key: 'eligibility',
        title: '2. Elegibilidade pendente',
        subtitle: 'Itens bloqueados por requisito obrigatório ainda Desconhecido.',
        count: summary.pendingEligibility.length,
      },
      {
        key: 'stale',
        title: '3. Verificações antigas (> 30 dias)',
        subtitle: 'Confirme se a fonte oficial continua vigente ou atualize hoje.',
        count: summary.staleVerifications.length,
      },
      {
        key: 'tasks',
        title: '4. Tarefas pendentes de candidaturas',
        subtitle: 'Marque o que já foi concluído ou avance o próximo passo.',
        count: summary.pendingTasks.length,
      },
      {
        key: 'competencies',
        title: '5. Lacunas de competência',
        subtitle: 'Revise evidências pendentes e metas vinculadas.',
        count: summary.openCompetencies.length,
      },
    ],
    [summary],
  );

  const [stepIndex, setStepIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const firstNonEmpty = steps.findIndex((s) => s.count > 0);
    setStepIndex(firstNonEmpty >= 0 ? firstNonEmpty : 0);
  }, [open]);

  useFocusTrap(open, dialogRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!open) return null;

  const currentStep = steps[stepIndex] || steps[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="weekly-review-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-3xl max-h-[88vh] rounded-md border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-light-outline-variant dark:border-dark-outline-variant flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="weekly-review-title"
              className="font-headline font-bold text-[19px] leading-tight flex items-center gap-2"
            >
              <ClipboardCheck className="w-5 h-5 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
              <span>Revisão semanal guiada</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              {summary.allClear
                ? 'Nenhuma pendência crítica aberta hoje. Seu plano semanal está em dia.'
                : `${summary.totalPendingCount} ${summary.totalPendingCount === 1 ? 'pendência distribuída' : 'pendências distribuídas'} em 5 etapas de checagem.`}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar revisão semanal"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Stepper pills (neutral tabular buttons) */}
        <div className="px-4 sm:px-5 py-2.5 border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card flex flex-wrap gap-1.5">
          {steps.map((step, idx) => {
            const active = idx === stepIndex;
            return (
              <button
                key={step.key}
                type="button"
                aria-pressed={active}
                onClick={() => setStepIndex(idx)}
                className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary'
                    : 'bg-light-surface-container-lowest dark:bg-dark-modal border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary dark:hover:border-dark-primary'
                }`}
              >
                <span>{idx + 1}</span>
                <span className="hidden sm:inline">
                  {step.key === 'deadlines'
                    ? 'Prazos'
                    : step.key === 'eligibility'
                      ? 'Elegibilidade'
                      : step.key === 'stale'
                        ? 'Verificações'
                        : step.key === 'tasks'
                          ? 'Tarefas'
                          : 'Competências'}
                </span>
                <span className="font-mono tabular-nums opacity-85">({step.count})</span>
              </button>
            );
          })}
        </div>

        {/* Step Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-3">
          <div>
            <h3 className="font-semibold text-[15px] text-light-on-surface dark:text-dark-on-surface">
              {currentStep.title}
            </h3>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
              {currentStep.subtitle}
            </p>
          </div>

          {currentStep.count === 0 ? (
            <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-6 text-center flex flex-col items-center gap-2">
              <CheckCircle2 className="w-6 h-6 text-light-success dark:text-dark-success" aria-hidden="true" />
              <p className="text-sm font-semibold">Tudo resolvido nesta etapa</p>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Avance para a próxima etapa ou conclua a revisão.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {currentStep.key === 'deadlines' &&
                summary.deadlines.map(({ opp, daysLeft }) => (
                  <li
                    key={opp.id}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-semibold">{opp.title}</span>
                      <span className="text-xs font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                        <span>
                          {daysLeft < 0
                            ? `Vencido há ${Math.abs(daysLeft)}d`
                            : daysLeft === 0
                              ? 'Vence hoje'
                              : `Vence em ${daysLeft}d`}
                          {' · '}
                          {formatDateBr(opp.benefitDeadline || opp.deadline)}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onInspectOpportunity(opp);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Inspecionar</span>
                    </button>
                  </li>
                ))}

              {currentStep.key === 'eligibility' &&
                summary.pendingEligibility.map(({ opp, pendingCount }) => (
                  <li
                    key={opp.id}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-semibold">{opp.title}</span>
                      <span className="text-xs text-light-warning dark:text-dark-warning inline-flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {pendingCount} {pendingCount === 1 ? 'requisito obrigatório pendente' : 'requisitos obrigatórios pendentes'}
                        </span>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onInspectOpportunity(opp);
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Validar critérios</span>
                    </button>
                  </li>
                ))}

              {currentStep.key === 'stale' &&
                summary.staleVerifications.map((opp) => (
                  <li
                    key={opp.id}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-semibold">{opp.title}</span>
                      <span className="text-xs font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant inline-flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                        <span>Última verificação: {formatDateBr(opp.verifiedAt)} · {opp.sourceLabel}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onVerifyToday(opp)}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded border border-light-success/50 dark:border-dark-success/50 text-light-success dark:text-dark-success text-xs font-semibold hover:bg-light-success-container/50 dark:hover:bg-dark-success-container/40"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verificada hoje</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectOpportunity(opp);
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Abrir</span>
                      </button>
                    </div>
                  </li>
                ))}

              {currentStep.key === 'tasks' &&
                summary.pendingTasks.map(({ app, task }) => (
                  <li
                    key={`${app.id}-${task.id}`}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2.5 cursor-pointer min-w-0 flex-1">
                      <input
                        id={`weekly-task-${app.id}-${task.id}`}
                        type="checkbox"
                        checked={task.done}
                        onChange={() => onToggleTask(app.id, task.id)}
                        className="mt-0.5 w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary shrink-0"
                      />
                      <label htmlFor={`weekly-task-${app.id}-${task.id}`} className="flex flex-col gap-0.5 min-w-0 flex-1 cursor-pointer">
                        <span className="text-sm font-semibold"><span className="sr-only">Tarefa </span>{task.label}</span>
                        <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {app.title}
                          {task.dueDate ? ` · Prazo ${formatDateBr(task.dueDate)}` : ''}
                        </span>
                      </label>
                    </div>
                  </li>
                ))}

              {currentStep.key === 'competencies' &&
                summary.openCompetencies.map((comp) => (
                  <li
                    key={comp.id}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-wrap items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-semibold inline-flex items-center gap-1.5">
                        <Brain className="w-4 h-4 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                        <span>{comp.name}</span>
                      </span>
                      <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Progresso: {typeof comp.planProgress === 'number' ? comp.planProgress : 0}%
                        {comp.targetDate ? ` · Meta ${formatDateBr(comp.targetDate)}` : ''}
                        {comp.goal ? ` · ${comp.goal}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate('competencias');
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      <span>Abrir matriz</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low dark:bg-dark-card">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:bg-light-surface-container dark:hover:bg-dark-hover disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Anterior</span>
          </button>
          <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Etapa {stepIndex + 1} de {steps.length}
          </span>
          {stepIndex < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
            >
              <span>Próxima etapa</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>Concluir revisão</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
