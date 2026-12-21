export type OpportunityGroup = 'academico' | 'carreira' | 'beneficios';

export type CriterionStatus = 'confirmado' | 'desconhecido' | 'incompativel';

export type RemunerationStatus = 'confirmada' | 'estimada' | 'desconhecida';

/**
 * Full application workflow stages.
 * Legacy keys ('triagem', 'preparacao', 'submetida', 'resultado') are preserved
 * for full backward compatibility with existing IndexedDB records and v1 backups.
 */
export type ApplicationStage =
  | 'triagem'
  | 'interesse'
  | 'preparacao'
  | 'documentacao_pendente'
  | 'submetida'
  | 'enviada'
  | 'em_analise'
  | 'entrevista'
  | 'resultado'
  | 'aprovada'
  | 'reprovada'
  | 'cancelada'
  | 'arquivada';

export type CompetencyStatus = 'comprovada' | 'lacuna';

export type CompetencyLevel = 'iniciante' | 'intermediario' | 'avancado' | 'especialista';

export type EffortLevel = 'baixo' | 'medio' | 'alto';

export type ViewRoute =
  | 'gerenciamento'
  | 'oportunidades'
  | 'candidaturas'
  | 'calendario'
  | 'competencias'
  | 'configuracoes';

export interface ChangeHistoryEntry {
  at: string; // ISO timestamp
  summary: string;
}

export interface ApplicationHistoryEntry {
  at: string; // ISO timestamp
  stage: ApplicationStage;
  note?: string;
}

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
  costsText?: string;
  requiredDocs?: string[];
  tags?: string[];
  favorite?: boolean;
  archived?: boolean;
  effort: EffortLevel;
  valueLevel: 1 | 2 | 3 | 4 | 5; // 1 = baixo, 5 = alto
  compatibilityLevel: 1 | 2 | 3 | 4 | 5;
  notes: string;
  isExample: boolean;
  criteria: EligibilityCriterion[];
  changeHistory?: ChangeHistoryEntry[];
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
  requiredDocs?: string[];
  history?: ApplicationHistoryEntry[];
  notes: string;
  updatedAt: string; // ISO timestamp
}

export interface Competency {
  id: string;
  name: string;
  status: CompetencyStatus;
  level?: CompetencyLevel;
  evidence: string;
  evidenceUrl?: string;
  certifications?: string;
  goal?: string;
  targetDate?: string; // YYYY-MM-DD
  planProgress?: number; // 0..100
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
  competencyId?: string;
  title: string;
  date: string; // YYYY-MM-DD
  kind: 'beneficio' | 'candidatura' | 'tarefa' | 'competencia';
  statusLabel: string;
  description: string;
  tone: 'warning' | 'success' | 'neutral';
}

export type DeadlineFilter = 'all' | '7d' | '14d' | '30d' | 'vencido' | 'sem_prazo';

export type OpportunitySort = 'prioridade' | 'prazo' | 'relevancia' | 'titulo' | 'verificado';

export type ApplicationsViewMode = 'board' | 'list';

export type ArchivedFilterMode = 'ativas' | 'arquivadas' | 'todas';

export interface FormErrorItem {
  fieldId: string;
  message: string;
}

export type DistributionStageKey =
  | 'sem_candidatura'
  | 'interesse'
  | 'preparacao'
  | 'documentacao_pendente'
  | 'enviada'
  | 'em_analise'
  | 'entrevista'
  | 'desfecho';

export interface OpportunityFilters {
  group: 'all' | OpportunityGroup;
  eligibility: 'all' | CriterionStatus;
  stageBucket?: 'all' | DistributionStageKey;
  deadline?: DeadlineFilter;
  query: string;
  onlyRemote?: boolean;
  onlyFree?: boolean;
  onlyFavorites?: boolean;
  archivedMode?: ArchivedFilterMode;
  tag?: string;
}
