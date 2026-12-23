import test from 'node:test';
import { randomSuffix } from '../src/lib/randomSuffix';
import assert from 'node:assert/strict';
import {
  addDaysIso,
  appendApplicationHistory,
  replaceExistingApplication,
  appendChangeHistory,
  APPLICATION_STAGE_LABELS,
  APPLICATION_STAGE_OPTIONS,
  BACKUP_SCHEMA,
  BACKUP_SCHEMA_VERSION,
  BOARD_COLUMNS,
  buildBackupDiffPreview,
  buildBackupPayload,
  buildCalendarEvents,
  buildMonthlyCalendarGrid,
  buildOpportunityDistributionByStage,
  buildWeeklyCalendarDays,
  buildWeeklySummaryMarkdown,
  calculatePriority,
  COMPETENCY_LEVEL_LABELS,
  daysUntil,
  escapeIcsText,
  evaluateBackupReminder,
  evaluateEligibility,
  filterAndSortCompetencies,
  filterOpportunities,
  findDuplicateOpportunityPairs,
  findSimilarOpportunities,
  formatDateBr,
  formatOpportunitySummaryText,
  generateIcsContent,
  getDeadlineStatus,
  getDefaultStageForBoardColumn,
  getNextApplicationStage,
  getPendingRequiredCriteria,
  getTodayBrazilIso,
  groupCalendarEventsByProximity,
  isApplicationInProgress,
  isDuplicateUrl,
  isStaleVerification,
  isValidHttpUrl,
  isValidIsoDate,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_ITEMS,
  normalizeTagInput,
  normalizeUrl,
  extractDomainLabel,
  PRIORITY_WEIGHT_PRESETS,
  resolveEffectiveTheme,
  resolveThemeColor,
  searchKey,
  sortOpportunities,
  STALE_VERIFICATION_DAYS,
  validateAndMergeBackup,
  validateUrlInput,
  validateWeightsSum,
} from '../src/lib/domain';
import { hasVersionConflict, mergeConcurrentLocalState } from '../src/lib/sync';
import {
  createSavedFilterRecord,
  duplicateSavedFilterRecord,
  filtersMatchSaved,
  sanitizeSavedFilter,
  updateSavedFilterRecord,
  validateSavedFilterName,
} from '../src/lib/savedFilters';
import { generateOpportunitiesMarkdown } from '../src/lib/exports';
import {
  buildApplicationConversionFunnel,
  buildCriteriaFromTemplate,
  buildTasksFromDocuments,
  buildWeeklyReviewSummary,
  cloneCriteriaForDuplicate,
  CRITERIA_TEMPLATE_PRESETS,
  mergeDocumentsIntoText,
  searchGlobalPlanbook,
  STANDARD_DOCUMENT_PRESETS,
} from '../src/lib/workflows';
import {
  BENEFIT_TEMPLATE_PRESETS,
  escapeCsvCell,
  generateApplicationsCsv,
  generateOpportunitiesCsv,
} from '../src/lib/exports';
import { createSeedData, DEFAULT_PROFILE } from '../src/lib/seedData';
import { loadPlanbookData, saveAllPlanbookData, upsertOpportunity } from '../src/lib/db';
import { getFocusableElements } from '../src/lib/useFocusTrap';
import type { Opportunity, PlanbookData } from '../src/types';

// 1. Dates
test('Generated local identifiers have a fixed-width random suffix', () => {
  const first = randomSuffix();
  assert.match(first, /^[a-f0-9]{24}$/);
  assert.notEqual(first, randomSuffix());
});

test('Dates: validates real calendar dates and rejects invalid ones', () => {
  assert.equal(isValidIsoDate('2026-12-25'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true); // leap year
  assert.equal(isValidIsoDate('2026-02-29'), false); // non-leap year
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-04-31'), false);
  assert.equal(isValidIsoDate('25/12/2026'), false);
  assert.equal(isValidIsoDate(''), false);
});

test('Dates: formats pt-BR and computes timezone-safe day differences', () => {
  assert.equal(formatDateBr('2026-12-28'), '28/12/2026');
  assert.equal(formatDateBr(''), 'Data não definida');
  assert.equal(daysUntil('2026-12-25', '2026-12-20'), 5);
  assert.equal(daysUntil('2026-12-19', '2026-12-20'), -1);
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2024-02-28', 1), '2024-02-29');
});

// 2. URL Normalization & Deduplication
test('URLs: normalizes scheme, host, www, trailing slash, hash, and tracking params', () => {
  assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
  assert.equal(isValidHttpUrl('http://localhost'), false);
  assert.equal(isValidHttpUrl('https://exemplo.org/edital'), true);

  const a = normalizeUrl('HTTPS://WWW.Exemplo.org:443/Edital/?utm_source=x&b=2&a=1#topo');
  const b = normalizeUrl('https://exemplo.org/Edital?a=1&b=2&fbclid=abc');
  assert.equal(a, 'https://exemplo.org/Edital?a=1&b=2');
  assert.equal(a, b);

  const existing = [{ id: '1', url: 'https://exemplo.org/edital/' }];
  assert.equal(isDuplicateUrl('https://www.exemplo.org/edital?utm_campaign=test', existing).duplicate, true);
  assert.equal(isDuplicateUrl('https://exemplo.org/edital', existing, '1').duplicate, false);
  assert.equal(isDuplicateUrl('https://outro.org/edital', existing).duplicate, false);
});

test('URLs: validateUrlInput returns pt-BR errors for empty, bad protocol, missing domain, and accepts valid URLs', () => {
  const empty = validateUrlInput('   ');
  assert.equal(empty.valid, false);
  assert.match(empty.error || '', /Informe uma URL/i);

  const missingProto = validateUrlInput('exemplo.org/edital');
  assert.equal(missingProto.valid, false);
  assert.match(missingProto.error || '', /http:\/\/ ou https:\/\//i);

  const badProto = validateUrlInput('ftp://exemplo.org/edital');
  assert.equal(badProto.valid, false);
  assert.match(badProto.error || '', /Protocolo não permitido/i);

  const jsProto = validateUrlInput('javascript:alert(1)');
  assert.equal(jsProto.valid, false);
  assert.match(jsProto.error || '', /Protocolo não permitido/i);

  const noDomain = validateUrlInput('https://localhost/edital');
  assert.equal(noDomain.valid, false);
  assert.match(noDomain.error || '', /domínio válido/i);

  const withSpace = validateUrlInput('https://exemplo.org/meu edital');
  assert.equal(withSpace.valid, false);
  assert.match(withSpace.error || '', /domínio válido|URL inválida/i);

  const malformed = validateUrlInput('https://');
  assert.equal(malformed.valid, false);

  const ok = validateUrlInput('HTTPS://WWW.Exemplo.org/edital/?utm_source=teste#sec');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'https://exemplo.org/edital');
});

// 3. Eligibility Gate & Explainable Priority
test('Eligibility: essential unknown blocks confirmado and lowers confidence', () => {
  const unknownRes = evaluateEligibility([
    { id: '1', label: 'Remoto', required: true, status: 'confirmado', evidence: 'ok' },
    { id: '2', label: 'Matrícula', required: true, status: 'desconhecido', evidence: '' },
  ]);
  assert.equal(unknownRes.status, 'desconhecido');
  assert.equal(unknownRes.confidence, 'baixa');

  const incompatRes = evaluateEligibility([
    { id: '1', label: 'Remoto', required: true, status: 'incompativel', evidence: 'presencial' },
    { id: '2', label: 'Matrícula', required: true, status: 'desconhecido', evidence: '' },
  ]);
  assert.equal(incompatRes.status, 'incompativel');

  const confirmedRes = evaluateEligibility([
    { id: '1', label: 'Remoto', required: true, status: 'confirmado', evidence: 'ok' },
    { id: '2', label: 'Idioma', required: false, status: 'desconhecido', evidence: '' },
  ]);
  assert.equal(confirmedRes.status, 'confirmado');
  assert.equal(confirmedRes.confidence, 'media');

  assert.equal(evaluateEligibility([]).status, 'desconhecido');
});

test('Priority: respects weight sum and caps blocked items', () => {
  assert.equal(validateWeightsSum(DEFAULT_PROFILE.weights).valid, true);
  assert.equal(validateWeightsSum({ ...DEFAULT_PROFILE.weights, prazo: 99 }).valid, false);

  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const ifes = seed.opportunities.find((o) => o.id === 'opp-ifes-pos')!;
  const lfxA = seed.opportunities.find((o) => o.id === 'opp-lfx-a')!;
  const pIfes = calculatePriority(ifes, seed.profile, '2026-12-20');
  const pLfxA = calculatePriority(lfxA, seed.profile, '2026-12-20');

  assert.equal(pIfes.blocked, false);
  assert.equal(pLfxA.blocked, true);
  assert.ok(pIfes.score > pLfxA.score);
  assert.ok(pLfxA.score <= 64);
});

// 4. Filters & Sorting
test('Filters: filters by group, eligibility, and search query', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  assert.equal(filterOpportunities(seed.opportunities, { group: 'carreira', eligibility: 'all', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'confirmado', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'desconhecido', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'all', query: 'isenção' }).length, 1);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'all', query: 'inexistente-xyz' }).length, 0);
});

test('Filters: filters by deadline windows (7d, 14d, 30d, vencido, sem_prazo) including benefit deadlines', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const base = seed.opportunities[0];
  const sample = [
    { ...base, id: 'd-3', deadline: '2026-12-23', benefitDeadline: undefined },
    { ...base, id: 'd-12', deadline: '2027-01-01', benefitDeadline: undefined },
    { ...base, id: 'd-25', deadline: '2027-01-14', benefitDeadline: undefined },
    { ...base, id: 'd-past', deadline: '2026-12-15', benefitDeadline: undefined },
    { ...base, id: 'd-none', deadline: '', benefitDeadline: undefined },
    { ...base, id: 'd-ben', deadline: '2027-02-01', benefitDeadline: '2026-12-24' },
  ];

  assert.deepEqual(
    filterOpportunities(sample, { group: 'all', eligibility: 'all', deadline: '7d', query: '' }, '2026-12-20').map((o) => o.id),
    ['d-3', 'd-ben'],
  );
  assert.deepEqual(
    filterOpportunities(sample, { group: 'all', eligibility: 'all', deadline: '14d', query: '' }, '2026-12-20').map((o) => o.id),
    ['d-3', 'd-12', 'd-ben'],
  );
  assert.deepEqual(
    filterOpportunities(sample, { group: 'all', eligibility: 'all', deadline: '30d', query: '' }, '2026-12-20').map((o) => o.id),
    ['d-3', 'd-12', 'd-25', 'd-ben'],
  );
  assert.deepEqual(
    filterOpportunities(sample, { group: 'all', eligibility: 'all', deadline: 'vencido', query: '' }, '2026-12-20').map((o) => o.id),
    ['d-past'],
  );
  assert.deepEqual(
    filterOpportunities(sample, { group: 'all', eligibility: 'all', deadline: 'sem_prazo', query: '' }, '2026-12-20').map((o) => o.id),
    ['d-none'],
  );
});

test('Sort: sortOpportunities sorts deterministically without mutating source array', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const beforeIds = seed.opportunities.map((o) => o.id);

  const byTitle = sortOpportunities(seed.opportunities, 'titulo', seed.profile, '2026-12-20');
  assert.deepEqual(seed.opportunities.map((o) => o.id), beforeIds);
  assert.ok(byTitle[0].title.localeCompare(byTitle[1].title, 'pt-BR') <= 0);

  const byDeadline = sortOpportunities(seed.opportunities, 'prazo', seed.profile, '2026-12-20');
  assert.ok(byDeadline[0].deadline <= byDeadline[1].deadline);

  const byPriority = sortOpportunities(seed.opportunities, 'prioridade', seed.profile, '2026-12-20');
  const firstElig = evaluateEligibility(byPriority[0].criteria);
  assert.notEqual(firstElig.status, 'desconhecido');

  const byVerified = sortOpportunities(seed.opportunities, 'verificado', seed.profile, '2026-12-20');
  assert.ok(byVerified[0].verifiedAt >= byVerified[byVerified.length - 1].verifiedAt);
});

// 5. ICS Export (RFC 5545) & Calendar Grouping
test('ICS: generates RFC 5545 VCALENDAR with CRLF, escaping, and exclusive DTEND', () => {
  assert.equal(escapeIcsText('Bolsa; A, B\\C\nD'), 'Bolsa\\; A\\, B\\\\C\\nD');
  const ics = generateIcsContent(
    [
      {
        id: 'ev/1',
        title: '[Exemplo] Bolsa; Teste, 2026',
        date: '2026-12-31',
        kind: 'beneficio',
        statusLabel: 'Expiração de benefício',
        description: 'Linha 1\nLinha 2',
        tone: 'warning',
      },
      {
        id: 'ev-invalid',
        title: 'Data ruim',
        date: '2026-02-30',
        kind: 'candidatura',
        statusLabel: 'Inválida',
        description: '',
        tone: 'neutral',
      },
    ],
    new Date('2026-12-20T10:00:00Z'),
  );

  assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261231\r\n'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270101\r\n'));
  assert.ok(ics.includes('SUMMARY:[Exemplo] Bolsa\\; Teste\\, 2026\r\n'));
  assert.ok(ics.includes('CATEGORIES:BENEFICIO\r\n'));
  assert.ok(!ics.includes('Data ruim'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));

  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const events = buildCalendarEvents(seed.opportunities, seed.applications);
  assert.equal(events.length, 4);
});

test('Calendar: groupCalendarEventsByProximity separates critical, soon, upcoming, and overdue', () => {
  const groups = groupCalendarEventsByProximity(
    [
      { id: '1', title: 'Hoje', date: '2026-12-20', kind: 'beneficio', statusLabel: 'Expira', description: '', tone: 'warning' },
      { id: '2', title: 'Em 8 dias', date: '2026-12-28', kind: 'candidatura', statusLabel: 'Ok', description: '', tone: 'success' },
      { id: '3', title: 'Em 20 dias', date: '2027-01-09', kind: 'candidatura', statusLabel: 'Ok', description: '', tone: 'neutral' },
      { id: '4', title: 'Ontem', date: '2026-12-19', kind: 'candidatura', statusLabel: 'Vencido', description: '', tone: 'neutral' },
    ],
    '2026-12-20',
  );
  assert.deepEqual(groups.map((g) => g.key), ['critical', 'soon', 'upcoming', 'overdue']);
  assert.equal(groups[0].items[0].id, '1');
  assert.equal(groups[3].items[0].id, '4');

  const onlyUpcoming = groupCalendarEventsByProximity(
    [{ id: '3', title: 'Futuro', date: '2027-01-15', kind: 'candidatura', statusLabel: 'Ok', description: '', tone: 'neutral' }],
    '2026-12-20',
  );
  assert.deepEqual(onlyUpcoming.map((g) => g.key), ['upcoming']);
});

test('Calendar & Applications: includes independent application deadlines without duplicating same opportunity date', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const targetApp = { ...seed.applications[0], id: 'app-custom-deadline', deadline: '2027-01-25' };
  const eventsCustom = buildCalendarEvents(seed.opportunities, [targetApp]);
  assert.ok(eventsCustom.some((e) => e.id === 'app:app-custom-deadline:2027-01-25' && e.date === '2027-01-25'));

  const linkedOpp = seed.opportunities.find((o) => o.id === targetApp.opportunityId)!;
  const sameDateApp = { ...targetApp, id: 'app-same-date', deadline: linkedOpp.deadline };
  const eventsSame = buildCalendarEvents(seed.opportunities, [sameDateApp]);
  assert.ok(!eventsSame.some((e) => e.id.startsWith('app:app-same-date:')));
});

// 6. Versioned JSON Backup & Deduplicated Restore
test('Backup: validates schema, rejects malformed JSON, and deduplicates URLs', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const badSyntax = validateAndMergeBackup('{invalid', seed);
  assert.equal(badSyntax.ok, false);

  const wrongSchema = validateAndMergeBackup(JSON.stringify({ schema: 'outro', data: { opportunities: [] } }), seed);
  assert.equal(wrongSchema.ok, false);

  const payload = buildBackupPayload({
    ...seed,
    opportunities: [
      // Duplicate with different casing/tracking params
      {
        ...seed.opportunities[0],
        id: 'dup-id',
        url: 'HTTPS://WWW.IFES.EXEMPLO.EDU.BR/edital/?utm_source=email',
      },
      // New valid item
      {
        ...seed.opportunities[0],
        id: 'new-opp',
        title: '[Exemplo] Nova bolsa aberta',
        url: 'https://nova.exemplo.org/bolsa',
        normalizedUrl: 'https://nova.exemplo.org/bolsa',
      },
      // Invalid URL item
      {
        ...seed.opportunities[0],
        id: 'bad-opp',
        title: 'Inválida',
        url: 'ftp://invalido.org',
      },
    ],
  });

  const mergedRes = validateAndMergeBackup(JSON.stringify(payload), seed);
  assert.equal(mergedRes.ok, true);
  assert.equal(mergedRes.report?.opportunitiesAdded, 1);
  assert.equal(mergedRes.report?.opportunitiesSkippedDuplicates, 1);
  assert.equal(mergedRes.report?.opportunitiesInvalid, 1);
  assert.equal(mergedRes.merged?.opportunities.length, seed.opportunities.length + 1);
});

// 7. Theme resolution & critical deadline statuses
test('Theme: resolveEffectiveTheme handles light, dark, system, and fallback', () => {
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme(undefined, true), 'dark');
  assert.equal(resolveEffectiveTheme(null, false), 'light');
});

test('Deadlines: getDeadlineStatus classifies none, overdue, today, critical, soon, and normal', () => {
  assert.equal(getDeadlineStatus('', '2026-12-20').severity, 'none');
  assert.equal(getDeadlineStatus('data-invalida', '2026-12-20').severity, 'none');

  const overdue = getDeadlineStatus('2026-12-18', '2026-12-20');
  assert.equal(overdue.severity, 'overdue');
  assert.match(overdue.label, /Encerrado há 2 dias/i);

  const today = getDeadlineStatus('2026-12-20', '2026-12-20');
  assert.equal(today.severity, 'critical');
  assert.equal(today.label, 'Vence hoje');

  const critical = getDeadlineStatus('2026-12-23', '2026-12-20');
  assert.equal(critical.severity, 'critical');
  assert.match(critical.label, /Crítico · 3 dias/i);

  const soon = getDeadlineStatus('2026-12-28', '2026-12-20');
  assert.equal(soon.severity, 'soon');
  assert.match(soon.label, /Próximo · 8 dias/i);

  const normal = getDeadlineStatus('2027-01-10', '2026-12-20');
  assert.equal(normal.severity, 'normal');
  assert.match(normal.label, /Em 21 dias/i);
});

test('Backup: preserves theme preference "system" across export/restore', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const withSystem = { ...seed, profile: { ...seed.profile, theme: 'system' as const } };
  const payload = buildBackupPayload(withSystem);
  const target = { ...seed, profile: { ...seed.profile, theme: 'light' as const } };
  const res = validateAndMergeBackup(JSON.stringify(payload), target);
  assert.equal(res.ok, true);
  assert.equal(res.merged?.profile.theme, 'system');
});

// 8. Final Reliability Round: Isolated Fixtures & Edge Cases
test('Backup round-trip: preserves full fixture fidelity without mutating existing target data', () => {
  const source: PlanbookData = {
    opportunities: [
      {
        id: 'fx-opp-1',
        title: '[Exemplo] Bolsa Integral Teste',
        group: 'beneficios',
        url: 'https://bolsa.exemplo.org/edital-2026',
        normalizedUrl: 'https://bolsa.exemplo.org/edital-2026',
        sourceLabel: 'bolsa.exemplo.org',
        verifiedAt: '2026-12-20',
        deadline: '2027-01-20',
        benefitDeadline: '2027-01-10',
        benefitLabel: 'Taxa zero',
        isRemote: true,
        isFree: true,
        remunerationText: 'Isenção 100%',
        remunerationStatus: 'confirmada',
        effort: 'baixo',
        valueLevel: 5,
        compatibilityLevel: 4,
        notes: 'Fixture isolada.',
        isExample: true,
        criteria: [
          {
            id: 'fx-c1',
            label: 'Documentação enviada',
            required: true,
            status: 'confirmado',
            evidence: 'Comprovante local',
            verifiedAt: '2026-12-20',
          },
        ],
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    applications: [
      {
        id: 'fx-app-1',
        opportunityId: 'fx-opp-1',
        title: '[Exemplo] Candidatura Teste',
        sourceLabel: 'bolsa.exemplo.org',
        deadline: '2027-01-20',
        stage: 'preparacao',
        nextStep: 'Revisar PDF final.',
        tasks: [
          { id: 'fx-t1', label: 'Anexar histórico', done: true, dueDate: '2027-01-05', category: 'Docs' },
        ],
        notes: 'Sem pendências.',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    competencies: [
      {
        id: 'fx-comp-1',
        name: 'Escrita técnica',
        status: 'comprovada',
        evidence: 'Relatório publicado',
        evidenceUrl: 'https://docs.exemplo.org/relatorio',
        verifiedAt: '2026-12-20',
        linkedOpportunityIds: ['fx-opp-1'],
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
    ],
    profile: {
      requireRemote: true,
      preferFree: true,
      preferPaid: false,
      weights: { prazo: 25, compatibilidade: 25, valor: 20, esforco: 15, confianca: 15 },
      theme: 'dark',
    },
  };

  const json = JSON.stringify(buildBackupPayload(source, new Date('2026-12-20T12:00:00Z')));
  const emptyTarget: PlanbookData = {
    opportunities: [],
    applications: [],
    competencies: [],
    profile: { ...DEFAULT_PROFILE, theme: 'light' },
  };
  const emptyTargetBefore = JSON.stringify(emptyTarget);

  const restored = validateAndMergeBackup(json, emptyTarget);
  assert.equal(restored.ok, true);
  assert.equal(JSON.stringify(emptyTarget), emptyTargetBefore); // non-destructive
  assert.equal(restored.merged?.opportunities[0].benefitDeadline, '2027-01-10');
  assert.equal(restored.merged?.opportunities[0].benefitLabel, 'Taxa zero');
  assert.equal(restored.merged?.applications[0].opportunityId, 'fx-opp-1');
  assert.equal(restored.merged?.applications[0].tasks[0].dueDate, '2027-01-05');
  assert.equal(restored.merged?.competencies[0].evidenceUrl, 'https://docs.exemplo.org/relatorio');
  assert.deepEqual(restored.merged?.profile.weights, source.profile.weights);
  assert.equal(restored.merged?.profile.theme, 'dark');

  // Non-destructive merge onto existing distinct data preserves pre-existing entries
  const existingTarget: PlanbookData = {
    ...emptyTarget,
    opportunities: [
      {
        ...source.opportunities[0],
        id: 'existing-opp',
        title: '[Exemplo] Registro pré-existente',
        url: 'https://existente.exemplo.org/edital',
        normalizedUrl: 'https://existente.exemplo.org/edital',
      },
    ],
  };
  const mergedNonDestructive = validateAndMergeBackup(json, existingTarget);
  assert.equal(mergedNonDestructive.ok, true);
  assert.equal(mergedNonDestructive.merged?.opportunities.length, 2);
  assert.ok(mergedNonDestructive.merged?.opportunities.some((o) => o.id === 'existing-opp'));
  assert.ok(mergedNonDestructive.merged?.opportunities.some((o) => o.id === 'fx-opp-1'));
});

test('Backup validation: rejects empty, oversized, array root, unknown version, bad data shape, and item limit', () => {
  const target: PlanbookData = {
    opportunities: [],
    applications: [],
    competencies: [],
    profile: { ...DEFAULT_PROFILE },
  };

  assert.equal(validateAndMergeBackup('   ', target).ok, false);
  assert.equal(validateAndMergeBackup('[]', target).ok, false);

  const oversized = 'a'.repeat(MAX_BACKUP_BYTES + 16);
  const resSize = validateAndMergeBackup(oversized, target);
  assert.equal(resSize.ok, false);
  assert.match(resSize.error || '', /limite/i);

  const wrongVersion = validateAndMergeBackup(
    JSON.stringify({
      schema: BACKUP_SCHEMA,
      schemaVersion: BACKUP_SCHEMA_VERSION + 1,
      data: { opportunities: [] },
    }),
    target,
  );
  assert.equal(wrongVersion.ok, false);
  assert.match(wrongVersion.error || '', /Versão de backup incompatível/i);

  const arrayData = validateAndMergeBackup(
    JSON.stringify({
      schema: BACKUP_SCHEMA,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      data: [],
    }),
    target,
  );
  assert.equal(arrayData.ok, false);
  assert.match(arrayData.error || '', /"data" deve ser um objeto/i);

  const tooManyItems = Array.from({ length: MAX_BACKUP_ITEMS + 1 }, () => ({}));
  const resItems = validateAndMergeBackup(
    JSON.stringify({
      schema: BACKUP_SCHEMA,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      data: { opportunities: tooManyItems },
    }),
    target,
  );
  assert.equal(resItems.ok, false);
  assert.match(resItems.error || '', /máximo permitido/i);
});

test('Security & untrusted input: rejects partial weights without NaN, strips javascript: evidenceUrl, and cleans control chars', () => {
  // Partial weights must fail explicit 5-key validation and never produce NaN priority
  const partialWeights = { prazo: 100 } as unknown as PlanbookData['profile']['weights'];
  assert.equal(validateWeightsSum(partialWeights).valid, false);

  const target: PlanbookData = {
    opportunities: [],
    applications: [],
    competencies: [],
    profile: { ...DEFAULT_PROFILE },
  };

  const untrustedPayload = {
    schema: BACKUP_SCHEMA,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    data: {
      opportunities: [
        {
          id: 'safe-1',
          title: 'Bolsa\u0000 Teste\u0007',
          url: 'https://segura.exemplo.org/edital',
          criteria: [{ id: 'c1', label: 'Req', required: true, status: 'confirmado', evidence: 'ok\u0001' }],
        },
        {
          id: 'xss-url',
          title: 'Link malicioso',
          url: 'javascript:alert(1)',
        },
      ],
      competencies: [
        {
          id: 'comp-xss',
          name: 'Portfólio',
          status: 'comprovada',
          evidence: 'Repositório',
          evidenceUrl: 'javascript:alert(document.cookie)',
          linkedOpportunityIds: ['safe-1'],
        },
        {
          id: 'comp-ok',
          name: 'Git',
          status: 'comprovada',
          evidence: 'Commits',
          evidenceUrl: 'https://git.exemplo.org/user',
          linkedOpportunityIds: ['safe-1'],
        },
      ],
      profile: {
        weights: partialWeights,
      },
    },
  };

  const res = validateAndMergeBackup(JSON.stringify(untrustedPayload), target);
  assert.equal(res.ok, true);
  assert.equal(res.report?.opportunitiesAdded, 1);
  assert.equal(res.report?.opportunitiesInvalid, 1);
  assert.equal(res.merged?.opportunities[0].title, 'Bolsa Teste');
  assert.equal(res.merged?.competencies[0].evidenceUrl, undefined);
  assert.equal(res.merged?.competencies[1].evidenceUrl, 'https://git.exemplo.org/user');
  assert.deepEqual(res.merged?.profile.weights, DEFAULT_PROFILE.weights);

  const scoreCheck = calculatePriority(
    res.merged!.opportunities[0],
    { ...DEFAULT_PROFILE, weights: partialWeights },
    '2026-12-20',
  );
  assert.equal(Number.isFinite(scoreCheck.score), true);
});

test('Backup integrity: resolves colliding IDs safely and cleans/remaps orphan references', () => {
  const existingOppId = 'shared-id';
  const target: PlanbookData = {
    opportunities: [
      {
        id: existingOppId,
        title: '[Exemplo] Oportunidade Existente',
        group: 'academico',
        url: 'https://existente.exemplo.org/a',
        normalizedUrl: 'https://existente.exemplo.org/a',
        sourceLabel: 'existente.exemplo.org',
        verifiedAt: '2026-12-20',
        deadline: '2027-01-10',
        isRemote: true,
        isFree: true,
        remunerationText: 'Não informada',
        remunerationStatus: 'desconhecida',
        effort: 'baixo',
        valueLevel: 3,
        compatibilityLevel: 3,
        notes: '',
        isExample: true,
        criteria: [{ id: 'c-orig', label: 'Crit', required: true, status: 'confirmado', evidence: 'ok' }],
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    applications: [
      {
        id: 'app-existing',
        opportunityId: existingOppId,
        title: 'Candidatura Já Local',
        sourceLabel: 'existente.exemplo.org',
        deadline: '2027-01-10',
        stage: 'triagem',
        nextStep: '',
        tasks: [],
        notes: '',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    competencies: [
      {
        id: 'comp-existing',
        name: 'Competência Prévia',
        status: 'comprovada',
        evidence: 'ok',
        linkedOpportunityIds: [existingOppId],
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    profile: { ...DEFAULT_PROFILE },
  };

  const incoming = {
    schema: BACKUP_SCHEMA,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    data: {
      opportunities: [
        // Collides on ID with existingOppId, but has distinct URL -> must get a fresh ID without overwriting
        {
          id: existingOppId,
          title: '[Exemplo] Nova Oportunidade com ID Colidente',
          group: 'carreira',
          url: 'https://nova.exemplo.org/b',
          criteria: [
            { id: 'dup-crit', label: 'C1', required: true, status: 'confirmado', evidence: 'a' },
            { id: 'dup-crit', label: 'C2', required: false, status: 'desconhecido', evidence: 'b' },
          ],
        },
        // Duplicate URL of existing opportunity under an alias ID -> must remap references to existingOppId
        {
          id: 'alias-dup-url',
          title: 'Duplicada por URL',
          url: 'https://www.existente.exemplo.org/a/?utm_source=x',
        },
      ],
      applications: [
        // Colliding app ID + points to remapped colliding opp ID
        {
          id: 'app-existing',
          opportunityId: existingOppId,
          title: 'Candidatura Nova com ID Colidente',
          tasks: [
            { id: 'dup-t', label: 'T1', done: false },
            { id: 'dup-t', label: 'T2', done: true },
          ],
        },
        // Orphan opportunityId -> must clean to '' and count in orphanRefsCleaned
        {
          id: 'app-orphan',
          opportunityId: 'nao-existe-opp',
          title: 'Candidatura Órfã',
          tasks: [],
        },
      ],
      competencies: [
        // Colliding comp ID + includes both remapped alias URL ID and an orphan opp ID
        {
          id: 'comp-existing',
          name: 'Nova Competência com ID Colidente',
          status: 'lacuna',
          evidence: 'Em progresso',
          linkedOpportunityIds: ['alias-dup-url', 'opp-fantasma', 'alias-dup-url'],
        },
      ],
    },
  };

  const res = validateAndMergeBackup(JSON.stringify(incoming), target);
  assert.equal(res.ok, true);
  assert.equal(res.report?.opportunitiesAdded, 1);
  assert.equal(res.report?.opportunitiesSkippedDuplicates, 1);
  assert.equal(res.report?.orphanRefsCleaned, 2); // 'nao-existe-opp' + 'opp-fantasma'

  const oppIds = res.merged!.opportunities.map((o) => o.id);
  assert.equal(new Set(oppIds).size, 2);
  const newOpp = res.merged!.opportunities.find((o) => o.url === 'https://nova.exemplo.org/b')!;
  assert.notEqual(newOpp.id, existingOppId);
  assert.equal(new Set(newOpp.criteria.map((c) => c.id)).size, 2);

  const appIds = res.merged!.applications.map((a) => a.id);
  assert.equal(new Set(appIds).size, 3);
  const remappedApp = res.merged!.applications.find((a) => a.title === 'Candidatura Nova com ID Colidente')!;
  assert.equal(remappedApp.opportunityId, newOpp.id);
  assert.equal(new Set(remappedApp.tasks.map((t) => t.id)).size, 2);

  const orphanApp = res.merged!.applications.find((a) => a.id === 'app-orphan')!;
  assert.equal(orphanApp.opportunityId, '');

  const compIds = res.merged!.competencies.map((c) => c.id);
  assert.equal(new Set(compIds).size, 2);
  const cleanedComp = res.merged!.competencies.find((c) => c.name === 'Nova Competência com ID Colidente')!;
  assert.deepEqual(cleanedComp.linkedOpportunityIds, [existingOppId]);
});

test('ICS, eligibility, and seed demo guarantees: empty ICS safe, control chars escaped, benefit vs application separated, fictional labels preserved', () => {
  assert.equal(escapeIcsText('Linha\r\nCom\u0000Controle;A,B\\C'), 'Linha\\nComControle\\;A\\,B\\\\C');

  const emptyIcs = generateIcsContent([], new Date('2026-12-20T10:00:00Z'));
  assert.ok(emptyIcs.includes('BEGIN:VCALENDAR\r\n'));
  assert.ok(!emptyIcs.includes('BEGIN:VEVENT'));
  assert.ok(emptyIcs.endsWith('END:VCALENDAR\r\n'));

  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  // Every bundled demo record must explicitly disclose its fictional example nature
  assert.ok(seed.opportunities.every((o) => o.isExample === true && o.title.startsWith('[Exemplo]')));
  assert.ok(seed.applications.every((a) => a.title.startsWith('[Exemplo]')));

  // Opportunity with both application deadline and separate benefit deadline produces both distinct kinds
  const mixedOpp = {
    ...seed.opportunities[0],
    id: 'opp-mixed',
    title: '[Exemplo] Bolsa + Isenção',
    group: 'academico' as const,
    deadline: '2027-02-15',
    benefitDeadline: '2027-01-12',
    benefitLabel: 'Prazo de isenção da taxa',
    criteria: [{ id: 'c1', label: 'Req', required: true, status: 'desconhecido' as const, evidence: '' }],
  };
  const mixedEvents = buildCalendarEvents([mixedOpp], []);
  assert.equal(mixedEvents.length, 2);
  assert.equal(mixedEvents[0].kind, 'beneficio');
  assert.equal(mixedEvents[1].kind, 'candidatura');

  // Essential unknown criterion blocks high-value, high-compatibility opportunity
  const highPriorityBlocked = calculatePriority(
    { ...mixedOpp, valueLevel: 5, compatibilityLevel: 5, effort: 'baixo' },
    seed.profile,
    '2026-12-20',
  );
  assert.equal(highPriorityBlocked.blocked, true);
  assert.ok(highPriorityBlocked.score <= 64);
});

test('Storage errors: surfaces pt-BR error when IndexedDB is unavailable', async () => {
  const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  try {
    (globalThis as Record<string, unknown>).indexedDB = undefined;
    await assert.rejects(
      () => loadPlanbookData(),
      (err: unknown) => err instanceof Error && /IndexedDB indisponível/i.test(err.message),
    );
  } finally {
    (globalThis as Record<string, unknown>).indexedDB = prevIndexedDb;
  }
});

test('Storage quota: saveAllPlanbookData and upsertOpportunity surface QuotaExceededError in pt-BR', async () => {
  const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  const quotaErr = Object.assign(new Error('Quota exceeded'), { name: 'QuotaExceededError' });

  const createMockDb = () => {
    const dbObj: Record<string, unknown> = {
      objectStoreNames: { contains: () => true },
      close: () => {},
      onversionchange: null as null | (() => void),
      onclose: null as null | (() => void),
      transaction: () => {
        const tx: Record<string, unknown> = {
          error: quotaErr,
          onerror: null as null | (() => void),
          onabort: null as null | (() => void),
          oncomplete: null as null | (() => void),
          objectStore: () => ({
            clear: () => {},
            put: () => {
              const req: Record<string, unknown> = {
                error: quotaErr,
                onsuccess: null,
                onerror: null as null | (() => void),
              };
              queueMicrotask(() => {
                if (typeof req.onerror === 'function') req.onerror();
                if (typeof tx.onerror === 'function') tx.onerror();
              });
              return req;
            },
          }),
        };
        queueMicrotask(() => {
          if (typeof tx.onabort === 'function') tx.onabort();
        });
        return tx;
      },
    };
    return dbObj;
  };

  const mockDb = createMockDb();
  (globalThis as Record<string, unknown>).indexedDB = {
    open: () => {
      const req: Record<string, unknown> = {
        result: mockDb,
        error: null,
        onerror: null,
        onupgradeneeded: null,
        onsuccess: null as null | (() => void),
      };
      queueMicrotask(() => {
        if (typeof req.onsuccess === 'function') req.onsuccess();
      });
      return req;
    },
  };

  try {
    const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
    await assert.rejects(
      () => saveAllPlanbookData(seed),
      (err: unknown) => err instanceof Error && /Limite de armazenamento local atingido/i.test(err.message),
    );
    await assert.rejects(
      () => upsertOpportunity(seed.opportunities[0]),
      (err: unknown) => err instanceof Error && /Limite de armazenamento local atingido/i.test(err.message),
    );
  } finally {
    if (typeof mockDb.onclose === 'function') {
      (mockDb.onclose as () => void)();
    }
    (globalThis as Record<string, unknown>).indexedDB = prevIndexedDb;
  }
});

// 24. FocusTrap helper
test('FocusTrap: getFocusableElements filters disabled, aria-hidden, inert, hidden, visibility collapse, and negative tabindex elements', () => {
  const elements = [
    { tag: 'button', disabled: false, ariaHidden: null, tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: true, ariaHidden: null, tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'input', disabled: false, ariaHidden: 'true', tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'a', disabled: false, ariaHidden: null, tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: false, style: { display: 'none', visibility: 'visible' }, rects: [1] },
    { tag: 'a', disabled: false, ariaHidden: null, tabIndexAttr: '-1', inert: false, inInertAncestor: false, hidden: false, style: { display: 'inline', visibility: 'visible' }, rects: [1] },
    { tag: 'div', disabled: false, ariaHidden: null, tabIndexAttr: '-2', inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: false, ariaHidden: null, tabIndexAttr: '0', inert: false, inInertAncestor: true, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: false, ariaHidden: null, tabIndexAttr: null, inert: true, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: false, ariaHidden: null, tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: true, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: false, ariaHidden: null, tabIndexAttr: null, inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'collapse' }, rects: [1] },
    { tag: 'select', disabled: false, ariaHidden: null, tabIndexAttr: '0', inert: false, inInertAncestor: false, hidden: false, style: { display: 'block', visibility: 'visible' }, rects: [1] },
  ];

  const fakeContainer = {
    querySelectorAll: () => elements.map((el) => ({
      hasAttribute: (attr: string) =>
        (attr === 'disabled' && el.disabled) ||
        (attr === 'inert' && el.inert) ||
        (attr === 'hidden' && el.hidden),
      getAttribute: (attr: string) =>
        attr === 'aria-hidden' ? el.ariaHidden : attr === 'tabindex' ? el.tabIndexAttr : null,
      closest: (selector: string) =>
        selector.includes('[inert]') && el.inInertAncestor ? {} : null,
      getClientRects: () => el.rects,
      style: el.style,
    })),
  };

  const prevWindow = (globalThis as Record<string, unknown>).window;
  try {
    (globalThis as Record<string, unknown>).window = {
      getComputedStyle: (node: { style: Record<string, string> }) => node.style,
    };
    const result = getFocusableElements(fakeContainer as unknown as HTMLElement);
    assert.equal(result.length, 2); // only button 0 and select 10 are eligible
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
  }
});

// 25. Brazil civil date, stale verification, and search normalization
test('Dates Brazil: getTodayBrazilIso shifts UTC midnight to previous day in America/Sao_Paulo', () => {
  // 2026-12-21T01:30:00Z is 2026-12-20 22:30 in America/Sao_Paulo (UTC-3)
  assert.equal(getTodayBrazilIso(new Date('2026-12-21T01:30:00Z')), '2026-12-20');
  assert.equal(getTodayBrazilIso(new Date('2026-12-21T15:00:00Z')), '2026-12-21');
});

test('Stale verification: detects missing, invalid, and dates older than STALE_VERIFICATION_DAYS', () => {
  assert.equal(STALE_VERIFICATION_DAYS, 30);
  assert.equal(isStaleVerification('', '2026-12-20'), true);
  assert.equal(isStaleVerification('2026-02-30', '2026-12-20'), true);
  assert.equal(isStaleVerification('2026-11-20', '2026-12-20'), false); // exactly 30 days
  assert.equal(isStaleVerification('2026-11-19', '2026-12-20'), true); // 31 days
  assert.equal(isStaleVerification('2026-12-20', '2026-12-20'), false);
});

test('searchKey: normalizes accents, dashes, case, and repeated spaces', () => {
  assert.equal(searchKey('  Bolsa  Acadêmica — Pós–Graduação  '), 'bolsa academica - pos-graduacao');
});

// 26. Potential duplicate detection & bounded history helpers
test('Duplicate hints: findSimilarOpportunities detects identical titles, high token overlap, and same domain', () => {
  const base = createSeedData(new Date('2026-12-20T12:00:00Z')).opportunities;
  const sample: Opportunity = {
    ...base[0],
    id: 'opp-sim-1',
    title: 'Bolsa de Pesquisa em Engenharia de Software',
    url: 'https://fundacao.org.br/edital-2026',
    normalizedUrl: 'https://fundacao.org.br/edital-2026',
  };
  const exactTitle = findSimilarOpportunities('bolsa de pesquisa em engenharia de software', 'https://outro.org/a', [sample]);
  assert.equal(exactTitle.length, 1);
  assert.equal(exactTitle[0].reason, 'Título idêntico');

  const highOverlap = findSimilarOpportunities('Bolsa de Pesquisa em Engenharia Software 2027', 'https://outro.org/b', [sample]);
  assert.equal(highOverlap.length, 1);
  assert.equal(highOverlap[0].reason, 'Título muito semelhante');

  const sameDomain = findSimilarOpportunities('Edital Pesquisa Anual', 'https://www.fundacao.org.br/outro', [sample]);
  assert.equal(sameDomain.length, 1);
  assert.match(sameDomain[0].reason, /fundacao\.org\.br/);

  const selfExcluded = findSimilarOpportunities(sample.title, sample.url, [sample], sample.id);
  assert.equal(selfExcluded.length, 0);
});

test('History helpers: appendChangeHistory and appendApplicationHistory prepend and cap entries', () => {
  let changeHist = appendChangeHistory(undefined, 'Criada', '2026-12-20T10:00:00Z', 3);
  changeHist = appendChangeHistory(changeHist, 'Editada', '2026-12-20T11:00:00Z', 3);
  changeHist = appendChangeHistory(changeHist, 'Verificada', '2026-12-20T12:00:00Z', 3);
  changeHist = appendChangeHistory(changeHist, 'Arquivada', '2026-12-20T13:00:00Z', 3);
  assert.equal(changeHist.length, 3);
  assert.equal(changeHist[0].summary, 'Arquivada');

  let appHist = appendApplicationHistory(undefined, 'interesse', 'Início', '2026-12-20T10:00:00Z', 2);
  appHist = appendApplicationHistory(appHist, 'enviada', undefined, '2026-12-20T11:00:00Z', 2);
  appHist = appendApplicationHistory(appHist, 'entrevista', 'Etapa técnica', '2026-12-20T12:00:00Z', 2);
  assert.equal(appHist.length, 2);
  assert.equal(appHist[0].stage, 'entrevista');
  assert.equal(appHist[0].note, 'Etapa técnica');
});

// 27. Application stages & progress helpers
test('Applications: exposes 10 current stages, 4 board columns covering all stages, and accurate in-progress status', () => {
  assert.equal(APPLICATION_STAGE_OPTIONS.length, 10);
  assert.equal(BOARD_COLUMNS.length, 4);
  const covered = new Set(BOARD_COLUMNS.flatMap((c) => c.stages));
  for (const opt of APPLICATION_STAGE_OPTIONS) {
    assert.equal(covered.has(opt.key), true, `Missing board coverage for ${opt.key}`);
    assert.ok(APPLICATION_STAGE_LABELS[opt.key].length > 0);
  }
  assert.equal(isApplicationInProgress('interesse'), true);
  assert.equal(isApplicationInProgress('documentacao_pendente'), true);
  assert.equal(isApplicationInProgress('enviada'), true);
  assert.equal(isApplicationInProgress('em_analise'), true);
  assert.equal(isApplicationInProgress('entrevista'), true);
  assert.equal(isApplicationInProgress('aprovada'), false);
  assert.equal(isApplicationInProgress('reprovada'), false);
  assert.equal(isApplicationInProgress('cancelada'), false);
  assert.equal(isApplicationInProgress('arquivada'), false);
  assert.equal(isApplicationInProgress('resultado'), false);
  assert.equal(COMPETENCY_LEVEL_LABELS.intermediario, 'Intermediário');
});

// 28. Expanded opportunity filters & relevance sort
test('Filters & Sort: supports archivedMode, favorites, tags, search in costs/docs/tags, and relevancia sort', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z')).opportunities;
  const oppA: Opportunity = {
    ...seed[0],
    id: 'opp-a',
    title: 'Programa A',
    favorite: false,
    archived: false,
    tags: ['nuvem', 'bolsa'],
    costsText: 'Isento de taxa de inscrição',
    requiredDocs: ['Histórico escolar oficial'],
    valueLevel: 3,
    compatibilityLevel: 3,
  };
  const oppB: Opportunity = {
    ...seed[1],
    id: 'opp-b',
    title: 'Programa B',
    favorite: true,
    archived: false,
    tags: ['estagio'],
    costsText: 'Taxa de US$ 10',
    requiredDocs: ['Currículo em inglês'],
    valueLevel: 2,
    compatibilityLevel: 2,
  };
  const oppC: Opportunity = {
    ...seed[2],
    id: 'opp-c',
    title: 'Programa C Arquivado',
    favorite: true,
    archived: true,
    tags: ['nuvem'],
    valueLevel: 5,
    compatibilityLevel: 5,
  };
  const list = [oppA, oppB, oppC];

  assert.equal(filterOpportunities(list, { group: 'all', eligibility: 'all', query: '' }).length, 2);
  assert.equal(filterOpportunities(list, { group: 'all', eligibility: 'all', query: '', archivedMode: 'arquivadas' }).length, 1);
  assert.equal(filterOpportunities(list, { group: 'all', eligibility: 'all', query: '', archivedMode: 'todas' }).length, 3);
  assert.deepEqual(
    filterOpportunities(list, { group: 'all', eligibility: 'all', query: '', onlyFavorites: true }).map((o) => o.id),
    ['opp-b'],
  );
  assert.deepEqual(
    filterOpportunities(list, { group: 'all', eligibility: 'all', query: '', tag: 'Nuvem' }).map((o) => o.id),
    ['opp-a'],
  );
  assert.deepEqual(
    filterOpportunities(list, { group: 'all', eligibility: 'all', query: 'historico escolar' }).map((o) => o.id),
    ['opp-a'],
  );
  assert.deepEqual(
    filterOpportunities(list, { group: 'all', eligibility: 'all', query: 'isento' }).map((o) => o.id),
    ['opp-a'],
  );

  // Relevance sort prioritizes favorite first, then valueLevel + compatibilityLevel
  const sorted = sortOpportunities([oppA, oppB], 'relevancia', DEFAULT_PROFILE, '2026-12-20');
  assert.equal(sorted[0].id, 'opp-b');

  // Archived opportunities and cancelled/archived applications are excluded from calendar events
  const events = buildCalendarEvents(
    [oppC],
    [
      {
        id: 'app-canc',
        opportunityId: oppC.id,
        title: 'Cancelada',
        sourceLabel: 'Fonte',
        deadline: '2026-12-28',
        stage: 'cancelada',
        nextStep: '',
        tasks: [],
        notes: '',
        updatedAt: '2026-12-20T12:00:00Z',
      },
    ],
  );
  assert.equal(events.length, 0);
});

// 29. Calendar monthly and weekly grids
test('Calendar grids: buildMonthlyCalendarGrid returns 42 cells and buildWeeklyCalendarDays returns 7 Sun-Sat cells', () => {
  const monthCells = buildMonthlyCalendarGrid(2026, 11, '2026-12-20'); // Dec 2026
  assert.equal(monthCells.length, 42);
  assert.equal(monthCells.filter((c) => c.inCurrentMonth).length, 31);
  assert.equal(monthCells.filter((c) => c.isToday).length, 1);
  assert.equal(monthCells.find((c) => c.isToday)?.date, '2026-12-20');

  const weekCells = buildWeeklyCalendarDays('2026-12-23', '2026-12-20'); // Wed Dec 23 -> week Dec 20..26
  assert.equal(weekCells.length, 7);
  assert.equal(weekCells[0].date, '2026-12-20');
  assert.equal(weekCells[0].isToday, true);
  assert.equal(weekCells[6].date, '2026-12-26');
});

// 30. Safe CSV export & benefit template presets
test('CSV export: escapes RFC 4180 delimiters and neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-100'), "'-100");
  assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(escapeCsvCell('\tmalicious'), "'\tmalicious");
  assert.equal(escapeCsvCell('Linha 1\nLinha 2'), '"Linha 1\nLinha 2"');
  assert.equal(escapeCsvCell('Texto, comum'), '"Texto, comum"');

  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const oppCsv = generateOpportunitiesCsv([
    { ...seed.opportunities[0], title: '=SUM(1,2)', tags: ['bolsa', 'nuvem'] },
  ]);
  assert.ok(oppCsv.startsWith('\uFEFF'));
  assert.ok(oppCsv.includes('"\'=SUM(1,2)"'));
  assert.ok(oppCsv.includes('bolsa; nuvem'));

  const appCsv = generateApplicationsCsv(seed.applications);
  assert.ok(appCsv.startsWith('\uFEFF'));
  assert.ok(appCsv.includes('Tarefas concluídas'));
});

test('Benefit presets: includes required 5 educational programs without claiming active status', () => {
  const titles = BENEFIT_TEMPLATE_PRESETS.map((p) => p.title.toLowerCase());
  assert.equal(BENEFIT_TEMPLATE_PRESETS.length, 5);
  assert.ok(titles.some((t) => t.includes('github education')));
  assert.ok(titles.some((t) => t.includes('azure for students')));
  assert.ok(titles.some((t) => t.includes('microsoft developer')));
  assert.ok(titles.some((t) => t.includes('jetbrains')));
  assert.ok(titles.some((t) => t.includes('google cloud')));
  for (const preset of BENEFIT_TEMPLATE_PRESETS) {
    assert.equal(preset.group, 'beneficios');
    assert.ok(isValidHttpUrl(preset.suggestedUrl));
  }
});

// 31. Backup round-trip preserves new optional fields and clamps invalid values
test('Backup round-trip: preserves extended fields and clamps competency progress', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const extended: PlanbookData = {
    ...seed,
    opportunities: [
      {
        ...seed.opportunities[0],
        id: 'opp-ext-1',
        url: 'https://exemplo-estendido.org/bolsa',
        normalizedUrl: 'https://exemplo-estendido.org/bolsa',
        costsText: 'Sem taxa',
        requiredDocs: ['Comprovante de matrícula'],
        tags: ['pesquisa', 'bolsa'],
        favorite: true,
        archived: true,
        changeHistory: [{ at: '2026-12-20T12:00:00Z', summary: 'Criada para teste' }],
      },
    ],
    applications: [
      {
        ...seed.applications[0],
        id: 'app-ext-1',
        opportunityId: 'opp-ext-1',
        title: 'Candidatura Estendida',
        stage: 'documentacao_pendente',
        requiredDocs: ['Histórico', 'Carta'],
        history: [{ at: '2026-12-20T12:00:00Z', stage: 'documentacao_pendente', note: 'Aguardando assinatura' }],
      },
    ],
    competencies: [
      {
        ...seed.competencies[0],
        id: 'comp-ext-1',
        name: 'Cloud Architecture',
        level: 'avancado',
        certifications: 'AZ-900',
        goal: 'Concluir projeto prático',
        targetDate: '2027-03-01',
        planProgress: 140, // should clamp to 100
        linkedOpportunityIds: ['opp-ext-1'],
      },
    ],
  };

  const payload = buildBackupPayload(extended, new Date('2026-12-20T12:00:00Z'));
  const empty: PlanbookData = { opportunities: [], applications: [], competencies: [], profile: DEFAULT_PROFILE };
  const result = validateAndMergeBackup(JSON.stringify(payload), empty);
  assert.equal(result.ok, true);
  assert.equal(result.merged?.opportunities[0].favorite, true);
  assert.equal(result.merged?.opportunities[0].archived, true);
  assert.equal(result.merged?.opportunities[0].costsText, 'Sem taxa');
  assert.deepEqual(result.merged?.opportunities[0].tags, ['pesquisa', 'bolsa']);
  assert.deepEqual(result.merged?.opportunities[0].requiredDocs, ['Comprovante de matrícula']);
  assert.equal(result.merged?.opportunities[0].changeHistory?.[0].summary, 'Criada para teste');
  assert.equal(result.merged?.applications[0].stage, 'documentacao_pendente');
  assert.deepEqual(result.merged?.applications[0].requiredDocs, ['Histórico', 'Carta']);
  assert.equal(result.merged?.applications[0].history?.[0].note, 'Aguardando assinatura');
  assert.equal(result.merged?.competencies[0].level, 'avancado');
  assert.equal(result.merged?.competencies[0].certifications, 'AZ-900');
  assert.equal(result.merged?.competencies[0].planProgress, 100);
});

// 32. Opportunity distribution chart aggregation
test('Distribution chart: groups active opportunities by stage (including legacy stages) and eligibility status', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const base = seed.opportunities[0];
  const makeOpp = (id: string, status: 'confirmado' | 'desconhecido' | 'incompativel', archived = false): Opportunity => ({
    ...base,
    id,
    archived,
    criteria: [{ id: `c-${id}`, label: 'Requisito', required: true, status, evidence: '' }],
  });

  const opps: Opportunity[] = [
    makeOpp('o-unlinked', 'confirmado'),
    makeOpp('o-triagem', 'desconhecido'),
    makeOpp('o-prep', 'incompativel'),
    makeOpp('o-subm', 'confirmado'),
    makeOpp('o-res', 'desconhecido'),
    makeOpp('o-arch', 'confirmado', true), // excluded
  ];
  const apps = [
    { id: 'a1', opportunityId: 'o-triagem', title: 'T', sourceLabel: 'F', deadline: '', stage: 'triagem' as const, nextStep: '', tasks: [], notes: '', updatedAt: '' },
    { id: 'a2', opportunityId: 'o-prep', title: 'P', sourceLabel: 'F', deadline: '', stage: 'preparacao' as const, nextStep: '', tasks: [], notes: '', updatedAt: '' },
    { id: 'a3', opportunityId: 'o-subm', title: 'S', sourceLabel: 'F', deadline: '', stage: 'submetida' as const, nextStep: '', tasks: [], notes: '', updatedAt: '' },
    { id: 'a4', opportunityId: 'o-res', title: 'R', sourceLabel: 'F', deadline: '', stage: 'resultado' as const, nextStep: '', tasks: [], notes: '', updatedAt: '' },
  ];

  const rows = buildOpportunityDistributionByStage(opps, apps);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.key), ['sem_candidatura', 'interesse', 'preparacao', 'enviada', 'desfecho']);
  assert.equal(rows[0].confirmado, 1);
  assert.equal(rows[1].desconhecido, 1);
  assert.equal(rows[2].incompativel, 1);
  assert.equal(rows[3].confirmado, 1);
  assert.equal(rows[4].desconhecido, 1);
  assert.equal(rows.reduce((sum, r) => sum + r.total, 0), 5);
});

// 33. Exact stageBucket filtering
test('Filters: stageBucket filters opportunities by exact linked application stage', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const base = seed.opportunities[0];
  const opps: Opportunity[] = [
    { ...base, id: 'o1', title: 'Sem cand' },
    { ...base, id: 'o2', title: 'Em interesse' },
    { ...base, id: 'o3', title: 'Enviada legado' },
  ];
  const apps = [
    {
      id: 'a1',
      opportunityId: 'o2',
      title: 'Em interesse',
      sourceLabel: 'ex',
      deadline: '',
      stage: 'triagem' as const,
      nextStep: '',
      tasks: [],
      notes: '',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'a2',
      opportunityId: 'o3',
      title: 'Enviada legado',
      sourceLabel: 'ex',
      deadline: '',
      stage: 'submetida' as const,
      nextStep: '',
      tasks: [],
      notes: '',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ];
  const filterBase = { group: 'all' as const, eligibility: 'all' as const, query: '' };
  assert.deepEqual(
    filterOpportunities(opps, { ...filterBase, stageBucket: 'sem_candidatura' }, '2026-12-20', apps).map((o) => o.id),
    ['o1'],
  );
  assert.deepEqual(
    filterOpportunities(opps, { ...filterBase, stageBucket: 'interesse' }, '2026-12-20', apps).map((o) => o.id),
    ['o2'],
  );
  assert.deepEqual(
    filterOpportunities(opps, { ...filterBase, stageBucket: 'enviada' }, '2026-12-20', apps).map((o) => o.id),
    ['o3'],
  );
});

// 34. Soft backup reminder helper
test('Backup reminder: handles empty records, never backed up, recent, overdue, and snooze', () => {
  const now = new Date('2026-12-20T12:00:00Z');
  assert.equal(evaluateBackupReminder(null, null, 0, now).show, false);
  assert.equal(evaluateBackupReminder(null, null, 3, now).neverBackedUp, true);
  assert.equal(evaluateBackupReminder(null, null, 3, now).show, true);
  assert.equal(evaluateBackupReminder(null, '2026-12-22T12:00:00Z', 3, now).show, false);
  assert.equal(evaluateBackupReminder('2026-12-18T12:00:00Z', null, 3, now).show, false);
  const overdue = evaluateBackupReminder('2026-12-10T12:00:00Z', null, 3, now);
  assert.equal(overdue.show, true);
  assert.equal(overdue.daysSince, 10);
});

// 35. Stage progression & board column drop mapping
test('Applications flow: advances legacy and modern stages accurately and returns null on terminal stages', () => {
  assert.equal(getNextApplicationStage('triagem'), 'preparacao');
  assert.equal(getNextApplicationStage('interesse'), 'preparacao');
  assert.equal(getNextApplicationStage('preparacao'), 'documentacao_pendente');
  assert.equal(getNextApplicationStage('documentacao_pendente'), 'enviada');
  assert.equal(getNextApplicationStage('submetida'), 'em_analise');
  assert.equal(getNextApplicationStage('enviada'), 'em_analise');
  assert.equal(getNextApplicationStage('em_analise'), 'entrevista');
  assert.equal(getNextApplicationStage('entrevista'), 'aprovada');
  assert.equal(getNextApplicationStage('aprovada'), null);
  assert.equal(getNextApplicationStage('reprovada'), null);
  assert.equal(getNextApplicationStage('cancelada'), null);
  assert.equal(getNextApplicationStage('arquivada'), null);

  assert.equal(getDefaultStageForBoardColumn('interesse'), 'interesse');
  assert.equal(getDefaultStageForBoardColumn('preparacao'), 'preparacao');
  assert.equal(getDefaultStageForBoardColumn('andamento'), 'enviada');
  assert.equal(getDefaultStageForBoardColumn('desfecho'), 'aprovada');
});

// 36. Pending required criteria filter
test('Eligibility helpers: getPendingRequiredCriteria returns only non-confirmed required criteria', () => {
  const pending = getPendingRequiredCriteria([
    { id: 'c1', label: 'Confirmado obrig.', required: true, status: 'confirmado', evidence: 'ok' },
    { id: 'c2', label: 'Desconhecido obrig.', required: true, status: 'desconhecido', evidence: '' },
    { id: 'c3', label: 'Incompatível obrig.', required: true, status: 'incompativel', evidence: 'não' },
    { id: 'c4', label: 'Desconhecido opcional', required: false, status: 'desconhecido', evidence: '' },
  ]);
  assert.deepEqual(pending.map((c) => c.id), ['c2', 'c3']);
});

// 37. Opportunity summary text formatting
test('Summary text: formats key fields and official link cleanly', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const opp = seed.opportunities[0];
  const text = formatOpportunitySummaryText(opp, seed.profile, '2026-12-20');
  assert.ok(text.includes(opp.title));
  assert.ok(text.includes('Elegibilidade:'));
  assert.ok(text.includes('Prioridade:'));
  assert.ok(text.includes(`Fonte oficial: ${opp.url}`));
});

// 38. Non-destructive backup diff preview
test('Backup diff preview: computes added titles, skipped URLs, and profile changes without mutating current data', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const before = JSON.stringify(seed);
  const incoming = buildBackupPayload({
    ...seed,
    opportunities: [
      seed.opportunities[0],
      {
        ...seed.opportunities[0],
        id: 'opp-diff-new',
        title: '[Exemplo] Bolsa Nova Prévia',
        url: 'https://previa.exemplo.org/bolsa',
        normalizedUrl: 'https://previa.exemplo.org/bolsa',
      },
    ],
    applications: [],
    competencies: [
      {
        id: 'comp-diff-new',
        name: 'TypeScript Avançado',
        status: 'comprovada',
        evidence: 'Projetos locais',
        linkedOpportunityIds: ['opp-diff-new'],
        updatedAt: '2026-12-20T12:00:00Z',
      },
    ],
    profile: { ...seed.profile, theme: 'dark', requireRemote: false },
  });

  const invalid = buildBackupDiffPreview('{bad', seed);
  assert.equal(invalid.ok, false);

  const res = buildBackupDiffPreview(JSON.stringify(incoming), seed);
  assert.equal(res.ok, true);
  assert.equal(JSON.stringify(seed), before);
  assert.deepEqual(res.preview?.addedOpportunityTitles, ['[Exemplo] Bolsa Nova Prévia']);
  assert.deepEqual(res.preview?.addedCompetencyNames, ['TypeScript Avançado']);
  assert.equal(res.preview?.report.opportunitiesSkippedDuplicates, 1);
  assert.equal(res.preview?.skippedOpportunityUrls.length, 1);
  assert.equal(res.preview?.profileChanged, true);
  assert.ok(res.preview?.profileChanges.some((line) => line.includes('Exigir remoto')));
  assert.ok(res.preview?.profileChanges.some((line) => line.includes('Tema')));
  assert.equal(res.preview?.totalAdded, 2);
});

// 39. Competency target dates in calendar & ICS
test('Calendar & ICS: includes competency target dates with COMPETENCIA category and linked opp fallback', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const targetOpp = seed.opportunities[0];
  const compWithDate = {
    id: 'comp-cal-1',
    name: 'Testes Automatizados',
    status: 'lacuna' as const,
    level: 'intermediario' as const,
    evidence: 'Pendente',
    goal: 'Escrever suíte E2E',
    targetDate: '2027-01-15',
    planProgress: 40,
    linkedOpportunityIds: [targetOpp.id],
    updatedAt: '2026-12-20T12:00:00Z',
  };
  const compNoDate = {
    ...compWithDate,
    id: 'comp-cal-2',
    name: 'Sem Data Meta',
    targetDate: undefined,
  };

  const events = buildCalendarEvents(seed.opportunities, seed.applications, [compWithDate, compNoDate]);
  const compEv = events.find((e) => e.id === 'comp:comp-cal-1:2027-01-15');
  assert.ok(compEv);
  assert.equal(compEv?.kind, 'competencia');
  assert.equal(compEv?.competencyId, 'comp-cal-1');
  assert.equal(compEv?.opportunityId, targetOpp.id);
  assert.match(compEv?.description || '', /40%/);
  assert.ok(!events.some((e) => e.competencyId === 'comp-cal-2'));

  const ics = generateIcsContent([compEv!], new Date('2026-12-20T10:00:00Z'));
  assert.ok(ics.includes('CATEGORIES:COMPETENCIA\r\n'));
  assert.ok(ics.includes('SUMMARY:Meta: Testes Automatizados\r\n'));
});

// 40. Weekly Markdown summary export
test('Weekly summary Markdown: includes KPIs, upcoming deadlines, top priorities, apps, and open competency gaps', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const withGoal: PlanbookData = {
    ...seed,
    competencies: [
      ...seed.competencies,
      {
        id: 'comp-gap-md',
        name: 'SQL Avançado',
        status: 'lacuna',
        level: 'iniciante',
        evidence: 'Em estudo',
        goal: 'Concluir exercícios de índices',
        targetDate: '2026-12-29',
        planProgress: 25,
        linkedOpportunityIds: [],
        updatedAt: '2026-12-20T12:00:00Z',
      },
    ],
  };

  const md = buildWeeklySummaryMarkdown(withGoal, '2026-12-20');
  assert.ok(md.includes('# Resumo semanal — Opportunity Planbook'));
  assert.ok(md.includes('## Panorama'));
  assert.ok(md.includes('## Prazos próximos (até 14 dias)'));
  assert.ok(md.includes('## Fila prioritária (Top 5)'));
  assert.ok(md.includes('## Candidaturas em andamento'));
  assert.ok(md.includes('## Lacunas de competências'));
  assert.ok(md.includes('SQL Avançado'));
  assert.ok(md.includes('Meta: 29/12/2026'));

  const emptyMd = buildWeeklySummaryMarkdown(
    { opportunities: [], applications: [], competencies: [], profile: DEFAULT_PROFILE },
    '2026-12-20',
  );
  assert.ok(emptyMd.includes('_Nenhum prazo registrado para os próximos 14 dias._'));
  assert.ok(emptyMd.includes('_Nenhuma lacuna aberta._'));
});

// 41. Priority weight presets
test('Weight presets: every preset sums to exactly 100% and has unique id', () => {
  assert.ok(PRIORITY_WEIGHT_PRESETS.length >= 4);
  const ids = new Set<string>();
  for (const preset of PRIORITY_WEIGHT_PRESETS) {
    assert.ok(!ids.has(preset.id), `Duplicate preset id ${preset.id}`);
    ids.add(preset.id);
    const check = validateWeightsSum(preset.weights);
    assert.equal(check.valid, true, `Preset ${preset.id} must sum to 100%`);
    assert.equal(check.sum, 100);
  }
});

// 42. Duplicate opportunity pair detector
test('Duplicate pairs: detects same URL, identical title, and similar items without duplicating pairs or including archived by default', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const base = seed.opportunities[0];
  const opps: Opportunity[] = [
    {
      ...base,
      id: 'dup-1',
      title: 'Bolsa Pesquisa Inteligência Artificial',
      url: 'https://portal.edu.br/bolsa-ia',
      normalizedUrl: 'https://portal.edu.br/bolsa-ia',
      archived: false,
    },
    {
      ...base,
      id: 'dup-2',
      title: 'Bolsa Pesquisa IA 2027',
      url: 'https://www.portal.edu.br/bolsa-ia/?utm_source=email',
      normalizedUrl: 'https://portal.edu.br/bolsa-ia',
      archived: false,
    },
    {
      ...base,
      id: 'dup-3',
      title: 'Bolsa Pesquisa Inteligência Artificial',
      url: 'https://outro.edu.br/programa',
      normalizedUrl: 'https://outro.edu.br/programa',
      archived: true,
    },
    {
      ...base,
      id: 'uniq-1',
      title: 'Estágio Design Gráfico Presencial',
      url: 'https://estudio.com/vaga',
      normalizedUrl: 'https://estudio.com/vaga',
      archived: false,
    },
  ];

  const activePairs = findDuplicateOpportunityPairs(opps);
  assert.equal(activePairs.length, 1);
  assert.equal(activePairs[0].severity, 'alta');
  assert.match(activePairs[0].reason, /URL/i);

  const allPairs = findDuplicateOpportunityPairs(opps, { includeArchived: true });
  assert.ok(allPairs.some((p) => p.reason === 'Título idêntico'));

  const seedPairs = findDuplicateOpportunityPairs(seed.opportunities);
  assert.equal(seedPairs.length, 1);
  assert.ok(seedPairs[0].first.title.includes('Mentoria LFX'));
  assert.ok(seedPairs[0].second.title.includes('Mentoria LFX'));
});

// 43. Tag normalizer
test('normalizeTagInput: trims, removes leading hashes, collapses spaces, and caps length', () => {
  assert.equal(normalizeTagInput('  ##bolsa   remota  '), 'bolsa remota');
  assert.equal(normalizeTagInput('   '), '');
  assert.equal(normalizeTagInput('a'.repeat(80)).length, 40);
});

// 44. Competency filter & sort
test('filterAndSortCompetencies: filters by status, level, and accent-insensitive query, and sorts by targetDate/progress/name', () => {
  const comps = [
    {
      id: 'c1',
      name: 'SQL Avançado',
      status: 'lacuna' as const,
      level: 'avancado' as const,
      evidence: 'Em estudo',
      goal: 'Dominar índices',
      targetDate: '2027-03-01',
      planProgress: 20,
      linkedOpportunityIds: [],
      updatedAt: '2026-12-20T12:00:00Z',
    },
    {
      id: 'c2',
      name: 'Acessibilidade Web',
      status: 'comprovada' as const,
      level: 'intermediario' as const,
      evidence: 'Auditoria WCAG',
      targetDate: undefined,
      planProgress: 100,
      linkedOpportunityIds: [],
      updatedAt: '2026-12-20T12:00:00Z',
    },
    {
      id: 'c3',
      name: 'Engenharia de Testes',
      status: 'lacuna' as const,
      level: 'intermediario' as const,
      evidence: 'Praticando Playwright',
      targetDate: '2027-01-10',
      planProgress: 60,
      linkedOpportunityIds: [],
      updatedAt: '2026-12-20T12:00:00Z',
    },
  ];

  assert.deepEqual(
    filterAndSortCompetencies(comps, { status: 'all', level: 'intermediario', query: '', sort: 'nome' }).map((c) => c.id),
    ['c2', 'c3'],
  );
  assert.deepEqual(
    filterAndSortCompetencies(comps, { status: 'lacuna', level: 'all', query: 'avancado', sort: 'nome' }).map((c) => c.id),
    ['c1'],
  );
  assert.deepEqual(
    filterAndSortCompetencies(comps, { status: 'all', level: 'all', query: '', sort: 'meta' }).map((c) => c.id),
    ['c3', 'c1', 'c2'],
  );
  assert.deepEqual(
    filterAndSortCompetencies(comps, { status: 'all', level: 'all', query: '', sort: 'progresso_desc' }).map((c) => c.id),
    ['c2', 'c3', 'c1'],
  );
  assert.deepEqual(
    filterAndSortCompetencies(comps, { status: 'all', level: 'all', query: '', sort: 'progresso_asc' }).map((c) => c.id),
    ['c1', 'c3', 'c2'],
  );
});

test('Theme color: resolveThemeColor returns true black for dark and neutral light for light', () => {
  assert.equal(resolveThemeColor('dark'), '#000000');
  assert.equal(resolveThemeColor('light'), '#F4F7FB');
});

test('Storage integrity: loadPlanbookData deep-merges partial persisted profile weights with defaults', async () => {
  const prevIndexedDb = (globalThis as Record<string, unknown>).indexedDB;
  const mockDb: Record<string, unknown> = {
    objectStoreNames: { contains: () => true },
    close: () => {},
    onversionchange: null as null | (() => void),
    onclose: null as null | (() => void),
    transaction: (storeName: string) => {
      const tx: Record<string, unknown> = {
        error: null,
        onerror: null,
        onabort: null,
        oncomplete: null as null | (() => void),
        objectStore: () => ({
          get: (key: string) => {
            const val =
              storeName === 'meta' && key === 'initialized'
                ? { key: 'initialized', value: true }
                : storeName === 'meta' && key === 'profile'
                  ? {
                      key: 'profile',
                      value: {
                        requireRemote: false,
                        weights: { prazo: 50 },
                      },
                    }
                  : undefined;
            const req: Record<string, unknown> = { result: val, error: null, onerror: null };
            queueMicrotask(() => {
              if (typeof tx.oncomplete === 'function') tx.oncomplete();
            });
            return req;
          },
          getAll: () => {
            const req: Record<string, unknown> = { result: [], error: null, onerror: null };
            queueMicrotask(() => {
              if (typeof tx.oncomplete === 'function') tx.oncomplete();
            });
            return req;
          },
        }),
      };
      return tx;
    },
  };

  (globalThis as Record<string, unknown>).indexedDB = {
    open: () => {
      const req: Record<string, unknown> = {
        result: mockDb,
        error: null,
        onerror: null,
        onupgradeneeded: null,
        onsuccess: null as null | (() => void),
      };
      queueMicrotask(() => {
        if (typeof req.onsuccess === 'function') req.onsuccess();
      });
      return req;
    },
  };

  try {
    const loaded = await loadPlanbookData();
    assert.equal(loaded.profile.requireRemote, false);
    assert.equal(loaded.profile.weights.prazo, 50);
    assert.equal(loaded.profile.weights.compatibilidade, DEFAULT_PROFILE.weights.compatibilidade);
    assert.equal(loaded.profile.weights.valor, DEFAULT_PROFILE.weights.valor);
    assert.equal(loaded.profile.weights.esforco, DEFAULT_PROFILE.weights.esforco);
    assert.equal(loaded.profile.weights.confianca, DEFAULT_PROFILE.weights.confianca);
  } finally {
    if (typeof mockDb.onclose === 'function') {
      (mockDb.onclose as () => void)();
    }
    (globalThis as Record<string, unknown>).indexedDB = prevIndexedDb;
  }
});

// ============================================================================
// WORKFLOWS: Templates, Duplicate Criteria, Global Search, Weekly Review,
// Reusable Documents & Conversion Funnel
// ============================================================================

test('Workflows: criteria templates create unknown criteria and skip existing duplicates', () => {
  assert.ok(CRITERIA_TEMPLATE_PRESETS.length >= 4);
  const firstPreset = CRITERIA_TEMPLATE_PRESETS[0];
  const created = buildCriteriaFromTemplate(firstPreset.id);
  assert.equal(created.length, firstPreset.criteria.length);
  assert.ok(created.every((c) => c.status === 'desconhecido' && !c.verifiedAt));

  // Re-applying same template should skip duplicates (case/accent insensitive)
  const reapplied = buildCriteriaFromTemplate(firstPreset.id, created);
  assert.equal(reapplied.length, 0);

  // Unknown template id yields empty array
  assert.deepEqual(buildCriteriaFromTemplate('inexistente'), []);
});

test('Workflows: cloneCriteriaForDuplicate preserves labels/required and resets status to desconhecido', () => {
  const cloned = cloneCriteriaForDuplicate([
    {
      id: 'c-orig-1',
      label: 'Residência no Brasil',
      required: true,
      status: 'confirmado',
      evidence: 'Edital 2025 item 3.1',
      verifiedAt: '2025-11-10',
    },
    {
      id: 'c-orig-2',
      label: 'Nota mínima',
      required: false,
      status: 'incompativel',
      evidence: 'Exige média 8',
      verifiedAt: '2025-11-10',
    },
  ]);

  assert.equal(cloned.length, 2);
  assert.equal(cloned[0].label, 'Residência no Brasil');
  assert.equal(cloned[0].required, true);
  assert.equal(cloned[0].status, 'desconhecido');
  assert.equal(cloned[0].verifiedAt, undefined);
  assert.notEqual(cloned[0].id, 'c-orig-1');
  assert.equal(cloned[1].label, 'Nota mínima');
  assert.equal(cloned[1].required, false);
  assert.equal(cloned[1].status, 'desconhecido');
});

function searchFixture(): Opportunity[] {
  const base = createSeedData(new Date('2026-12-20T12:00:00Z')).opportunities[0];
  return ['Alfa', 'Zeta', 'Água', 'Beta', 'Delta', 'Gama', 'Céu'].map((name, i) => ({
    ...base,
    id: name,
    title: 'Quasar ' + name,
    group: 'academico',
    sourceLabel: 'Edital',
    criteria: [],
    archived: i === 0 || i === 3,
    deadline: i % 2 === 0 ? '2027-01-05' : '',
  }));
}

test('Busca vazia mostra as quatro primeiras ativas em ordem, com prazo mesmo sem data', () => {
  const items = searchGlobalPlanbook({
    query: '  ', opportunities: searchFixture(), applications: [], competencies: [], limit: 100,
  });
  const active = items.filter((item) => item.kind === 'opportunity');
  assert.deepEqual(active.map((item) => item.opportunityId), ['Zeta', 'Água', 'Delta', 'Gama']);
  assert.equal(active[0].subtitle, 'Acadêmico · Edital · Prazo Data não definida');
  assert.equal(active[1].subtitle, 'Acadêmico · Edital · Prazo 05/01/2027');
  assert.ok(active.every((item) => item.badge === 'Desconhecido'));
  assert.ok(items.every((item) => !('keywords' in item)));
});

test('Busca por termo prioriza ativas no empate, ordena em pt-BR e omite datas ausentes', () => {
  const input = { query: 'quasar', opportunities: searchFixture(), applications: [], competencies: [] };
  const items = searchGlobalPlanbook(input);
  assert.deepEqual(items.map((item) => item.opportunityId), [
    'Água', 'Céu', 'Delta', 'Gama', 'Zeta', 'Alfa', 'Beta',
  ]);
  const dated = 'Acadêmico · Edital · 05/01/2027';
  assert.equal(items[0].subtitle, dated);
  assert.equal(items[0].badge, 'Desconhecido');
  assert.equal(items[4].subtitle, 'Acadêmico · Edital');
  assert.equal(items[5].subtitle, dated);
  assert.equal(items[5].badge, 'Arquivada');
  assert.equal(items[6].subtitle, 'Acadêmico · Edital');
  assert.equal(items[6].badge, 'Arquivada');
  assert.deepEqual(searchGlobalPlanbook({ ...input, limit: 2 }), items.slice(0, 2));
});

test('Workflows: searchGlobalPlanbook searches actions, routes, opportunities, apps, tasks and competencies', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));

  // Empty query surfaces quick actions and routes
  const defaultResults = searchGlobalPlanbook({
    query: '',
    opportunities: seed.opportunities,
    applications: seed.applications,
    competencies: seed.competencies,
  });
  assert.ok(defaultResults.some((item) => item.kind === 'action' && item.actionId === 'weekly-review'));
  assert.ok(defaultResults.some((item) => item.kind === 'route' && item.route === 'oportunidades'));

  // Accent-insensitive search across opportunities and applications
  const ifesResults = searchGlobalPlanbook({
    query: 'ifes',
    opportunities: seed.opportunities,
    applications: seed.applications,
    competencies: seed.competencies,
  });
  assert.ok(ifesResults.some((item) => item.kind === 'opportunity'));
  assert.ok(ifesResults.some((item) => item.kind === 'application'));

  // Search matching competency name
  const firstCompWord = seed.competencies[0].name.split(' ')[0];
  const compResults = searchGlobalPlanbook({
    query: firstCompWord,
    opportunities: seed.opportunities,
    applications: seed.applications,
    competencies: seed.competencies,
  });
  assert.ok(compResults.some((item) => item.kind === 'competency'));

  // Search matching a pending task inside an application
  const firstTask = seed.applications[0].tasks[0];
  if (firstTask) {
    const taskResults = searchGlobalPlanbook({
      query: firstTask.label.slice(0, 10),
      opportunities: seed.opportunities,
      applications: seed.applications,
      competencies: seed.competencies,
    });
    assert.ok(taskResults.some((item) => item.kind === 'task'));
  }
});

test('Workflows: buildWeeklyReviewSummary collects critical deadlines, unknown criteria, stale verifications, tasks and open competencies', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const summary = buildWeeklyReviewSummary(
    seed.opportunities,
    seed.applications,
    seed.competencies,
    '2026-12-20',
  );

  assert.ok(summary.pendingEligibility.length > 0);
  assert.ok(summary.pendingTasks.length > 0);
  assert.ok(summary.openCompetencies.length > 0);
  assert.equal(summary.allClear, false);
  assert.equal(
    summary.totalPendingCount,
    summary.deadlines.length +
      summary.pendingEligibility.length +
      summary.staleVerifications.length +
      summary.pendingTasks.length +
      summary.openCompetencies.length,
  );

  // Empty data produces allClear = true
  const emptySummary = buildWeeklyReviewSummary([], [], [], '2026-12-20');
  assert.equal(emptySummary.allClear, true);
  assert.equal(emptySummary.totalPendingCount, 0);
});

test('Workflows: reusable standard documents merge text and tasks without duplicates', () => {
  assert.ok(STANDARD_DOCUMENT_PRESETS.length >= 6);

  const mergedText = mergeDocumentsIntoText(
    'Histórico escolar atualizado\nCurrículo',
    ['Historico escolar atualizado', 'Carta de motivação', 'Comprovante de matrícula'],
  );
  const lines = mergedText.split('\n');
  assert.equal(lines.length, 4);
  assert.ok(lines.includes('Carta de motivação'));
  assert.ok(lines.includes('Comprovante de matrícula'));

  const existingTasks = [
    { id: 't1', label: 'Preparar documento: Carta de motivação', done: false, category: 'Docs' },
  ];
  const createdTasks = buildTasksFromDocuments(existingTasks, [
    'Carta de motivação',
    'Currículo atualizado (PDF)',
  ]);
  assert.equal(createdTasks.length, 1);
  assert.equal(createdTasks[0].label, 'Preparar documento: Currículo atualizado (PDF)');
  assert.equal(createdTasks[0].done, false);
});

test('Workflows: buildApplicationConversionFunnel counts historical progression and separates discarded apps', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const baseApp = seed.applications[0];
  const funnel = buildApplicationConversionFunnel([
    {
      ...baseApp,
      id: 'f-1',
      stage: 'aprovada',
      history: [
        { at: '2026-12-01T10:00:00Z', stage: 'preparacao' },
        { at: '2026-12-05T10:00:00Z', stage: 'enviada' },
        { at: '2026-12-10T10:00:00Z', stage: 'entrevista' },
        { at: '2026-12-15T10:00:00Z', stage: 'aprovada' },
      ],
    },
    {
      ...baseApp,
      id: 'f-2',
      stage: 'reprovada',
      history: [
        { at: '2026-12-01T10:00:00Z', stage: 'preparacao' },
        { at: '2026-12-04T10:00:00Z', stage: 'enviada' },
        { at: '2026-12-12T10:00:00Z', stage: 'reprovada' },
      ],
    },
    {
      ...baseApp,
      id: 'f-3',
      stage: 'cancelada',
      history: [],
    },
  ]);

  assert.equal(funnel.total, 3);
  assert.equal(funnel.activeCount, 0);
  assert.equal(funnel.discardedCount, 2);

  const byKey = Object.fromEntries(funnel.steps.map((s) => [s.key, s]));
  assert.equal(byKey.triagem.count, 2);
  assert.equal(byKey.preparacao.count, 2);
  assert.equal(byKey.enviada.count, 2);
  assert.equal(byKey.entrevista.count, 1);
  assert.equal(byKey.aprovada.count, 1);
  assert.equal(funnel.submissionRatePct, 67);
  assert.equal(funnel.approvalRatePct, 33);
});

test('P04 Sync: hasVersionConflict detects stale edits, deleted records, and duplicate IDs', () => {
  assert.equal(hasVersionConflict('2026-12-20T10:00:00Z', undefined), false);
  assert.equal(hasVersionConflict(null, null), false);
  assert.equal(hasVersionConflict('2026-12-20T10:00:00Z', null), true);
  assert.equal(hasVersionConflict('2026-12-20T10:00:00Z', '2026-12-20T10:00:00Z'), false);
  assert.equal(hasVersionConflict('2026-12-20T10:05:00Z', '2026-12-20T10:00:00Z'), true);
  assert.equal(hasVersionConflict(null, '2026-12-20T10:00:00Z'), true);
});

test('V3.2 Multi-tab Restore: mergeConcurrentLocalState preserves concurrent additions and edits from another tab', () => {
  const base = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const concurrentAdded = {
    ...base.opportunities[0],
    id: 'opp-concurrent-tab2',
    title: 'Criada na Aba 2 durante preview',
    url: 'https://concurrent-tab2.example.org/edital',
    normalizedUrl: 'https://concurrent-tab2.example.org/edital',
    updatedAt: '2026-12-20T12:10:00Z',
  };
  const editedInTab2 = {
    ...base.opportunities[0],
    title: 'Editada na Aba 2 durante preview',
    updatedAt: '2026-12-20T12:11:00Z',
  };
  const latest = {
    ...base,
    opportunities: [concurrentAdded, editedInTab2, ...base.opportunities.slice(1)],
  };
  const backupImported = {
    ...base.opportunities[0],
    id: 'opp-from-backup',
    title: 'Importada do Backup',
    url: 'https://backup-item.example.org/edital',
    normalizedUrl: 'https://backup-item.example.org/edital',
    updatedAt: '2026-12-19T10:00:00Z',
  };
  const mergedFromBase = {
    ...base,
    opportunities: [...base.opportunities, backupImported],
  };
  const result = mergeConcurrentLocalState(latest, base, mergedFromBase);
  assert.ok(result.opportunities.some((o) => o.id === 'opp-concurrent-tab2'));
  assert.ok(result.opportunities.some((o) => o.id === 'opp-from-backup'));
  assert.equal(
    result.opportunities.find((o) => o.id === base.opportunities[0].id)?.title,
    'Editada na Aba 2 durante preview',
  );
});

test('P02 SavedFilters: validates names, creates/updates/duplicates, matches, and sanitizes corrupt data', () => {
  const baseFilters = {
    group: 'academico' as const,
    eligibility: 'desconhecido' as const,
    stageBucket: 'all' as const,
    deadline: '7d' as const,
    query: 'bolsa',
    onlyRemote: true,
    onlyFree: true,
    onlyFavorites: false,
    archivedMode: 'ativas' as const,
    tag: 'pesquisa',
  };

  const emptyErr = validateSavedFilterName('   ', []);
  assert.equal(emptyErr.ok, false);

  const created = createSavedFilterRecord('  Remotas   urgentes ', baseFilters, 'prazo', []);
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.item.name, 'Remotas urgentes');
  assert.equal(filtersMatchSaved(baseFilters, 'prazo', created.item), true);
  assert.equal(filtersMatchSaved(baseFilters, 'titulo', created.item), false);

  const dupName = createSavedFilterRecord('remotas urgentes', baseFilters, 'prazo', created.next);
  assert.equal(dupName.ok, false);

  const duplicated = duplicateSavedFilterRecord(created.item.id, created.next);
  assert.equal(duplicated.ok, true);
  if (!duplicated.ok) return;
  assert.notEqual(duplicated.item.id, created.item.id);
  assert.ok(duplicated.item.name.includes('(cópia)'));

  const updated = updateSavedFilterRecord(
    created.item.id,
    'Bolsas 7 dias',
    { ...baseFilters, onlyFavorites: true },
    'prioridade',
    duplicated.next,
  );
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.equal(updated.item.name, 'Bolsas 7 dias');
  assert.equal(updated.item.filters.onlyFavorites, true);

  const sanitized = sanitizeSavedFilter({
    id: 'bad-1',
    name: 'Legacy',
    sortBy: 'INVALID_SORT',
    filters: { group: 'INVALID_GROUP', eligibility: 'confirmado', deadline: 'INVALID' },
  });
  assert.ok(sanitized);
  assert.equal(sanitized?.sortBy, 'prioridade');
  assert.equal(sanitized?.filters.group, 'all');
  assert.equal(sanitized?.filters.eligibility, 'confirmado');
  assert.equal(sanitized?.filters.deadline, 'all');
  assert.equal(sanitizeSavedFilter({ id: '', name: 'No ID' }), null);
});

test('P05 Markdown Export: escapes pipes/newlines and handles empty list safely', () => {
  const empty = generateOpportunitiesMarkdown([], '2026-12-20');
  assert.ok(empty.includes('_Nenhuma oportunidade selecionada para exportação._'));

  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const tricky = {
    ...seed.opportunities[0],
    title: 'Bolsa | Teste\nEspecial',
    notes: 'Linha 1\nLinha 2 | extra',
  };
  const md = generateOpportunitiesMarkdown([tricky], '2026-12-20', 'Lista Filtrada');
  assert.ok(md.includes('# Lista Filtrada'));
  assert.ok(md.includes('Bolsa \\| Teste Especial'));
  assert.ok(md.includes('Linha 1 Linha 2 \\| extra'));
  assert.ok(md.includes(`Fonte oficial:** ${tricky.url}`));
});

test('URL comparison preserves internal slashes and strips long trailing runs', () => {
  const raw = 'https://www.example.org/path//item' + '/'.repeat(16000) + '?utm_source=campaign';
  assert.equal(normalizeUrl(raw), 'https://example.org/path//item');
  assert.equal(extractDomainLabel(raw), 'example.org/path//item');
  assert.equal(extractDomainLabel('https://example.org////'), 'example.org');
});

test('Saved application replaces only its own row without restoring a removed record', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const original = seed.applications[0];
  const other = { ...original, id: 'another-application' };
  const saved = { ...original, tasks: [] };
  const data = { ...seed, applications: [other, original] };
  const result = replaceExistingApplication(data, saved);
  assert.equal(result.applications[0], other);
  assert.equal(result.applications[1], saved);
  assert.equal(data.applications[1], original);
  assert.equal(result.opportunities, data.opportunities);
  const removed = { ...data, applications: [other] };
  assert.deepEqual(replaceExistingApplication(removed, saved), removed);
});
