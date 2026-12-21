import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  HardDriveDownload,
  HelpCircle,
  Inbox,
  KanbanSquare,
  Link2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Star,
  X,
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
  APPLICATION_STAGE_LABELS,
  type BackupReminderState,
  buildOpportunityDistributionByStage,
  buildWeeklySummaryMarkdown,
  calculatePriority,
  daysUntil,
  evaluateEligibility,
  formatDateBr,
  getDeadlineStatus,
  getTodayBrazilIso,
  GROUP_LABELS,
  isApplicationInProgress,
  isStaleVerification,
} from '../lib/domain';
import { DeadlineBadge, EligibilityBadge, WarningBadge } from '../components/StatusBadge';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useFocusTrap } from '../lib/useFocusTrap';
import { buildWeeklyReviewSummary } from '../lib/workflows';

const DistributionChartCard = lazy(() =>
  import('../components/DistributionChartCard').then((m) => ({
    default: m.DistributionChartCard,
  })),
);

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
  onAddTask?: (appId: string, label: string, dueDate?: string) => void;
  onRestoreSeed: () => void;
  backupReminder?: BackupReminderState;
  onSnoozeBackupReminder?: () => void;
  onNavigate: (route: ViewRoute, presetFilters?: Partial<OpportunityFilters>) => void;
  captureInputRef?: React.RefObject<HTMLInputElement | null>;
  onQuickCaptureDraftChange?: (dirty: boolean) => void;
  onOpenWeeklyReview?: () => void;
  onNotify?: (message: string) => void;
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
  onAddTask,
  onRestoreSeed,
  backupReminder,
  onSnoozeBackupReminder,
  onNavigate,
  captureInputRef,
  onQuickCaptureDraftChange,
  onOpenWeeklyReview,
  onNotify,
}: DashboardViewProps) {
  const localRef = useRef<HTMLInputElement | null>(null);
  const inputRef = captureInputRef || localRef;
  const [urlInput, setUrlInput] = useState('');
  const [captureError, setCaptureError] = useState('');
  const [lastSavedLabel, setLastSavedLabel] = useState('');
  const [showExplainModal, setShowExplainModal] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [quickTaskOpen, setQuickTaskOpen] = useState(false);
  const [quickTaskAppId, setQuickTaskAppId] = useState('');
  const [quickTaskLabel, setQuickTaskLabel] = useState('');
  const [quickTaskDue, setQuickTaskDue] = useState('');
  const [quickTaskError, setQuickTaskError] = useState('');
  const explainTriggerRef = useRef<HTMLButtonElement | null>(null);
  const explainDialogRef = useRef<HTMLDivElement | null>(null);
  const explainCloseBtnRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useFocusTrap(showExplainModal, explainDialogRef, {
    onEscape: () => setShowExplainModal(false),
    initialFocusRef: explainCloseBtnRef,
    restoreFocus: true,
    returnFocusRef: explainTriggerRef,
  });

  const today = getTodayBrazilIso();

  useEffect(() => {
    return () => {
      onQuickCaptureDraftChange?.(false);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, [onQuickCaptureDraftChange]);

  const activeOpportunities = useMemo(
    () => opportunities.filter((o) => !o.archived),
    [opportunities],
  );

  const appByOppId = useMemo(() => {
    const map = new Map<string, ApplicationItem>();
    for (const a of applications) {
      if (a.opportunityId && !map.has(a.opportunityId)) map.set(a.opportunityId, a);
    }
    return map;
  }, [applications]);

  const upcomingDeadlinesCount = useMemo(
    () =>
      activeOpportunities.filter((o) => {
        const d = daysUntil(o.deadline, today);
        const bd = o.benefitDeadline ? daysUntil(o.benefitDeadline, today) : null;
        return (d !== null && d >= 0 && d <= 7) || (bd !== null && bd >= 0 && bd <= 7);
      }).length,
    [activeOpportunities, today],
  );

  const benefitAlerts = useMemo(
    () =>
      activeOpportunities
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
    [activeOpportunities, today],
  );

  const nextBenefit = benefitAlerts[0];

  const rankedOpportunities = useMemo(
    () =>
      activeOpportunities
        .map((opp) => ({
          opp,
          eligibility: evaluateEligibility(opp.criteria),
          priority: calculatePriority(opp, profile, today),
          stale: isStaleVerification(opp.verifiedAt, today),
        }))
        .sort((a, b) => {
          if (a.priority.blocked !== b.priority.blocked) return a.priority.blocked ? 1 : -1;
          return b.priority.score - a.priority.score;
        }),
    [activeOpportunities, profile, today],
  );

  const unknownEligibilityCount = useMemo(
    () => rankedOpportunities.filter((r) => r.eligibility.status === 'desconhecido').length,
    [rankedOpportunities],
  );

  const staleOpps = useMemo(
    () => rankedOpportunities.filter((r) => r.stale),
    [rankedOpportunities],
  );

  const inProgressApps = useMemo(
    () => applications.filter((a) => isApplicationInProgress(a.stage)),
    [applications],
  );
  const inProgressAppsCount = inProgressApps.length;

  const handleQuickTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddTask) return;
    const targetAppId = quickTaskAppId || inProgressApps[0]?.id || '';
    if (!targetAppId) {
      setQuickTaskError('Promova uma oportunidade para Candidaturas antes de criar tarefas.');
      return;
    }
    if (!quickTaskLabel.trim()) {
      setQuickTaskError('Descreva a tarefa antes de adicionar.');
      return;
    }
    onAddTask(targetAppId, quickTaskLabel.trim(), quickTaskDue || undefined);
    setQuickTaskLabel('');
    setQuickTaskDue('');
    setQuickTaskError('');
    setQuickTaskOpen(false);
  };

  const stageDistribution = useMemo(
    () => buildOpportunityDistributionByStage(activeOpportunities, applications),
    [activeOpportunities, applications],
  );

  const { evidencedComps, gapComps } = useMemo(() => {
    const ev = competencies.filter((c) => c.status === 'comprovada').length;
    return { evidencedComps: ev, gapComps: competencies.length - ev };
  }, [competencies]);

  const progressStats = useMemo(() => {
    let totalReq = 0;
    let confirmedReq = 0;
    for (const r of rankedOpportunities) {
      totalReq += r.eligibility.totalRequiredCount;
      confirmedReq += r.eligibility.confirmedRequiredCount;
    }
    let totalTasks = 0;
    let doneTasks = 0;
    for (const a of applications) {
      totalTasks += a.tasks.length;
      doneTasks += a.tasks.filter((t) => t.done).length;
    }
    return {
      criteriaPct: totalReq > 0 ? Math.round((confirmedReq / totalReq) * 100) : 0,
      criteriaLabel: `${confirmedReq}/${totalReq}`,
      tasksPct: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
      tasksLabel: `${doneTasks}/${totalTasks}`,
      compsPct: competencies.length > 0 ? Math.round((evidencedComps / competencies.length) * 100) : 0,
      compsLabel: `${evidencedComps}/${competencies.length}`,
    };
  }, [rankedOpportunities, applications, competencies.length, evidencedComps]);

  const weeklyReviewSummary = useMemo(
    () => buildWeeklyReviewSummary(opportunities, applications, competencies, today),
    [opportunities, applications, competencies, today],
  );

  const pendingTasks = useMemo(
    () =>
      applications
        .filter((a) => isApplicationInProgress(a.stage))
        .flatMap((app) =>
          app.tasks
            .filter((t) => !t.done)
            .map((task) => ({
              appId: app.id,
              appTitle: app.title,
              task,
              days: task.dueDate ? daysUntil(task.dueDate, today) : null,
            })),
        )
        .sort((a, b) => (a.task.dueDate || '9999-12-31').localeCompare(b.task.dueDate || '9999-12-31')),
    [applications, today],
  );

  const urgentTasksCount = useMemo(
    () => pendingTasks.filter((t) => t.days !== null && t.days <= 0).length,
    [pendingTasks],
  );

  const focusQueueItems = useMemo(() => {
    const items: Array<{
      id: string;
      kind: 'prazo' | 'elegibilidade' | 'verificacao';
      tag: string;
      title: string;
      detail: string;
      cta: string;
      tone: 'warning' | 'neutral';
      action: () => void;
    }> = [];

    for (const r of rankedOpportunities) {
      const ds = getDeadlineStatus(r.opp.deadline, today);
      const bDays = r.opp.benefitDeadline ? daysUntil(r.opp.benefitDeadline, today) : null;
      const benefitUrgent = bDays !== null && bDays >= 0 && bDays <= 7;
      if (ds.severity === 'overdue' || ds.severity === 'critical' || benefitUrgent) {
        items.push({
          id: `focus-dl-${r.opp.id}`,
          kind: 'prazo',
          tag: benefitUrgent && bDays !== null ? `Benefício · ${bDays === 0 ? 'Hoje' : `${bDays}d`}` : ds.label,
          title: r.opp.title,
          detail: `${GROUP_LABELS[r.opp.group]} · ${r.opp.sourceLabel}`,
          cta: 'Inspecionar',
          tone: 'warning',
          action: () => onInspectOpportunity(r.opp),
        });
      }
    }

    for (const r of rankedOpportunities) {
      if (r.eligibility.status === 'desconhecido') {
        const pendingReq = r.eligibility.unknownRequiredCount;
        items.push({
          id: `focus-el-${r.opp.id}`,
          kind: 'elegibilidade',
          tag:
            pendingReq > 0
              ? `${pendingReq} ${pendingReq === 1 ? 'critério pendente' : 'critérios pendentes'}`
              : 'Critério desconhecido',
          title: r.opp.title,
          detail: r.eligibility.reason,
          cta: 'Validar',
          tone: 'warning',
          action: () => onInspectOpportunity(r.opp),
        });
      }
    }

    for (const r of staleOpps) {
      items.push({
        id: `focus-st-${r.opp.id}`,
        kind: 'verificacao',
        tag: 'Fonte >30d',
        title: r.opp.title,
        detail: r.opp.verifiedAt
          ? `Última verificação em ${formatDateBr(r.opp.verifiedAt)}`
          : 'Sem data de verificação registrada',
        cta: 'Rever fonte',
        tone: 'neutral',
        action: () => onInspectOpportunity(r.opp),
      });
    }

    return items.slice(0, 5);
  }, [rankedOpportunities, staleOpps, today, onInspectOpportunity]);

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

  const handleCopyWeeklySummary = async () => {
    const markdown = buildWeeklySummaryMarkdown(
      { opportunities, applications, competencies, profile },
      today,
    );
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedSummary(true);
      onNotify?.('Resumo semanal em Markdown copiado para a área de transferência.');
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedSummary(false);
      }, 2200);
    } catch {
      onNotify?.('Não foi possível acessar a área de transferência neste navegador.');
    }
  };

  return (
    <>
      {/* Compact Desktop Header */}
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px] text-light-on-surface dark:text-dark-on-surface">
            Visão geral
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            O que fazer hoje, prazos críticos e fila semanal explicável.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          {onOpenWeeklyReview && (
            <button
              type="button"
              onClick={onOpenWeeklyReview}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-hover whitespace-nowrap"
            >
              <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Revisão semanal</span>
              <span className="font-mono tabular-nums px-1.5 py-0.5 rounded bg-light-surface-container dark:bg-dark-card text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {weeklyReviewSummary.totalPendingCount}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyWeeklySummary}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-hover whitespace-nowrap"
          >
            {copiedSummary ? (
              <Check className="w-4 h-4 text-light-success dark:text-dark-success" aria-hidden="true" />
            ) : (
              <FileText className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{copiedSummary ? 'Resumo copiado' : 'Resumo Markdown'}</span>
          </button>
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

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

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4 lg:gap-5">
        {/* Compact Mobile Title */}
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight tracking-[-0.4px]">
              Visão geral
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Ações de hoje, prazos e fila semanal.
            </p>
          </div>
          <div className="no-print flex items-center gap-1.5 shrink-0">
            {onOpenWeeklyReview && (
              <button
                type="button"
                onClick={onOpenWeeklyReview}
                aria-label="Abrir revisão semanal guiada"
                className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold shrink-0"
              >
                <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                <span>Revisar</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyWeeklySummary}
              aria-label="Copiar resumo semanal em Markdown"
              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold shrink-0"
            >
              {copiedSummary ? (
                <Check className="w-4 h-4 text-light-success dark:text-dark-success" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Resumo</span>
            </button>
          </div>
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

        {/* Soft Backup Reminder Banner */}
        {backupReminder?.show && (
          <section
            role="status"
            aria-label="Lembrete de backup local"
            className="no-print rounded-md border border-light-warning/35 dark:border-dark-warning/35 bg-light-surface-container-low dark:bg-dark-surface-container-low px-4 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
          >
            <div className="flex items-start gap-2.5 min-w-0 sm:flex-1">
              <HardDriveDownload
                className="w-4 h-4 text-light-warning dark:text-dark-warning shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                <strong>
                  {backupReminder.neverBackedUp
                    ? 'Você ainda não fez backup local.'
                    : `Último backup local há ${backupReminder.daysSince} ${backupReminder.daysSince === 1 ? 'dia' : 'dias'}.`}
                </strong>{' '}
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Baixe um arquivo .json em Configurações para proteger seus dados do navegador.
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 pl-6 sm:pl-0">
              <button
                type="button"
                onClick={() => onNavigate('configuracoes')}
                className="min-h-[34px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap"
              >
                Fazer backup
              </button>
              {onSnoozeBackupReminder && (
                <button
                  type="button"
                  onClick={onSnoozeBackupReminder}
                  className="min-h-[34px] px-2.5 rounded text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface whitespace-nowrap"
                >
                  Lembrar depois
                </button>
              )}
            </div>
          </section>
        )}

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
              Cole um link oficial acima para registrar a fonte, revisar critérios de elegibilidade e acompanhar prazos localmente.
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
          <div className="flex flex-col gap-4 lg:gap-5">
            {/* Primary Clickable Metric Strip */}
            <section
              aria-label="Resumo operacional"
              className="rounded-md overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-outline-variant dark:bg-dark-outline-variant grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px"
            >
              <button
                type="button"
                onClick={() => onNavigate('oportunidades', { deadline: '7d' as DeadlineFilter, eligibility: 'all', group: 'all' })}
                className="text-left p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazos em 7 dias
                  </span>
                  <Clock className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums">
                    {upcomingDeadlinesCount}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-light-link dark:text-dark-link">
                    <span>Ver</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {nextBenefit
                    ? `Benefício em ${nextBenefit.days} ${nextBenefit.days === 1 ? 'dia' : 'dias'}`
                    : 'Sem benefício próximo'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('oportunidades', { eligibility: 'desconhecido', deadline: 'all', group: 'all' })}
                className="text-left p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade pendente
                  </span>
                  <HelpCircle className="w-4 h-4 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums">
                    {unknownEligibilityCount}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-light-link dark:text-dark-link">
                    <span>Revisar</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Critério essencial desconhecido
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('candidaturas')}
                className="text-left p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Candidaturas ativas
                  </span>
                  <KanbanSquare className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums">
                    {inProgressAppsCount}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-light-link dark:text-dark-link">
                    <span>Quadro</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {pendingTasks.length} {pendingTasks.length === 1 ? 'tarefa pendente' : 'tarefas pendentes'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('competencias')}
                className="text-left p-4 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest flex flex-col gap-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Competências
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-light-success dark:text-dark-success shrink-0" aria-hidden="true" />
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-headline font-bold text-[26px] leading-[32px] tabular-nums">
                    {evidencedComps}/{competencies.length}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-light-link dark:text-dark-link">
                    <span>Matriz</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </span>
                </div>
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {gapComps} {gapComps === 1 ? 'lacuna aberta' : 'lacunas abertas'}
                </span>
              </button>
            </section>

            {/* Focused Action Panel: Today & Next Actions (consolidates deadlines, pending tasks, unknown criteria & stale checks) */}
            <section
              aria-label="Hoje e próximas ações"
              className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-4 items-start"
            >
              {/* Left: Prioritized Immediate Actions + Pending Application Tasks */}
              <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card overflow-hidden flex flex-col">
                <header className="px-4 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline font-semibold text-[16px] leading-snug">
                      Hoje e próximas ações
                    </h2>
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {urgentTasksCount > 0
                        ? `${urgentTasksCount} ${urgentTasksCount === 1 ? 'tarefa para hoje ou atrasada' : 'tarefas para hoje ou atrasadas'} · ${focusQueueItems.length} ${focusQueueItems.length === 1 ? 'alerta prioritário' : 'alertas prioritários'}`
                        : 'Prazos próximos, critérios desconhecidos, fontes antigas e tarefas ativas.'}
                    </p>
                  </div>
                  {onAddTask && inProgressApps.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={quickTaskOpen}
                      onClick={() => {
                        if (!quickTaskOpen && !quickTaskAppId && inProgressApps[0]) {
                          setQuickTaskAppId(inProgressApps[0].id);
                        }
                        setQuickTaskError('');
                        setQuickTaskOpen((v) => !v);
                      }}
                      className="no-print inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Nova tarefa</span>
                    </button>
                  )}
                </header>

                {quickTaskOpen && onAddTask && inProgressApps.length > 0 && (
                  <form
                    noValidate
                    onSubmit={handleQuickTaskSubmit}
                    className="no-print border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input p-3 flex flex-col gap-2"
                  >
                    <label htmlFor="dash-quick-task-app" className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Candidatura vinculada
                      </span>
                      <select
                        id="dash-quick-task-app"
                        value={quickTaskAppId || inProgressApps[0]?.id || ''}
                        onChange={(e) => setQuickTaskAppId(e.target.value)}
                        className="min-h-[38px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card text-xs font-semibold"
                      >
                        {inProgressApps.map((app) => (
                          <option key={app.id} value={app.id}>
                            {app.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-2">
                      <label htmlFor="dash-quick-task-label" className="flex flex-col gap-1">
                        <span className="sr-only">Descrição da tarefa</span>
                        <input
                          id="dash-quick-task-label"
                          type="text"
                          value={quickTaskLabel}
                          onChange={(e) => {
                            setQuickTaskLabel(e.target.value);
                            if (quickTaskError) setQuickTaskError('');
                          }}
                          placeholder="Ex.: Solicitar histórico escolar atualizado"
                          className="min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card text-xs"
                        />
                      </label>
                      <label htmlFor="dash-quick-task-due" className="flex flex-col gap-1">
                        <span className="sr-only">Data limite (opcional)</span>
                        <input
                          id="dash-quick-task-due"
                          type="date"
                          value={quickTaskDue}
                          onChange={(e) => setQuickTaskDue(e.target.value)}
                          className="min-h-[38px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card font-mono text-xs"
                        />
                      </label>
                    </div>
                    {quickTaskError && (
                      <p role="alert" className="text-xs font-semibold text-light-error dark:text-dark-error">
                        {quickTaskError}
                      </p>
                    )}
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setQuickTaskOpen(false);
                          setQuickTaskError('');
                        }}
                        className="min-h-[34px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="min-h-[34px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
                      >
                        Adicionar
                      </button>
                    </div>
                  </form>
                )}

                {focusQueueItems.length === 0 && pendingTasks.length === 0 ? (
                  <div className="p-5 flex items-center gap-2.5 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <CheckCircle2 className="w-5 h-5 text-light-success dark:text-dark-success shrink-0" aria-hidden="true" />
                    <span>Tudo em dia para hoje — nenhum prazo crítico, critério desconhecido ou tarefa pendente.</span>
                  </div>
                ) : (
                  <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {focusQueueItems.map((item) => (
                      <div
                        key={item.id}
                        className="px-4 py-3 sm:py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-2.5 hover:bg-light-surface-container-low dark:hover:bg-dark-hover transition-colors"
                      >
                        <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.kind === 'prazo' ? (
                              <Clock className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                            ) : item.kind === 'elegibilidade' ? (
                              <HelpCircle className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0" aria-hidden="true" />
                            )}
                            <span className="text-[13px] font-semibold leading-snug">
                              {item.title}
                            </span>
                            <span
                              className={`text-xs font-mono font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                                item.tone === 'warning'
                                  ? 'border-light-warning/35 dark:border-dark-warning/40 text-light-warning dark:text-dark-warning'
                                  : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                              }`}
                            >
                              {item.tag}
                            </span>
                          </div>
                          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant line-clamp-2 sm:truncate">
                            {item.detail}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={item.action}
                          className="no-print self-start sm:self-center min-h-[34px] px-3 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary whitespace-nowrap shrink-0"
                        >
                          {item.cta}
                        </button>
                      </div>
                    ))}

                    {pendingTasks.slice(0, 4).map(({ appId, appTitle, task, days }) => (
                      <div
                        key={`${appId}-${task.id}`}
                        className="px-4 py-2.5 flex items-start gap-2.5 hover:bg-light-surface-container-low dark:hover:bg-dark-hover transition-colors"
                      >
                        <input
                          id={`dash-task-${task.id}`}
                          type="checkbox"
                          checked={task.done}
                          onChange={() => onToggleTask(appId, task.id)}
                          className="mt-1 w-4 h-4 rounded border-light-outline dark:border-dark-outline accent-light-primary dark:accent-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary shrink-0"
                        />
                        <label
                          htmlFor={`dash-task-${task.id}`}
                          className="flex flex-col gap-0.5 cursor-pointer min-w-0 flex-1"
                        >
                          <span className="text-[13px] font-medium leading-snug">
                            {task.label}
                          </span>
                          <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <span
                              className={`font-mono tabular-nums ${
                                days !== null && days <= 0
                                  ? 'text-light-warning dark:text-dark-warning font-semibold'
                                  : ''
                              }`}
                            >
                              {task.dueDate
                                ? days === 0
                                  ? 'Hoje'
                                  : days !== null && days < 0
                                    ? `Atrasada (${formatDateBr(task.dueDate)})`
                                    : formatDateBr(task.dueDate)
                                : 'Sem prazo'}
                            </span>
                            {` · ${appTitle}`}
                          </span>
                        </label>
                      </div>
                    ))}
                  </div>
                )}

                <footer className="no-print px-4 py-2 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-input/60 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onNavigate('candidaturas')}
                    className="font-semibold text-light-link dark:text-dark-link hover:underline min-h-[32px]"
                  >
                    Abrir candidaturas ({pendingTasks.length} {pendingTasks.length === 1 ? 'tarefa' : 'tarefas'}) →
                  </button>
                  {onOpenWeeklyReview && (
                    <button
                      type="button"
                      onClick={onOpenWeeklyReview}
                      className="font-semibold text-light-on-surface dark:text-dark-on-surface hover:underline min-h-[32px]"
                    >
                      Revisão guiada ({weeklyReviewSummary.totalPendingCount})
                    </button>
                  )}
                </footer>
              </div>

              {/* Right: Progress Summary & Benefit Alert */}
              <div className="flex flex-col gap-3">
                {nextBenefit && (
                  <section
                    aria-label="Alerta de benefício crítico"
                    className="rounded-md border border-light-warning/40 dark:border-dark-warning/40 bg-light-surface-container-low dark:bg-dark-card p-4 flex flex-col gap-2"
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
                        <h3 className="font-semibold text-[14px] leading-snug">
                          {nextBenefit.label}
                        </h3>
                        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                          Prazo de benefício independente da inscrição principal.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInspectOpportunity(nextBenefit.opp)}
                      className="no-print self-start min-h-[36px] px-3 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-input text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                    >
                      Inspecionar benefício
                    </button>
                  </section>
                )}

                <section
                  aria-label="Progresso de revisão e verificação de fontes"
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card p-4 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-headline font-semibold text-[15px]">
                      Progresso de revisão
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        staleOpps.length > 0
                          ? 'text-light-warning dark:text-dark-warning'
                          : 'text-light-success dark:text-dark-success'
                      }`}
                    >
                      {staleOpps.length > 0 ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {staleOpps.length > 0
                          ? `${staleOpps.length} fonte(s) >30d`
                          : 'Fontes em dia'}
                      </span>
                    </span>
                  </div>

                  <div className="flex flex-col gap-2 text-xs font-mono tabular-nums">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Critérios obrigatórios
                        </span>
                        <span>{progressStats.criteriaLabel} ({progressStats.criteriaPct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-light-surface-container dark:bg-dark-selected overflow-hidden">
                        <div
                          className="h-full bg-light-primary dark:bg-dark-primary"
                          style={{ width: `${progressStats.criteriaPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Tarefas de candidaturas
                        </span>
                        <span>{progressStats.tasksLabel} ({progressStats.tasksPct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-light-surface-container dark:bg-dark-selected overflow-hidden">
                        <div
                          className="h-full bg-light-success dark:bg-dark-success"
                          style={{ width: `${progressStats.tasksPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          Competências comprovadas
                        </span>
                        <span>{progressStats.compsLabel} ({progressStats.compsPct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-light-surface-container dark:bg-dark-selected overflow-hidden">
                        <div
                          className="h-full bg-light-success dark:bg-dark-success"
                          style={{ width: `${progressStats.compsPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </section>

            {/* Distribution Chart: opportunities by stage and eligibility */}
            <Suspense
              fallback={
                <div
                  aria-label="Carregando gráfico de distribuição"
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card p-4 h-[292px] flex items-center justify-center text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Carregando gráfico...
                </div>
              }
            >
              <DistributionChartCard
                data={stageDistribution}
                onSelectStage={(stageKey) => {
                  onNavigate('oportunidades', {
                    archivedMode: 'ativas',
                    group: 'all',
                    eligibility: 'all',
                    stageBucket: stageKey,
                  });
                }}
              />
            </Suspense>

            {/* Weekly Queue */}
            <section
              aria-label="Revisão semanal e elegibilidade"
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card overflow-hidden"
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

                {rankedOpportunities.length === 0 ? (
                  <p className="p-6 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant text-center">
                    Todas as oportunidades estão arquivadas. Reative em Oportunidades para voltar à fila.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {rankedOpportunities.map(({ opp, eligibility, priority, stale }) => {
                      const linkedApp = appByOppId.get(opp.id);
                      const deadlineInfo = getDeadlineStatus(opp.deadline, today);

                      return (
                        <article
                          key={opp.id}
                          className="px-4 py-3 flex flex-col gap-2 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low transition-colors"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-col gap-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {opp.favorite && (
                                  <Star
                                    className="w-3.5 h-3.5 text-light-warning dark:text-dark-warning fill-current shrink-0"
                                    aria-label="Favorita"
                                  />
                                )}
                                <h3 className="font-semibold text-[14px] leading-snug">
                                  {opp.title}
                                </h3>
                                <EligibilityBadge status={eligibility.status} />
                                {(deadlineInfo.severity === 'critical' || deadlineInfo.severity === 'overdue' || deadlineInfo.severity === 'soon') && (
                                  <DeadlineBadge status={deadlineInfo} />
                                )}
                                {stale && <WarningBadge label="Rever (>30d)" />}
                              </div>
                              <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {GROUP_LABELS[opp.group]} · {linkedApp ? APPLICATION_STAGE_LABELS[linkedApp.stage] : 'Sem candidatura'} · {opp.sourceLabel}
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
                              <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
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
                )}
              </section>
          </div>
        )}
      </main>

      {/* Explain Priority Weights Modal */}
      {showExplainModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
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
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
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
              Requisitos obrigatórios marcados como <strong>Desconhecido</strong> bloqueiam a elegibilidade e reduzem a confiança para baixa. O aplicativo nunca inventa probabilidades de aprovação.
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
