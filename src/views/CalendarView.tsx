import { useMemo, useState } from 'react';
import { Contrast, Download, Copy, CalendarX2, BellRing, CheckCircle2, HelpCircle } from 'lucide-react';
import type { ApplicationItem, Opportunity, ThemePreference } from '../types';
import {
  buildCalendarEvents,
  formatShortDateBr,
  generateIcsContent,
  getDeadlineStatus,
  getTodayIso,
  groupCalendarEventsByProximity,
} from '../lib/domain';
import { DeadlineBadge } from '../components/StatusBadge';

interface CalendarViewProps {
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  theme: ThemePreference;
  onToggleTheme: () => void;
  onNotify: (message: string) => void;
}

export function CalendarView({
  opportunities,
  applications,
  theme,
  onToggleTheme,
  onNotify,
}: CalendarViewProps) {
  const [kindFilter, setKindFilter] = useState<'all' | 'beneficio' | 'candidatura'>('all');
  const today = getTodayIso();

  const allEvents = useMemo(
    () => buildCalendarEvents(opportunities, applications),
    [opportunities, applications],
  );

  const visibleEvents = useMemo(
    () => (kindFilter === 'all' ? allEvents : allEvents.filter((ev) => ev.kind === kindFilter)),
    [allEvents, kindFilter],
  );

  const proximityGroups = useMemo(
    () => groupCalendarEventsByProximity(visibleEvents, today),
    [visibleEvents, today],
  );

  const icsContent = useMemo(
    () => generateIcsContent(visibleEvents),
    [visibleEvents],
  );

  const handleCopyIcs = async () => {
    if (visibleEvents.length === 0) {
      onNotify('Nenhum evento com data válida para copiar.');
      return;
    }
    try {
      await navigator.clipboard.writeText(icsContent);
      onNotify(`Conteúdo .ics copiado (${visibleEvents.length} evento(s)).`);
    } catch {
      onNotify('Não foi possível copiar automaticamente. Abra a pré-visualização abaixo para selecionar o texto.');
    }
  };

  const handleDownloadIcs = () => {
    if (visibleEvents.length === 0) {
      onNotify('Nenhum evento com data válida para exportar.');
      return;
    }
    try {
      const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'opportunity-planbook-prazos.ics';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      onNotify(`Arquivo .ics baixado com ${visibleEvents.length} evento(s).`);
    } catch {
      onNotify('Não foi possível gerar o arquivo .ics neste navegador. Use "Copiar".');
    }
  };

  const benefitCount = allEvents.filter((e) => e.kind === 'beneficio').length;
  const appCount = allEvents.filter((e) => e.kind === 'candidatura').length;

  const themeToggleLabel =
    theme === 'dark'
      ? 'Alternar para modo claro'
      : theme === 'light'
        ? 'Alternar para modo escuro'
        : 'Alternar tema (atualmente seguindo o sistema)';

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            Calendário e ICS
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Agenda agrupada por proximidade, separando candidaturas e benefícios.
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
            onClick={handleDownloadIcs}
            disabled={visibleEvents.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold whitespace-nowrap hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Baixar .ics</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4 lg:gap-6">
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">
              Calendário e ICS
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Agenda por proximidade e exportação local.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadIcs}
            disabled={visibleEvents.length === 0}
            aria-label="Baixar arquivo .ics"
            className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary disabled:opacity-50 shrink-0"
          >
            <Download className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {allEvents.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 flex flex-col items-center text-center gap-3">
            <CalendarX2 className="w-8 h-8 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-headline font-bold text-[20px]">Nenhum prazo agendado</h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
              Adicione datas válidas nas oportunidades para agrupá-las aqui e exportá-las em formato .ics.
            </p>
          </section>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[1.45fr_1fr] gap-4 lg:gap-6 items-start">
            {/* Agenda grouped by proximity */}
            <section
              aria-label="Agenda agrupada por proximidade"
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-4"
            >
              <header className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-headline font-semibold text-[16px]">
                  Agenda por proximidade ({visibleEvents.length})
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 no-print" role="group" aria-label="Filtrar eventos">
                  {(
                    [
                      ['all', `Todos (${allEvents.length})`],
                      ['beneficio', `Benefícios (${benefitCount})`],
                      ['candidatura', `Candidaturas (${appCount})`],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={kindFilter === val}
                      onClick={() => setKindFilter(val)}
                      className={`min-h-[40px] px-3 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                        kindFilter === val
                          ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                          : 'border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </header>

              {proximityGroups.length === 0 ? (
                <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-6 text-center">
                  Nenhum evento encontrado para este filtro.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {proximityGroups.map((group) => (
                    <div key={group.key} className="flex flex-col gap-1">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-light-on-surface-variant dark:text-dark-on-surface-variant border-b border-light-outline-variant dark:border-dark-outline-variant pb-1.5">
                        {group.label} · {group.items.length}
                      </h3>
                      <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                        {group.items.map((ev) => {
                          const year = ev.date.slice(0, 4);
                          const isWarn = ev.tone === 'warning';
                          const isOk = ev.tone === 'success';
                          const deadlineInfo = getDeadlineStatus(ev.date, today);

                          return (
                            <article
                              key={ev.id}
                              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3"
                            >
                              <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                <div
                                  className={`w-[54px] shrink-0 rounded border p-1.5 text-center ${
                                    ev.kind === 'beneficio'
                                      ? 'border-light-warning/40 dark:border-dark-warning/45 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container'
                                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface'
                                  }`}
                                >
                                  <span className="block font-mono text-xs tabular-nums font-semibold">
                                    {formatShortDateBr(ev.date)}
                                  </span>
                                  <span className="block text-[10px] font-mono tabular-nums">
                                    {year}
                                  </span>
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                                  <h4 className="font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface break-words">
                                    {ev.title}
                                  </h4>
                                  <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                                    {ev.description}
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {(deadlineInfo.severity === 'critical' || deadlineInfo.severity === 'overdue' || deadlineInfo.severity === 'soon') && (
                                  <DeadlineBadge status={deadlineInfo} />
                                )}
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold whitespace-nowrap border ${
                                    isWarn
                                      ? 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border-light-warning/20 dark:border-dark-warning/25'
                                      : isOk
                                        ? 'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border-light-success/20 dark:border-dark-success/25'
                                        : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface border-light-outline-variant dark:border-dark-outline-variant'
                                  }`}
                                >
                                  {ev.kind === 'beneficio' ? (
                                    <BellRing className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  ) : isOk ? (
                                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  ) : (
                                    <HelpCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  )}
                                  <span>{ev.statusLabel}</span>
                                </span>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* ICS Export Panel */}
            <aside className="flex flex-col gap-4 no-print">
              <section
                aria-label="Exportação ICS"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-3"
              >
                <h2 className="font-headline font-semibold text-[16px]">
                  Exportar iCalendar (.ics)
                </h2>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Geração local RFC 5545 com categorias separadas ({visibleEvents.length} {visibleEvents.length === 1 ? 'evento' : 'eventos'}). Importe em qualquer agenda sem login.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadIcs}
                    disabled={visibleEvents.length === 0}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>Baixar .ics</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyIcs}
                    disabled={visibleEvents.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-50 whitespace-nowrap"
                  >
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>Copiar</span>
                  </button>
                </div>
                <details className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low">
                  <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
                    Pré-visualizar conteúdo .ics
                  </summary>
                  <pre className="p-3 border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px] leading-relaxed overflow-x-auto max-h-[260px] text-light-on-surface dark:text-dark-on-surface">
                    {icsContent}
                  </pre>
                </details>
              </section>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
