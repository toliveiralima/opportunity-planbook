import { useMemo, useRef, useState } from 'react';
import { Contrast, Plus, Trash2, Pencil, X, ExternalLink } from 'lucide-react';
import type { Competency, CompetencyStatus, FormErrorItem, Opportunity, ThemePreference } from '../types';
import { formatDateBr, getTodayIso, validateUrlInput } from '../lib/domain';
import { SuccessBadge, WarningBadge } from '../components/StatusBadge';
import { ErrorSummary } from '../components/ErrorSummary';
import { useFocusTrap } from '../lib/useFocusTrap';

interface CompetenciesViewProps {
  competencies: Competency[];
  opportunities: Opportunity[];
  theme: ThemePreference;
  onToggleTheme: () => void;
  onSaveCompetency: (comp: Competency, isNew: boolean) => void;
  onDeleteCompetency: (id: string) => void;
}

export function CompetenciesView({
  competencies,
  opportunities,
  theme,
  onToggleTheme,
  onSaveCompetency,
  onDeleteCompetency,
}: CompetenciesViewProps) {
  const [filter, setFilter] = useState<'all' | CompetencyStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Competency | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Competency | null>(null);

  const [name, setName] = useState('');
  const [status, setStatus] = useState<CompetencyStatus>('comprovada');
  const [evidence, setEvidence] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [linkedIds, setLinkedIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<FormErrorItem[]>([]);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const evidenceRef = useRef<HTMLInputElement | null>(null);
  const evidenceUrlRef = useRef<HTMLInputElement | null>(null);
  const editModalRef = useRef<HTMLFormElement | null>(null);
  const deleteModalRef = useRef<HTMLDivElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const restoreFocus = () => {
    const target = modalTriggerRef.current;
    modalTriggerRef.current = null;
    if (target && target.isConnected) {
      window.setTimeout(() => target.focus(), 20);
    }
  };

  const closeEditModal = () => {
    setModalOpen(false);
    restoreFocus();
  };

  const closeDeleteModal = () => {
    setConfirmDelete(null);
    restoreFocus();
  };

  useFocusTrap(modalOpen, editModalRef, {
    onEscape: closeEditModal,
    initialFocusRef: nameRef,
  });

  useFocusTrap(Boolean(confirmDelete), deleteModalRef, {
    onEscape: closeDeleteModal,
    initialFocusRef: deleteCancelRef,
  });

  const errorFor = (fieldId: string) => errors.find((e) => e.fieldId === fieldId)?.message || '';
  const clearFieldError = (fieldId: string) => {
    setErrors((prev) => (prev.some((e) => e.fieldId === fieldId) ? prev.filter((e) => e.fieldId !== fieldId) : prev));
  };

  const { evidencedCount, gapCount, linkedOppCount } = useMemo(() => {
    const evidenced = competencies.filter((c) => c.status === 'comprovada').length;
    return {
      evidencedCount: evidenced,
      gapCount: competencies.length - evidenced,
      linkedOppCount: new Set(competencies.flatMap((c) => c.linkedOpportunityIds)).size,
    };
  }, [competencies]);

  const oppTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of opportunities) map.set(o.id, o.title);
    return map;
  }, [opportunities]);

  const visible = useMemo(
    () => (filter === 'all' ? competencies : competencies.filter((c) => c.status === filter)),
    [competencies, filter],
  );

  const openCreate = () => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditing(null);
    setName('');
    setStatus('comprovada');
    setEvidence('');
    setEvidenceUrl('');
    setLinkedIds([]);
    setErrors([]);
    setModalOpen(true);
    window.setTimeout(() => nameRef.current?.focus(), 20);
  };

  const openEdit = (comp: Competency, focusEvidence = false) => {
    modalTriggerRef.current = document.activeElement as HTMLElement | null;
    setEditing(comp);
    setName(comp.name);
    setStatus(focusEvidence ? 'comprovada' : comp.status);
    setEvidence(comp.status === 'lacuna' && focusEvidence ? '' : comp.evidence);
    setEvidenceUrl(comp.evidenceUrl || '');
    setLinkedIds(comp.linkedOpportunityIds);
    setErrors([]);
    setModalOpen(true);
    window.setTimeout(() => {
      if (focusEvidence) evidenceRef.current?.focus();
      else nameRef.current?.focus();
    }, 20);
  };

  const toggleLinkedOpp = (oppId: string) => {
    setLinkedIds((prev) =>
      prev.includes(oppId) ? prev.filter((id) => id !== oppId) : [...prev, oppId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const found: FormErrorItem[] = [];
    if (!name.trim()) {
      found.push({ fieldId: 'comp-name-input', message: 'Preencha o nome da competência.' });
    }
    if (evidenceUrl.trim()) {
      const check = validateUrlInput(evidenceUrl);
      if (!check.valid) {
        found.push({
          fieldId: 'comp-evidence-url-input',
          message: check.error || 'Informe uma URL de evidência válida (http:// ou https://).',
        });
      }
    }
    if (status === 'comprovada' && !evidence.trim() && !evidenceUrl.trim()) {
      found.push({
        fieldId: 'comp-evidence-input',
        message: 'Para marcar como Comprovada, informe uma evidência ou URL de referência.',
      });
    }
    if (found.length > 0) {
      setErrors(found);
      return;
    }
    setErrors([]);

    const saved: Competency = {
      id: editing?.id || `comp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim(),
      status,
      evidence:
        evidence.trim() || (status === 'lacuna' ? 'Sem evidência registrada ainda' : evidenceUrl.trim()),
      evidenceUrl: evidenceUrl.trim() || undefined,
      verifiedAt: status === 'comprovada' ? getTodayIso() : editing?.verifiedAt,
      linkedOpportunityIds: linkedIds,
      updatedAt: new Date().toISOString(),
    };

    onSaveCompetency(saved, !editing);
    setModalOpen(false);
    restoreFocus();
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
            Competências e Evidências
          </h1>
          <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Matriz com evidências concretas, lacunas e próxima ação vinculada.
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
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-xs font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Registrar evidência</span>
          </button>
        </div>
      </header>

      <main className="p-4 lg:p-6 max-w-[1184px] w-full flex flex-col gap-4">
        <div className="lg:hidden flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-headline font-bold text-[22px] leading-tight">
              Competências
            </h1>
            <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Evidências concretas e lacunas.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            aria-label="Registrar evidência"
            className="no-print inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shrink-0"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Compact KPI Strip */}
        <section
          aria-label="Resumo de competências"
          className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-light-outline-variant dark:divide-dark-outline-variant"
        >
          <div className="p-4 flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Com evidência
            </span>
            <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-success dark:text-dark-success">
              {evidencedCount}
            </span>
          </div>
          <div className="p-4 flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Lacunas abertas
            </span>
            <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-warning dark:text-dark-warning">
              {gapCount}
            </span>
          </div>
          <div className="p-4 flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Oportunidades vinculadas
            </span>
            <span className="font-headline font-bold text-[28px] leading-[34px] tabular-nums text-light-on-surface dark:text-dark-on-surface">
              {linkedOppCount}
            </span>
          </div>
        </section>

        {/* Filter Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar competências">
            {(
              [
                ['all', `Todas (${competencies.length})`],
                ['comprovada', `Comprovadas (${evidencedCount})`],
                ['lacuna', `Lacunas (${gapCount})`],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={filter === val}
                onClick={() => setFilter(val)}
                className={`min-h-[40px] px-3 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                  filter === val
                    ? 'bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border border-light-primary/25 dark:border-dark-primary/30'
                    : 'border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span role="status" aria-live="polite" className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {visible.length} de {competencies.length}
          </span>
        </div>

        {/* Semantic Matrix Table */}
        <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest">
          {visible.length === 0 ? (
            <div className="p-8 text-center flex flex-col items-center gap-3">
              <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Nenhuma competência encontrada neste filtro.
              </p>
              {filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="min-h-[40px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold"
                >
                  Mostrar todas
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[740px]">
              <caption className="sr-only">Matriz de competências, evidências e próximas ações</caption>
              <thead className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-b border-light-outline-variant dark:border-dark-outline-variant">
                <tr>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Competência
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Situação
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Evidência / Referência
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Próxima ação
                  </th>
                  <th scope="col" className="no-print px-4 py-2.5 text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant text-right">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
                {visible.map((c) => {
                  const linkedTitles = c.linkedOpportunityIds
                    .map((id) => oppTitleById.get(id))
                    .filter(Boolean) as string[];

                  return (
                    <tr key={c.id} className="hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low">
                      <td className="px-4 py-3">
                        <span className="font-semibold text-[14px] text-light-on-surface dark:text-dark-on-surface block">
                          {c.name}
                        </span>
                        <span className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {linkedTitles.length > 0 ? linkedTitles.join(' · ') : 'Registro manual'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {c.status === 'comprovada' ? (
                          <SuccessBadge label="Comprovada" />
                        ) : (
                          <WarningBadge label="Lacuna" />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-words">
                            {c.evidence}
                            {c.verifiedAt ? ` · Verificado ${formatDateBr(c.verifiedAt)}` : ''}
                          </span>
                          {c.evidenceUrl && /^https?:\/\//i.test(c.evidenceUrl) && (
                            <a
                              href={c.evidenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-light-link dark:text-dark-link hover:underline break-all"
                            >
                              <span>{c.evidenceUrl}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {c.status === 'lacuna' ? (
                          <button
                            type="button"
                            onClick={() => openEdit(c, true)}
                            className="no-print min-h-[36px] px-2.5 rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container font-semibold hover:opacity-90 whitespace-nowrap"
                          >
                            Anexar evidência
                          </button>
                        ) : (
                          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Manter atualizada
                          </span>
                        )}
                      </td>
                      <td className="no-print px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label={`Editar ${c.name}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
                          >
                            <Pencil className="w-4 h-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              modalTriggerRef.current = document.activeElement as HTMLElement | null;
                              setConfirmDelete(c);
                            }}
                            aria-label={`Excluir ${c.name}`}
                            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error hover:border-light-error dark:hover:border-dark-error hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40"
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
          )}
        </div>
      </main>

      {/* Add/Edit Competency Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comp-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeEditModal();
          }}
        >
          <form
            ref={editModalRef}
            tabIndex={-1}
            noValidate
            onSubmit={handleSubmit}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="comp-modal-title" className="font-headline font-bold text-[18px]">
                {editing ? 'Editar competência / evidência' : 'Registrar evidência'}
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
              errors={errors}
              onJumpToField={(fieldId) => {
                if (fieldId === 'comp-name-input') nameRef.current?.focus();
                else if (fieldId === 'comp-evidence-input') evidenceRef.current?.focus();
                else if (fieldId === 'comp-evidence-url-input') evidenceUrlRef.current?.focus();
              }}
            />

            <label htmlFor="comp-name-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Competência *</span>
              <input
                id="comp-name-input"
                ref={nameRef}
                type="text"
                value={name}
                aria-invalid={Boolean(errorFor('comp-name-input'))}
                aria-describedby={errorFor('comp-name-input') ? 'comp-name-err' : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  clearFieldError('comp-name-input');
                }}
                placeholder="Ex.: Design instrucional acessível"
                className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm ${
                  errorFor('comp-name-input')
                    ? 'border-light-error dark:border-dark-error'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              />
              {errorFor('comp-name-input') && (
                <span id="comp-name-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                  {errorFor('comp-name-input')}
                </span>
              )}
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Situação</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as CompetencyStatus)}
                className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm font-semibold"
              >
                <option value="comprovada">Comprovada (com evidência)</option>
                <option value="lacuna">Lacuna (pendente)</option>
              </select>
            </label>

            <label htmlFor="comp-evidence-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">Descrição da evidência</span>
              <input
                id="comp-evidence-input"
                ref={evidenceRef}
                type="text"
                value={evidence}
                aria-invalid={Boolean(errorFor('comp-evidence-input'))}
                aria-describedby={errorFor('comp-evidence-input') ? 'comp-evidence-err' : undefined}
                onChange={(e) => {
                  setEvidence(e.target.value);
                  clearFieldError('comp-evidence-input');
                }}
                placeholder="Ex.: Estudo de caso publicado ou repositório"
                className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm ${
                  errorFor('comp-evidence-input')
                    ? 'border-light-error dark:border-dark-error'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              />
              {errorFor('comp-evidence-input') && (
                <span id="comp-evidence-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                  {errorFor('comp-evidence-input')}
                </span>
              )}
            </label>

            <label htmlFor="comp-evidence-url-input" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">URL da evidência (opcional)</span>
              <input
                id="comp-evidence-url-input"
                ref={evidenceUrlRef}
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={evidenceUrl}
                aria-invalid={Boolean(errorFor('comp-evidence-url-input'))}
                aria-describedby={errorFor('comp-evidence-url-input') ? 'comp-evidence-url-err' : undefined}
                onChange={(e) => {
                  setEvidenceUrl(e.target.value);
                  clearFieldError('comp-evidence-url-input');
                }}
                placeholder="https://repositorio.exemplo.org/estudo-de-caso"
                className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
                  errorFor('comp-evidence-url-input')
                    ? 'border-light-error dark:border-dark-error'
                    : 'border-light-outline-variant dark:border-dark-outline-variant'
                }`}
              />
              {errorFor('comp-evidence-url-input') && (
                <span id="comp-evidence-url-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                  {errorFor('comp-evidence-url-input')}
                </span>
              )}
            </label>

            {opportunities.length > 0 && (
              <fieldset className="flex flex-col gap-1.5">
                <legend className="text-xs font-semibold">Vincular oportunidades</legend>
                <div className="max-h-[140px] overflow-y-auto border border-light-outline-variant dark:border-dark-outline-variant rounded p-2 flex flex-col gap-1">
                  {opportunities.map((o) => (
                    <label key={o.id} className="flex items-center gap-2 text-xs cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={linkedIds.includes(o.id)}
                        onChange={() => toggleLinkedOpp(o.id)}
                        className="rounded border-light-outline text-light-primary"
                      />
                      <span className="truncate">{o.title}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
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

      {/* Explicit Delete Competency Confirmation */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-comp-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDeleteModal();
          }}
        >
          <div
            ref={deleteModalRef}
            tabIndex={-1}
            className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-5 flex flex-col gap-4"
          >
            <h2 id="del-comp-title" className="font-headline font-bold text-[18px] text-light-error dark:text-dark-error">
              Excluir competência?
            </h2>
            <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              <strong>{confirmDelete.name}</strong> será removida da matriz. Você poderá desfazer logo após pela notificação.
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
                  onDeleteCompetency(confirmDelete.id);
                  closeDeleteModal();
                }}
                className="min-h-[44px] px-4 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error text-sm font-semibold hover:opacity-90"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
