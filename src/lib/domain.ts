import { randomSuffix } from './randomSuffix';
import type {
  ApplicationHistoryEntry,
  ApplicationItem,
  ApplicationStage,
  BackupPayload,
  CalendarEventItem,
  ChangeHistoryEntry,
  Competency,
  CompetencyLevel,
  CriterionStatus,
  DeadlineFilter,
  DistributionStageKey,
  EligibilityCriterion,
  EligibilityProfile,
  EligibilitySummary,
  Opportunity,
  OpportunityFilters,
  OpportunityGroup,
  OpportunitySort,
  PlanbookData,
  PriorityBreakdown,
  PriorityWeights,
  ThemePreference,
} from '../types';

export const BACKUP_SCHEMA = 'opportunity-planbook-v1' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const MAX_BACKUP_BYTES = 2 * 1024 * 1024; // 2 MiB limit before parsing
export const MAX_BACKUP_ITEMS = 2000;

export const DEFAULT_WEIGHTS: PriorityWeights = {
  prazo: 30,
  compatibilidade: 25,
  valor: 20,
  esforco: 15,
  confianca: 10,
};

export const GROUP_LABELS: Record<OpportunityGroup, string> = {
  academico: 'Acadêmico',
  carreira: 'Carreira e renda',
  beneficios: 'Benefícios',
};

export const ELIGIBILITY_LABELS: Record<CriterionStatus, string> = {
  confirmado: 'Confirmado',
  desconhecido: 'Desconhecido',
  incompativel: 'Incompatível',
};

export const DEADLINE_FILTER_LABELS: Record<DeadlineFilter, string> = {
  all: 'Todos os prazos',
  '7d': 'Próximos 7 dias',
  '14d': 'Próximos 14 dias',
  '30d': 'Próximos 30 dias',
  vencido: 'Encerrados',
  sem_prazo: 'Sem prazo',
};

export const STALE_VERIFICATION_DAYS = 30;

export const SORT_LABELS: Record<OpportunitySort, string> = {
  prioridade: 'Prioridade',
  prazo: 'Prazo mais próximo',
  relevancia: 'Relevância',
  titulo: 'Título (A–Z)',
  verificado: 'Verificação recente',
};

export const APPLICATION_STAGE_LABELS: Record<ApplicationStage, string> = {
  triagem: 'Interesse (triagem)',
  interesse: 'Interesse',
  preparacao: 'Em preparação',
  documentacao_pendente: 'Documentação pendente',
  submetida: 'Candidatura enviada',
  enviada: 'Candidatura enviada',
  em_analise: 'Em análise',
  entrevista: 'Entrevista',
  resultado: 'Resultado',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  cancelada: 'Cancelada',
  arquivada: 'Arquivada',
};

export const APPLICATION_STAGE_OPTIONS: Array<{ key: ApplicationStage; label: string }> = [
  { key: 'interesse', label: 'Interesse' },
  { key: 'preparacao', label: 'Em preparação' },
  { key: 'documentacao_pendente', label: 'Documentação pendente' },
  { key: 'enviada', label: 'Candidatura enviada' },
  { key: 'em_analise', label: 'Em análise' },
  { key: 'entrevista', label: 'Entrevista' },
  { key: 'aprovada', label: 'Aprovada' },
  { key: 'reprovada', label: 'Reprovada' },
  { key: 'cancelada', label: 'Cancelada' },
  { key: 'arquivada', label: 'Arquivada' },
];

export const VALID_APPLICATION_STAGES = new Set<ApplicationStage>([
  'triagem',
  'interesse',
  'preparacao',
  'documentacao_pendente',
  'submetida',
  'enviada',
  'em_analise',
  'entrevista',
  'resultado',
  'aprovada',
  'reprovada',
  'cancelada',
  'arquivada',
]);

export type BoardColumnKey = 'interesse' | 'preparacao' | 'andamento' | 'desfecho';

export const BOARD_COLUMNS: Array<{ key: BoardColumnKey; label: string; stages: ApplicationStage[] }> = [
  { key: 'interesse', label: 'Interesse / Triagem', stages: ['triagem', 'interesse'] },
  { key: 'preparacao', label: 'Preparação e Docs', stages: ['preparacao', 'documentacao_pendente'] },
  { key: 'andamento', label: 'Enviada / Análise', stages: ['submetida', 'enviada', 'em_analise', 'entrevista'] },
  { key: 'desfecho', label: 'Desfecho / Arquivo', stages: ['resultado', 'aprovada', 'reprovada', 'cancelada', 'arquivada'] },
];

export function isApplicationInProgress(stage: ApplicationStage): boolean {
  return (
    stage !== 'aprovada' &&
    stage !== 'reprovada' &&
    stage !== 'cancelada' &&
    stage !== 'arquivada' &&
    stage !== 'resultado'
  );
}

export type { DistributionStageKey };

export interface StageDistributionDatum {
  key: DistributionStageKey;
  stage: string;
  confirmado: number;
  desconhecido: number;
  incompativel: number;
  total: number;
}

const DISTRIBUTION_STAGE_ORDER: Array<{ key: DistributionStageKey; stage: string }> = [
  { key: 'sem_candidatura', stage: 'Sem candidatura' },
  { key: 'interesse', stage: 'Interesse' },
  { key: 'preparacao', stage: 'Em preparação' },
  { key: 'documentacao_pendente', stage: 'Doc. pendente' },
  { key: 'enviada', stage: 'Enviada' },
  { key: 'em_analise', stage: 'Em análise' },
  { key: 'entrevista', stage: 'Entrevista' },
  { key: 'desfecho', stage: 'Desfecho / Arq.' },
];

export const DISTRIBUTION_STAGE_LABELS: Record<DistributionStageKey, string> = {
  sem_candidatura: 'Sem candidatura',
  interesse: 'Interesse',
  preparacao: 'Em preparação',
  documentacao_pendente: 'Doc. pendente',
  enviada: 'Enviada',
  em_analise: 'Em análise',
  entrevista: 'Entrevista',
  desfecho: 'Desfecho / Arq.',
};

export function mapAppStageToBucket(stage: ApplicationStage | undefined): DistributionStageKey {
  if (!stage) return 'sem_candidatura';
  if (stage === 'triagem' || stage === 'interesse') return 'interesse';
  if (stage === 'preparacao') return 'preparacao';
  if (stage === 'documentacao_pendente') return 'documentacao_pendente';
  if (stage === 'submetida' || stage === 'enviada') return 'enviada';
  if (stage === 'em_analise') return 'em_analise';
  if (stage === 'entrevista') return 'entrevista';
  return 'desfecho';
}

/**
 * Aggregate active (non-archived) opportunities by linked application stage and eligibility status.
 * Uses a Map lookup for O(N + M) performance and omits empty stage buckets for clean visualization.
 */
export function buildOpportunityDistributionByStage(
  opportunities: Opportunity[],
  applications: ApplicationItem[],
): StageDistributionDatum[] {
  const appByOppId = new Map<string, ApplicationItem>();
  for (const app of applications) {
    if (app.opportunityId && !appByOppId.has(app.opportunityId)) {
      appByOppId.set(app.opportunityId, app);
    }
  }

  const buckets = new Map<DistributionStageKey, StageDistributionDatum>();
  for (const def of DISTRIBUTION_STAGE_ORDER) {
    buckets.set(def.key, {
      key: def.key,
      stage: def.stage,
      confirmado: 0,
      desconhecido: 0,
      incompativel: 0,
      total: 0,
    });
  }

  for (const opp of opportunities) {
    if (opp.archived) continue;
    const bucketKey = mapAppStageToBucket(appByOppId.get(opp.id)?.stage);
    const bucket = buckets.get(bucketKey)!;
    const status = evaluateEligibility(opp.criteria).status;
    bucket[status]++;
    bucket.total++;
  }

  return DISTRIBUTION_STAGE_ORDER.map((def) => buckets.get(def.key)!).filter((b) => b.total > 0);
}

export const COMPETENCY_LEVEL_LABELS: Record<CompetencyLevel, string> = {
  iniciante: 'Iniciante',
  intermediario: 'Intermediário',
  avancado: 'Avançado',
  especialista: 'Especialista',
};

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'ref_src',
]);

/**
 * Return today's local date in YYYY-MM-DD without UTC drift.
 */
export function getTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Return today's civil date in Brazil (America/Sao_Paulo) formatted as YYYY-MM-DD.
 */
export function getTodayBrazilIso(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to local date
  }
  return getTodayIso(now);
}

/**
 * Check whether an opportunity verification date is stale (> maxDays old or invalid).
 */
export function isStaleVerification(
  verifiedAt: string | undefined | null,
  todayIso: string = getTodayIso(),
  maxDays: number = STALE_VERIFICATION_DAYS,
): boolean {
  if (!verifiedAt || !isValidIsoDate(verifiedAt)) return true;
  const age = daysUntil(verifiedAt, todayIso);
  if (age === null) return true;
  return age < -maxDays;
}

/**
 * Validate calendar date strictly (rejects 2026-02-30, invalid months, etc.).
 */
export function isValidIsoDate(value: string | undefined | null): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yStr, mStr, dStr] = value.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Format YYYY-MM-DD into DD/MM/YYYY for pt-BR display.
 */
export function formatDateBr(isoDate: string | undefined | null): string {
  if (!isValidIsoDate(isoDate)) {
    return 'Data não definida';
  }
  const [y, m, d] = (isoDate as string).split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Format YYYY-MM-DD into short DD/MM.
 */
export function formatShortDateBr(isoDate: string): string {
  if (!isValidIsoDate(isoDate)) {
    return '--/--';
  }
  const [, m, d] = isoDate.split('-');
  return `${d}/${m}`;
}

/**
 * Timezone-safe integer day difference: target - base.
 */
export function daysUntil(targetIso: string, baseIso: string = getTodayIso()): number | null {
  if (!isValidIsoDate(targetIso) || !isValidIsoDate(baseIso)) {
    return null;
  }
  const [ty, tm, td] = targetIso.split('-').map(Number);
  const [by, bm, bd] = baseIso.split('-').map(Number);
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const baseUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((targetUtc - baseUtc) / 86_400_000);
}

export interface DeadlineStatus {
  days: number | null;
  severity: 'overdue' | 'critical' | 'soon' | 'normal' | 'none';
  label: string;
}

/**
 * Derive explicit semantic status and label for a deadline so criticality
 * is always communicated via text + icon, never color alone.
 */
export function getDeadlineStatus(
  targetIso: string | undefined | null,
  baseIso: string = getTodayIso(),
): DeadlineStatus {
  if (!targetIso || !isValidIsoDate(targetIso)) {
    return { days: null, severity: 'none', label: 'Sem prazo' };
  }
  const days = daysUntil(targetIso, baseIso);
  if (days === null) {
    return { days: null, severity: 'none', label: 'Sem prazo' };
  }
  if (days < 0) {
    const abs = Math.abs(days);
    return {
      days,
      severity: 'overdue',
      label: `Encerrado há ${abs} ${abs === 1 ? 'dia' : 'dias'}`,
    };
  }
  if (days === 0) {
    return { days, severity: 'critical', label: 'Vence hoje' };
  }
  if (days <= 5) {
    return {
      days,
      severity: 'critical',
      label: `Crítico · ${days} ${days === 1 ? 'dia' : 'dias'}`,
    };
  }
  if (days <= 10) {
    return {
      days,
      severity: 'soon',
      label: `Próximo · ${days} dias`,
    };
  }
  return {
    days,
    severity: 'normal',
    label: `Em ${days} dias`,
  };
}

/**
 * Resolve stored theme preference ('light' | 'dark' | 'system') to effective visual mode.
 */
export function resolveEffectiveTheme(
  preference: ThemePreference | undefined | null,
  systemPrefersDark: boolean,
): 'light' | 'dark' {
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

/**
 * Returns the browser chrome `<meta name="theme-color">` matching the effective theme.
 * Dark mode uses pure true black; light mode uses the neutral light canvas.
 */
export function resolveThemeColor(effective: 'light' | 'dark'): string {
  return effective === 'dark' ? '#000000' : '#F4F7FB';
}

/**
 * Add days to a YYYY-MM-DD date safely in UTC.
 */
export function addDaysIso(isoDate: string, days: number): string {
  if (!isValidIsoDate(isoDate)) {
    return '';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Validate whether string is an http:// or https:// URL.
 */
export function isValidHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.includes('.');
  } catch {
    return false;
  }
}

export interface UrlValidationResult {
  valid: boolean;
  normalized: string | null;
  error?: string;
}

/**
 * Validate a URL string with localized Brazilian Portuguese messages
 * covering empty input, disallowed protocols, invalid syntax, and domain checks.
 */
export function validateUrlInput(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: null,
      error: 'Informe uma URL para continuar (ex.: https://exemplo.org/edital).',
    };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: 'Protocolo não permitido. Utilize apenas endereços iniciando com http:// ou https://.',
    };
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: 'A URL deve iniciar com http:// ou https:// (ex.: https://exemplo.org/edital).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalized: null,
      error: 'URL inválida. Verifique o endereço e tente novamente (ex.: https://exemplo.org/edital).',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalized: null,
      error: 'Protocolo não permitido. Utilize apenas http:// ou https://.',
    };
  }

  const host = parsed.hostname.trim();
  const domainParts = host.split('.');
  const hasValidDomain =
    host.includes('.') &&
    !host.startsWith('.') &&
    !host.endsWith('.') &&
    domainParts.every((p) => p.length > 0 && !/\s/.test(p));

  if (!hasValidDomain || /\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: null,
      error: 'Informe um domínio válido na URL (ex.: https://exemplo.org/edital).',
    };
  }

  const normalized = normalizeUrl(trimmed);
  if (!normalized) {
    return {
      valid: false,
      normalized: null,
      error: 'Não foi possível validar a URL informada.',
    };
  }

  return { valid: true, normalized };
}

function trimTrailingSlashes(pathname: string): string {
  let end = pathname.length;
  while (end > 0 && pathname[end - 1] === '/') end -= 1;
  return pathname.slice(0, end);
}

/**
 * Normalize URL for reliable deduplication:
 * - lowercases protocol + hostname
 * - strips leading "www."
 * - strips default ports (:80, :443)
 * - strips hash fragments
 * - removes common tracking params (utm_*, fbclid, gclid, ref)
 * - sorts remaining query params
 * - removes trailing slashes from pathname
 */
export function normalizeUrl(rawUrl: string): string | null {
  if (!isValidHttpUrl(rawUrl)) {
    return null;
  }
  const parsed = new URL(rawUrl.trim());
  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let port = parsed.port;
  if ((protocol === 'http:' && port === '80') || (protocol === 'https:' && port === '443')) {
    port = '';
  }
  const pathname = trimTrailingSlashes(parsed.pathname);

  const keptParams: Array<[string, string]> = [];
  parsed.searchParams.forEach((value, key) => {
    const lowerKey = key.toLowerCase();
    if (!TRACKING_PARAMS.has(lowerKey)) {
      keptParams.push([lowerKey, value]);
    }
  });
  keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  const query = keptParams.length > 0
    ? `?${new URLSearchParams(keptParams).toString()}`
    : '';

  const hostWithPort = port ? `${hostname}:${port}` : hostname;
  return `${protocol}//${hostWithPort}${pathname}${query}`;
}

export function extractDomainLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = trimTrailingSlashes(parsed.pathname);
    return path ? `${host}${path}` : host;
  } catch {
    return rawUrl.trim();
  }
}

export function isDuplicateUrl(
  rawUrl: string,
  existing: Array<{ id: string; url: string; normalizedUrl?: string }>,
  excludeId?: string,
): { duplicate: boolean; matchedId?: string; normalized: string | null } {
  const normalized = normalizeUrl(rawUrl);
  if (!normalized) {
    return { duplicate: false, normalized: null };
  }
  for (const item of existing) {
    if (excludeId && item.id === excludeId) continue;
    const itemNorm = item.normalizedUrl || normalizeUrl(item.url);
    if (itemNorm && itemNorm === normalized) {
      return { duplicate: true, matchedId: item.id, normalized };
    }
  }
  return { duplicate: false, normalized };
}

export interface SimilarOpportunityMatch {
  opportunity: Opportunity;
  reason: string;
}

/**
 * Detect potential duplicate opportunities by title token overlap or matching domain (non-blocking warning).
 */
export function findSimilarOpportunities(
  title: string,
  rawUrl: string,
  existing: Opportunity[],
  excludeId?: string,
): SimilarOpportunityMatch[] {
  const titleKey = searchKey(title);
  const titleTokens = new Set(titleKey.split(' ').filter((w) => w.length >= 4));
  let hostname = '';
  try {
    hostname = new URL(rawUrl.trim()).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    hostname = '';
  }

  const matches: SimilarOpportunityMatch[] = [];
  for (const item of existing) {
    if (excludeId && item.id === excludeId) continue;
    const itemTitleKey = searchKey(item.title);
    const sameTitle = titleKey.length >= 5 && itemTitleKey === titleKey;
    const itemTokens = itemTitleKey.split(' ').filter((w) => w.length >= 4);
    const overlap = itemTokens.filter((w) => titleTokens.has(w)).length;
    const highTokenOverlap = titleTokens.size >= 2 && overlap >= Math.min(3, titleTokens.size) && overlap / Math.max(titleTokens.size, itemTokens.length) >= 0.6;

    let itemHost = '';
    try {
      itemHost = new URL(item.url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      itemHost = '';
    }

    if (sameTitle) {
      matches.push({ opportunity: item, reason: 'Título idêntico' });
    } else if (highTokenOverlap) {
      matches.push({ opportunity: item, reason: 'Título muito semelhante' });
    } else if (hostname && itemHost && hostname === itemHost && overlap >= 1) {
      matches.push({ opportunity: item, reason: `Mesmo domínio (${hostname})` });
    }
  }
  return matches.slice(0, 5);
}

/**
 * Append a bounded change-history entry to avoid unbounded IndexedDB growth.
 */
export function appendChangeHistory(
  existing: ChangeHistoryEntry[] | undefined,
  summary: string,
  at: string = new Date().toISOString(),
  maxEntries = 25,
): ChangeHistoryEntry[] {
  const next = [{ at, summary: summary.slice(0, 240) }, ...(existing || [])];
  return next.slice(0, maxEntries);
}

export function appendApplicationHistory(
  existing: ApplicationHistoryEntry[] | undefined,
  stage: ApplicationStage,
  note?: string,
  at: string = new Date().toISOString(),
  maxEntries = 30,
): ApplicationHistoryEntry[] {
  const entry: ApplicationHistoryEntry = note ? { at, stage, note: note.slice(0, 240) } : { at, stage };
  return [entry, ...(existing || [])].slice(0, maxEntries);
}

/**
 * Evaluate overall eligibility strictly distinguishing unknown from confirmed.
 * Rule: An essential (required) criterion marked "desconhecido" blocks
 * marking the opportunity as "confirmado" / eligible.
 */
export function evaluateEligibility(criteria: EligibilityCriterion[]): EligibilitySummary {
  const required = criteria.filter((c) => c.required);

  if (criteria.length === 0 || required.length === 0) {
    return {
      status: 'desconhecido',
      confidence: 'baixa',
      unknownRequiredCount: required.length === 0 ? 1 : 0,
      incompatibleRequiredCount: 0,
      confirmedRequiredCount: 0,
      totalRequiredCount: required.length,
      reason: 'Nenhum requisito obrigatório verificado ainda.',
    };
  }

  const incompatibleRequired = required.filter((c) => c.status === 'incompativel');
  const unknownRequired = required.filter((c) => c.status === 'desconhecido');
  const confirmedRequired = required.filter((c) => c.status === 'confirmado');

  if (incompatibleRequired.length > 0) {
    return {
      status: 'incompativel',
      confidence: 'alta',
      unknownRequiredCount: unknownRequired.length,
      incompatibleRequiredCount: incompatibleRequired.length,
      confirmedRequiredCount: confirmedRequired.length,
      totalRequiredCount: required.length,
      reason: `${incompatibleRequired.length} requisito(s) obrigatório(s) incompatível(is).`,
    };
  }

  if (unknownRequired.length > 0) {
    return {
      status: 'desconhecido',
      confidence: 'baixa',
      unknownRequiredCount: unknownRequired.length,
      incompatibleRequiredCount: 0,
      confirmedRequiredCount: confirmedRequired.length,
      totalRequiredCount: required.length,
      reason: `${unknownRequired.length} requisito(s) obrigatório(s) marcado(s) como Desconhecido.`,
    };
  }

  const hasUnknownOptional = criteria.some((c) => !c.required && c.status === 'desconhecido');
  return {
    status: 'confirmado',
    confidence: hasUnknownOptional ? 'media' : 'alta',
    unknownRequiredCount: 0,
    incompatibleRequiredCount: 0,
    confirmedRequiredCount: confirmedRequired.length,
    totalRequiredCount: required.length,
    reason: hasUnknownOptional
      ? 'Todos os requisitos obrigatórios confirmados (há itens opcionais desconhecidos).'
      : 'Todos os requisitos obrigatórios confirmados com evidência.',
  };
}

export function validateWeightsSum(weights: PriorityWeights): { valid: boolean; sum: number } {
  const keys: Array<keyof PriorityWeights> = [
    'prazo',
    'compatibilidade',
    'valor',
    'esforco',
    'confianca',
  ];
  const values = keys.map((k) => weights?.[k]);
  const allValidRange = values.every(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100,
  );
  const sum = allValidRange ? values.reduce((acc, v) => acc + v, 0) : 0;
  return { valid: allValidRange && sum === 100, sum };
}

/**
 * Compute deterministic, explainable priority score based on user weights.
 */
export function calculatePriority(
  opp: Opportunity,
  profile: EligibilityProfile,
  todayIso: string = getTodayIso(),
): PriorityBreakdown {
  const eligibility = evaluateEligibility(opp.criteria);
  const weights = validateWeightsSum(profile.weights).valid ? profile.weights : DEFAULT_WEIGHTS;

  // Prazo score (0..100): closer upcoming deadlines score higher; overdue lowers urgency flag
  const days = daysUntil(opp.deadline, todayIso);
  let prazoScore = 45;
  let prazoLabel = 'sem data';
  if (days !== null) {
    if (days < 0) {
      prazoScore = 10;
      prazoLabel = `encerrado há ${Math.abs(days)}d`;
    } else if (days <= 7) {
      prazoScore = 100;
      prazoLabel = `${days}d restantes`;
    } else if (days <= 14) {
      prazoScore = 88;
      prazoLabel = `${days}d restantes`;
    } else if (days <= 30) {
      prazoScore = 72;
      prazoLabel = `${days}d restantes`;
    } else {
      prazoScore = 50;
      prazoLabel = `${days}d restantes`;
    }
  }

  // Compatibilidade score (0..100) adjusted by profile preferences
  let compScore = (opp.compatibilityLevel / 5) * 100;
  if (profile.requireRemote && opp.isRemote === false) compScore = Math.max(10, compScore - 40);
  if (profile.preferFree && opp.isFree === false) compScore = Math.max(10, compScore - 25);
  if (profile.preferPaid && opp.remunerationStatus === 'confirmada' && opp.remunerationText.toLowerCase().includes('usd')) {
    compScore = Math.min(100, compScore + 10);
  }
  compScore = Math.round(compScore);

  // Valor score (0..100)
  let valorScore = (opp.valueLevel / 5) * 100;
  if (opp.remunerationStatus === 'desconhecida') valorScore = Math.min(valorScore, 50);
  if (opp.remunerationStatus === 'estimada') valorScore = Math.min(valorScore, 80);
  valorScore = Math.round(valorScore);

  // Esforço score (lower effort = higher score)
  const esforcoScore = opp.effort === 'baixo' ? 95 : opp.effort === 'medio' ? 68 : 40;

  // Confiança score based on eligibility gate
  const confiancaScore = eligibility.confidence === 'alta' ? 100 : eligibility.confidence === 'media' ? 75 : 25;

  const rawWeighted =
    (prazoScore * weights.prazo +
      compScore * weights.compatibilidade +
      valorScore * weights.valor +
      esforcoScore * weights.esforco +
      confiancaScore * weights.confianca) /
    100;

  const blocked = eligibility.status === 'desconhecido' || eligibility.status === 'incompativel';
  const finalScore = eligibility.status === 'incompativel'
    ? Math.min(35, Math.round(rawWeighted))
    : blocked
      ? Math.min(64, Math.round(rawWeighted))
      : Math.round(rawWeighted);

  const compText = compScore >= 80 ? 'alta' : compScore >= 55 ? 'parcial' : 'baixa';
  const valText =
    opp.remunerationStatus === 'confirmada'
      ? opp.remunerationText
      : opp.remunerationStatus === 'estimada'
        ? `estimado ${opp.remunerationText}`
        : 'remuneração desconhecida';

  const explanation = `Prazo: ${prazoLabel} · Compatibilidade: ${compText} · Valor: ${valText} · Esforço: ${
    opp.effort === 'baixo' ? 'baixo' : opp.effort === 'medio' ? 'médio' : 'alto'
  } · Confiança: ${eligibility.confidence === 'alta' ? 'alta' : eligibility.confidence === 'media' ? 'média' : 'baixa'} (${eligibility.reason})`;

  return {
    score: finalScore,
    blocked,
    confidence: eligibility.confidence,
    components: {
      prazo: prazoScore,
      compatibilidade: compScore,
      valor: valorScore,
      esforco: esforcoScore,
      confianca: confiancaScore,
    },
    explanation,
  };
}

/**
 * Filter opportunities by group, eligibility status, linked stage bucket, deadline window, search query, and toggles.
 */
export function filterOpportunities(
  opportunities: Opportunity[],
  filters: OpportunityFilters,
  todayIso: string = getTodayIso(),
  applications?: ApplicationItem[],
): Opportunity[] {
  const query = searchKey(filters.query.trim());
  const deadlineFilter = filters.deadline || 'all';
  const archivedMode = filters.archivedMode || 'ativas';
  const tagFilter = filters.tag ? searchKey(filters.tag) : '';
  const stageBucket = filters.stageBucket && filters.stageBucket !== 'all' ? filters.stageBucket : null;

  let appByOppId: Map<string, ApplicationItem> | null = null;
  if (stageBucket && applications) {
    appByOppId = new Map<string, ApplicationItem>();
    for (const app of applications) {
      if (app.opportunityId && !appByOppId.has(app.opportunityId)) {
        appByOppId.set(app.opportunityId, app);
      }
    }
  }

  return opportunities.filter((opp) => {
    if (archivedMode === 'ativas' && opp.archived) return false;
    if (archivedMode === 'arquivadas' && !opp.archived) return false;

    if (filters.group !== 'all' && opp.group !== filters.group) {
      return false;
    }

    if (stageBucket && appByOppId) {
      const oppBucket = mapAppStageToBucket(appByOppId.get(opp.id)?.stage);
      if (oppBucket !== stageBucket) {
        return false;
      }
    }

    if (filters.onlyFavorites && !opp.favorite) {
      return false;
    }

    if (tagFilter) {
      const hasTag = (opp.tags || []).some((t) => searchKey(t) === tagFilter);
      if (!hasTag) return false;
    }

    if (filters.eligibility !== 'all') {
      const summary = evaluateEligibility(opp.criteria);
      if (summary.status !== filters.eligibility) {
        return false;
      }
    }

    if (deadlineFilter !== 'all') {
      const d = opp.deadline ? daysUntil(opp.deadline, todayIso) : null;
      const bd = opp.benefitDeadline ? daysUntil(opp.benefitDeadline, todayIso) : null;
      if (deadlineFilter === 'sem_prazo') {
        if (d !== null) return false;
      } else if (deadlineFilter === 'vencido') {
        const isOverdue = d !== null && d < 0;
        const benefitOverdue = bd !== null && bd < 0;
        if (!isOverdue && !benefitOverdue) return false;
      } else {
        const limit = deadlineFilter === '7d' ? 7 : deadlineFilter === '14d' ? 14 : 30;
        const matchesMain = d !== null && d >= 0 && d <= limit;
        const matchesBenefit = bd !== null && bd >= 0 && bd <= limit;
        if (!matchesMain && !matchesBenefit) return false;
      }
    }

    if (filters.onlyRemote && opp.isRemote !== true) {
      return false;
    }

    if (filters.onlyFree && opp.isFree !== true) {
      return false;
    }

    if (query) {
      const haystack = searchKey([
        opp.title,
        opp.sourceLabel,
        opp.url,
        opp.notes,
        opp.remunerationText,
        opp.benefitLabel || '',
        opp.costsText || '',
        (opp.tags || []).join(' '),
        (opp.requiredDocs || []).join(' '),
        GROUP_LABELS[opp.group],
      ].join(' '));
      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
}

/**
 * Deterministic sorting of opportunities without mutating input array.
 */
export function sortOpportunities(
  opportunities: Opportunity[],
  sortBy: OpportunitySort,
  profile: EligibilityProfile,
  todayIso: string = getTodayIso(),
): Opportunity[] {
  const copy = [...opportunities];
  if (sortBy === 'titulo') {
    return copy.sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  }
  if (sortBy === 'verificado') {
    return copy.sort((a, b) => (b.verifiedAt || '').localeCompare(a.verifiedAt || '') || a.title.localeCompare(b.title, 'pt-BR'));
  }
  if (sortBy === 'relevancia') {
    return copy.sort((a, b) => {
      if (Boolean(b.favorite) !== Boolean(a.favorite)) return b.favorite ? 1 : -1;
      const relA = a.valueLevel + a.compatibilityLevel;
      const relB = b.valueLevel + b.compatibilityLevel;
      if (relB !== relA) return relB - relA;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
  }
  // Valida cada data apenas uma vez por ordenação, inclusive nos desempates.
  const deadlines = new Map<string, string>();
  const deadlineKey = (item: Opportunity): string => {
    const raw = item.deadline;
    if (!raw) return '9999-99-99';
    const cached = deadlines.get(raw);
    if (cached !== undefined) return cached;
    const key = isValidIsoDate(raw) ? raw : '9999-99-99';
    deadlines.set(raw, key);
    return key;
  };
  if (sortBy === 'prazo') {
    return copy.sort((a, b) => {
      return deadlineKey(a).localeCompare(deadlineKey(b)) || a.title.localeCompare(b.title, 'pt-BR');
    });
  }
  // 'prioridade': unblocked items first, then score desc, then closest valid deadline
  const scores = new Map<string, PriorityBreakdown>();
  for (const o of copy) {
    scores.set(o.id, calculatePriority(o, profile, todayIso));
  }
  return copy.sort((a, b) => {
    const pa = scores.get(a.id)!;
    const pb = scores.get(b.id)!;
    if (pa.blocked !== pb.blocked) return pa.blocked ? 1 : -1;
    if (pb.score !== pa.score) return pb.score - pa.score;
    return deadlineKey(a).localeCompare(deadlineKey(b));
  });
}

export interface CalendarProximityGroup {
  key: 'overdue' | 'critical' | 'soon' | 'upcoming';
  label: string;
  items: CalendarEventItem[];
}

/**
 * Group calendar events by proximity relative to todayIso.
 */
export function groupCalendarEventsByProximity(
  events: CalendarEventItem[],
  todayIso: string = getTodayIso(),
): CalendarProximityGroup[] {
  const overdue: CalendarEventItem[] = [];
  const critical: CalendarEventItem[] = [];
  const soon: CalendarEventItem[] = [];
  const upcoming: CalendarEventItem[] = [];

  for (const ev of events) {
    const st = getDeadlineStatus(ev.date, todayIso);
    if (st.severity === 'overdue') overdue.push(ev);
    else if (st.severity === 'critical') critical.push(ev);
    else if (st.severity === 'soon') soon.push(ev);
    else upcoming.push(ev);
  }

  const allGroups: CalendarProximityGroup[] = [
    { key: 'critical', label: 'Críticos (hoje a 5 dias)', items: critical },
    { key: 'soon', label: 'Próximos (6 a 10 dias)', items: soon },
    { key: 'upcoming', label: 'Mais adiante (acima de 10 dias)', items: upcoming },
    { key: 'overdue', label: 'Encerrados', items: overdue },
  ];

  return allGroups.filter((g) => g.items.length > 0);
}

export interface CalendarMonthCell {
  date: string; // YYYY-MM-DD
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Build a 6-row (42-cell) Sunday-first monthly grid for a given year/month (month: 0..11).
 */
export function buildMonthlyCalendarGrid(
  year: number,
  monthIndex: number,
  todayIso: string = getTodayIso(),
): CalendarMonthCell[] {
  const firstUtc = new Date(Date.UTC(year, monthIndex, 1));
  const startDow = firstUtc.getUTCDay(); // 0 = Sunday
  const firstCellDate = new Date(Date.UTC(year, monthIndex, 1 - startDow));
  const cells: CalendarMonthCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dt = new Date(firstCellDate.getTime() + i * 86_400_000);
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    const iso = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({
      date: iso,
      day: d,
      inCurrentMonth: y === year && m === monthIndex,
      isToday: iso === todayIso,
    });
  }
  return cells;
}

/**
 * Build 7 consecutive Sunday-first dates containing anchorIso.
 */
export function buildWeeklyCalendarDays(
  anchorIso: string,
  todayIso: string = getTodayIso(),
): CalendarMonthCell[] {
  const safeAnchor = isValidIsoDate(anchorIso) ? anchorIso : todayIso;
  const [y, m, d] = safeAnchor.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay();
  const sunday = new Date(dt.getTime() - dow * 86_400_000);
  const days: CalendarMonthCell[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(sunday.getTime() + i * 86_400_000);
    const cy = cur.getUTCFullYear();
    const cm = cur.getUTCMonth();
    const cd = cur.getUTCDate();
    const iso = `${cy}-${String(cm + 1).padStart(2, '0')}-${String(cd).padStart(2, '0')}`;
    days.push({
      date: iso,
      day: cd,
      inCurrentMonth: cm === m - 1,
      isToday: iso === todayIso,
    });
  }
  return days;
}

/**
 * Build combined calendar events separating benefit expirations and application deadlines.
 * Uses a Map lookup for O(N + M) performance.
 */
export function buildCalendarEvents(
  opportunities: Opportunity[],
  applications: ApplicationItem[],
  competencies: Competency[] = [],
): CalendarEventItem[] {
  const events: CalendarEventItem[] = [];
  const seenKeys = new Set<string>();
  const oppById = new Map<string, Opportunity>();
  for (const opp of opportunities) {
    oppById.set(opp.id, opp);
  }

  for (const opp of opportunities) {
    if (opp.archived) continue;
    const elig = evaluateEligibility(opp.criteria);

    if (opp.benefitDeadline && isValidIsoDate(opp.benefitDeadline)) {
      const title = opp.benefitLabel || opp.title;
      const key = `ben:${opp.id}:${opp.benefitDeadline}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        events.push({
          id: key,
          opportunityId: opp.id,
          title,
          date: opp.benefitDeadline,
          kind: 'beneficio',
          statusLabel: 'Expiração de benefício',
          description: `Prazo distinto da candidatura principal · Fonte: ${opp.sourceLabel}`,
          tone: 'warning',
        });
      }
    }

    if (isValidIsoDate(opp.deadline)) {
      const isBenefitGroup = opp.group === 'beneficios';
      const key = `${isBenefitGroup ? 'ben' : 'opp'}:${opp.id}:${opp.deadline}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        events.push({
          id: key,
          opportunityId: opp.id,
          title: opp.title,
          date: opp.deadline,
          kind: isBenefitGroup ? 'beneficio' : 'candidatura',
          statusLabel: isBenefitGroup
            ? 'Expiração de benefício'
            : elig.status === 'confirmado'
              ? 'Prazo de candidatura'
              : elig.status === 'incompativel'
                ? 'Incompatível'
                : 'Revisar antes do prazo',
          description: `${GROUP_LABELS[opp.group]} · Elegibilidade: ${ELIGIBILITY_LABELS[elig.status]} · Fonte: ${opp.sourceLabel}`,
          tone: isBenefitGroup || elig.status === 'desconhecido' ? 'warning' : elig.status === 'confirmado' ? 'success' : 'neutral',
        });
      }
    }
  }

  // Include independent application deadlines that differ from the linked opportunity
  for (const app of applications) {
    if (app.stage === 'arquivada' || app.stage === 'cancelada') continue;
    if (!isValidIsoDate(app.deadline)) continue;
    const linked = app.opportunityId ? oppById.get(app.opportunityId) : undefined;
    if (linked && linked.deadline === app.deadline) continue;
    const key = `app:${app.id}:${app.deadline}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      events.push({
        id: key,
        opportunityId: app.opportunityId,
        title: `${app.title} (Etapa: ${APPLICATION_STAGE_LABELS[app.stage] || app.stage})`,
        date: app.deadline,
        kind: 'candidatura',
        statusLabel: 'Prazo independente da candidatura',
        description: app.nextStep || `Fonte: ${app.sourceLabel}`,
        tone: 'neutral',
      });
    }
  }

  // Include competency development plan target dates
  for (const comp of competencies) {
    if (!isValidIsoDate(comp.targetDate)) continue;
    const targetDate = comp.targetDate as string;
    const key = `comp:${comp.id}:${targetDate}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      const prog = comp.planProgress ?? (comp.status === 'comprovada' ? 100 : 0);
      const levelLabel = COMPETENCY_LEVEL_LABELS[comp.level || 'intermediario'];
      const linkedOppId = comp.linkedOpportunityIds.find((id) => oppById.has(id));
      events.push({
        id: key,
        opportunityId: linkedOppId,
        competencyId: comp.id,
        title: `Meta: ${comp.name}`,
        date: targetDate,
        kind: 'competencia',
        statusLabel: comp.status === 'comprovada' ? 'Meta comprovada' : 'Meta de competência',
        description: `${comp.goal ? `${comp.goal} · ` : ''}Nível: ${levelLabel} · Progresso: ${prog}%`,
        tone: comp.status === 'comprovada' ? 'success' : 'neutral',
      });
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return events;
}

/**
 * RFC 5545 text escaping for iCalendar fields.
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function formatIcsTimestamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/**
 * Generate RFC 5545 compliant iCalendar (.ics) string using CRLF line endings
 * and exclusive DTEND;VALUE=DATE (+1 day) for all-day events.
 */
export function generateIcsContent(
  events: CalendarEventItem[],
  now: Date = new Date(),
): string {
  const dtstamp = formatIcsTimestamp(now);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Opportunity Planbook//Local-First//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Opportunity Planbook',
  ];

  for (const ev of events) {
    if (!isValidIsoDate(ev.date)) continue;
    const dtStart = ev.date.replace(/-/g, '');
    const dtEnd = addDaysIso(ev.date, 1).replace(/-/g, '');
    const uidSafe = ev.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const category =
      ev.kind === 'beneficio'
        ? 'BENEFICIO'
        : ev.kind === 'tarefa'
          ? 'TAREFA'
          : ev.kind === 'competencia'
            ? 'COMPETENCIA'
            : 'CANDIDATURA';

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${uidSafe}@opportunity-planbook.local`);
    lines.push(`DTSTAMP:${dtstamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(`${ev.statusLabel} — ${ev.description}`)}`);
    lines.push(`CATEGORIES:${category}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

/**
 * Build versioned JSON backup payload.
 */
export function buildBackupPayload(data: PlanbookData, now: Date = new Date()): BackupPayload {
  return {
    schema: BACKUP_SCHEMA,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: now.toISOString(),
    data,
  };
}

export interface RestoreResult {
  ok: boolean;
  error?: string;
  merged?: PlanbookData;
  report?: {
    opportunitiesAdded: number;
    opportunitiesSkippedDuplicates: number;
    opportunitiesInvalid: number;
    applicationsAdded: number;
    applicationsSkippedDuplicates: number;
    competenciesAdded: number;
    competenciesSkippedDuplicates: number;
    orphanRefsCleaned: number;
  };
}

function cleanText(value: unknown, fallback = '', maxLen = 2000): string {
  if (typeof value !== 'string') return fallback;
  // Remove ASCII control characters except newline/tab
  const sanitized = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return sanitized.length > maxLen ? sanitized.slice(0, maxLen) : sanitized;
}

/**
 * Validate and merge a versioned JSON backup without creating duplicate URLs/IDs
 * or dangling orphan references. Rejects oversized inputs, syntax errors, wrong schemas,
 * and untrusted URLs/fields.
 */
export function validateAndMergeBackup(
  jsonText: string,
  currentData: PlanbookData,
): RestoreResult {
  if (typeof jsonText !== 'string' || !jsonText.trim()) {
    return { ok: false, error: 'Informe ou carregue um conteúdo JSON antes de restaurar.' };
  }

  const byteSize = new TextEncoder().encode(jsonText).length;
  if (byteSize > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      error: `Arquivo de backup excede o limite de ${(MAX_BACKUP_BYTES / (1024 * 1024)).toFixed(0)} MB para processamento local seguro.`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Erro de sintaxe no JSON informado. Verifique vírgulas e aspas.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Estrutura inválida: o backup deve ser um objeto JSON.' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.schema !== undefined && root.schema !== BACKUP_SCHEMA) {
    return { ok: false, error: `Esquema não suportado: "${String(root.schema)}". Esperado "${BACKUP_SCHEMA}".` };
  }
  if (root.schemaVersion !== undefined && root.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Versão de backup incompatível (${String(root.schemaVersion)}). Esperada versão ${BACKUP_SCHEMA_VERSION}.`,
    };
  }
  if (
    root.data !== undefined &&
    (!root.data || typeof root.data !== 'object' || Array.isArray(root.data))
  ) {
    return { ok: false, error: 'Estrutura inválida: o campo "data" deve ser um objeto JSON.' };
  }

  const payloadData = (root.data && typeof root.data === 'object'
    ? root.data
    : root) as Record<string, unknown>;

  if (!Array.isArray(payloadData.opportunities)) {
    return { ok: false, error: 'JSON inválido: lista "opportunities" ausente.' };
  }
  if (payloadData.opportunities.length > MAX_BACKUP_ITEMS) {
    return {
      ok: false,
      error: `Backup contém ${payloadData.opportunities.length} oportunidades (máximo permitido: ${MAX_BACKUP_ITEMS}).`,
    };
  }

  const nextOpps = [...currentData.opportunities];
  const usedOppIds = new Set(nextOpps.map((o) => o.id));
  const oppIdRemap = new Map<string, string>();
  let opportunitiesAdded = 0;
  let opportunitiesSkippedDuplicates = 0;
  let opportunitiesInvalid = 0;
  let orphanRefsCleaned = 0;
  const nowIso = new Date().toISOString();

  for (let i = 0; i < payloadData.opportunities.length; i++) {
    const raw = payloadData.opportunities[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      opportunitiesInvalid++;
      continue;
    }
    const o = raw as Record<string, unknown>;
    const rawId = cleanText(o.id, '', 120);
    const title = cleanText(o.title, '', 300);
    const url = cleanText(o.url, '', 2048);
    const norm = normalizeUrl(url);
    if (!title || !norm) {
      opportunitiesInvalid++;
      continue;
    }

    const dupCheck = isDuplicateUrl(url, nextOpps);
    if (dupCheck.duplicate) {
      if (rawId && dupCheck.matchedId) {
        oppIdRemap.set(rawId, dupCheck.matchedId);
      }
      opportunitiesSkippedDuplicates++;
      continue;
    }

    const validGroup: OpportunityGroup =
      o.group === 'academico' || o.group === 'carreira' || o.group === 'beneficios'
        ? o.group
        : 'academico';

    const seenCritIds = new Set<string>();
    const criteria: EligibilityCriterion[] = Array.isArray(o.criteria)
      ? o.criteria
          .filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === 'object' && !Array.isArray(c))
          .map((c, idx) => {
            const candidateCid = cleanText(c.id, '', 120);
            const critId =
              candidateCid && !seenCritIds.has(candidateCid)
                ? candidateCid
                : `crit-${Date.now()}-${i}-${idx}-${randomSuffix()}`;
            seenCritIds.add(critId);
            return {
              id: critId,
              label: cleanText(c.label, 'Critério importado', 240) || 'Critério importado',
              required: Boolean(c.required),
              status:
                c.status === 'confirmado' || c.status === 'incompativel' || c.status === 'desconhecido'
                  ? c.status
                  : 'desconhecido',
              evidence: cleanText(c.evidence, '', 1000),
              source: cleanText(c.source, '', 300) || undefined,
              verifiedAt: isValidIsoDate(String(c.verifiedAt || '')) ? String(c.verifiedAt) : undefined,
            };
          })
      : [
          {
            id: `crit-${Date.now()}-${i}-${randomSuffix()}`,
            label: 'Verificação inicial de elegibilidade',
            required: true,
            status: 'desconhecido',
            evidence: 'Aguardando conferência após restauração.',
          },
        ];

    const resolvedId =
      rawId && !usedOppIds.has(rawId)
        ? rawId
        : `opp-${Date.now()}-${i}-${randomSuffix()}`;
    usedOppIds.add(resolvedId);
    if (rawId && rawId !== resolvedId) {
      oppIdRemap.set(rawId, resolvedId);
    }

    const tags = Array.isArray(o.tags)
      ? Array.from(new Set(o.tags.map((t) => cleanText(t, '', 40)).filter(Boolean))).slice(0, 20)
      : undefined;
    const requiredDocs = Array.isArray(o.requiredDocs)
      ? Array.from(new Set(o.requiredDocs.map((d) => cleanText(d, '', 200)).filter(Boolean))).slice(0, 30)
      : undefined;
    const changeHistory: ChangeHistoryEntry[] | undefined = Array.isArray(o.changeHistory)
      ? o.changeHistory
          .filter((h): h is Record<string, unknown> => Boolean(h) && typeof h === 'object' && !Array.isArray(h))
          .map((h) => ({
            at: typeof h.at === 'string' ? cleanText(h.at, nowIso, 60) : nowIso,
            summary: cleanText(h.summary, '', 240),
          }))
          .filter((h) => Boolean(h.summary))
          .slice(0, 25)
      : undefined;

    const opp: Opportunity = {
      id: resolvedId,
      title,
      group: validGroup,
      url,
      normalizedUrl: norm,
      sourceLabel: cleanText(o.sourceLabel, '', 200) || extractDomainLabel(url),
      verifiedAt: isValidIsoDate(String(o.verifiedAt || '')) ? String(o.verifiedAt) : getTodayIso(),
      deadline: isValidIsoDate(String(o.deadline || '')) ? String(o.deadline) : '',
      benefitDeadline: isValidIsoDate(String(o.benefitDeadline || '')) ? String(o.benefitDeadline) : undefined,
      benefitLabel: cleanText(o.benefitLabel, '', 240) || undefined,
      isRemote: typeof o.isRemote === 'boolean' ? o.isRemote : null,
      isFree: typeof o.isFree === 'boolean' ? o.isFree : null,
      remunerationText: cleanText(o.remunerationText, 'Não informada', 200) || 'Não informada',
      remunerationStatus:
        o.remunerationStatus === 'confirmada' || o.remunerationStatus === 'estimada' || o.remunerationStatus === 'desconhecida'
          ? o.remunerationStatus
          : 'desconhecida',
      costsText: cleanText(o.costsText, '', 400) || undefined,
      requiredDocs: requiredDocs && requiredDocs.length > 0 ? requiredDocs : undefined,
      tags: tags && tags.length > 0 ? tags : undefined,
      favorite: o.favorite === true ? true : undefined,
      archived: o.archived === true ? true : undefined,
      effort: o.effort === 'baixo' || o.effort === 'medio' || o.effort === 'alto' ? o.effort : 'medio',
      valueLevel:
        o.valueLevel === 1 || o.valueLevel === 2 || o.valueLevel === 3 || o.valueLevel === 4 || o.valueLevel === 5
          ? o.valueLevel
          : 3,
      compatibilityLevel:
        o.compatibilityLevel === 1 ||
        o.compatibilityLevel === 2 ||
        o.compatibilityLevel === 3 ||
        o.compatibilityLevel === 4 ||
        o.compatibilityLevel === 5
          ? o.compatibilityLevel
          : 3,
      notes: cleanText(o.notes, '', 4000),
      isExample: Boolean(o.isExample),
      criteria,
      changeHistory: changeHistory && changeHistory.length > 0 ? changeHistory : undefined,
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : nowIso,
      updatedAt: nowIso,
    };

    nextOpps.push(opp);
    opportunitiesAdded++;
  }

  // Merge applications (deduplicate by id/title, remap or clean orphan opportunityId)
  const nextApps = [...currentData.applications];
  const usedAppIds = new Set(nextApps.map((a) => a.id));
  let applicationsAdded = 0;
  let applicationsSkippedDuplicates = 0;
  if (Array.isArray(payloadData.applications)) {
    for (let i = 0; i < Math.min(payloadData.applications.length, MAX_BACKUP_ITEMS); i++) {
      const raw = payloadData.applications[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const a = raw as Record<string, unknown>;
      const rawId = cleanText(a.id, '', 120);
      const title = cleanText(a.title, '', 300);
      if (!title) continue;
      if (nextApps.some((e) => e.title.trim().toLowerCase() === title.toLowerCase())) {
        applicationsSkippedDuplicates++;
        continue;
      }

      const rawOppId = cleanText(a.opportunityId, '', 120);
      const remappedOppId = oppIdRemap.get(rawOppId) ?? rawOppId;
      let resolvedOppId = '';
      if (remappedOppId) {
        if (usedOppIds.has(remappedOppId)) {
          resolvedOppId = remappedOppId;
        } else {
          orphanRefsCleaned++;
        }
      }

      const resolvedAppId =
        rawId && !usedAppIds.has(rawId)
          ? rawId
          : `app-${Date.now()}-${i}-${randomSuffix()}`;
      usedAppIds.add(resolvedAppId);

      const seenTaskIds = new Set<string>();
      const tasks = Array.isArray(a.tasks)
        ? a.tasks
            .filter((t): t is Record<string, unknown> => Boolean(t) && typeof t === 'object' && !Array.isArray(t))
            .map((t, idx) => {
              const candidateTid = cleanText(t.id, '', 120);
              const tid =
                candidateTid && !seenTaskIds.has(candidateTid)
                  ? candidateTid
                  : `task-${Date.now()}-${i}-${idx}`;
              seenTaskIds.add(tid);
              return {
                id: tid,
                label: cleanText(t.label, 'Tarefa', 240) || 'Tarefa',
                done: Boolean(t.done),
                dueDate: isValidIsoDate(String(t.dueDate || '')) ? String(t.dueDate) : undefined,
                category: cleanText(t.category, '', 120) || undefined,
              };
            })
        : [];

      const appRequiredDocs = Array.isArray(a.requiredDocs)
        ? Array.from(new Set(a.requiredDocs.map((d) => cleanText(d, '', 200)).filter(Boolean))).slice(0, 30)
        : undefined;
      const appHistory: ApplicationHistoryEntry[] | undefined = Array.isArray(a.history)
        ? a.history
            .filter((h): h is Record<string, unknown> => Boolean(h) && typeof h === 'object' && !Array.isArray(h))
            .map((h) => ({
              at: typeof h.at === 'string' ? cleanText(h.at, nowIso, 60) : nowIso,
              stage: VALID_APPLICATION_STAGES.has(h.stage as ApplicationStage)
                ? (h.stage as ApplicationStage)
                : 'triagem',
              note: cleanText(h.note, '', 240) || undefined,
            }))
            .slice(0, 30)
        : undefined;
      const stage: ApplicationStage = VALID_APPLICATION_STAGES.has(a.stage as ApplicationStage)
        ? (a.stage as ApplicationStage)
        : 'triagem';

      nextApps.push({
        id: resolvedAppId,
        opportunityId: resolvedOppId,
        title,
        sourceLabel: cleanText(a.sourceLabel, 'Importado', 200) || 'Importado',
        deadline: isValidIsoDate(String(a.deadline || '')) ? String(a.deadline) : '',
        stage,
        nextStep: cleanText(a.nextStep, '', 500),
        tasks,
        requiredDocs: appRequiredDocs && appRequiredDocs.length > 0 ? appRequiredDocs : undefined,
        history: appHistory && appHistory.length > 0 ? appHistory : undefined,
        notes: cleanText(a.notes, '', 2000),
        updatedAt: nowIso,
      });
      applicationsAdded++;
    }
  }

  // Merge competencies (deduplicate by name, prevent duplicate IDs, sanitize URL, clean orphan opportunity links)
  const nextComps = [...currentData.competencies];
  const usedCompIds = new Set(nextComps.map((c) => c.id));
  let competenciesAdded = 0;
  let competenciesSkippedDuplicates = 0;
  if (Array.isArray(payloadData.competencies)) {
    for (let i = 0; i < Math.min(payloadData.competencies.length, MAX_BACKUP_ITEMS); i++) {
      const raw = payloadData.competencies[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const c = raw as Record<string, unknown>;
      const rawId = cleanText(c.id, '', 120);
      const name = cleanText(c.name, '', 240);
      if (!name) continue;
      if (nextComps.some((e) => e.name.trim().toLowerCase() === name.toLowerCase())) {
        competenciesSkippedDuplicates++;
        continue;
      }

      const resolvedCompId =
        rawId && !usedCompIds.has(rawId)
          ? rawId
          : `comp-${Date.now()}-${i}-${randomSuffix()}`;
      usedCompIds.add(resolvedCompId);

      const rawEvidenceUrl = cleanText(c.evidenceUrl, '', 2048);
      const safeEvidenceUrl = rawEvidenceUrl && isValidHttpUrl(rawEvidenceUrl) ? rawEvidenceUrl : undefined;

      const linkedIds: string[] = [];
      const seenLinks = new Set<string>();
      if (Array.isArray(c.linkedOpportunityIds)) {
        for (const item of c.linkedOpportunityIds) {
          if (typeof item !== 'string') continue;
          const mapped = oppIdRemap.get(item) ?? item;
          if (usedOppIds.has(mapped)) {
            if (!seenLinks.has(mapped)) {
              seenLinks.add(mapped);
              linkedIds.push(mapped);
            }
          } else {
            orphanRefsCleaned++;
          }
        }
      }

      const validLevel: CompetencyLevel | undefined =
        c.level === 'iniciante' ||
        c.level === 'intermediario' ||
        c.level === 'avancado' ||
        c.level === 'especialista'
          ? c.level
          : undefined;
      const validProgress =
        typeof c.planProgress === 'number' && Number.isFinite(c.planProgress)
          ? Math.max(0, Math.min(100, Math.round(c.planProgress)))
          : undefined;

      nextComps.push({
        id: resolvedCompId,
        name,
        status: c.status === 'comprovada' || c.status === 'lacuna' ? c.status : 'lacuna',
        level: validLevel,
        evidence: cleanText(c.evidence, '', 1000),
        evidenceUrl: safeEvidenceUrl,
        certifications: cleanText(c.certifications, '', 500) || undefined,
        goal: cleanText(c.goal, '', 400) || undefined,
        targetDate: isValidIsoDate(String(c.targetDate || '')) ? String(c.targetDate) : undefined,
        planProgress: validProgress,
        verifiedAt: isValidIsoDate(String(c.verifiedAt || '')) ? String(c.verifiedAt) : undefined,
        linkedOpportunityIds: linkedIds,
        notes: cleanText(c.notes, '', 1000) || undefined,
        updatedAt: nowIso,
      });
      competenciesAdded++;
    }
  }

  // Optionally restore profile with strict shape & weights sum validation
  let nextProfile = currentData.profile;
  if (payloadData.profile && typeof payloadData.profile === 'object' && !Array.isArray(payloadData.profile)) {
    const p = payloadData.profile as Record<string, unknown>;
    const rawW = p.weights as PriorityWeights | undefined;
    const validW =
      rawW && typeof rawW === 'object' && !Array.isArray(rawW) && validateWeightsSum(rawW).valid
        ? {
            prazo: rawW.prazo,
            compatibilidade: rawW.compatibilidade,
            valor: rawW.valor,
            esforco: rawW.esforco,
            confianca: rawW.confianca,
          }
        : currentData.profile.weights;
    nextProfile = {
      requireRemote: typeof p.requireRemote === 'boolean' ? p.requireRemote : currentData.profile.requireRemote,
      preferFree: typeof p.preferFree === 'boolean' ? p.preferFree : currentData.profile.preferFree,
      preferPaid: typeof p.preferPaid === 'boolean' ? p.preferPaid : currentData.profile.preferPaid,
      weights: validW,
      theme:
        p.theme === 'dark' || p.theme === 'light' || p.theme === 'system'
          ? p.theme
          : currentData.profile.theme,
    };
  }

  return {
    ok: true,
    merged: {
      opportunities: nextOpps,
      applications: nextApps,
      competencies: nextComps,
      profile: nextProfile,
    },
    report: {
      opportunitiesAdded,
      opportunitiesSkippedDuplicates,
      opportunitiesInvalid,
      applicationsAdded,
      applicationsSkippedDuplicates,
      competenciesAdded,
      competenciesSkippedDuplicates,
      orphanRefsCleaned,
    },
  };
}

// Apenas para busca livre. Preserve a grafia original nos registros e nas exportações.
export function searchKey(value: string): string {
  return value.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface BackupReminderState {
  show: boolean;
  daysSince: number | null;
  neverBackedUp: boolean;
}

export const BACKUP_REMINDER_DAYS = 7;

/**
 * Evaluate whether a gentle backup reminder banner should appear on the dashboard.
 */
export function evaluateBackupReminder(
  lastBackupAtIso: string | null,
  snoozeUntilIso: string | null,
  recordCount: number,
  now: Date = new Date(),
  thresholdDays: number = BACKUP_REMINDER_DAYS,
): BackupReminderState {
  if (recordCount <= 0) {
    return { show: false, daysSince: null, neverBackedUp: false };
  }

  if (snoozeUntilIso) {
    const snoozeTime = Date.parse(snoozeUntilIso);
    if (Number.isFinite(snoozeTime) && snoozeTime > now.getTime()) {
      return { show: false, daysSince: null, neverBackedUp: !lastBackupAtIso };
    }
  }

  if (!lastBackupAtIso) {
    return { show: true, daysSince: null, neverBackedUp: true };
  }

  const lastTime = Date.parse(lastBackupAtIso);
  if (!Number.isFinite(lastTime)) {
    return { show: true, daysSince: null, neverBackedUp: true };
  }

  const daysSince = Math.max(0, Math.floor((now.getTime() - lastTime) / 86_400_000));
  return {
    show: daysSince >= thresholdDays,
    daysSince,
    neverBackedUp: false,
  };
}

const APPLICATION_STAGE_FLOW: Partial<Record<ApplicationStage, ApplicationStage>> = {
  triagem: 'preparacao',
  interesse: 'preparacao',
  preparacao: 'documentacao_pendente',
  documentacao_pendente: 'enviada',
  submetida: 'em_analise',
  enviada: 'em_analise',
  em_analise: 'entrevista',
  entrevista: 'aprovada',
};

/**
 * Return the natural next workflow stage for quick progression buttons, or null for terminal stages.
 */
export function getNextApplicationStage(stage: ApplicationStage): ApplicationStage | null {
  return APPLICATION_STAGE_FLOW[stage] ?? null;
}

/**
 * Default target stage when dragging an application card into a board column.
 */
export function getDefaultStageForBoardColumn(columnKey: BoardColumnKey): ApplicationStage {
  switch (columnKey) {
    case 'interesse':
      return 'interesse';
    case 'preparacao':
      return 'preparacao';
    case 'andamento':
      return 'enviada';
    case 'desfecho':
      return 'aprovada';
  }
}

/**
 * Return required eligibility criteria that are still pending ('desconhecido') or blocking ('incompativel').
 */
export function getPendingRequiredCriteria(criteria: EligibilityCriterion[]): EligibilityCriterion[] {
  return criteria.filter((c) => c.required && c.status !== 'confirmado');
}

/**
 * Build a clean plain-text summary of an opportunity and its official URL for clipboard sharing.
 */
export function formatOpportunitySummaryText(
  opp: Opportunity,
  profile: EligibilityProfile,
  todayIso: string = getTodayBrazilIso(),
): string {
  const elig = evaluateEligibility(opp.criteria);
  const priority = calculatePriority(opp, profile, todayIso);
  const lines = [
    opp.title,
    `Grupo: ${GROUP_LABELS[opp.group]}`,
    `Elegibilidade: ${ELIGIBILITY_LABELS[elig.status]} (${elig.confirmedRequiredCount}/${elig.totalRequiredCount} obrigatórios confirmados)`,
    `Prioridade: ${priority.blocked ? `Bloqueado (${priority.score}/100)` : `${priority.score}/100`}`,
    `Prazo: ${formatDateBr(opp.deadline)}`,
  ];
  if (opp.benefitDeadline) {
    lines.push(`Prazo do benefício: ${formatDateBr(opp.benefitDeadline)}`);
  }
  lines.push(`Remuneração: ${opp.remunerationText || 'Não informada'}`);
  lines.push(`Formato: ${opp.isRemote === true ? 'Remoto' : opp.isRemote === false ? 'Presencial/Híbrido' : 'Desconhecido'}`);
  if (opp.url) {
    lines.push(`Fonte oficial: ${opp.url}`);
  }
  return lines.join('\n');
}

export interface BackupDiffPreview {
  merged: PlanbookData;
  report: NonNullable<RestoreResult['report']>;
  addedOpportunityTitles: string[];
  addedApplicationTitles: string[];
  addedCompetencyNames: string[];
  skippedOpportunityUrls: string[];
  profileChanged: boolean;
  profileChanges: string[];
  totalAdded: number;
  totalSkipped: number;
}

export interface BackupDiffResult {
  ok: boolean;
  error?: string;
  preview?: BackupDiffPreview;
}

/**
 * Parse and validate a backup JSON string and compute a non-destructive preview of changes
 * before committing them to IndexedDB.
 */
export function buildBackupDiffPreview(
  jsonText: string,
  currentData: PlanbookData,
): BackupDiffResult {
  const res = validateAndMergeBackup(jsonText, currentData);
  if (!res.ok || !res.merged || !res.report) {
    return { ok: false, error: res.error || 'Backup inválido.' };
  }

  const existingOppCount = currentData.opportunities.length;
  const existingAppCount = currentData.applications.length;
  const existingCompCount = currentData.competencies.length;

  const addedOpportunityTitles = res.merged.opportunities
    .slice(existingOppCount)
    .map((o) => o.title);
  const addedApplicationTitles = res.merged.applications
    .slice(existingAppCount)
    .map((a) => a.title);
  const addedCompetencyNames = res.merged.competencies
    .slice(existingCompCount)
    .map((c) => c.name);

  // Identify normalized URLs from incoming payload that collided with existing items
  const skippedOpportunityUrls: string[] = [];
  try {
    const parsed = JSON.parse(jsonText) as Record<string, unknown>;
    const payloadData = (
      parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
        ? parsed.data
        : parsed
    ) as Record<string, unknown>;
    if (Array.isArray(payloadData.opportunities)) {
      const existingNorms = new Set(
        currentData.opportunities.map((o) => o.normalizedUrl || normalizeUrl(o.url)).filter(Boolean),
      );
      const seenIncoming = new Set<string>();
      for (const item of payloadData.opportunities) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const rec = item as Record<string, unknown>;
        const rawUrl = typeof rec.url === 'string' ? rec.url : '';
        const norm = normalizeUrl(rawUrl);
        if (!norm) continue;
        if (existingNorms.has(norm) || seenIncoming.has(norm)) {
          skippedOpportunityUrls.push(norm);
        } else {
          seenIncoming.add(norm);
        }
      }
    }
  } catch {
    // validateAndMergeBackup already succeeded, so ignore unexpected errors
  }

  const profileChanges: string[] = [];
  const cp = currentData.profile;
  const np = res.merged.profile;
  if (cp.requireRemote !== np.requireRemote) {
    profileChanges.push(`Exigir remoto: ${cp.requireRemote ? 'Sim' : 'Não'} → ${np.requireRemote ? 'Sim' : 'Não'}`);
  }
  if (cp.preferFree !== np.preferFree) {
    profileChanges.push(`Priorizar gratuitos: ${cp.preferFree ? 'Sim' : 'Não'} → ${np.preferFree ? 'Sim' : 'Não'}`);
  }
  if (cp.preferPaid !== np.preferPaid) {
    profileChanges.push(`Remuneração desejável: ${cp.preferPaid ? 'Sim' : 'Não'} → ${np.preferPaid ? 'Sim' : 'Não'}`);
  }
  if (cp.theme !== np.theme) {
    profileChanges.push(`Tema: ${cp.theme} → ${np.theme}`);
  }
  if (JSON.stringify(cp.weights) !== JSON.stringify(np.weights)) {
    profileChanges.push('Pesos de prioridade serão atualizados');
  }

  const r = res.report;
  return {
    ok: true,
    preview: {
      merged: res.merged,
      report: r,
      addedOpportunityTitles,
      addedApplicationTitles,
      addedCompetencyNames,
      skippedOpportunityUrls: skippedOpportunityUrls.slice(0, 10),
      profileChanged: profileChanges.length > 0,
      profileChanges,
      totalAdded: r.opportunitiesAdded + r.applicationsAdded + r.competenciesAdded,
      totalSkipped:
        r.opportunitiesSkippedDuplicates +
        r.applicationsSkippedDuplicates +
        r.competenciesSkippedDuplicates,
    },
  };
}

/**
 * Generate a structured pt-BR weekly digest in Markdown for clipboard export and personal review.
 */
export function buildWeeklySummaryMarkdown(
  data: PlanbookData,
  todayIso: string = getTodayBrazilIso(),
): string {
  const activeOpps = data.opportunities.filter((o) => !o.archived);
  const ranked = activeOpps
    .map((opp) => ({
      opp,
      eligibility: evaluateEligibility(opp.criteria),
      priority: calculatePriority(opp, data.profile, todayIso),
    }))
    .sort((a, b) => {
      if (a.priority.blocked !== b.priority.blocked) return a.priority.blocked ? 1 : -1;
      return b.priority.score - a.priority.score;
    });

  const upcoming7d = activeOpps.filter((o) => {
    const d = daysUntil(o.deadline, todayIso);
    const bd = o.benefitDeadline ? daysUntil(o.benefitDeadline, todayIso) : null;
    return (d !== null && d >= 0 && d <= 7) || (bd !== null && bd >= 0 && bd <= 7);
  }).length;

  const unknownElig = ranked.filter((r) => r.eligibility.status === 'desconhecido').length;
  const activeApps = data.applications.filter((a) => isApplicationInProgress(a.stage));
  const pendingTasksCount = activeApps.reduce(
    (sum, a) => sum + a.tasks.filter((t) => !t.done).length,
    0,
  );
  const evidencedComps = data.competencies.filter((c) => c.status === 'comprovada').length;
  const gapComps = data.competencies.filter((c) => c.status === 'lacuna');

  const lines: string[] = [
    '# Resumo semanal — Opportunity Planbook',
    '',
    `Data de referência: ${formatDateBr(todayIso)} (America/Sao_Paulo)`,
    '',
    '## Panorama',
    `- Oportunidades ativas: ${activeOpps.length}`,
    `- Prazos nos próximos 7 dias: ${upcoming7d}`,
    `- Elegibilidade pendente: ${unknownElig}`,
    `- Candidaturas em andamento: ${activeApps.length} (${pendingTasksCount} ${pendingTasksCount === 1 ? 'tarefa pendente' : 'tarefas pendentes'})`,
    `- Competências comprovadas: ${evidencedComps}/${data.competencies.length} (${gapComps.length} ${gapComps.length === 1 ? 'lacuna aberta' : 'lacunas abertas'})`,
    '',
    '## Prazos próximos (até 14 dias)',
  ];

  const allEvents = buildCalendarEvents(data.opportunities, data.applications, data.competencies);
  const soonEvents = allEvents.filter((ev) => {
    const d = daysUntil(ev.date, todayIso);
    return d !== null && d >= 0 && d <= 14;
  });
  if (soonEvents.length === 0) {
    lines.push('_Nenhum prazo registrado para os próximos 14 dias._');
  } else {
    for (const ev of soonEvents) {
      const days = daysUntil(ev.date, todayIso);
      const when = days === 0 ? 'hoje' : `em ${days} ${days === 1 ? 'dia' : 'dias'}`;
      lines.push(`- **${formatDateBr(ev.date)}** (${when}) — ${ev.title} _[${ev.statusLabel}]_`);
    }
  }

  lines.push('', '## Fila prioritária (Top 5)');
  if (ranked.length === 0) {
    lines.push('_Nenhuma oportunidade ativa cadastrada._');
  } else {
    for (const item of ranked.slice(0, 5)) {
      const { opp, eligibility, priority } = item;
      const scoreLabel = priority.blocked
        ? `Bloqueado · ${priority.score}/100`
        : `${priority.score}/100`;
      const parts = [
        `**${opp.title}**`,
        `Elegibilidade: ${ELIGIBILITY_LABELS[eligibility.status]}`,
        `Score: ${scoreLabel}`,
        `Prazo: ${formatDateBr(opp.deadline)}`,
      ];
      if (opp.remunerationText) {
        parts.push(`Remuneração: ${opp.remunerationText}`);
      }
      lines.push(`- ${parts.join(' | ')}`);
      if (opp.url) {
        lines.push(`  - Fonte: ${opp.url}`);
      }
    }
  }

  lines.push('', '## Candidaturas em andamento');
  if (activeApps.length === 0) {
    lines.push('_Nenhuma candidatura em andamento._');
  } else {
    for (const app of activeApps) {
      const pending = app.tasks.filter((t) => !t.done).length;
      const stageLabel = APPLICATION_STAGE_LABELS[app.stage] || app.stage;
      const deadlineNote = isValidIsoDate(app.deadline) ? ` | Prazo: ${formatDateBr(app.deadline)}` : '';
      lines.push(`- **${app.title}** — ${stageLabel}${deadlineNote} (${pending} pend.)`);
      if (app.nextStep) {
        lines.push(`  - Próximo passo: ${app.nextStep}`);
      }
    }
  }

  lines.push('', '## Lacunas de competências');
  if (gapComps.length === 0) {
    lines.push('_Nenhuma lacuna aberta._');
  } else {
    for (const comp of gapComps) {
      const prog = comp.planProgress ?? 0;
      const levelLabel = COMPETENCY_LEVEL_LABELS[comp.level || 'intermediario'];
      const metaParts = [`Nível: ${levelLabel}`, `Progresso: ${prog}%`];
      if (isValidIsoDate(comp.targetDate)) {
        metaParts.push(`Meta: ${formatDateBr(comp.targetDate)}`);
      }
      lines.push(`- **${comp.name}** (${metaParts.join(' · ')})${comp.goal ? ` — ${comp.goal}` : ''}`);
    }
  }

  return lines.join('\n');
}

export interface PriorityWeightPreset {
  id: string;
  label: string;
  description: string;
  weights: PriorityWeights;
}

export const PRIORITY_WEIGHT_PRESETS: PriorityWeightPreset[] = [
  {
    id: 'equilibrado',
    label: 'Equilibrado',
    description: 'Balanço padrão entre prazo, aderência, valor e segurança.',
    weights: { prazo: 30, compatibilidade: 25, valor: 20, esforco: 15, confianca: 10 },
  },
  {
    id: 'prazos',
    label: 'Foco em prazos',
    description: 'Prioriza inscrições com encerramento mais próximo.',
    weights: { prazo: 50, compatibilidade: 20, valor: 10, esforco: 10, confianca: 10 },
  },
  {
    id: 'remuneracao',
    label: 'Foco em remuneração',
    description: 'Destaca oportunidades com maior valor e retorno financeiro.',
    weights: { prazo: 15, compatibilidade: 20, valor: 45, esforco: 10, confianca: 10 },
  },
  {
    id: 'aderencia',
    label: 'Foco em aderência',
    description: 'Prioriza compatibilidade com seu perfil e menor esforço.',
    weights: { prazo: 15, compatibilidade: 45, valor: 15, esforco: 15, confianca: 10 },
  },
  {
    id: 'confianca',
    label: 'Segurança e evidência',
    description: 'Eleva o peso de requisitos já confirmados na fonte oficial.',
    weights: { prazo: 15, compatibilidade: 20, valor: 15, esforco: 15, confianca: 35 },
  },
];

export interface DuplicateOpportunityPair {
  key: string;
  first: Opportunity;
  second: Opportunity;
  reason: string;
  severity: 'alta' | 'media';
}

const DUPLICATE_STOP_WORDS = new Set([
  'exemplo',
  'programa',
  'beneficio',
  'edital',
  'bolsa',
  'inscricao',
  'curso',
  'taxa',
  'isencao',
  'para',
  'como',
  'sobre',
  'mais',
  'generico',
]);

/**
 * Scan opportunities and return unique potential duplicate pairs (same normalized URL,
 * identical title, high title token overlap, or same hostname with shared meaningful keyword).
 */
export function findDuplicateOpportunityPairs(
  opportunities: Opportunity[],
  options: { includeArchived?: boolean } = {},
): DuplicateOpportunityPair[] {
  const pool = options.includeArchived
    ? opportunities
    : opportunities.filter((o) => !o.archived);

  const meta = pool.map((opp) => {
    const cleanedTitle = opp.title.replace(/^\s*\[exemplo\]\s*/i, '');
    const titleKey = searchKey(cleanedTitle);
    const titleTokens = new Set(
      titleKey
        .split(' ')
        .filter((w) => w.length >= 4 && !DUPLICATE_STOP_WORDS.has(w)),
    );
    const normUrl = opp.normalizedUrl || normalizeUrl(opp.url) || '';
    let host = '';
    try {
      host = new URL(opp.url.trim()).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      host = '';
    }
    return { opp, titleKey, titleTokens, normUrl, host };
  });

  const pairs: DuplicateOpportunityPair[] = [];
  for (let i = 0; i < meta.length; i++) {
    const a = meta[i];
    for (let j = i + 1; j < meta.length; j++) {
      const b = meta[j];
      const sameUrl = Boolean(a.normUrl && b.normUrl && a.normUrl === b.normUrl);
      const sameTitle = a.titleKey.length >= 5 && a.titleKey === b.titleKey;

      let overlap = 0;
      if (a.titleTokens.size > 0 && b.titleTokens.size > 0) {
        for (const tok of a.titleTokens) {
          if (b.titleTokens.has(tok)) overlap++;
        }
      }
      const maxTokens = Math.max(a.titleTokens.size, b.titleTokens.size);
      const minTokens = Math.min(a.titleTokens.size, b.titleTokens.size);
      const highOverlap =
        minTokens >= 2 && overlap >= Math.min(3, minTokens) && maxTokens > 0 && overlap / maxTokens >= 0.6;
      const sameHostKeyword = Boolean(a.host && b.host && a.host === b.host && overlap >= 1);

      if (sameUrl) {
        pairs.push({
          key: `${a.opp.id}::${b.opp.id}`,
          first: a.opp,
          second: b.opp,
          reason: 'Mesma URL oficial normalizada',
          severity: 'alta',
        });
      } else if (sameTitle) {
        pairs.push({
          key: `${a.opp.id}::${b.opp.id}`,
          first: a.opp,
          second: b.opp,
          reason: 'Título idêntico',
          severity: 'alta',
        });
      } else if (highOverlap) {
        pairs.push({
          key: `${a.opp.id}::${b.opp.id}`,
          first: a.opp,
          second: b.opp,
          reason: 'Título muito semelhante',
          severity: 'media',
        });
      } else if (sameHostKeyword) {
        pairs.push({
          key: `${a.opp.id}::${b.opp.id}`,
          first: a.opp,
          second: b.opp,
          reason: `Mesmo domínio (${a.host})`,
          severity: 'media',
        });
      }
    }
  }

  return pairs.sort((p1, p2) => {
    if (p1.severity !== p2.severity) return p1.severity === 'alta' ? -1 : 1;
    return p1.first.title.localeCompare(p2.first.title, 'pt-BR');
  });
}

/**
 * Clean a user-typed tag for bulk or single assignment (strips leading #, collapses spaces, max 40 chars).
 */
export function normalizeTagInput(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

export type CompetencySortOption = 'nome' | 'meta' | 'progresso_desc' | 'progresso_asc';

export interface CompetencyFilterOptions {
  status: 'all' | Competency['status'];
  level: 'all' | CompetencyLevel;
  query: string;
  sort: CompetencySortOption;
}

/**
 * Filter competencies by status, level, and free-text query, then sort deterministically.
 */
export function filterAndSortCompetencies(
  competencies: Competency[],
  options: CompetencyFilterOptions,
): Competency[] {
  const q = searchKey(options.query.trim());

  const filtered = competencies.filter((c) => {
    if (options.status !== 'all' && c.status !== options.status) return false;
    const itemLevel: CompetencyLevel = c.level || 'intermediario';
    if (options.level !== 'all' && itemLevel !== options.level) return false;
    if (q) {
      const hay = searchKey(
        [c.name, c.evidence, c.certifications || '', c.goal || '', c.notes || ''].join(' '),
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const progOf = (c: Competency) => c.planProgress ?? (c.status === 'comprovada' ? 100 : 0);
  const dateKey = (c: Competency) =>
    c.targetDate && isValidIsoDate(c.targetDate) ? c.targetDate : '9999-99-99';

  return [...filtered].sort((a, b) => {
    if (options.sort === 'meta') {
      return dateKey(a).localeCompare(dateKey(b)) || a.name.localeCompare(b.name, 'pt-BR');
    }
    if (options.sort === 'progresso_desc') {
      return progOf(b) - progOf(a) || a.name.localeCompare(b.name, 'pt-BR');
    }
    if (options.sort === 'progresso_asc') {
      return progOf(a) - progOf(b) || a.name.localeCompare(b.name, 'pt-BR');
    }
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

export function replaceExistingApplication(data: PlanbookData, saved: ApplicationItem): PlanbookData {
  return {
    ...data,
    applications: data.applications.map((item) => (item.id === saved.id ? saved : item)),
  };
}
