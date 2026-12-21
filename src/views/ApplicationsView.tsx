import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckSquare,
  Download,
  FileCheck2,
  GripVertical,
  KanbanSquare,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ApplicationItem,
  ApplicationStage,
  ApplicationsViewMode,
  CriterionStatus,
  EligibilityCriterion,
  EligibilityProfile,
  FormErrorItem,
  Opportunity,
  PriorityBreakdown,
  ThemePreference,
  ViewRoute,
} from '../types';
import {
  APPLICATION_STAGE_LABELS,
  APPLICATION_STAGE_OPTIONS,
  BOARD_COLUMNS,
  type BoardColumnKey,
  calculatePriority,
  evaluateEligibility,
  formatDateBr,
  getDeadlineStatus,
  getDefaultStageForBoardColumn,
  getNextApplicationStage,
  getPendingRequiredCriteria,
  getTodayBrazilIso,
  isValidIsoDate,
  searchKey,
} from '../lib/domain';
import { generateApplicationsCsv } from '../lib/exports';
import { DeadlineBadge, EligibilityBadge } from '../components/StatusBadge';
import { ErrorSummary } from '../components/ErrorSummary';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  buildApplicationConversionFunnel,
  buildTasksFromDocuments,
  mergeDocumentsIntoText,
  readCustomReusableDocs,
  saveCustomReusableDocs,
  STANDARD_DOCUMENT_PRESETS,
} from '../lib/workflows';

interface ApplicationsViewProps {
  applications: ApplicationItem[];
  opportunities: Opportunity[];
  profile: EligibilityProfile;
  theme: ThemePreference;
  onToggleTheme: () => void;
  onMoveStage: (appId: string, stage: ApplicationStage) => void;
  onToggleTask: (appId: string, taskId: string) => void;
  onAddTask: (appId: string, label: string, dueDate?: string) => void;
  onDeleteTask: (appId: string, taskId: string) => void;
  onUpdateApplication: (app: ApplicationItem) => void;
  onDeleteApplication: (appId: string) => void;
  onCreateFromOpportunity: (opp: Opportunity) => void;
  onInspectOpportunity?: (opp: Opportunity) => void;
  onNavigate: (route: ViewRoute) => void;
  onNotify: (msg: string) => void;
}

function parseDocs(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\n;]+/)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.slice(0, 30);
}

export function ApplicationsView({
  applications,
  opportunities,
  profile,
  theme,
  onToggleTheme,
  onMoveStage,
  onToggleTask,
  onAddTask,
  onDeleteTask,
  onUpdateApplication,
  onDeleteApplication,
  onCreateFromOpportunity,
  onInspectOpportunity,
  onNavigate,
  onNotify,
}: ApplicationsViewProps) {
  const [viewMode, setViewMode] = useState<ApplicationsViewMode>('board');
  const [stageFilter, setStageFilter] = useState<'all' | ApplicationStage>('all');
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | CriterionStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'alta' | 'media' | 'baixa' | 'bloqueada'>('all');
  const [query, setQuery] = useState('');
  const [draggingAppId, setDraggingAppId] = useState<string | null>(null);
  const [dropTargetCol, setDropTargetCol] = useState<BoardColumnKey | null>(null);
  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({});
  const [editingApp, setEditingApp] = useState<ApplicationItem | null>(null);
  const [editStage, setEditStage] = useState<ApplicationStage>('interesse');
  const [editDeadline, setEditDeadline] = useState('');
  const [editNextStep, setEditNextStep] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editDocs, setEditDocs] = useState('');
  const [editErrors, setEditErrors] = useState<FormErrorItem[]>([]);
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const [showFunnel, setShowFunnel] = useState(true);
  const [docsPanelOpen, setDocsPanelOpen] = useState(false);
  const [customDocs, setCustomDocs] = useState<string[]>(() => readCustomReusableDocs());
  const [newCustomDoc, setNewCustomDoc] = useState('');
  const [selectedDocsForApply, setSelectedDocsForApply] = useState<string[]>([]);
  const [targetAppForDocs, setTargetAppForDocs] = useState('');
  const editDeadlineRef = useRef<HTMLInputElement | null>(null);
  const [newAppModalOpen, setNewAppModalOpen] = useState(false);
  const [confirmDeleteApp, setConfirmDeleteApp] = useState<ApplicationItem | null>(null);
  const editModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLDivElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);
  const newAppModalRef = useRef<HTMLDivElement | null>(null);
  const newAppCloseRef = useRef<HTMLButtonElement | null>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const today = getTodayBrazilIso();

  const restoreFocus = () => {
    const target = modalTriggerRef.current;
    modalTriggerRef.current = null;
    if (target && target.isConnected) {
      window.requestAnimationFrame(() => {
        if (target.isConnected) target.focus();
      });
    }
  };

  const isEditDirty = Boolean(
    editingApp &&
      (editStage !== editingApp.stage ||
        editDeadline !== editingApp.deadline ||
        editNextStep !== editingApp.nextStep ||
        editNotes !== (editingApp.notes || '') ||
        editDocs !== (editingApp.requiredDocs || []).join('\n')),
  );

  const closeEditModal = () => {
    if (isEditDirty && !confirmDiscardEdit) {
      setConfirmDiscardEdit(true);
      return;
    }
    setConfirmDiscardEdit(false);
    setEditingApp(null);
    restoreFocus();
  };
  const closeDeleteModal = () => {
    setConfirmDeleteApp(null);
    restoreFocus();
  };
  const closeNewAppModal = () => {
    setNewAppModalOpen(false);
    restoreFocus();
  };

  useFocusTrap(Boolean(editingApp), editModalRef, {
    onEscape: closeEditModal,
    initialFocusRef: editDeadlineRef,
  });
  useFocusTrap(Boolean(confirmDeleteApp), deleteModalRef, {
    onEscape: closeDeleteModal,
    initialFocusRef: deleteCancelRef,
  });
  useFocusTrap(newAppModalOpen, newAppModalRef, {
    onEscape: closeNewAppModal,
    initialFocusRef: newAppCloseRef,
  });

  const availableOpps = useMemo(
    () =>
      opportunities.filter(
        (o) => !o.archived && !applications.some((a) => a.opportunityId === o.id),
      ),
    [opportunities, applications],
  );

  const oppById = useMemo(() => {
    const map = new Map<string, Opportunity>();
    for (const o of opportunities) map.set(o.id, o);
    return map;
  }, [opportunities]);

  const eligibilityByOppId = useMemo(() => {
    const map = new Map<string, CriterionStatus>();
    for (const o of opportunities) {
      map.set(o.id, evaluateEligibility(o.criteria).status);
    }
    return map;
  }, [opportunities]);

  const priorityByOppId = useMemo(() => {
    const map = new Map<string, PriorityBreakdown>();
    for (const o of opportunities) {
      map.set(o.id, calculatePriority(o, profile, today));
    }
    return map;
  }, [opportunities, profile, today]);

  const pendingCriteriaByOppId = useMemo(() => {
    const map = new Map<string, EligibilityCriterion[]>();
    for (const o of opportunities) {
      map.set(o.id, getPendingRequiredCriteria(o.criteria));
    }
    return map;
  }, [opportunities]);

  const filteredApplications = useMemo(() => {
    const q = searchKey(query.trim());
    return applications.filter((a) => {
      if (stageFilter !== 'all') {
        const matchesExact = a.stage === stageFilter;
        const matchesLegacy =
          (stageFilter === 'interesse' && a.stage === 'triagem') ||
          (stageFilter === 'enviada' && a.stage === 'submetida');
        if (!matchesExact && !matchesLegacy) return false;
      }
      if (eligibilityFilter !== 'all') {
        const status = eligibilityByOppId.get(a.opportunityId) ?? 'desconhecido';
        if (status !== eligibilityFilter) return false;
      }
      if (priorityFilter !== 'all') {
        const p = priorityByOppId.get(a.opportunityId);
        if (!p) return false;
        if (priorityFilter === 'bloqueada' && !p.blocked) return false;
        if (priorityFilter === 'alta' && (p.blocked || p.score < 75)) return false;
        if (priorityFilter === 'media' && (p.blocked || p.score < 50 || p.score >= 75)) return false;
        if (priorityFilter === 'baixa' && (p.blocked || p.score >= 50)) return false;
      }
      if (q) {
        const hay = searchKey(
          [
            a.title,
            a.sourceLabel,
            a.nextStep,
            a.notes,
            APPLICATION_STAGE_LABELS[a.stage] || a.stage,
            (a.requiredDocs || []).join(' '),
          ].join(' '),
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, stageFilter, eligibilityFilter, priorityFilter, query, eligibilityByOppId, priorityByOppId]);

  const hasActiveFilters =
    stageFilter !== 'all' ||
    eligibilityFilter !== 'all' ||
    priorityFilter !== 'all' ||
    Boolean(query.trim());

  const clearAllFilters = () => {
    setStageFilter('all');
    setEligibilityFilter('all');
    setPriorityFilter('all');
    setQuery('');
  };

  const handleCardDropOnColumn = (colKey: BoardColumnKey, appId: string) => {
    setDropTargetCol(null);
    setDraggingAppId(null);
    if (!appId) return;
    const app = applications.find((a) => a.id === appId);
    if (!app) return;
    const col = BOARD_COLUMNS.find((c) => c.key === colKey);
    if (!col || col.stages.includes(app.stage)) return;
    onMoveStage(appId, getDefaultStageForBoardColumn(colKey));
  };

  const sortedApplications = useMemo(
    () =>
      [...filteredApplications].sort((a, b) => {
        const da = isValidIsoDate(a.deadline) ? a.deadline : '9999-99-99';
        const db = isValidIsoDate(b.deadline) ? b.deadline : '9999-99-99';
        return da.localeCompare(db) || a.title.localeCompare(b.title, 'pt-BR');
      }),
    [filteredApplications],
  );

  const handleExportCsv = () => {
    if (filteredApplications.length === 0) {
      onNotify('Nenhuma candidatura visível para exportar em CSV.');
      return;
    }
    try {
      const csv = generateApplicationsCsv(sortedApplications);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `opportunity-planbook-candidaturas-${today}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      onNotify(`CSV exportado com ${sortedApplications.length} candidatura(s).`);
    } catch {
      onNotify('Não foi possível gerar o arquivo CSV neste navegador.');
    }
  };

  const openEditDetails = (app: ApplicationItem) => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingApp(app);
    setEditStage(app.stage);
    setEditDeadline(app.deadline);
    setEditNextStep(app.nextStep);
    setEditNotes(app.notes || '');
    setEditDocs((app.requiredDocs || []).join('\n'));
    setEditErrors([]);
    setConfirmDiscardEdit(false);
  };

  const saveEditDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    if (editDeadline && !isValidIsoDate(editDeadline)) {
      setEditErrors([{ fieldId: 'edit-app-deadline-input', message: 'Informe uma data de prazo válida.' }]);
      return;
    }
    setEditErrors([]);
    const docs = parseDocs(editDocs);
    onUpdateApplication({
      ...editingApp,
      stage: editStage,
      deadline: editDeadline,
      nextStep: editNextStep.trim(),
      notes: editNotes.trim(),
      requiredDocs: docs.length > 0 ? docs : undefined,
      updatedAt: new Date().toISOString(),
    });
    setEditingApp(null);
    restoreFocus();
  };

  const handleAddTask = (appId: string) => {
    const label = (taskDrafts[appId] || '').trim();
    if (!label) return;
    onAddTask(appId, label);
    setTaskDrafts((prev) => ({ ...prev, [appId]: '' }));
  };

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-header px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            Candidaturas
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Fluxo completo em 10 etapas, documentos necessários, observações e histórico local.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredApplications.length === 0}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />

          {availableOpps.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                modalTriggerRef.current = document.activeElement as HTMLElement | null;
                setNewAppModalOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold whitespace-nowrap hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Nova candidatura</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('oportunidades')}
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold whitespace-nowrap hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
            >
              <List className="w-4 h-4" aria-hidden="true" />
              <span>Ver oportunidades</span>
            </button>
          )}
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4">
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">
              Candidaturas
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Etapas, documentos, prazos e checklist.
            </p>
          </div>
          <div className="no-print flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredApplications.length === 0}
              aria-label="Exportar CSV"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-50"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
            </button>
            {availableOpps.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  modalTriggerRef.current = document.activeElement as HTMLElement | null;
                  setNewAppModalOpen(true);
                }}
                aria-label="Nova candidatura"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
              >
                <Plus className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Search, Stage Filter & View Mode */}
        {applications.length > 0 && (
          <div className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px] w-full">
                <label className="relative flex items-center flex-1 w-full sm:w-auto min-w-[180px] max-w-sm">
                  <span className="sr-only">Buscar candidaturas</span>
                  <Search
                    className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar título, nota ou documento..."
                    className="w-full min-h-[40px] pl-9 pr-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs"
                  />
                </label>

                <select
                  aria-label="Filtrar por etapa"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as 'all' | ApplicationStage)}
                  className="w-full sm:w-auto min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                >
                  <option value="all">Todas as etapas ({applications.length})</option>
                  {APPLICATION_STAGE_OPTIONS.map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filtrar por elegibilidade"
                  value={eligibilityFilter}
                  onChange={(e) => setEligibilityFilter(e.target.value as 'all' | CriterionStatus)}
                  className="w-full sm:w-auto min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                >
                  <option value="all">Elegibilidade: Todas</option>
                  <option value="confirmado">Confirmada</option>
                  <option value="desconhecido">Pendente (Desconhecida)</option>
                  <option value="incompativel">Incompatível</option>
                </select>

                <select
                  aria-label="Filtrar por prioridade"
                  value={priorityFilter}
                  onChange={(e) =>
                    setPriorityFilter(e.target.value as 'all' | 'alta' | 'media' | 'baixa' | 'bloqueada')
                  }
                  className="w-full sm:w-auto min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                >
                  <option value="all">Prioridade: Todas</option>
                  <option value="alta">Alta (75+)</option>
                  <option value="media">Média (50–74)</option>
                  <option value="baixa">Baixa (&lt;50)</option>
                  <option value="bloqueada">Bloqueada (pendência)</option>
                </select>
              </div>

              <div
                role="radiogroup"
                aria-label="Modo de visualização de candidaturas"
                className="inline-flex p-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={viewMode === 'board'}
                  onClick={() => setViewMode('board')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded text-xs font-semibold transition-colors ${
                    viewMode === 'board'
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <KanbanSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Quadro</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded text-xs font-semibold transition-colors ${
                    viewMode === 'list'
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                      : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Lista</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <span className="font-mono tabular-nums">
                {filteredApplications.length} de {applications.length} {applications.length === 1 ? 'candidatura' : 'candidaturas'}
                {viewMode === 'board' && (
                  <span className="hidden xl:inline"> · Arraste cartões entre colunas ou use Avançar etapa</span>
                )}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-expanded={showFunnel}
                  onClick={() => setShowFunnel((prev) => !prev)}
                  className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                >
                  <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{showFunnel ? 'Ocultar funil' : 'Ver funil'}</span>
                </button>
                <button
                  type="button"
                  aria-expanded={docsPanelOpen}
                  onClick={() => setDocsPanelOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 min-h-[30px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                >
                  <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Documentos padrão</span>
                </button>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="font-semibold text-light-link dark:text-dark-link hover:underline"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Reusable Standard Documents Checklist Panel */}
        {applications.length > 0 && docsPanelOpen && (() => {
          const allReusableDocs = [...STANDARD_DOCUMENT_PRESETS, ...customDocs];
          const chosenAppId = targetAppForDocs || applications[0]?.id || '';
          const toggleDocPick = (doc: string) => {
            setSelectedDocsForApply((prev) =>
              prev.includes(doc) ? prev.filter((d) => d !== doc) : [...prev, doc],
            );
          };
          const handleAddCustomDoc = (e: React.FormEvent) => {
            e.preventDefault();
            const clean = newCustomDoc.trim();
            if (!clean) return;
            const next = saveCustomReusableDocs([...customDocs, clean]);
            setCustomDocs(next);
            setNewCustomDoc('');
            onNotify('Documento adicionado à biblioteca padrão.');
          };
          const handleRemoveCustomDoc = (doc: string) => {
            const next = saveCustomReusableDocs(customDocs.filter((d) => d !== doc));
            setCustomDocs(next);
            setSelectedDocsForApply((prev) => prev.filter((d) => d !== doc));
          };
          const handleApplyDocsToApp = (alsoAddTasks: boolean) => {
            const target = applications.find((a) => a.id === chosenAppId);
            if (!target || selectedDocsForApply.length === 0) return;
            const mergedDocsText = mergeDocumentsIntoText(
              (target.requiredDocs || []).join('\n'),
              selectedDocsForApply,
            );
            const nextRequiredDocs = parseDocs(mergedDocsText);
            const addedTasks = alsoAddTasks
              ? buildTasksFromDocuments(target.tasks, selectedDocsForApply)
              : [];
            onUpdateApplication({
              ...target,
              requiredDocs: nextRequiredDocs,
              tasks: [...target.tasks, ...addedTasks],
              updatedAt: new Date().toISOString(),
            });
            onNotify(
              alsoAddTasks
                ? `${selectedDocsForApply.length} documento(s) aplicados em "${target.title}" (+${addedTasks.length} tarefas).`
                : `${selectedDocsForApply.length} documento(s) adicionados em "${target.title}".`,
            );
            setSelectedDocsForApply([]);
          };
          return (
            <section
              aria-label="Checklist reutilizável de documentos padrão"
              className="no-print rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card p-4 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-[15px] flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>Checklist reutilizável de documentos padrão</span>
                  </h2>
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    Selecione documentos frequentes e insira em qualquer candidatura sem digitar novamente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDocsPanelOpen(false)}
                  aria-label="Fechar painel de documentos padrão"
                  className="inline-flex items-center justify-center min-w-[34px] min-h-[34px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {allReusableDocs.map((doc) => {
                  const picked = selectedDocsForApply.includes(doc);
                  const isCustom = customDocs.includes(doc);
                  return (
                    <div key={doc} className="inline-flex items-center">
                      <button
                        type="button"
                        aria-pressed={picked}
                        onClick={() => toggleDocPick(doc)}
                        className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 text-xs font-semibold border transition-colors ${
                          isCustom ? 'rounded-l' : 'rounded'
                        } ${
                          picked
                            ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-light-primary dark:border-dark-primary'
                            : 'bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{doc}</span>
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustomDoc(doc)}
                          aria-label={`Remover documento padrão ${doc}`}
                          className="inline-flex items-center justify-center min-w-[30px] min-h-[34px] rounded-r border border-l-0 border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
                <form onSubmit={handleAddCustomDoc} className="flex items-center gap-2">
                  <label htmlFor="new-reusable-doc" className="sr-only">
                    Novo documento padrão reutilizável
                  </label>
                  <input
                    id="new-reusable-doc"
                    type="text"
                    value={newCustomDoc}
                    onChange={(e) => setNewCustomDoc(e.target.value)}
                    placeholder="Adicionar documento à sua biblioteca..."
                    className="flex-1 min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-input text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!newCustomDoc.trim()}
                    className="min-h-[38px] px-3 rounded border border-light-outline-variant dark:border-dark-outline text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary disabled:opacity-50"
                  >
                    Salvar item
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                  <label htmlFor="target-app-docs" className="sr-only">
                    Candidatura de destino
                  </label>
                  <select
                    id="target-app-docs"
                    value={chosenAppId}
                    onChange={(e) => setTargetAppForDocs(e.target.value)}
                    className="min-h-[38px] max-w-full sm:max-w-[220px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-input text-xs font-semibold"
                  >
                    {applications.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={selectedDocsForApply.length === 0 || !chosenAppId}
                    onClick={() => handleApplyDocsToApp(true)}
                    className="min-h-[38px] px-3 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover disabled:opacity-50 whitespace-nowrap"
                  >
                    Aplicar docs + tarefas ({selectedDocsForApply.length})
                  </button>
                </div>
              </div>
            </section>
          );
        })()}

        {/* Visual Conversion Funnel Card */}
        {applications.length > 0 && showFunnel && (() => {
          const funnel = buildApplicationConversionFunnel(applications);
          return (
            <section
              aria-label="Histórico visual de conversão por etapa das candidaturas"
              className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card p-4 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-[15px] flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>Funil de conversão das candidaturas</span>
                  </h2>
                  <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    Evolução acumulada considerando etapa atual e histórico local de cada candidatura.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span>Ativas: <strong className="text-light-on-surface dark:text-dark-on-surface">{funnel.activeCount}</strong></span>
                  <span>Envio: <strong className="text-light-on-surface dark:text-dark-on-surface">{funnel.submissionRatePct}%</strong></span>
                  <span>Aprovação: <strong className="text-light-success dark:text-dark-success">{funnel.approvalRatePct}%</strong></span>
                  {funnel.discardedCount > 0 && (
                    <span>Encerradas/Recusadas: <strong className="text-light-on-surface dark:text-dark-on-surface">{funnel.discardedCount}</strong></span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {funnel.steps.map((step) => (
                  <div
                    key={step.key}
                    className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-2.5 flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-1 text-xs">
                      <span className="font-semibold truncate">{step.label}</span>
                      <span className="font-mono tabular-nums font-bold">{step.count}</span>
                    </div>
                    <div className="h-2 rounded-full bg-light-surface-container dark:bg-dark-selected overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          step.key === 'aprovada'
                            ? 'bg-light-success dark:bg-dark-success'
                            : 'bg-light-primary dark:bg-dark-primary'
                        }`}
                        style={{ width: `${step.pctOfTotal}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-1 text-xs font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      <span>{step.pctOfTotal}% do total</span>
                      {step.conversionFromPrevPct !== null && (
                        <span>{step.conversionFromPrevPct}% conv.</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })()}

        {applications.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 flex flex-col items-center text-center gap-3">
            <KanbanSquare className="w-8 h-8 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-headline font-bold text-[20px]">
              Nenhuma candidatura em andamento
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
              Revise uma oportunidade na lista e promova para o quadro quando decidir acompanhar documentos e prazos de envio.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('oportunidades')}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold"
            >
              Ir para oportunidades
            </button>
          </section>
        ) : filteredApplications.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 text-center flex flex-col items-center gap-3">
            <h2 className="font-headline font-semibold text-[18px]">
              Nenhuma candidatura encontrada
            </h2>
            <button
              type="button"
              onClick={clearAllFilters}
              className="min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold"
            >
              Limpar filtros
            </button>
          </section>
        ) : viewMode === 'list' ? (
          <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
            <table className="w-full text-left border-collapse min-w-[780px]">
              <caption className="sr-only">Lista de candidaturas ordenadas por prazo</caption>
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Candidatura
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Elegibilidade
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Etapa
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazo
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Tarefas / Próximo passo
                  </th>
                  <th scope="col" className="no-print px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {sortedApplications.map((app) => {
                  const linkedOpp = oppById.get(app.opportunityId);
                  const eligStatus = eligibilityByOppId.get(app.opportunityId) ?? 'desconhecido';
                  const priority = priorityByOppId.get(app.opportunityId);
                  const pendingCriteria = pendingCriteriaByOppId.get(app.opportunityId) || [];
                  const nextStage = getNextApplicationStage(app.stage);
                  const ds = getDeadlineStatus(app.deadline, today);
                  const doneCount = app.tasks.filter((t) => t.done).length;
                  return (
                    <tr key={app.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-[14px]">{app.title}</span>
                          <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {app.sourceLabel}
                            {priority && (
                              <> · {priority.blocked ? `Bloqueado (${priority.score})` : `Prioridade ${priority.score}`}</>
                            )}
                          </span>
                          {pendingCriteria.length > 0 && linkedOpp && onInspectOpportunity && (
                            <button
                              type="button"
                              onClick={() => onInspectOpportunity(linkedOpp)}
                              className="self-start inline-flex items-center gap-1 text-xs font-semibold text-light-warning dark:text-dark-warning hover:underline mt-0.5"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                              <span>{pendingCriteria.length} req. pendente(s)</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <EligibilityBadge status={eligStatus} />
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`Mover etapa de ${app.title}`}
                          value={app.stage}
                          onChange={(e) => onMoveStage(app.id, e.target.value as ApplicationStage)}
                          className="min-h-[40px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                        >
                          {!APPLICATION_STAGE_OPTIONS.some((s) => s.key === app.stage) && (
                            <option value={app.stage}>{APPLICATION_STAGE_LABELS[app.stage] || app.stage}</option>
                          )}
                          {APPLICATION_STAGE_OPTIONS.map((st) => (
                            <option key={st.key} value={st.key}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <button
                            type="button"
                            onClick={() => openEditDetails(app)}
                            className="font-semibold text-light-link dark:text-dark-link hover:underline"
                          >
                            {formatDateBr(app.deadline)}
                          </button>
                          {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                            <DeadlineBadge status={ds} />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span className="font-mono tabular-nums font-semibold text-light-on-surface dark:text-dark-on-surface">
                          {doneCount}/{app.tasks.length} tarefas
                        </span>
                        {app.requiredDocs && app.requiredDocs.length > 0 && (
                          <span className="ml-2 font-mono text-xs">· {app.requiredDocs.length} doc(s)</span>
                        )}
                        {app.nextStep && <span className="block mt-0.5">{app.nextStep}</span>}
                      </td>
                      <td className="no-print px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {nextStage && (
                            <button
                              type="button"
                              onClick={() => onMoveStage(app.id, nextStage)}
                              aria-label={`Avançar ${app.title} para ${APPLICATION_STAGE_LABELS[nextStage]}`}
                              title={`Avançar para ${APPLICATION_STAGE_LABELS[nextStage]}`}
                              className="inline-flex items-center justify-center gap-1 min-h-[40px] px-2.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                            >
                              <span>Avançar</span>
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditDetails(app)}
                            aria-label={`Editar detalhes de ${app.title}`}
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              modalTriggerRef.current = document.activeElement as HTMLElement | null;
                              setConfirmDeleteApp(app);
                            }}
                            aria-label={`Remover candidatura ${app.title}`}
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Accessible 4-column grouped Board covering all 10+ stages without horizontal overflow */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
            {BOARD_COLUMNS.map((col) => {
              const list = filteredApplications.filter((a) => col.stages.includes(a.stage));
              const isDropTarget = dropTargetCol === col.key;
              return (
                <section
                  key={col.key}
                  aria-label={`Coluna ${col.label}`}
                  onDragOver={(e) => {
                    if (!draggingAppId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dropTargetCol !== col.key) setDropTargetCol(col.key);
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                    if (dropTargetCol === col.key) setDropTargetCol(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const droppedId = e.dataTransfer.getData('text/plain') || draggingAppId || '';
                    handleCardDropOnColumn(col.key, droppedId);
                  }}
                  className={`rounded-md border p-3 flex flex-col gap-3 transition-colors ${
                    isDropTarget
                      ? 'border-light-primary dark:border-dark-primary ring-2 ring-light-primary/30 dark:ring-dark-primary/40 bg-light-primary-container/20 dark:bg-dark-primary-container/20'
                      : 'border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low'
                  }`}
                >
                  <header className="flex items-center justify-between">
                    <h2 className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface">
                      {col.label}
                    </h2>
                    <span className="inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono text-xs tabular-nums">
                      {list.length}
                    </span>
                  </header>

                  <div className="flex flex-col gap-3 min-h-[96px]">
                    {list.length === 0 ? (
                      <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 text-center border border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded">
                        {isDropTarget ? 'Solte aqui para mover' : 'Sem itens neste grupo'}
                      </p>
                    ) : (
                      list.map((app) => {
                        const linkedOpp = oppById.get(app.opportunityId);
                        const eligStatus = eligibilityByOppId.get(app.opportunityId) ?? 'desconhecido';
                        const priority = priorityByOppId.get(app.opportunityId);
                        const pendingCriteria = pendingCriteriaByOppId.get(app.opportunityId) || [];
                        const nextStage = getNextApplicationStage(app.stage);
                        const doneCount = app.tasks.filter((t) => t.done).length;
                        const ds = getDeadlineStatus(app.deadline, today);
                        const isDragging = draggingAppId === app.id;

                        return (
                          <article
                            key={app.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggingAppId(app.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', app.id);
                            }}
                            onDragEnd={() => {
                              setDraggingAppId(null);
                              setDropTargetCol(null);
                            }}
                            className={`rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-3 flex flex-col gap-2 transition-opacity ${
                              isDragging ? 'opacity-50' : ''
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex items-center gap-1 min-w-0">
                                <GripVertical
                                  className="hidden xl:block w-3.5 h-3.5 text-light-on-surface-variant/60 dark:text-dark-on-surface-variant/60 cursor-grab shrink-0"
                                  aria-hidden="true"
                                />
                                <EligibilityBadge status={eligStatus} />
                              </div>
                              <button
                                type="button"
                                onClick={() => openEditDetails(app)}
                                className="font-mono text-xs tabular-nums font-semibold text-light-link dark:text-dark-link hover:underline min-h-[36px] px-1"
                                title="Editar detalhes, documentos e histórico"
                              >
                                {formatDateBr(app.deadline)}
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="text-xs font-semibold text-light-primary dark:text-dark-primary">
                                {APPLICATION_STAGE_LABELS[app.stage] || app.stage}
                              </span>
                              {priority && (
                                <span
                                  className={`font-mono text-xs tabular-nums font-semibold px-1.5 py-0.5 rounded border ${
                                    priority.blocked
                                      ? 'border-light-warning/40 dark:border-dark-warning/45 text-light-warning dark:text-dark-warning'
                                      : 'border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                  }`}
                                >
                                  {priority.blocked ? `Bloq. ${priority.score}` : `Prio. ${priority.score}`}
                                </span>
                              )}
                            </div>
                            {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                              <div>
                                <DeadlineBadge status={ds} />
                              </div>
                            )}

                            <h3 className="font-semibold text-[14px] leading-snug">{app.title}</h3>
                            <p className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                              {app.sourceLabel}
                            </p>

                            {pendingCriteria.length > 0 && (
                              <div className="rounded border border-light-warning/40 dark:border-dark-warning/45 bg-light-warning-container/45 dark:bg-dark-warning-container/35 p-2 flex flex-col gap-1 text-xs">
                                <div className="flex items-center justify-between gap-1.5 font-semibold text-light-on-warning-container dark:text-dark-on-warning-container">
                                  <span className="inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>{pendingCriteria.length} requisito(s) pendente(s)</span>
                                  </span>
                                  {linkedOpp && onInspectOpportunity && (
                                    <button
                                      type="button"
                                      onClick={() => onInspectOpportunity(linkedOpp)}
                                      className="underline font-bold shrink-0"
                                    >
                                      Revisar
                                    </button>
                                  )}
                                </div>
                                <ul className="list-disc pl-4 text-light-on-surface dark:text-dark-on-surface space-y-0.5">
                                  {pendingCriteria.slice(0, 3).map((crit) => (
                                    <li key={crit.id} className="leading-snug">
                                      {crit.label}
                                      {crit.status === 'incompativel' ? ' (incompatível)' : ''}
                                    </li>
                                  ))}
                                  {pendingCriteria.length > 3 && (
                                    <li className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                      +{pendingCriteria.length - 3} outro(s)...
                                    </li>
                                  )}
                                </ul>
                              </div>
                            )}

                            {app.nextStep && (
                              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface dark:bg-dark-surface p-2 rounded">
                                <strong className="text-light-on-surface dark:text-dark-on-surface">Próximo passo:</strong>{' '}
                                {app.nextStep}
                              </p>
                            )}

                            {app.requiredDocs && app.requiredDocs.length > 0 && (
                              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                <strong>Docs:</strong> {app.requiredDocs.join(', ')}
                              </p>
                            )}

                            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 flex flex-col gap-1">
                              <div className="flex items-center justify-between text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
                                <span>Checklist</span>
                                <span>{doneCount}/{app.tasks.length}</span>
                              </div>
                              {app.tasks.map((t) => (
                                <div key={t.id} className="flex items-start justify-between gap-1 py-0.5">
                                  <label className="flex items-start gap-1.5 cursor-pointer min-w-0 flex-1">
                                    <input
                                      type="checkbox"
                                      checked={t.done}
                                      onChange={() => onToggleTask(app.id, t.id)}
                                      className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
                                    />
                                    <span
                                      className={`text-xs leading-snug ${
                                        t.done
                                          ? 'line-through text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                          : ''
                                      }`}
                                    >
                                      {t.label}
                                    </span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTask(app.id, t.id)}
                                    aria-label={`Remover tarefa ${t.label}`}
                                    className="no-print inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              ))}

                              <div className="no-print flex items-center gap-1 pt-1">
                                <input
                                  type="text"
                                  value={taskDrafts[app.id] || ''}
                                  onChange={(e) =>
                                    setTaskDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleAddTask(app.id);
                                    }
                                  }}
                                  placeholder="Nova tarefa..."
                                  aria-label={`Adicionar tarefa para ${app.title}`}
                                  className="flex-1 min-w-0 min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddTask(app.id)}
                                  aria-label={`Adicionar tarefa em ${app.title}`}
                                  className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant shrink-0"
                                >
                                  <Plus className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="no-print pt-1 flex flex-col gap-2">
                              <label className="flex flex-col gap-0.5 min-w-0">
                                <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Etapa
                                </span>
                                <select
                                  aria-label={`Mover etapa de ${app.title}`}
                                  value={app.stage}
                                  onChange={(e) => onMoveStage(app.id, e.target.value as ApplicationStage)}
                                  className="min-h-[40px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold w-full"
                                >
                                  {!APPLICATION_STAGE_OPTIONS.some((s) => s.key === app.stage) && (
                                    <option value={app.stage}>{APPLICATION_STAGE_LABELS[app.stage] || app.stage}</option>
                                  )}
                                  {APPLICATION_STAGE_OPTIONS.map((st) => (
                                    <option key={st.key} value={st.key}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                {nextStage ? (
                                  <button
                                    type="button"
                                    onClick={() => onMoveStage(app.id, nextStage)}
                                    aria-label={`Avançar ${app.title} para ${APPLICATION_STAGE_LABELS[nextStage]}`}
                                    title={`Avançar para ${APPLICATION_STAGE_LABELS[nextStage]}`}
                                    className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2.5 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/20 dark:border-dark-primary/25 text-xs font-semibold hover:opacity-90"
                                  >
                                    <span>Avançar etapa</span>
                                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <span />
                                )}
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditDetails(app)}
                                    aria-label={`Editar detalhes de ${app.title}`}
                                    className="inline-flex items-center justify-center gap-1 min-h-[38px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                                  >
                                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Detalhes</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      modalTriggerRef.current = document.activeElement as HTMLElement | null;
                                      setConfirmDeleteApp(app);
                                    }}
                                    aria-label={`Remover candidatura ${app.title}`}
                                    className="inline-flex items-center justify-center min-w-[38px] min-h-[38px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40 shrink-0"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* Edit Application Details, Docs, Notes & History Modal */}
      {editingApp && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-app-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
        >
          <form
            ref={editModalRef}
            tabIndex={-1}
            noValidate
            onSubmit={saveEditDetails}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="edit-app-title" className="font-headline font-bold text-[18px]">
                Detalhes da candidatura
              </h2>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Fechar"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            {confirmDiscardEdit && (
              <div
                role="alert"
                className="rounded border border-light-warning/50 dark:border-dark-warning/60 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
              >
                <span>Há alterações não salvas nesta candidatura. Descartar?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardEdit(false)}
                    className="min-h-[36px] px-3 rounded border border-current/30"
                  >
                    Continuar editando
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscardEdit(false);
                      setEditingApp(null);
                      restoreFocus();
                    }}
                    className="min-h-[36px] px-3 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            )}
            <ErrorSummary
              errors={editErrors}
              onJumpToField={() => editDeadlineRef.current?.focus()}
            />
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong>{editingApp.title}</strong> — prazo independente da oportunidade original, incluído no calendário e no ICS.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Etapa</span>
                <select
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value as ApplicationStage)}
                  className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                >
                  {!APPLICATION_STAGE_OPTIONS.some((s) => s.key === editStage) && (
                    <option value={editStage}>{APPLICATION_STAGE_LABELS[editStage] || editStage}</option>
                  )}
                  {APPLICATION_STAGE_OPTIONS.map((st) => (
                    <option key={st.key} value={st.key}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </label>

              <label htmlFor="edit-app-deadline-input" className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Prazo independente</span>
                <input
                  id="edit-app-deadline-input"
                  ref={editDeadlineRef}
                  type="date"
                  value={editDeadline}
                  aria-invalid={editErrors.length > 0}
                  onChange={(e) => {
                    setEditDeadline(e.target.value);
                    if (editErrors.length > 0) setEditErrors([]);
                  }}
                  className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
                    editErrors.length > 0
                      ? 'border-light-error dark:border-dark-error'
                      : 'border-light-outline-variant dark:border-dark-outline-variant'
                  }`}
                />
              </label>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Próximo passo</span>
              <textarea
                rows={2}
                value={editNextStep}
                onChange={(e) => setEditNextStep(e.target.value)}
                placeholder="Ex.: Anexar comprovante ou validar documento pendente"
                className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold">Documentos necessários (um por linha ou ;)</span>
                <textarea
                  rows={2}
                  value={editDocs}
                  onChange={(e) => setEditDocs(e.target.value)}
                  placeholder="Ex.: Histórico escolar&#10;Carta de motivação"
                  className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
                />
              </label>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
                  Inserir padrão:
                </span>
                {[...STANDARD_DOCUMENT_PRESETS, ...customDocs].slice(0, 7).map((doc) => (
                  <button
                    key={doc}
                    type="button"
                    onClick={() => setEditDocs((prev) => mergeDocumentsIntoText(prev, [doc]))}
                    className="min-h-[28px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                  >
                    + {doc.length > 26 ? `${doc.slice(0, 26)}…` : doc}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Observações</span>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Anotações sobre contato, entrevista ou retorno..."
                className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
              />
            </label>

            {editingApp.history && editingApp.history.length > 0 && (
              <details className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-xs">
                <summary className="cursor-pointer px-3 py-2 font-semibold">
                  Histórico ({editingApp.history.length})
                </summary>
                <ul className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant border-t border-light-outline-variant dark:border-dark-outline-variant px-3">
                  {editingApp.history.map((h, idx) => (
                    <li key={`${h.at}-${idx}`} className="py-1.5 flex flex-col gap-0.5">
                      <span className="font-semibold">{APPLICATION_STAGE_LABELS[h.stage] || h.stage}</span>
                      {h.note && <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">{h.note}</span>}
                      <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                        {new Date(h.at).toLocaleString('pt-BR')}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeEditModal}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold"
              >
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Delete Application Confirmation */}
      {confirmDeleteApp && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-app-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDeleteModal();
          }}
        >
          <div
            ref={deleteModalRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
          >
            <h2 id="del-app-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
              Remover candidatura?
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong>{confirmDeleteApp.title}</strong> será removida do quadro junto com seu checklist. A oportunidade original permanece intacta.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                ref={deleteCancelRef}
                type="button"
                onClick={closeDeleteModal}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteApplication(confirmDeleteApp.id);
                  closeDeleteModal();
                }}
                className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold"
              >
                Remover
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Candidacy from Opportunity Modal */}
      {newAppModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-app-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeNewAppModal();
          }}
        >
          <div
            ref={newAppModalRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="new-app-title" className="font-headline font-bold text-[18px]">
                Promover oportunidade
              </h2>
              <button
                ref={newAppCloseRef}
                type="button"
                onClick={closeNewAppModal}
                aria-label="Fechar"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto">
              {availableOpps.map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => {
                    onCreateFromOpportunity(opp);
                    closeNewAppModal();
                  }}
                  className="text-left p-3 rounded border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary flex flex-col gap-1"
                >
                  <span className="font-semibold text-sm">{opp.title}</span>
                  <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Prazo: {formatDateBr(opp.deadline)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
