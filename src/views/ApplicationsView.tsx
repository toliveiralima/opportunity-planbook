import { useMemo, useRef, useState } from 'react';
import { Contrast, List, Plus, Trash2, X, KanbanSquare } from 'lucide-react';
import type {
  ApplicationItem,
  ApplicationStage,
  ApplicationsViewMode,
  CriterionStatus,
  FormErrorItem,
  Opportunity,
  ThemePreference,
  ViewRoute,
} from '../types';
import { evaluateEligibility, formatDateBr, getDeadlineStatus, isValidIsoDate } from '../lib/domain';
import { DeadlineBadge, EligibilityBadge } from '../components/StatusBadge';
import { ErrorSummary } from '../components/ErrorSummary';
import { useFocusTrap } from '../lib/useFocusTrap';

interface ApplicationsViewProps {
  applications: ApplicationItem[];
  opportunities: Opportunity[];
  theme: ThemePreference;
  onToggleTheme: () => void;
  onMoveStage: (appId: string, stage: ApplicationStage) => void;
  onToggleTask: (appId: string, taskId: string) => void;
  onAddTask: (appId: string, label: string, dueDate?: string) => void;
  onDeleteTask: (appId: string, taskId: string) => void;
  onUpdateApplication: (app: ApplicationItem) => void;
  onDeleteApplication: (appId: string) => void;
  onCreateFromOpportunity: (opp: Opportunity) => void;
  onNavigate: (route: ViewRoute) => void;
}

const STAGES: Array<{ key: ApplicationStage; label: string }> = [
  { key: 'triagem', label: 'Triagem' },
  { key: 'preparacao', label: 'Em preparação' },
  { key: 'submetida', label: 'Submetida' },
  { key: 'resultado', label: 'Resultado' },
];

export function ApplicationsView({
  applications,
  opportunities,
  theme,
  onToggleTheme,
  onMoveStage,
  onToggleTask,
  onAddTask,
  onDeleteTask,
  onUpdateApplication,
  onDeleteApplication,
  onCreateFromOpportunity,
  onNavigate,
}: ApplicationsViewProps) {
  const [viewMode, setViewMode] = useState<ApplicationsViewMode>('board');
  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({});
  const [editingApp, setEditingApp] = useState<ApplicationItem | null>(null);
  const [editDeadline, setEditDeadline] = useState('');
  const [editNextStep, setEditNextStep] = useState('');
  const [editErrors, setEditErrors] = useState<FormErrorItem[]>([]);
  const editDeadlineRef = useRef<HTMLInputElement | null>(null);
  const [newAppModalOpen, setNewAppModalOpen] = useState(false);
  const [confirmDeleteApp, setConfirmDeleteApp] = useState<ApplicationItem | null>(null);
  const editModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLDivElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);
  const newAppModalRef = useRef<HTMLDivElement | null>(null);
  const newAppCloseRef = useRef<HTMLButtonElement | null>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const restoreFocus = () => {
    const target = modalTriggerRef.current;
    modalTriggerRef.current = null;
    if (target && target.isConnected) {
      window.setTimeout(() => target.focus(), 20);
    }
  };

  const closeEditModal = () => {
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
    () => opportunities.filter((o) => !applications.some((a) => a.opportunityId === o.id)),
    [opportunities, applications],
  );

  const sortedApplications = useMemo(
    () =>
      [...applications].sort((a, b) => {
        const da = isValidIsoDate(a.deadline) ? a.deadline : '9999-99-99';
        const db = isValidIsoDate(b.deadline) ? b.deadline : '9999-99-99';
        return da.localeCompare(db) || a.title.localeCompare(b.title, 'pt-BR');
      }),
    [applications],
  );

  const eligibilityByOppId = useMemo(() => {
    const map = new Map<string, CriterionStatus>();
    for (const o of opportunities) {
      map.set(o.id, evaluateEligibility(o.criteria).status);
    }
    return map;
  }, [opportunities]);

  const openEditDetails = (app: ApplicationItem) => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditingApp(app);
    setEditDeadline(app.deadline);
    setEditNextStep(app.nextStep);
    setEditErrors([]);
    window.setTimeout(() => editDeadlineRef.current?.focus(), 20);
  };

  const saveEditDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    if (editDeadline && !isValidIsoDate(editDeadline)) {
      setEditErrors([{ fieldId: 'edit-app-deadline-input', message: 'Informe uma data de prazo válida.' }]);
      return;
    }
    setEditErrors([]);
    onUpdateApplication({
      ...editingApp,
      deadline: editDeadline,
      nextStep: editNextStep.trim(),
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

  const themeToggleLabel =
    theme === 'dark'
      ? 'Alternar para modo claro'
      : theme === 'light'
        ? 'Alternar para modo escuro'
        : 'Alternar tema (atualmente seguindo o sistema)';

  return (
    <>
      <header className="hidden lg:flex border-b border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest px-8 py-3 items-center justify-between gap-4">
        <div className="flex flex-col min-w-0">
          <h1 className="font-headline font-bold text-[24px] leading-[30px] tracking-[-0.4px]">
            Candidaturas
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Alterne entre quadro e lista sem depender de arrastar. Prazos e tarefas explícitos.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 no-print">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={themeToggleLabel}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            <Contrast className="w-4 h-4" aria-hidden="true" />
            <span>Tema</span>
          </button>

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
              Etapas, prazos e checklist de envio.
            </p>
          </div>
          {availableOpps.length > 0 && (
            <button
              type="button"
              onClick={() => {
                modalTriggerRef.current = document.activeElement as HTMLElement | null;
                setNewAppModalOpen(true);
              }}
              aria-label="Nova candidatura"
              className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shrink-0"
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* View Mode Switch + Count */}
        {applications.length > 0 && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {applications.length} {applications.length === 1 ? 'candidatura ativa' : 'candidaturas ativas'}
            </span>
            <div
              role="radiogroup"
              aria-label="Modo de visualização de candidaturas"
              className="inline-flex p-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low"
            >
              <button
                type="button"
                role="radio"
                aria-checked={viewMode === 'board'}
                onClick={() => setViewMode('board')}
                className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded text-xs font-semibold transition-colors ${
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
                className={`inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded text-xs font-semibold transition-colors ${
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
        )}

        {applications.length === 0 ? (
          <section className="rounded-md border border-dashed border-light-outline dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-8 flex flex-col items-center text-center gap-3">
            <KanbanSquare className="w-8 h-8 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 className="font-headline font-bold text-[20px]">
              Nenhuma candidatura em andamento
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-prose">
              Revise uma oportunidade na lista e promova para o quadro quando decidir preparar o envio.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('oportunidades')}
              className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold"
            >
              Ir para oportunidades
            </button>
          </section>
        ) : viewMode === 'list' ? (
          /* Semantic List View */
          <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
            <table className="w-full text-left border-collapse min-w-[760px]">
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
                  const eligStatus = eligibilityByOppId.get(app.opportunityId) ?? 'desconhecido';
                  const ds = getDeadlineStatus(app.deadline);
                  const doneCount = app.tasks.filter((t) => t.done).length;
                  return (
                    <tr key={app.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface">
                            {app.title}
                          </span>
                          <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {app.sourceLabel}
                          </span>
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
                          {STAGES.map((st) => (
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
                        {app.nextStep && <span className="block mt-0.5">{app.nextStep}</span>}
                      </td>
                      <td className="no-print px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            modalTriggerRef.current = document.activeElement as HTMLElement | null;
                            setConfirmDeleteApp(app);
                          }}
                          aria-label={`Remover candidatura ${app.title}`}
                          className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Accessible Board View (no drag required) */
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
            {STAGES.map((stage) => {
              const list = applications.filter((a) => a.stage === stage.key);
              return (
                <section
                  key={stage.key}
                  aria-label={`Coluna ${stage.label}`}
                  className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-3"
                >
                  <header className="flex items-center justify-between">
                    <h2 className="font-semibold text-[15px] text-light-on-surface dark:text-dark-on-surface">
                      {stage.label}
                    </h2>
                    <span className="inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono text-xs tabular-nums">
                      {list.length}
                    </span>
                  </header>

                  <div className="flex flex-col gap-3 min-h-[96px]">
                    {list.length === 0 ? (
                      <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant p-3 text-center border border-dashed border-light-outline-variant dark:border-dark-outline-variant rounded">
                        Sem itens nesta etapa
                      </p>
                    ) : (
                      list.map((app) => {
                        const eligStatus = eligibilityByOppId.get(app.opportunityId) ?? 'desconhecido';
                        const doneCount = app.tasks.filter((t) => t.done).length;
                        const ds = getDeadlineStatus(app.deadline);

                        return (
                          <article
                            key={app.id}
                            className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-3 flex flex-col gap-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <EligibilityBadge status={eligStatus} />
                              <button
                                type="button"
                                onClick={() => openEditDetails(app)}
                                className="font-mono text-xs tabular-nums font-semibold text-light-link dark:text-dark-link hover:underline min-h-[44px] sm:min-h-[36px] px-1"
                                title="Editar prazo e próximo passo"
                              >
                                {formatDateBr(app.deadline)}
                              </button>
                            </div>
                            {(ds.severity === 'critical' || ds.severity === 'overdue' || ds.severity === 'soon') && (
                              <div>
                                <DeadlineBadge status={ds} />
                              </div>
                            )}

                            <h3 className="font-semibold text-[14px] leading-snug text-light-on-surface dark:text-dark-on-surface">
                              {app.title}
                            </h3>
                            <p className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                              {app.sourceLabel}
                            </p>

                            {app.nextStep && (
                              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant bg-light-surface dark:bg-dark-surface p-2 rounded">
                                <strong className="text-light-on-surface dark:text-dark-on-surface">Próximo passo:</strong>{' '}
                                {app.nextStep}
                              </p>
                            )}

                            <div className="border-t border-light-outline-variant dark:border-dark-outline-variant pt-2 flex flex-col gap-1">
                              <div className="flex items-center justify-between text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant font-mono tabular-nums">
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
                                      className="mt-0.5 rounded border-light-outline dark:border-dark-outline text-light-primary"
                                    />
                                    <span
                                      className={`text-xs leading-snug ${
                                        t.done
                                          ? 'line-through text-light-on-surface-variant dark:text-dark-on-surface-variant'
                                          : 'text-light-on-surface dark:text-dark-on-surface'
                                      }`}
                                    >
                                      {t.label}
                                    </span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteTask(app.id, t.id)}
                                    aria-label={`Remover tarefa ${t.label}`}
                                    className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error hover:bg-light-error-container/40 dark:hover:bg-dark-error-container/30 shrink-0"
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
                                  className="flex-1 min-w-0 min-h-[44px] sm:min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleAddTask(app.id)}
                                  aria-label={`Adicionar tarefa em ${app.title}`}
                                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0"
                                >
                                  <Plus className="w-4 h-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <div className="no-print pt-1 flex items-end gap-1.5">
                              <label className="flex-1 flex flex-col gap-0.5">
                                <span className="text-[11px] font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  Mover etapa
                                </span>
                                <select
                                  aria-label={`Mover etapa de ${app.title}`}
                                  value={app.stage}
                                  onChange={(e) => onMoveStage(app.id, e.target.value as ApplicationStage)}
                                  className="min-h-[44px] px-2 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
                                >
                                  {STAGES.map((st) => (
                                    <option key={st.key} value={st.key}>
                                      {st.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  modalTriggerRef.current = document.activeElement as HTMLElement | null;
                                  setConfirmDeleteApp(app);
                                }}
                                aria-label={`Remover candidatura ${app.title}`}
                                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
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

      {/* Edit Independent Deadline & Next Step Modal */}
      {editingApp && (
        <div
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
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
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="edit-app-title" className="font-headline font-bold text-[18px]">
                Editar prazo e próximo passo
              </h2>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Fechar"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <ErrorSummary
              errors={editErrors}
              onJumpToField={() => editDeadlineRef.current?.focus()}
            />
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {editingApp.title} — prazo independente da oportunidade original, incluído no calendário e no ICS.
            </p>
            <label htmlFor="edit-app-deadline-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Prazo independente da candidatura</span>
              <input
                id="edit-app-deadline-input"
                ref={editDeadlineRef}
                type="date"
                value={editDeadline}
                aria-invalid={editErrors.length > 0}
                aria-describedby={editErrors.length > 0 ? 'edit-app-error' : undefined}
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
              {editErrors[0] && (
                <span id="edit-app-error" className="text-xs font-semibold text-light-error dark:text-dark-error">
                  {editErrors[0].message}
                </span>
              )}
            </label>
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
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={closeEditModal}
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover"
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
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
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
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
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
                className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteApplication(confirmDeleteApp.id);
                  closeDeleteModal();
                }}
                className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold hover:opacity-90"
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
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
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
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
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
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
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
