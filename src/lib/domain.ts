import type {
  ApplicationItem,
  BackupPayload,
  CalendarEventItem,
  CriterionStatus,
  DeadlineFilter,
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

export const SORT_LABELS: Record<OpportunitySort, string> = {
  prioridade: 'Prioridade',
  prazo: 'Prazo mais próximo',
  titulo: 'Título (A–Z)',
  verificado: 'Verificação recente',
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
  let pathname = parsed.pathname.replace(/\/+$/, '');
  if (pathname === '') {
    pathname = '';
  }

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
    const path = parsed.pathname.replace(/\/+$/, '');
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
 * Filter opportunities by group, eligibility status, deadline window, search query, and toggles.
 */
export function filterOpportunities(
  opportunities: Opportunity[],
  filters: OpportunityFilters,
  todayIso: string = getTodayIso(),
): Opportunity[] {
  const query = searchKey(filters.query.trim());
  const deadlineFilter = filters.deadline || 'all';

  return opportunities.filter((opp) => {
    if (filters.group !== 'all' && opp.group !== filters.group) {
      return false;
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
        GROUP_LABELS[opp.group],
      ]
        .join(' '));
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

/**
 * Build combined calendar events separating benefit expirations and application deadlines.
 */
export function buildCalendarEvents(
  opportunities: Opportunity[],
  applications: ApplicationItem[],
): CalendarEventItem[] {
  const events: CalendarEventItem[] = [];
  const seenKeys = new Set<string>();

  for (const opp of opportunities) {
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
    if (!isValidIsoDate(app.deadline)) continue;
    const linked = opportunities.find((o) => o.id === app.opportunityId);
    if (linked && linked.deadline === app.deadline) continue;
    const key = `app:${app.id}:${app.deadline}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      events.push({
        id: key,
        opportunityId: app.opportunityId,
        title: `${app.title} (Etapa: ${app.stage})`,
        date: app.deadline,
        kind: 'candidatura',
        statusLabel: 'Prazo independente da candidatura',
        description: app.nextStep || `Fonte: ${app.sourceLabel}`,
        tone: 'neutral',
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
    const category = ev.kind === 'beneficio' ? 'BENEFICIO' : ev.kind === 'tarefa' ? 'TAREFA' : 'CANDIDATURA';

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
                : `crit-${Date.now()}-${i}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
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
            id: `crit-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
            label: 'Verificação inicial de elegibilidade',
            required: true,
            status: 'desconhecido',
            evidence: 'Aguardando conferência após restauração.',
          },
        ];

    const resolvedId =
      rawId && !usedOppIds.has(rawId)
        ? rawId
        : `opp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
    usedOppIds.add(resolvedId);
    if (rawId && rawId !== resolvedId) {
      oppIdRemap.set(rawId, resolvedId);
    }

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
          : `app-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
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

      nextApps.push({
        id: resolvedAppId,
        opportunityId: resolvedOppId,
        title,
        sourceLabel: cleanText(a.sourceLabel, 'Importado', 200) || 'Importado',
        deadline: isValidIsoDate(String(a.deadline || '')) ? String(a.deadline) : '',
        stage:
          a.stage === 'triagem' || a.stage === 'preparacao' || a.stage === 'submetida' || a.stage === 'resultado'
            ? a.stage
            : 'triagem',
        nextStep: cleanText(a.nextStep, '', 500),
        tasks,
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
          : `comp-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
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

      nextComps.push({
        id: resolvedCompId,
        name,
        status: c.status === 'comprovada' || c.status === 'lacuna' ? c.status : 'lacuna',
        evidence: cleanText(c.evidence, '', 1000),
        evidenceUrl: safeEvidenceUrl,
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
function searchKey(value: string): string {
  return value.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2010-\u2014\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}
