import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StageDistributionDatum } from '../lib/domain';

const COMPACT_STAGE_LABELS: Record<string, string> = {
  'Sem candidatura': 'Sem cand.',
  'Em preparação': 'Preparação',
  'Doc. pendente': 'Doc. pend.',
  'Em análise': 'Análise',
  'Entrevista': 'Entrev.',
};

function formatAxisTick(label: string, compact: boolean): string {
  if (!compact) return label;
  return COMPACT_STAGE_LABELS[label] ?? label;
}

interface DistributionChartCardProps {
  data: StageDistributionDatum[];
  onSelectStage?: (stageKey: StageDistributionDatum['key']) => void;
}

function useHtmlDarkClass(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains('dark'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}

interface ChartTooltipPayloadItem {
  dataKey?: string;
  name?: string;
  value?: number;
  color?: string;
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const total = payload.reduce((sum, item) => sum + (Number(item.value) || 0), 0);

  return (
    <div className="rounded-md border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-light-on-surface dark:text-dark-on-surface mb-1.5">
        {label}
      </p>
      <ul className="flex flex-col gap-1 font-mono tabular-nums">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant font-sans">
              <span
                className="w-2.5 h-2.5 rounded-xs shrink-0"
                style={{ backgroundColor: entry.color }}
                aria-hidden="true"
              />
              <span>{entry.name}</span>
            </span>
            <span className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              {entry.value ?? 0}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 pt-1 border-t border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-between gap-4 font-mono tabular-nums">
        <span className="font-sans text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Total na etapa
        </span>
        <span className="font-bold text-light-on-surface dark:text-dark-on-surface">
          {total}
        </span>
      </div>
    </div>
  );
}

export function DistributionChartCard({
  data,
  onSelectStage,
}: DistributionChartCardProps) {
  const isDark = useHtmlDarkClass();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isCompact, setIsCompact] = useState<boolean>(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => setIsCompact(el.clientWidth < 520);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const palette = useMemo(
    () =>
      isDark
        ? {
            confirmado: '#4ADE80',
            desconhecido: '#FBBF24',
            incompativel: '#F87171',
            grid: '#333333',
            axis: '#B8B8B8',
            cursor: 'rgba(255, 255, 255, 0.08)',
          }
        : {
            confirmado: '#047857',
            desconhecido: '#D97706',
            incompativel: '#B91C1C',
            grid: '#E2E8F0',
            axis: '#3E4C63',
            cursor: 'rgba(37, 99, 235, 0.06)',
          },
    [isDark],
  );

  const { totals, maxStack } = useMemo(() => {
    let confirmado = 0;
    let desconhecido = 0;
    let incompativel = 0;
    let max = 0;
    for (const row of data) {
      confirmado += row.confirmado;
      desconhecido += row.desconhecido;
      incompativel += row.incompativel;
      if (row.total > max) max = row.total;
    }
    return {
      totals: { confirmado, desconhecido, incompativel, all: confirmado + desconhecido + incompativel },
      maxStack: max,
    };
  }, [data]);

  const yAxisMax = Math.max(2, maxStack);

  if (data.length === 0) {
    return (
      <section
        aria-label="Distribuição por etapa e elegibilidade"
        className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4"
      >
        <h2 className="font-headline font-semibold text-[16px]">
          Distribuição por etapa e elegibilidade
        </h2>
        <p className="mt-1 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Nenhuma oportunidade ativa para exibir no gráfico. Reative itens arquivados ou cadastre um novo link acima.
        </p>
      </section>
    );
  }

  const handleBarClick = (entry: StageDistributionDatum) => {
    if (onSelectStage && entry?.key) {
      onSelectStage(entry.key);
    }
  };

  return (
    <section
      aria-label="Distribuição por etapa e elegibilidade"
      className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-headline font-semibold text-[16px] leading-snug">
            Distribuição por etapa e elegibilidade ({totals.all})
          </h2>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Oportunidades ativas agrupadas por etapa vinculada. Clique em uma barra para abrir a lista correspondente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: palette.confirmado }}
              aria-hidden="true"
            />
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Confirmado
            </span>
            <span className="font-mono font-semibold tabular-nums">{totals.confirmado}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: palette.desconhecido }}
              aria-hidden="true"
            />
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Desconhecido
            </span>
            <span className="font-mono font-semibold tabular-nums">{totals.desconhecido}</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-xs shrink-0"
              style={{ backgroundColor: palette.incompativel }}
              aria-hidden="true"
            />
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Incompatível
            </span>
            <span className="font-mono font-semibold tabular-nums">{totals.incompativel}</span>
          </span>
        </div>
      </div>

      <div ref={containerRef} className="w-full h-[220px] min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: isCompact ? 6 : 12, left: isCompact ? -22 : -16, bottom: 4 }}
            barCategoryGap={isCompact ? '20%' : '28%'}
            barSize={isCompact ? 34 : 44}
          >
            <CartesianGrid vertical={false} stroke={palette.grid} strokeDasharray="3 3" />
            <XAxis
              dataKey="stage"
              tick={{ fill: palette.axis, fontSize: 12 }}
              tickFormatter={(value: string) => formatAxisTick(value, isCompact)}
              axisLine={{ stroke: palette.grid }}
              tickLine={false}
              interval={0}
              tickMargin={8}
            />
            <YAxis
              allowDecimals={false}
              domain={[0, yAxisMax]}
              tickCount={Math.min(6, yAxisMax + 1)}
              tick={{ fill: palette.axis, fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              content={<CustomTooltip />}
              cursor={{ fill: palette.cursor, stroke: 'none' }}
            />
            <Bar
              dataKey="confirmado"
              name="Confirmado"
              stackId="eligibility"
              fill={palette.confirmado}
              isAnimationActive={false}
              className={onSelectStage ? 'cursor-pointer' : undefined}
              onClick={(entry) => handleBarClick(entry.payload as StageDistributionDatum)}
            />
            <Bar
              dataKey="desconhecido"
              name="Desconhecido"
              stackId="eligibility"
              fill={palette.desconhecido}
              isAnimationActive={false}
              className={onSelectStage ? 'cursor-pointer' : undefined}
              onClick={(entry) => handleBarClick(entry.payload as StageDistributionDatum)}
            />
            <Bar
              dataKey="incompativel"
              name="Incompatível"
              stackId="eligibility"
              fill={palette.incompativel}
              radius={[4, 4, 0, 0]}
              isAnimationActive={false}
              className={onSelectStage ? 'cursor-pointer' : undefined}
              onClick={(entry) => handleBarClick(entry.payload as StageDistributionDatum)}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Screen-reader table wrapped in div.sr-only so table min-width cannot overflow narrow viewports */}
      <div className="sr-only">
        <table>
          <caption>Distribuição numérica das oportunidades ativas por etapa e status de elegibilidade</caption>
          <thead>
            <tr>
              <th>Etapa</th>
              <th>Confirmado</th>
              <th>Desconhecido</th>
              <th>Incompatível</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row) => (
              <tr key={row.key}>
                <td>{row.stage}</td>
                <td>{row.confirmado}</td>
                <td>{row.desconhecido}</td>
                <td>{row.incompativel}</td>
                <td>{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
