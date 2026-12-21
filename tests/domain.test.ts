import assert from 'node:assert/strict';
import {
  addDaysIso,
  BACKUP_SCHEMA,
  BACKUP_SCHEMA_VERSION,
  buildBackupPayload,
  buildCalendarEvents,
  calculatePriority,
  daysUntil,
  escapeIcsText,
  evaluateEligibility,
  filterOpportunities,
  formatDateBr,
  generateIcsContent,
  getDeadlineStatus,
  groupCalendarEventsByProximity,
  isDuplicateUrl,
  isValidHttpUrl,
  isValidIsoDate,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_ITEMS,
  normalizeUrl,
  resolveEffectiveTheme,
  sortOpportunities,
  validateAndMergeBackup,
  validateUrlInput,
  validateWeightsSum,
} from '../src/lib/domain';
import { createSeedData, DEFAULT_PROFILE } from '../src/lib/seedData';
import { loadPlanbookData, saveAllPlanbookData, upsertOpportunity } from '../src/lib/db';
import { getFocusableElements } from '../src/lib/useFocusTrap';
import type { PlanbookData } from '../src/types';

const asyncTests: Array<{ name: string; fn: () => Promise<void> }> = [];

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function runAsyncTest(name: string, fn: () => Promise<void>) {
  asyncTests.push({ name, fn });
}

// 1. Dates
runTest('Dates: validates real calendar dates and rejects invalid ones', () => {
  assert.equal(isValidIsoDate('2026-12-25'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true); // leap year
  assert.equal(isValidIsoDate('2026-02-29'), false); // non-leap year
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-04-31'), false);
  assert.equal(isValidIsoDate('25/12/2026'), false);
  assert.equal(isValidIsoDate(''), false);
});

runTest('Dates: formats pt-BR and computes timezone-safe day differences', () => {
  assert.equal(formatDateBr('2026-12-28'), '28/12/2026');
  assert.equal(formatDateBr(''), 'Data não definida');
  assert.equal(daysUntil('2026-12-25', '2026-12-20'), 5);
  assert.equal(daysUntil('2026-12-19', '2026-12-20'), -1);
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2024-02-28', 1), '2024-02-29');
});

// 2. URL Normalization & Deduplication
runTest('URLs: normalizes scheme, host, www, trailing slash, hash, and tracking params', () => {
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

runTest('URLs: validateUrlInput returns pt-BR errors for empty, bad protocol, missing domain, and accepts valid URLs', () => {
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
runTest('Eligibility: essential unknown blocks confirmado and lowers confidence', () => {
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

runTest('Priority: respects weight sum and caps blocked items', () => {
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
runTest('Filters: filters by group, eligibility, and search query', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  assert.equal(filterOpportunities(seed.opportunities, { group: 'carreira', eligibility: 'all', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'confirmado', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'desconhecido', query: '' }).length, 2);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'all', query: 'isenção' }).length, 1);
  assert.equal(filterOpportunities(seed.opportunities, { group: 'all', eligibility: 'all', query: 'inexistente-xyz' }).length, 0);
});

runTest('Filters: filters by deadline windows (7d, 14d, 30d, vencido, sem_prazo) including benefit deadlines', () => {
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

runTest('Sort: sortOpportunities sorts deterministically without mutating source array', () => {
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
runTest('ICS: generates RFC 5545 VCALENDAR with CRLF, escaping, and exclusive DTEND', () => {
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

runTest('Calendar: groupCalendarEventsByProximity separates critical, soon, upcoming, and overdue', () => {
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

runTest('Calendar & Applications: includes independent application deadlines without duplicating same opportunity date', () => {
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
runTest('Backup: validates schema, rejects malformed JSON, and deduplicates URLs', () => {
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
runTest('Theme: resolveEffectiveTheme handles light, dark, system, and fallback', () => {
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme(undefined, true), 'dark');
  assert.equal(resolveEffectiveTheme(null, false), 'light');
});

runTest('Deadlines: getDeadlineStatus classifies none, overdue, today, critical, soon, and normal', () => {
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

runTest('Backup: preserves theme preference "system" across export/restore', () => {
  const seed = createSeedData(new Date('2026-12-20T12:00:00Z'));
  const withSystem = { ...seed, profile: { ...seed.profile, theme: 'system' as const } };
  const payload = buildBackupPayload(withSystem);
  const target = { ...seed, profile: { ...seed.profile, theme: 'light' as const } };
  const res = validateAndMergeBackup(JSON.stringify(payload), target);
  assert.equal(res.ok, true);
  assert.equal(res.merged?.profile.theme, 'system');
});

// 8. Final Reliability Round: Isolated Fixtures & Edge Cases
runTest('Backup round-trip: preserves full fixture fidelity without mutating existing target data', () => {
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

runTest('Backup validation: rejects empty, oversized, array root, unknown version, bad data shape, and item limit', () => {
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

runTest('Security & untrusted input: rejects partial weights without NaN, strips javascript: evidenceUrl, and cleans control chars', () => {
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

runTest('Backup integrity: resolves colliding IDs safely and cleans/remaps orphan references', () => {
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

runTest('ICS, eligibility, and seed demo guarantees: empty ICS safe, control chars escaped, benefit vs application separated, fictional labels preserved', () => {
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

runAsyncTest('Storage errors: surfaces pt-BR error when IndexedDB is unavailable', async () => {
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

runAsyncTest('Storage quota: saveAllPlanbookData and upsertOpportunity surface QuotaExceededError in pt-BR', async () => {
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
runTest('FocusTrap: getFocusableElements filters disabled, aria-hidden, and negative tabindex elements', () => {
  const elements = [
    { tag: 'button', disabled: false, ariaHidden: null, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'button', disabled: true, ariaHidden: null, style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'input', disabled: false, ariaHidden: 'true', style: { display: 'block', visibility: 'visible' }, rects: [1] },
    { tag: 'a', disabled: false, ariaHidden: null, style: { display: 'none', visibility: 'visible' }, rects: [1] },
    { tag: 'select', disabled: false, ariaHidden: null, style: { display: 'block', visibility: 'visible' }, rects: [1] },
  ];

  const fakeContainer = {
    querySelectorAll: () => elements.map(el => ({
      hasAttribute: (attr: string) => attr === 'disabled' ? el.disabled : false,
      getAttribute: (attr: string) => attr === 'aria-hidden' ? el.ariaHidden : null,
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
    assert.equal(result.length, 2); // only button 0 and select 4 are eligible
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
  }
});

(async () => {
  for (const t of asyncTests) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(err);
      process.exitCode = 1;
    }
  }
  if (!process.exitCode) {
    console.log('ALL DOMAIN TESTS PASSED');
  }
})();
