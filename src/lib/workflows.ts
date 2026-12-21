import type {
  ApplicationItem,
  ApplicationStage,
  ApplicationTask,
  Competency,
  EligibilityCriterion,
  Opportunity,
  OpportunityGroup,
  ViewRoute,
} from '../types';
import {
  APPLICATION_STAGE_LABELS,
  daysUntil,
  ELIGIBILITY_LABELS,
  evaluateEligibility,
  formatDateBr,
  GROUP_LABELS,
  isApplicationInProgress,
  isStaleVerification,
  searchKey,
} from './domain';

/* ============================================================================
 * 1. READY CRITERIA TEMPLATES BY NOTICE TYPE + SAFE CLONING
 * ============================================================================ */

export interface CriteriaTemplatePreset {
  id: string;
  label: string;
  group: OpportunityGroup;
  description: string;
  criteria: Array<{
    label: string;
    required: boolean;
    evidenceHint: string;
  }>;
}

/**
 * Curated evidence-first criteria templates by notice type.
 * Every generated criterion starts as "desconhecido" so eligibility is never auto-confirmed.
 */
export const CRITERIA_TEMPLATE_PRESETS: CriteriaTemplatePreset[] = [
  {
    id: 'pos-academica',
    label: 'Pós-graduação / Edital acadêmico',
    group: 'academico',
    description: 'Titulação, modalidade 100% remota, gratuidade e carga horária.',
    criteria: [
      {
        label: 'Titulação ou formação prévia exigida no edital',
        required: true,
        evidenceHint: 'Conferir seção de requisitos acadêmicos no edital oficial.',
      },
      {
        label: 'Modalidade 100% remota (sem encontros presenciais obrigatórios)',
        required: true,
        evidenceHint: 'Validar ausência de provas ou aulas presenciais obrigatórias.',
      },
      {
        label: 'Inscrição e curso gratuitos (R$ 0 ou isenção confirmada)',
        required: true,
        evidenceHint: 'Checar taxa de inscrição e mensalidades no edital.',
      },
      {
        label: 'Calendário e carga horária semanal compatíveis',
        required: false,
        evidenceHint: 'Verificar cronograma de aulas e entregas.',
      },
    ],
  },
  {
    id: 'bolsa-mentoria',
    label: 'Mentoria / Bolsa remota (Tech / Open Source)',
    group: 'carreira',
    description: 'Residência/vínculo, bolsa confirmada, dedicação e pré-requisitos.',
    criteria: [
      {
        label: 'Elegibilidade de país/residência e vínculo estudantil ou profissional',
        required: true,
        evidenceHint: 'Confirmar regras de elegibilidade para residentes no Brasil.',
      },
      {
        label: 'Participação 100% remota confirmada',
        required: true,
        evidenceHint: 'Verificar fuso horário e formato das reuniões.',
      },
      {
        label: 'Valor da bolsa ou remuneração e forma de pagamento confirmados',
        required: true,
        evidenceHint: 'Confirmar valor, moeda e critérios de liberação.',
      },
      {
        label: 'Dedicação semanal e pré-requisitos técnicos compatíveis',
        required: false,
        evidenceHint: 'Revisar stack exigida e horas semanais.',
      },
    ],
  },
  {
    id: 'vaga-carreira',
    label: 'Vaga / Programa de carreira remoto',
    group: 'carreira',
    description: 'Trabalho remoto no Brasil, faixa salarial, requisitos obrigatórios.',
    criteria: [
      {
        label: 'Contratação 100% remota válida para o Brasil',
        required: true,
        evidenceHint: 'Confirmar política de trabalho remoto e modalidade (CLT/PJ/contractor).',
      },
      {
        label: 'Requisitos obrigatórios de experiência e idioma atendidos',
        required: true,
        evidenceHint: 'Comparar requisitos obrigatórios com evidências atuais.',
      },
      {
        label: 'Faixa salarial ou remuneração compatível confirmada',
        required: false,
        evidenceHint: 'Registrar faixa salarial informada na fonte.',
      },
      {
        label: 'Processo seletivo gratuito e sem custos ao candidato',
        required: true,
        evidenceHint: 'Confirmar ausência de taxas ou cobranças.',
      },
    ],
  },
  {
    id: 'beneficio-estudantil',
    label: 'Benefício educacional / Isenção',
    group: 'beneficios',
    description: 'Comprovação aceita, renovação, gratuidade e restrições.',
    criteria: [
      {
        label: 'Documento de comprovação (matrícula/e-mail/CadÚnico) aceito',
        required: true,
        evidenceHint: 'Checar lista oficial de documentos aceitos.',
      },
      {
        label: 'Gratuidade integral sem cobrança automática oculta',
        required: true,
        evidenceHint: 'Verificar se exige cartão de crédito ou renovação paga.',
      },
      {
        label: 'Prazo de solicitação e ciclo de renovação identificados',
        required: true,
        evidenceHint: 'Registrar data limite separada do edital principal.',
      },
      {
        label: 'Disponibilidade válida para instituição e região no Brasil',
        required: false,
        evidenceHint: 'Validar restrições geográficas ou institucionais.',
      },
    ],
  },
];

export function buildCriteriaFromTemplate(
  templateId: string,
  existingCriteria: EligibilityCriterion[] = [],
): EligibilityCriterion[] {
  const preset = CRITERIA_TEMPLATE_PRESETS.find((t) => t.id === templateId);
  if (!preset) return [];
  const existingKeys = new Set(existingCriteria.map((c) => searchKey(c.label)));
  const stamp = Date.now();
  const created: EligibilityCriterion[] = [];
  preset.criteria.forEach((item, idx) => {
    const key = searchKey(item.label);
    if (existingKeys.has(key)) return;
    existingKeys.add(key);
    created.push({
      id: `crit-tpl-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      label: item.label,
      required: item.required,
      status: 'desconhecido',
      evidence: item.evidenceHint,
    });
  });
  return created;
}

export function cloneCriteriaForDuplicate(
  criteria: EligibilityCriterion[],
): EligibilityCriterion[] {
  const stamp = Date.now();
  return criteria.map((c, idx) => ({
    id: `crit-dup-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    label: c.label,
    required: c.required,
    status: 'desconhecido',
    evidence: 'Revalidar na nova edição ou fonte oficial.',
  }));
}

/* ============================================================================
 * 2. GLOBAL COMMAND PALETTE SEARCH (Ctrl+K)
 * ============================================================================ */

export type GlobalSearchKind =
  | 'action'
  | 'route'
  | 'opportunity'
  | 'application'
  | 'task'
  | 'competency';

export interface GlobalSearchItem {
  id: string;
  kind: GlobalSearchKind;
  title: string;
  subtitle: string;
  badge?: string;
  route?: ViewRoute;
  opportunityId?: string;
  applicationId?: string;
  competencyId?: string;
  actionId?: 'create-opportunity' | 'weekly-review' | 'toggle-theme' | 'open-shortcuts' | 'open-backup';
}

const STATIC_ACTIONS: Array<GlobalSearchItem & { keywords: string }> = [
  {
    id: 'act-new-opp',
    kind: 'action',
    title: 'Nova oportunidade',
    subtitle: 'Abrir formulário completo para cadastrar oportunidade',
    badge: 'Ação',
    actionId: 'create-opportunity',
    keywords: 'criar cadastrar adicionar edital bolsa vaga',
  },
  {
    id: 'act-weekly-review',
    kind: 'action',
    title: 'Iniciar revisão semanal guiada',
    subtitle: 'Percorrer prazos críticos, elegibilidade pendente, verificações e tarefas',
    badge: 'Painel',
    actionId: 'weekly-review',
    keywords: 'revisao semanal pendencias checklist painel',
  },
  {
    id: 'act-backup',
    kind: 'action',
    title: 'Backup JSON e exportação local',
    subtitle: 'Ir para Configurações para baixar ou restaurar backup v1',
    badge: 'Dados',
    actionId: 'open-backup',
    keywords: 'backup json exportar restaurar csv configuracoes',
  },
  {
    id: 'act-theme',
    kind: 'action',
    title: 'Alternar tema (Claro / Escuro / Sistema)',
    subtitle: 'Mudar a aparência mantendo todos os dados locais',
    badge: 'Tema',
    actionId: 'toggle-theme',
    keywords: 'tema escuro claro sistema aparencia dark light',
  },
  {
    id: 'act-shortcuts',
    kind: 'action',
    title: 'Abrir guia de atalhos de teclado',
    subtitle: 'Consultar atalhos Ctrl+K, C, / e ?',
    badge: 'Ajuda',
    actionId: 'open-shortcuts',
    keywords: 'atalhos ajuda teclado shortcuts ?',
  },
];

const STATIC_ROUTES: Array<GlobalSearchItem & { keywords: string }> = [
  {
    id: 'route-gerenciamento',
    kind: 'route',
    title: 'Gerenciamento',
    subtitle: 'Painel principal, captura rápida e fila semanal priorizada',
    badge: 'Tela',
    route: 'gerenciamento',
    keywords: 'inicio dashboard painel gerenciamento',
  },
  {
    id: 'route-oportunidades',
    kind: 'route',
    title: 'Oportunidades',
    subtitle: 'Lista completa, filtros de elegibilidade, comparação e duplicatas',
    badge: 'Tela',
    route: 'oportunidades',
    keywords: 'lista oportunidades academico carreira beneficios',
  },
  {
    id: 'route-candidaturas',
    kind: 'route',
    title: 'Candidaturas',
    subtitle: 'Quadro por etapas, funil de conversão, documentos e tarefas',
    badge: 'Tela',
    route: 'candidaturas',
    keywords: 'envios quadro kanban candidaturas documentos funil',
  },
  {
    id: 'route-competencias',
    kind: 'route',
    title: 'Competências e Evidências',
    subtitle: 'Matriz de domínio, lacunas abertas e links de comprovação',
    badge: 'Tela',
    route: 'competencias',
    keywords: 'competencias habilidades lacunas evidencias',
  },
  {
    id: 'route-calendario',
    kind: 'route',
    title: 'Calendário e ICS',
    subtitle: 'Prazos por proximidade, visão mensal/semanal e exportação .ics',
    badge: 'Tela',
    route: 'calendario',
    keywords: 'agenda calendario prazos ics',
  },
  {
    id: 'route-configuracoes',
    kind: 'route',
    title: 'Configurações, Critérios e Backup',
    subtitle: 'Perfil de elegibilidade, pesos da prioridade e backup JSON',
    badge: 'Tela',
    route: 'configuracoes',
    keywords: 'configuracoes perfil pesos backup armazenamento',
  },
];

function scoreMatch(queryKey: string, primaryText: string, secondaryText: string): number {
  if (!queryKey) return 1;
  const p = searchKey(primaryText);
  const s = searchKey(secondaryText);
  if (p === queryKey) return 120;
  if (p.startsWith(queryKey)) return 95;
  if (p.includes(queryKey)) return 70;
  const tokens = queryKey.split(' ').filter(Boolean);
  if (tokens.length > 1 && tokens.every((t) => p.includes(t) || s.includes(t))) {
    return 55;
  }
  if (s.includes(queryKey)) return 40;
  return 0;
}

export function searchGlobalPlanbook(params: {
  query: string;
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  limit?: number;
}): GlobalSearchItem[] {
  const { query, opportunities, applications, competencies, limit = 18 } = params;
  const q = searchKey(query);

  if (!q) {
    // Empty query shows top quick actions + top routes + up to 4 recent active opportunities
    const activeOpps: GlobalSearchItem[] = opportunities
      .filter((o) => !o.archived)
      .slice(0, 4)
      .map((o) => {
        const elig = evaluateEligibility(o.criteria);
        return {
          id: `opp-${o.id}`,
          kind: 'opportunity',
          title: o.title,
          subtitle: `${GROUP_LABELS[o.group]} · ${o.sourceLabel} · Prazo ${formatDateBr(o.deadline)}`,
          badge: ELIGIBILITY_LABELS[elig.status],
          opportunityId: o.id,
        };
      });
    return [
      ...STATIC_ACTIONS.map(({ keywords: _k, ...item }) => item),
      ...activeOpps,
      ...STATIC_ROUTES.map(({ keywords: _k, ...item }) => item),
    ].slice(0, limit);
  }

  const scored: Array<{ score: number; item: GlobalSearchItem }> = [];

  for (const act of STATIC_ACTIONS) {
    const score = scoreMatch(q, act.title, `${act.subtitle} ${act.keywords}`);
    if (score > 0) {
      const { keywords: _k, ...item } = act;
      scored.push({ score: score + 5, item });
    }
  }

  for (const rt of STATIC_ROUTES) {
    const score = scoreMatch(q, rt.title, `${rt.subtitle} ${rt.keywords}`);
    if (score > 0) {
      const { keywords: _k, ...item } = rt;
      scored.push({ score: score + 2, item });
    }
  }

  for (const opp of opportunities) {
    const secondary = [
      opp.sourceLabel,
      GROUP_LABELS[opp.group],
      (opp.tags || []).join(' '),
      opp.remunerationText,
      opp.notes,
      opp.archived ? 'arquivada' : 'ativa',
    ].join(' ');
    const score = scoreMatch(q, opp.title, secondary);
    if (score > 0) {
      const elig = evaluateEligibility(opp.criteria);
      scored.push({
        score: score + (opp.archived ? 0 : 12),
        item: {
          id: `opp-${opp.id}`,
          kind: 'opportunity',
          title: opp.title,
          subtitle: `${GROUP_LABELS[opp.group]} · ${opp.sourceLabel}${opp.deadline ? ` · ${formatDateBr(opp.deadline)}` : ''}`,
          badge: opp.archived ? 'Arquivada' : ELIGIBILITY_LABELS[elig.status],
          opportunityId: opp.id,
        },
      });
    }
  }

  for (const app of applications) {
    const stageLabel = APPLICATION_STAGE_LABELS[app.stage] || app.stage;
    const secondary = [
      stageLabel,
      app.sourceLabel,
      app.nextStep,
      app.notes,
      (app.requiredDocs || []).join(' '),
    ].join(' ');
    const score = scoreMatch(q, app.title, secondary);
    if (score > 0) {
      scored.push({
        score: score + 8,
        item: {
          id: `app-${app.id}`,
          kind: 'application',
          title: app.title,
          subtitle: `${stageLabel}${app.nextStep ? ` · ${app.nextStep}` : ''}`,
          badge: 'Candidatura',
          route: 'candidaturas',
          applicationId: app.id,
        },
      });
    }

    for (const task of app.tasks) {
      const tScore = scoreMatch(q, task.label, `${app.title} ${task.category || ''}`);
      if (tScore > 0) {
        scored.push({
          score: tScore + (task.done ? 0 : 6),
          item: {
            id: `task-${app.id}-${task.id}`,
            kind: 'task',
            title: task.label,
            subtitle: `Candidatura: ${app.title}${task.dueDate ? ` · ${formatDateBr(task.dueDate)}` : ''}`,
            badge: task.done ? 'Concluída' : 'Tarefa',
            route: 'candidaturas',
            applicationId: app.id,
          },
        });
      }
    }
  }

  for (const comp of competencies) {
    const secondary = [comp.level || '', comp.evidence, comp.goal, comp.status].join(' ');
    const score = scoreMatch(q, comp.name, secondary);
    if (score > 0) {
      scored.push({
        score: score + 6,
        item: {
          id: `comp-${comp.id}`,
          kind: 'competency',
          title: comp.name,
          subtitle: `${comp.status === 'comprovada' ? 'Comprovada' : 'Lacuna'}${comp.goal ? ` · ${comp.goal}` : ''}`,
          badge: `${typeof comp.planProgress === 'number' ? comp.planProgress : comp.status === 'comprovada' ? 100 : 0}%`,
          route: 'competencias',
          competencyId: comp.id,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title, 'pt-BR'));
  return scored.slice(0, limit).map((s) => s.item);
}

/* ============================================================================
 * 3. GUIDED WEEKLY REVIEW QUEUE
 * ============================================================================ */

export type WeeklyReviewBucketKey =
  | 'deadlines'
  | 'eligibility'
  | 'stale'
  | 'tasks'
  | 'competencies';

export interface WeeklyReviewSummary {
  deadlines: Array<{ opp: Opportunity; daysLeft: number }>;
  pendingEligibility: Array<{ opp: Opportunity; pendingCount: number }>;
  staleVerifications: Opportunity[];
  pendingTasks: Array<{ app: ApplicationItem; task: ApplicationTask }>;
  openCompetencies: Competency[];
  totalPendingCount: number;
  allClear: boolean;
}

export function buildWeeklyReviewSummary(
  opportunities: Opportunity[],
  applications: ApplicationItem[],
  competencies: Competency[],
  todayIso: string,
): WeeklyReviewSummary {
  const activeOpps = opportunities.filter((o) => !o.archived);

  const deadlines: Array<{ opp: Opportunity; daysLeft: number }> = [];
  const pendingEligibility: Array<{ opp: Opportunity; pendingCount: number }> = [];
  const staleVerifications: Opportunity[] = [];

  for (const opp of activeOpps) {
    const mainDays = daysUntil(opp.deadline, todayIso);
    const benefitDays = opp.benefitDeadline ? daysUntil(opp.benefitDeadline, todayIso) : null;
    const soonest =
      mainDays !== null && benefitDays !== null
        ? Math.min(mainDays, benefitDays)
        : mainDays ?? benefitDays;
    if (soonest !== null && soonest <= 7) {
      deadlines.push({ opp, daysLeft: soonest });
    }

    const elig = evaluateEligibility(opp.criteria);
    if (elig.status === 'desconhecido') {
      const pendingCount = opp.criteria.filter((c) => c.required && c.status !== 'confirmado').length;
      pendingEligibility.push({ opp, pendingCount: Math.max(1, pendingCount) });
    }

    if (isStaleVerification(opp.verifiedAt, todayIso)) {
      staleVerifications.push(opp);
    }
  }

  deadlines.sort((a, b) => a.daysLeft - b.daysLeft);

  const pendingTasks: Array<{ app: ApplicationItem; task: ApplicationTask }> = [];
  for (const app of applications) {
    if (!isApplicationInProgress(app.stage)) continue;
    for (const task of app.tasks) {
      if (!task.done) pendingTasks.push({ app, task });
    }
  }
  pendingTasks.sort((a, b) => (a.task.dueDate || '9999-12-31').localeCompare(b.task.dueDate || '9999-12-31'));

  const openCompetencies = competencies
    .filter((c) => c.status === 'lacuna')
    .sort((a, b) => (a.targetDate || '9999-12-31').localeCompare(b.targetDate || '9999-12-31'));

  const totalPendingCount =
    deadlines.length +
    pendingEligibility.length +
    staleVerifications.length +
    pendingTasks.length +
    openCompetencies.length;

  return {
    deadlines,
    pendingEligibility,
    staleVerifications,
    pendingTasks,
    openCompetencies,
    totalPendingCount,
    allClear: totalPendingCount === 0,
  };
}

/* ============================================================================
 * 4. REUSABLE STANDARD DOCUMENTS CHECKLIST
 * ============================================================================ */

export const REUSABLE_DOCS_STORAGE_KEY = 'op_reusable_docs_v1' as const;

export const STANDARD_DOCUMENT_PRESETS: readonly string[] = [
  'Currículo atualizado (PT/EN)',
  'Comprovante de matrícula ou vínculo ativo',
  'Histórico acadêmico atualizado',
  'Carta de motivação / apresentação',
  'Portfólio ou repositório público de código',
  'Documento de identidade e comprovante de residência',
  'Comprovante de envio / protocolo de inscrição',
];

export function readCustomReusableDocs(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(REUSABLE_DOCS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is string => typeof x === 'string')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 40);
  } catch {
    return [];
  }
}

export function saveCustomReusableDocs(docs: string[]): string[] {
  const seen = new Set<string>(STANDARD_DOCUMENT_PRESETS.map((d) => searchKey(d)));
  const clean: string[] = [];
  for (const item of docs) {
    const trimmed = item.trim().slice(0, 120);
    if (!trimmed) continue;
    const k = searchKey(trimmed);
    if (seen.has(k)) continue;
    seen.add(k);
    clean.push(trimmed);
    if (clean.length >= 40) break;
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(REUSABLE_DOCS_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }
  return clean;
}

export function mergeDocumentsIntoText(existingText: string, docsToAdd: string[]): string {
  const existing = existingText
    .split(/\n|;/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set(existing.map((s) => searchKey(s)));
  const merged = [...existing];
  for (const doc of docsToAdd) {
    const clean = doc.trim();
    if (!clean) continue;
    const key = searchKey(clean);
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
  }
  return merged.join('\n');
}

export function buildTasksFromDocuments(
  existingTasks: ApplicationTask[],
  docsToAdd: string[],
): ApplicationTask[] {
  const seen = new Set(existingTasks.map((t) => searchKey(t.label)));
  const stamp = Date.now();
  const created: ApplicationTask[] = [];
  docsToAdd.forEach((doc, idx) => {
    const clean = doc.trim();
    if (!clean) return;
    const label = `Preparar documento: ${clean}`;
    if (seen.has(searchKey(label)) || seen.has(searchKey(clean))) return;
    seen.add(searchKey(label));
    created.push({
      id: `doc-task-${stamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      label,
      done: false,
      category: 'documentacao',
    });
  });
  return created;
}

/* ============================================================================
 * 5. APPLICATION CONVERSION FUNNEL ANALYTICS
 * ============================================================================ */

export interface FunnelStepMetric {
  key: 'triagem' | 'preparacao' | 'enviada' | 'entrevista' | 'aprovada';
  label: string;
  count: number;
  pctOfTotal: number;
  conversionFromPrevPct: number | null;
}

export interface ApplicationConversionFunnel {
  total: number;
  activeCount: number;
  discardedCount: number;
  steps: FunnelStepMetric[];
  submissionRatePct: number;
  approvalRatePct: number;
}

const STAGE_PROGRESS_RANK: Record<ApplicationStage, number> = {
  triagem: 0,
  interesse: 0,
  preparacao: 1,
  documentacao_pendente: 1,
  submetida: 2,
  enviada: 2,
  em_analise: 2,
  entrevista: 3,
  resultado: 2,
  aprovada: 4,
  reprovada: -1,
  cancelada: -1,
  arquivada: -1,
};

function getHighestFunnelRank(app: ApplicationItem): number {
  let maxRank = STAGE_PROGRESS_RANK[app.stage] ?? 0;
  if (app.history && app.history.length > 0) {
    for (const h of app.history) {
      const rank = STAGE_PROGRESS_RANK[h.stage];
      if (typeof rank === 'number' && rank > maxRank) {
        maxRank = rank;
      }
    }
  }
  return maxRank < 0 && app.stage !== 'cancelada' && app.stage !== 'arquivada' ? 0 : maxRank;
}

export function buildApplicationConversionFunnel(
  applications: ApplicationItem[],
): ApplicationConversionFunnel {
  const total = applications.length;
  let activeCount = 0;
  let discardedCount = 0;
  const reachedCounts = [0, 0, 0, 0, 0];

  for (const app of applications) {
    if (isApplicationInProgress(app.stage)) activeCount += 1;
    if (
      app.stage === 'reprovada' ||
      app.stage === 'cancelada' ||
      app.stage === 'arquivada'
    ) {
      discardedCount += 1;
    }

    const highest = getHighestFunnelRank(app);
    for (let rank = 0; rank <= highest && rank < reachedCounts.length; rank += 1) {
      reachedCounts[rank] += 1;
    }
  }

  const definitions: Array<{ key: FunnelStepMetric['key']; label: string }> = [
    { key: 'triagem', label: 'Interesse / Triagem' },
    { key: 'preparacao', label: 'Preparação e docs' },
    { key: 'enviada', label: 'Enviada / Análise' },
    { key: 'entrevista', label: 'Entrevista' },
    { key: 'aprovada', label: 'Aprovada' },
  ];

  const steps: FunnelStepMetric[] = definitions.map((def, idx) => {
    const count = reachedCounts[idx];
    const pctOfTotal = total > 0 ? Math.round((count / total) * 100) : 0;
    const prevCount = idx > 0 ? reachedCounts[idx - 1] : null;
    const conversionFromPrevPct =
      prevCount !== null
        ? prevCount > 0
          ? Math.round((count / prevCount) * 100)
          : 0
        : null;
    return {
      key: def.key,
      label: def.label,
      count,
      pctOfTotal,
      conversionFromPrevPct,
    };
  });

  const submissionRatePct = total > 0 ? Math.round((reachedCounts[2] / total) * 100) : 0;
  const approvalRatePct = total > 0 ? Math.round((reachedCounts[4] / total) * 100) : 0;

  return {
    total,
    activeCount,
    discardedCount,
    steps,
    submissionRatePct,
    approvalRatePct,
  };
}
