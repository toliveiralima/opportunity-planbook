import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BellRing,
  CalendarX2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  EyeOff,
  HelpCircle,
} from 'lucide-react';
import type {
  ApplicationItem,
  CalendarEventItem,
  Competency,
  Opportunity,
  ThemePreference,
} from '../types';
import {
  addDaysIso,
  buildCalendarEvents,
  buildMonthlyCalendarGrid,
  buildWeeklyCalendarDays,
  formatDateBr,
  formatShortDateBr,
  generateIcsContent,
  getDeadlineStatus,
  getTodayBrazilIso,
  groupCalendarEventsByProximity,
  isValidIsoDate,
} from '../lib/domain';
import { DeadlineBadge } from '../components/StatusBadge';
import { ThemeToggleButton } from '../components/ThemeToggleButton';

type CalendarMode = 'proximidade' | 'mensal' | 'semanal' | 'lista';

const WEEKDAYS_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

interface CalendarViewProps {
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies?: Competency[];
  theme: ThemePreference;
  onToggleTheme: () => void;
  onInspectOpportunity?: (opp: Opportunity) => void;
  onOpenCompetencies?: () => void;
  onQuickSetDeadline?: (opp: Opportunity, isoDate: string) => void;
  onNotify: (message: string) => void;
}

export function CalendarView({
  opportunities,
  applications,
  competencies = [],
  theme,
  onToggleTheme,
  onInspectOpportunity,
  onOpenCompetencies,
  onQuickSetDeadline,
  onNotify,
}: CalendarViewProps) {
  const today = getTodayBrazilIso();
  const [kindFilter, setKindFilter] = useState<'all' | 'beneficio' | 'candidatura' | 'competencia'>('all');
  const [hideOverdue, setHideOverdue] = useState(false);
  const [mode, setMode] = useState<CalendarMode>('proximidade');
  const [cursorDate, setCursorDate] = useState<string>(today);
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [draftDates, setDraftDates] = useState<Record<string, string>>({});
  const [dateErrors, setDateErrors] = useState<Record<string, string>>({});

  const oppById = useMemo(() => {
    const map = new Map<string, Opportunity>();
    for (const o of opportunities) map.set(o.id, o);
    return map;
  }, [opportunities]);

  const [cursorYear, cursorMonthIndex] = useMemo(() => {
    const parts = cursorDate.split('-').map(Number);
    return [parts[0], (parts[1] || 1) - 1] as const;
  }, [cursorDate]);

  const allEvents = useMemo(
    () => buildCalendarEvents(opportunities, applications, competencies),
    [opportunities, applications, competencies],
  );

  const overdueCount = useMemo(
    () => allEvents.filter((ev) => getDeadlineStatus(ev.date, today).severity === 'overdue').length,
    [allEvents, today],
  );

  const visibleEvents = useMemo(() => {
    return allEvents.filter((ev) => {
      if (kindFilter !== 'all' && ev.kind !== kindFilter) return false;
      if (hideOverdue && getDeadlineStatus(ev.date, today).severity === 'overdue') return false;
      return true;
    });
  }, [allEvents, kindFilter, hideOverdue, today]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of visibleEvents) {
      const list = map.get(ev.date);
      if (list) list.push(ev);
      else map.set(ev.date, [ev]);
    }
    return map;
  }, [visibleEvents]);

  const proximityGroups = useMemo(
    () => groupCalendarEventsByProximity(visibleEvents, today),
    [visibleEvents, today],
  );

  const monthCells = useMemo(
    () => buildMonthlyCalendarGrid(cursorYear, cursorMonthIndex, today),
    [cursorYear, cursorMonthIndex, today],
  );

  const weekDays = useMemo(
    () => buildWeeklyCalendarDays(cursorDate, today),
    [cursorDate, today],
  );

  const undatedOpportunities = useMemo(
    () => opportunities.filter((o) => !o.archived && !isValidIsoDate(o.deadline)),
    [opportunities],
  );

  const icsContent = useMemo(
    () => generateIcsContent(visibleEvents),
    [visibleEvents],
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(cursorYear, cursorMonthIndex + delta, 1));
    setCursorDate(
      `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-01`,
    );
  };

  const shiftWeek = (deltaDays: number) => {
    setCursorDate((prev) => addDaysIso(prev, deltaDays) || today);
  };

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
  const compCount = allEvents.filter((e) => e.kind === 'competencia').length;
  const selectedDayEvents = eventsByDate.get(selectedDay) || [];

  const renderEventRow = (ev: CalendarEventItem) => {
    const year = ev.date.slice(0, 4);
    const isWarn = ev.tone === 'warning';
    const isOk = ev.tone === 'success';
    const isComp = ev.kind === 'competencia';
    const deadlineInfo = getDeadlineStatus(ev.date, today);
    const linkedOpp = ev.opportunityId ? oppById.get(ev.opportunityId) : undefined;
    const canInspectOpp = Boolean(linkedOpp && onInspectOpportunity);
    const canOpenComp = Boolean(isComp && onOpenCompetencies);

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
                : isComp
                  ? 'border-light-primary/35 dark:border-dark-primary/40 bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container'
                  : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low'
            }`}
          >
            <span className="block font-mono text-xs tabular-nums font-semibold">
              {formatShortDateBr(ev.date)}
            </span>
            <span className="block text-xs font-mono tabular-nums">{year}</span>
          </div>
          <div className="flex flex-col gap-0.5 min-w-0 flex-1">
            {canInspectOpp && linkedOpp ? (
              <button
                type="button"
                onClick={() => onInspectOpportunity?.(linkedOpp)}
                className="group block text-left font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface hover:text-light-link dark:hover:text-dark-link break-words"
              >
                <span className="group-hover:underline">{ev.title}</span>
                <ArrowUpRight className="inline w-3.5 h-3.5 ml-1 align-text-bottom opacity-70" aria-hidden="true" />
              </button>
            ) : canOpenComp ? (
              <button
                type="button"
                onClick={() => onOpenCompetencies?.()}
                className="group block text-left font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface hover:text-light-link dark:hover:text-dark-link break-words"
              >
                <span className="group-hover:underline">{ev.title}</span>
                <ArrowUpRight className="inline w-3.5 h-3.5 ml-1 align-text-bottom opacity-70" aria-hidden="true" />
              </button>
            ) : (
              <h4 className="font-semibold text-[14px] leading-snug break-words">{ev.title}</h4>
            )}
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
              {ev.description}
            </p>
            {isComp && linkedOpp && onOpenCompetencies && (
              <button
                type="button"
                onClick={() => onOpenCompetencies()}
                className="no-print self-start text-xs font-semibold text-light-link dark:text-dark-link hover:underline mt-0.5"
              >
                Abrir em Competências
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {(deadlineInfo.severity === 'critical' || deadlineInfo.severity === 'overdue' || deadlineInfo.severity === 'soon') && (
            <DeadlineBadge status={deadlineInfo} />
          )}
          <span
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm text-xs font-semibold whitespace-nowrap border ${
              isWarn
                ? 'bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container border-light-warning/20 dark:border-dark-warning/25'
                : isOk
                  ? 'bg-light-success-container dark:bg-dark-success-container text-light-on-success-container dark:text-dark-on-success-container border-light-success/20 dark:border-dark-success/25'
                  : isComp
                    ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border-light-primary/20 dark:border-dark-primary/30'
                    : 'bg-light-surface-container dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          >
            {ev.kind === 'beneficio' ? (
              <BellRing className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : isComp ? (
              <Award className="w-3 h-3 shrink-0" aria-hidden="true" />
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
  };

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            Calendário e ICS
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Referência civil: America/Sao_Paulo ({formatDateBr(today)}). Visualizações mensal, semanal e cronológica.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

          <button
            type="button"
            onClick={handleDownloadIcs}
            disabled={visibleEvents.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold whitespace-nowrap hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Baixar .ics</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4 lg:gap-5">
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">
              Calendário e ICS
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Hoje (BR): {formatDateBr(today)}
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

        {/* View Mode Switch & Kind Filter */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div
            role="radiogroup"
            aria-label="Modo de visualização do calendário"
            className="inline-flex flex-wrap p-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low"
          >
            {(
              [
                ['proximidade', 'Proximidade'],
                ['mensal', 'Mensal'],
                ['semanal', 'Semanal'],
                ['lista', 'Lista'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                role="radio"
                aria-checked={mode === val}
                onClick={() => setMode(val)}
                className={`min-h-[38px] px-3 rounded text-xs font-semibold transition-colors ${
                  mode === val
                    ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                    : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar eventos">
            {(
              [
                ['all', `Todos (${allEvents.length})`],
                ['beneficio', `Benefícios (${benefitCount})`],
                ['candidatura', `Candidaturas (${appCount})`],
                ['competencia', `Competências (${compCount})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={kindFilter === val}
                onClick={() => setKindFilter(val)}
                className={`min-h-[38px] px-3 rounded text-xs font-semibold whitespace-nowrap ${
                  kindFilter === val
                    ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                    : 'border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                }`}
              >
                {label}
              </button>
            ))}

            <button
              type="button"
              aria-pressed={hideOverdue}
              onClick={() => setHideOverdue((v) => !v)}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                hideOverdue
                  ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                  : 'border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
              }`}
            >
              <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{overdueCount > 0 ? `Ocultar vencidos (${overdueCount})` : 'Ocultar vencidos'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1.5fr_1fr] gap-4 lg:gap-5 items-start">
          <div className="flex flex-col gap-4">
            {allEvents.length === 0 && mode !== 'mensal' && mode !== 'semanal' ? (
              <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 flex flex-col items-center text-center gap-3">
                <CalendarX2 className="w-8 h-8 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                <h2 className="font-headline font-bold text-[20px]">Nenhum prazo agendado</h2>
                <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
                  Adicione datas válidas nas oportunidades para agrupá-las aqui e exportá-las em formato .ics.
                </p>
              </section>
            ) : mode === 'mensal' ? (
              <section
                aria-label="Calendário mensal"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-3 sm:p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline font-semibold text-[16px]">
                    {MONTHS_PT[cursorMonthIndex]} {cursorYear}
                  </h2>
                  <div className="flex items-center gap-1 no-print">
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      aria-label="Mês anterior"
                      className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCursorDate(today);
                        setSelectedDay(today);
                      }}
                      className="min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      aria-label="Próximo mês"
                      className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {WEEKDAYS_PT.map((w) => (
                    <span key={w} className="py-1">
                      {w}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {monthCells.map((cell) => {
                    const cellEvents = eventsByDate.get(cell.date) || [];
                    const isSelected = selectedDay === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={() => setSelectedDay(cell.date)}
                        aria-label={`${formatDateBr(cell.date)}: ${cellEvents.length} evento(s)`}
                        aria-pressed={isSelected}
                        className={`min-h-[52px] sm:min-h-[68px] p-1 rounded border text-left flex flex-col justify-between transition-colors ${
                          isSelected
                            ? 'border-light-primary dark:border-dark-primary bg-light-primary-container/40 dark:bg-dark-primary-container/40'
                            : cell.isToday
                              ? 'border-light-primary/60 dark:border-dark-primary/60 bg-light-surface-container-low dark:bg-dark-surface-container-low'
                              : 'border-light-outline-variant/60 dark:border-dark-outline-variant/60'
                        } ${cell.inCurrentMonth ? '' : 'opacity-45'}`}
                      >
                        <span className={`font-mono text-xs tabular-nums ${cell.isToday ? 'font-bold text-light-primary dark:text-dark-primary' : ''}`}>
                          {cell.day}
                        </span>
                        {cellEvents.length > 0 && (
                          <span className="inline-flex items-center justify-center self-start px-1.5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-mono text-xs tabular-nums font-semibold">
                            {cellEvents.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-3">
                  <h3 className="text-xs font-bold mb-1">
                    Eventos em {formatDateBr(selectedDay)} ({selectedDayEvents.length})
                  </h3>
                  {selectedDayEvents.length === 0 ? (
                    <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Nenhum prazo registrado nesta data.
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                      {selectedDayEvents.map(renderEventRow)}
                    </div>
                  )}
                </div>
              </section>
            ) : mode === 'semanal' ? (
              <section
                aria-label="Calendário semanal"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-headline font-semibold text-[16px]">
                    Semana de {formatShortDateBr(weekDays[0].date)} a {formatShortDateBr(weekDays[6].date)}
                  </h2>
                  <div className="flex items-center gap-1 no-print">
                    <button
                      type="button"
                      onClick={() => shiftWeek(-7)}
                      aria-label="Semana anterior"
                      className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCursorDate(today)}
                      className="min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftWeek(7)}
                      aria-label="Próxima semana"
                      className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {weekDays.map((day, idx) => {
                    const list = eventsByDate.get(day.date) || [];
                    return (
                      <div key={day.date} className="py-2.5 flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-xs font-bold ${day.isToday ? 'text-light-primary dark:text-dark-primary' : ''}`}>
                            {WEEKDAYS_PT[idx]} · {formatDateBr(day.date)}
                            {day.isToday ? ' (Hoje)' : ''}
                          </span>
                          <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                            {list.length} {list.length === 1 ? 'evento' : 'eventos'}
                          </span>
                        </div>
                        {list.length === 0 ? (
                          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Livre
                          </p>
                        ) : (
                          <div className="pl-2 border-l-2 border-light-primary/40 dark:border-dark-primary/40 divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                            {list.map(renderEventRow)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : mode === 'lista' ? (
              <section
                aria-label="Lista cronológica"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-2"
              >
                <h2 className="font-headline font-semibold text-[16px]">
                  Lista cronológica ({visibleEvents.length})
                </h2>
                {visibleEvents.length === 0 ? (
                  <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-6 text-center">
                    Nenhum evento encontrado para este filtro.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                    {visibleEvents.map(renderEventRow)}
                  </div>
                )}
              </section>
            ) : (
              <section
                aria-label="Agenda agrupada por proximidade"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-4"
              >
                <h2 className="font-headline font-semibold text-[16px]">
                  Agenda por proximidade ({visibleEvents.length})
                </h2>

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
                          {group.items.map(renderEventRow)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Opportunities without defined deadline */}
            {undatedOpportunities.length > 0 && (
              <section
                aria-label="Oportunidades sem prazo definido"
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-2"
              >
                <h2 className="font-headline font-semibold text-[15px]">
                  Sem prazo definido ({undatedOpportunities.length})
                </h2>
                <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Essas oportunidades ativas não entram no arquivo .ics até terem uma data válida.
                </p>
                <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                  {undatedOpportunities.map((opp) => {
                    const draft = draftDates[opp.id] || '';
                    const err = dateErrors[opp.id] || '';
                    return (
                      <li key={opp.id} className="py-2.5 flex flex-col gap-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="min-w-0 font-medium break-words flex-1">{opp.title}</span>
                          {onInspectOpportunity && (
                            <button
                              type="button"
                              onClick={() => onInspectOpportunity(opp)}
                              className="shrink-0 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                            >
                              Ver detalhes
                            </button>
                          )}
                        </div>
                        {onQuickSetDeadline && (
                          <div className="flex flex-wrap items-center gap-2 no-print">
                            <input
                              type="date"
                              value={draft}
                              aria-label={`Definir prazo rápido para ${opp.title}`}
                              aria-invalid={Boolean(err)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftDates((prev) => ({ ...prev, [opp.id]: val }));
                                if (err) {
                                  setDateErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[opp.id];
                                    return next;
                                  });
                                }
                              }}
                              className={`min-h-[38px] px-2.5 rounded border bg-light-surface dark:bg-dark-surface font-mono text-xs ${
                                err
                                  ? 'border-light-error dark:border-dark-error'
                                  : 'border-light-outline-variant dark:border-dark-outline-variant'
                              }`}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!isValidIsoDate(draft)) {
                                  setDateErrors((prev) => ({
                                    ...prev,
                                    [opp.id]: 'Escolha uma data válida.',
                                  }));
                                  return;
                                }
                                onQuickSetDeadline(opp, draft);
                                setDraftDates((prev) => {
                                  const next = { ...prev };
                                  delete next[opp.id];
                                  return next;
                                });
                              }}
                              className="min-h-[38px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover whitespace-nowrap"
                            >
                              Salvar prazo
                            </button>
                            {err && (
                              <span role="alert" className="text-xs font-semibold text-light-error dark:text-dark-error">
                                {err}
                              </span>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </div>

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
                <summary className="cursor-pointer px-3 py-2 text-xs font-semibold">
                  Pré-visualizar conteúdo .ics
                </summary>
                <pre className="p-3 border-t border-light-outline-variant dark:border-dark-outline-variant font-mono text-xs leading-relaxed overflow-x-auto max-h-[260px]">
                  {icsContent}
                </pre>
              </details>
            </section>
          </aside>
        </div>
      </main>
    </>
  );
}
