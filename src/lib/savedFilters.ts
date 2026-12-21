import type {
  ArchivedFilterMode,
  CriterionStatus,
  DeadlineFilter,
  DistributionStageKey,
  OpportunityFilters,
  OpportunityGroup,
  OpportunitySort,
} from '../types';

export interface SavedOpportunityFilter {
  id: string;
  name: string;
  filters: OpportunityFilters;
  sortBy: OpportunitySort;
  updatedAt: string;
}

export const SAVED_FILTERS_STORAGE_KEY = 'op_saved_filters_v1';
const MAX_FILTER_NAME_LENGTH = 60;
const MAX_SAVED_FILTERS = 40;

const VALID_GROUPS = new Set<string>(['all', 'academico', 'carreira', 'beneficios']);
const VALID_ELIGIBILITY = new Set<string>(['all', 'confirmado', 'desconhecido', 'incompativel']);
const VALID_DEADLINES = new Set<string>(['all', '7d', '14d', '30d', 'vencido', 'sem_prazo']);
const VALID_ARCHIVED = new Set<string>(['ativas', 'arquivadas', 'todas']);
const VALID_SORTS = new Set<string>(['prioridade', 'prazo', 'relevancia', 'titulo', 'verificado']);
const VALID_STAGE_BUCKETS = new Set<string>([
  'all',
  'sem_candidatura',
  'interesse',
  'preparacao',
  'documentacao_pendente',
  'enviada',
  'em_analise',
  'entrevista',
  'desfecho',
]);

export function sanitizeOpportunityFilters(raw: unknown): OpportunityFilters {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const group = typeof obj.group === 'string' && VALID_GROUPS.has(obj.group)
    ? (obj.group as 'all' | OpportunityGroup)
    : 'all';
  const eligibility = typeof obj.eligibility === 'string' && VALID_ELIGIBILITY.has(obj.eligibility)
    ? (obj.eligibility as 'all' | CriterionStatus)
    : 'all';
  const deadline = typeof obj.deadline === 'string' && VALID_DEADLINES.has(obj.deadline)
    ? (obj.deadline as DeadlineFilter)
    : 'all';
  const archivedMode = typeof obj.archivedMode === 'string' && VALID_ARCHIVED.has(obj.archivedMode)
    ? (obj.archivedMode as ArchivedFilterMode)
    : 'ativas';
  const stageBucket = typeof obj.stageBucket === 'string' && VALID_STAGE_BUCKETS.has(obj.stageBucket)
    ? (obj.stageBucket as 'all' | DistributionStageKey)
    : 'all';

  return {
    group,
    eligibility,
    stageBucket,
    deadline,
    query: typeof obj.query === 'string' ? obj.query.slice(0, 200) : '',
    onlyRemote: Boolean(obj.onlyRemote),
    onlyFree: Boolean(obj.onlyFree),
    onlyFavorites: Boolean(obj.onlyFavorites),
    archivedMode,
    tag: typeof obj.tag === 'string' ? obj.tag.slice(0, 60) : '',
  };
}

export function sanitizeSavedFilter(raw: unknown): SavedOpportunityFilter | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  if (typeof obj.name !== 'string' || !obj.name.trim()) return null;
  const sortBy = typeof obj.sortBy === 'string' && VALID_SORTS.has(obj.sortBy)
    ? (obj.sortBy as OpportunitySort)
    : 'prioridade';
  return {
    id: obj.id.trim(),
    name: obj.name.trim().slice(0, MAX_FILTER_NAME_LENGTH),
    filters: sanitizeOpportunityFilters(obj.filters),
    sortBy,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : new Date().toISOString(),
  };
}

export function validateSavedFilterName(
  rawName: string,
  existing: SavedOpportunityFilter[],
  excludeId?: string,
): { ok: true; name: string } | { ok: false; message: string } {
  const clean = rawName.trim().replace(/\s+/g, ' ');
  if (!clean) {
    return { ok: false, message: 'Informe um nome para o filtro salvo.' };
  }
  if (clean.length > MAX_FILTER_NAME_LENGTH) {
    return { ok: false, message: `Use no máximo ${MAX_FILTER_NAME_LENGTH} caracteres no nome.` };
  }
  const lower = clean.toLowerCase();
  if (existing.some((f) => f.id !== excludeId && f.name.trim().toLowerCase() === lower)) {
    return { ok: false, message: `Já existe um filtro salvo chamado "${clean}".` };
  }
  return { ok: true, name: clean };
}

export function loadSavedFiltersFromStorage(): { filters: SavedOpportunityFilter[]; error?: string } {
  if (typeof localStorage === 'undefined') {
    return { filters: [] };
  }
  try {
    const raw = localStorage.getItem(SAVED_FILTERS_STORAGE_KEY);
    if (!raw) return { filters: [] };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { filters: [], error: 'Os filtros salvos estavam inválidos e foram reiniciados em memória.' };
    }
    const clean = parsed
      .map(sanitizeSavedFilter)
      .filter((item): item is SavedOpportunityFilter => item !== null)
      .slice(0, MAX_SAVED_FILTERS);
    return { filters: clean };
  } catch {
    return { filters: [], error: 'Não foi possível ler os filtros salvos deste navegador.' };
  }
}

export function persistSavedFiltersToStorage(list: SavedOpportunityFilter[]): { ok: true } | { ok: false; message: string } {
  if (typeof localStorage === 'undefined') {
    return { ok: false, message: 'Armazenamento local indisponível neste navegador.' };
  }
  try {
    localStorage.setItem(SAVED_FILTERS_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED_FILTERS)));
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: 'Não foi possível salvar os filtros neste navegador (limite de espaço ou modo privado).',
    };
  }
}

export function createSavedFilterRecord(
  name: string,
  filters: OpportunityFilters,
  sortBy: OpportunitySort,
  existing: SavedOpportunityFilter[],
): { ok: true; item: SavedOpportunityFilter; next: SavedOpportunityFilter[] } | { ok: false; message: string } {
  if (existing.length >= MAX_SAVED_FILTERS) {
    return { ok: false, message: `Limite de ${MAX_SAVED_FILTERS} filtros salvos atingido. Remova um antigo para salvar outro.` };
  }
  const check = validateSavedFilterName(name, existing);
  if (!check.ok) return check;
  const item: SavedOpportunityFilter = {
    id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: check.name,
    filters: sanitizeOpportunityFilters(filters),
    sortBy,
    updatedAt: new Date().toISOString(),
  };
  return { ok: true, item, next: [...existing, item] };
}

export function updateSavedFilterRecord(
  id: string,
  name: string,
  filters: OpportunityFilters,
  sortBy: OpportunitySort,
  existing: SavedOpportunityFilter[],
): { ok: true; item: SavedOpportunityFilter; next: SavedOpportunityFilter[] } | { ok: false; message: string } {
  const check = validateSavedFilterName(name, existing, id);
  if (!check.ok) return check;
  const target = existing.find((f) => f.id === id);
  if (!target) {
    return { ok: false, message: 'Filtro salvo não encontrado.' };
  }
  const updated: SavedOpportunityFilter = {
    ...target,
    name: check.name,
    filters: sanitizeOpportunityFilters(filters),
    sortBy,
    updatedAt: new Date().toISOString(),
  };
  return {
    ok: true,
    item: updated,
    next: existing.map((f) => (f.id === id ? updated : f)),
  };
}

export function duplicateSavedFilterRecord(
  id: string,
  existing: SavedOpportunityFilter[],
): { ok: true; item: SavedOpportunityFilter; next: SavedOpportunityFilter[] } | { ok: false; message: string } {
  if (existing.length >= MAX_SAVED_FILTERS) {
    return { ok: false, message: `Limite de ${MAX_SAVED_FILTERS} filtros salvos atingido.` };
  }
  const target = existing.find((f) => f.id === id);
  if (!target) {
    return { ok: false, message: 'Filtro salvo não encontrado.' };
  }
  let candidate = `${target.name} (cópia)`.slice(0, MAX_FILTER_NAME_LENGTH);
  let counter = 2;
  while (existing.some((f) => f.name.trim().toLowerCase() === candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${target.name.slice(0, MAX_FILTER_NAME_LENGTH - suffix.length)}${suffix}`;
    counter++;
  }
  const copy: SavedOpportunityFilter = {
    ...target,
    id: `flt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: candidate,
    filters: sanitizeOpportunityFilters(target.filters),
    updatedAt: new Date().toISOString(),
  };
  return { ok: true, item: copy, next: [...existing, copy] };
}

export function filtersMatchSaved(
  filters: OpportunityFilters,
  sortBy: OpportunitySort,
  saved: SavedOpportunityFilter,
): boolean {
  const a = sanitizeOpportunityFilters(filters);
  const b = sanitizeOpportunityFilters(saved.filters);
  return (
    sortBy === saved.sortBy &&
    a.group === b.group &&
    a.eligibility === b.eligibility &&
    a.stageBucket === b.stageBucket &&
    a.deadline === b.deadline &&
    a.query === b.query &&
    a.onlyRemote === b.onlyRemote &&
    a.onlyFree === b.onlyFree &&
    a.onlyFavorites === b.onlyFavorites &&
    a.archivedMode === b.archivedMode &&
    a.tag === b.tag
  );
}
