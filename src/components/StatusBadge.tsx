import {
  CheckCircle2,
  HelpCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Info,
} from 'lucide-react';
import type { CriterionStatus } from '../types';
import type { DeadlineStatus } from '../lib/domain';

export function EligibilityBadge({
  status,
  labelOverride,
}: {
  status: CriterionStatus;
  labelOverride?: string;
}) {
  if (status === 'confirmado') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container text-xs font-semibold leading-none whitespace-nowrap border border-light-success/20 dark:border-dark-success/25">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{labelOverride || 'Confirmado'}</span>
      </span>
    );
  }

  if (status === 'incompativel') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold leading-none whitespace-nowrap border border-light-error/20 dark:border-dark-error/25">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{labelOverride || 'Incompatível'}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold leading-none whitespace-nowrap border border-light-warning/20 dark:border-dark-warning/25">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{labelOverride || 'Desconhecido'}</span>
    </span>
  );
}

export function DeadlineBadge({ status }: { status: DeadlineStatus }) {
  if (status.severity === 'none') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.label}</span>
      </span>
    );
  }

  if (status.severity === 'overdue') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container text-xs font-semibold leading-none whitespace-nowrap border border-light-error/20 dark:border-dark-error/25 tabular-nums">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.label}</span>
      </span>
    );
  }

  if (status.severity === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold leading-none whitespace-nowrap border border-light-warning/25 dark:border-dark-warning/30 tabular-nums">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.label}</span>
      </span>
    );
  }

  if (status.severity === 'soon') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-info-container dark:bg-dark-info-container text-light-on-info-container dark:text-dark-on-info-container text-xs font-semibold leading-none whitespace-nowrap border border-light-info/20 dark:border-dark-info/25 tabular-nums">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{status.label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap tabular-nums">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status.label}</span>
    </span>
  );
}

export function WarningBadge({
  label,
  icon = 'alert',
}: {
  label: string;
  icon?: 'alert' | 'help';
}) {
  const Icon = icon === 'help' ? HelpCircle : AlertTriangle;
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container text-xs font-semibold leading-none whitespace-nowrap border border-light-warning/20 dark:border-dark-warning/25">
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function SuccessBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container text-xs font-semibold leading-none whitespace-nowrap border border-light-success/20 dark:border-dark-success/25">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
