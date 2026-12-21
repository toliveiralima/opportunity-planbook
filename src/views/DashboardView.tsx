import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  HelpCircle,
  CheckCircle2,
  Link2,
  Contrast,
  SlidersHorizontal,
  BellRing,
  Inbox,
  X,
  ArrowUpRight,
} from 'lucide-react';
import type {
  ApplicationItem,
  Competency,
  DeadlineFilter,
  EligibilityProfile,
  Opportunity,
  OpportunityFilters,
  ThemePreference,
  ViewRoute,
} from '../types';
import {
  calculatePriority,
  daysUntil,
  evaluateEligibility,
  formatDateBr,
  getDeadlineStatus,
  getTodayIso,
  GROUP_LABELS,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge, WarningBadge } from '../components/StatusBadge';
import { useFocusTrap } from '../lib/useFocusTrap';

interface DashboardViewProps {
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  profile: EligibilityProfile;
  theme: ThemePreference;
  onToggleTheme: () => void;
  onQuickCaptureUrl: (url: string) => { ok: boolean; message: string };
  onInspectOpportunity: (opp: Opportunity) => void;
  onToggleTask: (appId: string, taskId: string) => void;
  onRestoreSeed: () => void;
  onNavigate: (route: ViewRoute, presetFilters?: Partial<OpportunityFilters>) => void;
  captureInputRef?: React.RefObject<HTMLInputElement | null>;
  onQuickCaptureDraftChange?: (dirty: boolean) => void;
}

export function DashboardView({
  opportunities,
  applications,
  competencies,
  profile,
  theme,
  onToggleTheme,
  onQuickCaptureUrl,
  onInspectOpportunity,
  onToggleTask,
  onRestoreSeed,
  onNavigate,
  captureInputRef,
  onQuickCaptureDraftChange,
}: DashboardViewProps) {
  const localRef = useRef<HTMLInputElement | null>(null);
  const inputRef = captureInputRef || localRef;
  const [urlInput, setUrlInput] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [showExplainModal, setShowExplainModal] = useState(false);
  const explainTriggerRef = useRef<HTMLButtonElement | null>(null);
  const explainDialogRef = useRef<HTMLDivElement | null>(null);
  const explainCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(showExplainModal, explainDialogRef, {
    onEscape: () => setShowExplainModal(false),
    initialFocusRef: explainCloseBtnRef,
    restoreFocus: true,
    returnFocusRef: explainTriggerRef,
  });

  const today = getTodayIso();

  useEffect(() => {
    return () => {
      onQuickCaptureDraftChange?.(false);
    };
  }, [onQuickCaptureDraftChange]);

  const upcomingDeadlinesCount = useMemo(
    () =>
      opportunities.filter((o) => {
        const d = daysUntil(o.deadline, today);
        const bd = o.benefitDeadline ? daysUntil(o.benefitDeadline, today) : null;
        return (d !== null && d >= 0 && d <= 7) || (bd !== null && bd >= 0 && bd <= 7);
      }).length,
    [opportunities, today],
  );

  const benefitAlerts = useMemo(
    () =>
      opportunities
        .filter((o) => o.group === 'beneficios' || o.benefitDeadline)
        .map((o) => {
          const targetDate = o.benefitDeadline || o.deadline;
          const d = daysUntil(targetDate, today);
          return {
            opp: o,
            date: targetDate,
            days: d,
            label: o.benefitLabel || o.title,
          };
        })
        .filter((a) => a.days !== null && a.days >= 0)
        .sort((a, b) => (a.days ?? 999) - (b.days ?? 999)),
    [opportunities, today],
  );

  const nextBenefit = benefitAlerts[0];

  const unknownEligibilityCount = useMemo(
    () => opportunities.filter((o) => evaluateEligibility(o.criteria).status === 'desconhecido').length,
    [opportunities],
  );

  const evidencedComps = useMemo(
    () => competencies.filter((c) => c.status === 'comprovada').length,
    [competencies],
  );
  const gapComps = competencies.length - evidencedComps;

  const rankedOpportunities = useMemo(
    () =>
      [...opportunities]
        .map((opp) => ({
          opp,
          eligibility: evaluateEligibility(opp.criteria),
          priority: calculatePriority(opp, profile, today),
        }))
        .sort((a, b) => {
          if (a.priority.blocked !== b.priority.blocked) return a.priority.blocked ? 1 : -1;
          return b.priority.score - a.priority.score;
        }),
    [opportunities, profile, today],
  );

  const pendingTasks = useMemo(
    () =>
      applications.flatMap((app) =>
        app.tasks
          .filter((t) => !t.done)
          .map((task) => ({
            appId: app.id,
            appTitle: app.title,
            task,
          })),
      ),
    [applications],
  );

  const handleCaptureSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onQuickCaptureUrl(urlInput);
    if (res.ok) {
      setUrlInput('');
      onQuickCaptureDraftChange?.(false);
      setCaptureError('');
      setLastSavedLabel(
        `Salvo localmente às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`,
      );
    } else {
      setCaptureError(res.message);
      setLastSavedLabel('');
      inputRef.current?.focus();
    }
  };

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
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px] text-light-on-surface dark:text-dark-on-surface">
            Gerenciamento
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Próximos passos, prazos críticos e fila semanal explicável.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeToggleLabel}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container whitespace-nowrap"
          >
            <Contrast className="w-4 h-4" aria-hidden="true" />
            <span>Tema</span>
          </button>

          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold whitespace-nowrap hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
          >
            <Link2 className="w-4 h-4" aria-hidden="true" />
            <span>Capturar link</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4 lg:gap-6">
        {/* Compact Mobile Title */}
        <div className="lg:hidden">
          <h1 className="font-headline font-bold text-[22px] leading-tight tracking-[-0.4px]">
            Gerenciamento
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Próximos passos, prazos críticos e fila semanal.
          </p>
        </div>

        {/* Compact Quick URL Capture Bar */}
        <section
          aria-label="Captura rápida de oportunidade"
          className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 lg:px-4 lg:py-3"
        >
          <form
            noValidate
            onSubmit={handleCaptureSubmit}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:gap-3"
          >
            <label htmlFor="quick-capture-url" className="sr-only">
              URL da oportunidade para captura rápida
            </label>
            <div className="relative flex-1 flex items-center">
              <Link2
                className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="quick-capture-url"
                ref={inputRef}
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={urlInput}
                aria-invalid={Boolean(captureError)}
                aria-describedby={
                  captureError
                    ? 'quick-capture-error'
                    : lastSavedLabel
                      ? 'quick-capture-saved'
                      : 'quick-capture-hint'
                }
                onChange={(e) => {
                  const next = e.target.value;
                  setUrlInput(next);
                  onQuickCaptureDraftChange?.(next.trim().length > 0);
                  if (captureError) setCaptureError('');
                }}
                placeholder="Capturar link (https://exemplo.org/edital) — atalho C"
                className={`w-full min-h-[44px] sm:min-h-[40px] pl-9 pr-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant ${
                  captureError
                    ? 'border-light-error dark:border-dark-error'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed whitespace-nowrap"
            >
              Registrar link
            </button>
          </form>

          {captureError ? (
            <p
              id="quick-capture-error"
              role="alert"
              aria-live="assertive"
              className="mt-2 text-xs font-semibold text-light-error dark:text-dark-error"
            >
              {captureError}
            </p>
          ) : lastSavedLabel ? (
            <p
              id="quick-capture-saved"
              role="status"
              aria-live="polite"
              className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-light-success dark:text-dark-success"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{lastSavedLabel} (IndexedDB)</span>
            </p>
          ) : (
            <p id="quick-capture-hint" className="sr-only">
              Informe uma URL completa com http:// ou https://. A verificação de duplicidade é automática.
            </p>
          )}
        </section>

        {/* Empty State */}
        {opportunities.length === 0 ? (
          <section
            aria-label="Nenhuma oportunidade cadastrada"
            className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 flex flex-col items-center text-center gap-3"
          >
            <Inbox className="w-8 h-8 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-headline font-bold text-[20px]">
              Caixa de oportunidades vazia
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
              Cole um link acima para registrar a fonte, revisar critérios e acompanhar prazos localmente.
            </p>
            <button
              type="button"
              onClick={onRestoreSeed}
              className="inline-flex items-center justify-center min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
            >
              Carregar dados demonstrativos
            </button>
          </section>
        ) : (
          <div className="flex flex-col gap-4 lg:gap-6">
            {/* Compact Clickable Metric Strip */}
            <section
              aria-label="Resumo operacional"
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant dark:divide-dark-outline-variant"
            >
              <button
                type="button"
                onClick={() => onNavigate('oportunidades', { deadline: '7d' as DeadlineFilter, eligibility: 'all', group: 'all' })}
                className="text-left p-4 flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazos em 7 dias
                  </span>
                  <Clock className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {upcomingDeadlinesCount}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-light-link dark:text-dark-link">
                    <span>Ver lista</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {nextBenefit
                    ? `Benefício em ${nextBenefit.days} ${nextBenefit.days === 1 ? 'dia' : 'dias'}`
                    : 'Sem benefício próximo'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('oportunidades', { eligibility: 'desconhecido', deadline: 'all', group: 'all' })}
                className="text-left p-4 flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade pendente
                  </span>
                  <HelpCircle className="w-4 h-4 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {unknownEligibilityCount}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-light-link dark:text-dark-link">
                    <span>Revisar</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Critério essencial desconhecido
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('competencias')}
                className="text-left p-4 flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Competências comprovadas
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-light-success dark:text-dark-success shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-on-surface dark:text-dark-on-surface">
                    {evidencedComps}/{competencies.length}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-light-link dark:text-dark-link">
                    <span>Abrir matriz</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {gapComps} {gapComps === 1 ? 'lacuna aberta' : 'lacunas abertas'}
                </span>
              </button>
            </section>

            {/* Asymmetric Workspace — Next Steps & Critical Alerts prioritized first on smaller viewports */}
            <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-4 lg:gap-6 items-start">
              {/* Right rail first on mobile so immediate tasks & critical benefit deadline lead */}
              <div className="flex flex-col gap-4 order-first xl:order-last">
                {nextBenefit && (
                  <section
                    aria-label="Alerta de benefício crítico"
                    className="rounded-md border border-light-warning/40 dark:border-dark-warning/40 bg-light-surface-container-low dark:bg-dark-surface-container-low p-4 flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <WarningBadge
                        label={
                          nextBenefit.days === 0
                            ? 'Expira hoje'
                            : `Expira em ${nextBenefit.days} ${nextBenefit.days === 1 ? 'dia' : 'dias'}`
                        }
                      />
                      <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {formatDateBr(nextBenefit.date)}
                      </span>
                    </div>
                    <div className="flex items-start gap-2">
                      <BellRing className="w-4 h-4 text-light-warning dark:text-dark-warning mt-0.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <h2 className="font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface">
                          {nextBenefit.label}
                        </h2>
                        <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                          Prazo independente da inscrição principal.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectOpportunity(nextBenefit.opp)}
                      className="no-print self-start min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      Inspecionar benefício
                    </button>
                  </section>
                )}

                <section
                  aria-label="Próximas ações"
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-headline font-semibold text-[16px]">
                      Próximos passos
                    </h2>
                    <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {pendingTasks.length} {pendingTasks.length === 1 ? 'pendente' : 'pendentes'}
                    </span>
                  </div>

                  {pendingTasks.length === 0 ? (
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant py-2">
                      Nenhuma tarefa pendente nas candidaturas.
                    </p>
                  ) : (
                    <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant -mx-1">
                      {pendingTasks.slice(0, 6).map(({ appId, task }) => (
                        <li key={`${appId}-${task.id}`} className="py-2 px-1 flex items-start gap-2.5">
                          <input
                            id={`dash-task-${task.id}`}
                            type="checkbox"
                            checked={task.done}
                            onChange={() => onToggleTask(appId, task.id)}
                            className="mt-1 w-4 h-4 rounded border-light-outline dark:border-dark-outline text-light-primary focus:ring-light-primary shrink-0"
                          />
                          <label
                            htmlFor={`dash-task-${task.id}`}
                            className="flex flex-col gap-0.5 cursor-pointer min-w-0 flex-1"
                          >
                            <span className="text-[13px] font-medium leading-snug text-light-on-surface dark:text-dark-on-surface">
                              {task.label}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {task.dueDate
                                ? task.dueDate === today
                                  ? 'Hoje'
                                  : formatDateBr(task.dueDate)
                                : 'Sem prazo'}
                              {task.category ? ` · ${task.category}` : ''}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}

                  <button
                    type="button"
                    onClick={() => onNavigate('candidaturas')}
                    className="no-print self-start text-xs font-semibold text-light-link dark:text-dark-link hover:underline min-h-[36px]"
                  >
                    Abrir quadro de candidaturas →
                  </button>
                </section>
              </div>

              {/* Weekly Queue */}
              <section
                aria-label="Revisão semanal e elegibilidade"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest overflow-hidden order-last xl:order-first"
              >
                <header className="px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline font-semibold text-[16px] leading-snug">
                      Fila semanal priorizada ({rankedOpportunities.length})
                    </h2>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Requisito essencial desconhecido bloqueia status Elegível.
                    </p>
                  </div>
                  <button
                    ref={explainTriggerRef}
                    type="button"
                    onClick={() => setShowExplainModal(true)}
                    className="no-print inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold text-light-primary dark:text-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Critérios</span>
                  </button>
                </header>

                <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {rankedOpportunities.map(({ opp, eligibility, priority }) => {
                    const linkedApp = applications.find((a) => a.opportunityId === opp.id);
                    const deadlineInfo = getDeadlineStatus(opp.deadline, today);

                    return (
                      <article
                        key={opp.id}
                        className="px-4 py-3 flex flex-col gap-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-col gap-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface">
                                {opp.title}
                              </h3>
                              <EligibilityBadge status={eligibility.status} />
                              {(deadlineInfo.severity === 'critical' || deadlineInfo.severity === 'overdue' || deadlineInfo.severity === 'soon') && (
                                <DeadlineBadge status={deadlineInfo} />
                              )}
                            </div>
                            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {GROUP_LABELS[opp.group]} · {linkedApp ? stageLabelPt(linkedApp.stage) : 'Sem candidatura'} · {opp.sourceLabel}
                            </p>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end gap-2 sm:gap-0.5 shrink-0">
                            <span
                              className={`font-mono text-xs font-semibold tabular-nums ${
                                priority.blocked
                                  ? 'text-light-warning dark:text-dark-warning'
                                  : 'text-light-primary dark:text-dark-primary'
                              }`}
                            >
                              {priority.blocked ? `Bloqueado · ${priority.score}` : `Score ${priority.score}`}
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {formatDateBr(opp.deadline)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {opp.remunerationText} · {opp.isRemote === true ? 'Remoto' : opp.isRemote === false ? 'Presencial/Híbrido' : 'Formato a confirmar'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onInspectOpportunity(opp)}
                            className={`no-print inline-flex items-center justify-center min-h-[40px] px-3 rounded text-xs font-semibold whitespace-nowrap ${
                              eligibility.status === 'desconhecido'
                                ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/20 dark:border-dark-primary/25 hover:opacity-90'
                                : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary'
                            }`}
                          >
                            {eligibility.status === 'desconhecido' ? 'Verificar critério' : 'Inspecionar'}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Explain Priority Weights Modal */}
      {showExplainModal && (
        <div
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="explain-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowExplainModal(false);
          }}
        >
          <div
            ref={explainDialogRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="explain-title" className="font-headline font-bold text-[18px]">
                Critérios de prioridade
              </h2>
              <button
                ref={explainCloseBtnRef}
                type="button"
                onClick={() => setShowExplainModal(false)}
                aria-label="Fechar"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Requisitos obrigatórios marcados como <strong>Desconhecido</strong> bloqueiam a elegibilidade e reduzem a confiança para baixa.
            </p>
            <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant border border-light-outline-variant dark:border-dark-outline-variant rounded">
              {[
                ['Prazo', `${profile.weights.prazo}%`],
                ['Compatibilidade', `${profile.weights.compatibilidade}%`],
                ['Valor / impacto', `${profile.weights.valor}%`],
                ['Esforço (inverso)', `${profile.weights.esforco}%`],
                ['Confiança da evidência', `${profile.weights.confianca}%`],
              ].map(([label, weight]) => (
                <div key={label} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>{label}</span>
                  <span className="font-mono text-xs tabular-nums font-semibold text-light-primary dark:text-dark-primary">
                    {weight}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowExplainModal(false);
                  onNavigate('configuracoes');
                }}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                Ajustar pesos
              </button>
              <button
                type="button"
                onClick={() => setShowExplainModal(false)}
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function stageLabelPt(stage: ApplicationItem['stage']): string {
  return {
    triagem: 'Triagem',
    preparacao: 'Em preparação',
    submetida: 'Submetida',
    resultado: 'Resultado',
  }[stage];
}
