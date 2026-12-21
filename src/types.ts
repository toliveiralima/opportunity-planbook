export type OpportunityGroup = 'academico' | 'carreira' | 'beneficios';

export type CriterionStatus = 'confirmado' | 'desconhecido' | 'incompativel';

export type RemunerationStatus = 'confirmada' | 'estimada' | 'desconhecida';

export type ApplicationStage = 'triagem' | 'preparacao' | 'submetida' | 'resultado';

export type CompetencyStatus = 'comprovada' | 'lacuna';

export type EffortLevel = 'baixo' | 'medio' | 'alto';

export type ViewRoute =
  | 'gerenciamento'
  | 'oportunidades'
  | 'candidaturas'
  | 'calendario'
  | 'competencias'
  | 'configuracoes';

export interface EligibilityCriterion {
  id: string;
  label: string;
  required: boolean;
  status: CriterionStatus;
  evidence: string;
  source?: string;
  verifiedAt?: string; // YYYY-MM-DD
}

export interface Opportunity {
  id: string;
  title: string;
  group: OpportunityGroup;
  url: string;
  normalizedUrl: string;
  sourceLabel: string;
  verifiedAt: string; // YYYY-MM-DD
  deadline: string; // YYYY-MM-DD (or empty string if unknown)
  benefitDeadline?: string; // YYYY-MM-DD (independent deadline for benefit/waiver)
  benefitLabel?: string;
  isRemote: boolean | null; // true = 100% remoto, false = presencial/híbrido, null = desconhecido
  isFree: boolean | null; // true = gratuito (R$ 0), false = pago, null = desconhecido
  remunerationText: string;
  remunerationStatus: RemunerationStatus;
  effort: EffortLevel;
  valueLevel: 1 | 2 | 3 | 4 | 5; // 1 = baixo, 5 = alto
  compatibilityLevel: 1 | 2 | 3 | 4 | 5;
  notes: string;
  isExample: boolean;
  criteria: EligibilityCriterion[];
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface ApplicationTask {
  id: string;
  label: string;
  done: boolean;
  dueDate?: string; // YYYY-MM-DD
  category?: string;
}

export interface ApplicationItem {
  id: string;
  opportunityId: string;
  title: string;
  sourceLabel: string;
  deadline: string; // YYYY-MM-DD (independent from opportunity if edited)
  stage: ApplicationStage;
  nextStep: string;
  tasks: ApplicationTask[];
  notes: string;
  updatedAt: string; // ISO timestamp
}

export interface Competency {
  id: string;
  name: string;
  status: CompetencyStatus;
  evidence: string;
  evidenceUrl?: string;
  verifiedAt?: string; // YYYY-MM-DD
  linkedOpportunityIds: string[];
  notes?: string;
  updatedAt: string;
}

export interface PriorityWeights {
  prazo: number;
  compatibilidade: number;
  valor: number;
  esforco: number;
  confianca: number;
}

export type ThemePreference = 'light' | 'dark' | 'system';

export interface EligibilityProfile {
  requireRemote: boolean;
  preferFree: boolean;
  preferPaid: boolean;
  weights: PriorityWeights;
  theme: ThemePreference;
}

export interface PlanbookData {
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  profile: EligibilityProfile;
}

export interface BackupPayload {
  schema: 'opportunity-planbook-v1';
  schemaVersion: 1;
  exportedAt: string;
  data: PlanbookData;
}

export interface EligibilitySummary {
  status: CriterionStatus;
  confidence: 'alta' | 'media' | 'baixa';
  unknownRequiredCount: number;
  incompatibleRequiredCount: number;
  confirmedRequiredCount: number;
  totalRequiredCount: number;
  reason: string;
}

export interface PriorityBreakdown {
  score: number;
  blocked: boolean;
  confidence: 'alta' | 'media' | 'baixa';
  components: {
    prazo: number;
    compatibilidade: number;
    valor: number;
    esforco: number;
    confianca: number;
  };
  explanation: string;
}

export interface CalendarEventItem {
  id: string;
  opportunityId?: string;
  title: string;
  date: string; // YYYY-MM-DD
  kind: 'beneficio' | 'candidatura' | 'tarefa';
  statusLabel: string;
  description: string;
  tone: 'warning' | 'success' | 'neutral';
}

export type DeadlineFilter = 'all' | '7d' | '14d' | '30d' | 'vencido' | 'sem_prazo';

export type OpportunitySort = 'prioridade' | 'prazo' | 'titulo' | 'verificado';

export type ApplicationsViewMode = 'board' | 'list';

export interface FormErrorItem {
  fieldId: string;
  message: string;
}

export interface OpportunityFilters {
  group: 'all' | OpportunityGroup;
  eligibility: 'all' | CriterionStatus;
  deadline?: DeadlineFilter;
  query: string;
  onlyRemote?: boolean;
  onlyFree?: boolean;
}
