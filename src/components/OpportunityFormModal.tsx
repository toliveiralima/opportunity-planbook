import { useState, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type {
  EffortLevel,
  FormErrorItem,
  Opportunity,
  OpportunityGroup,
  RemunerationStatus,
} from '../types';
import {
  extractDomainLabel,
  getTodayIso,
  isDuplicateUrl,
  isValidIsoDate,
  validateUrlInput,
} from '../lib/domain';
import { ErrorSummary } from './ErrorSummary';
import { useFocusTrap } from '../lib/useFocusTrap';

interface OpportunityFormModalProps {
  open: boolean;
  editing: Opportunity | null;
  defaultGroup?: OpportunityGroup;
  initialUrl?: string;
  existingOpportunities: Opportunity[];
  onClose: () => void;
  onSave: (opp: Opportunity, isNew: boolean) => void;
}

export function OpportunityFormModal({
  open,
  editing,
  defaultGroup = 'academico',
  initialUrl = '',
  existingOpportunities,
  onClose,
  onSave,
}: OpportunityFormModalProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [group, setGroup] = useState<OpportunityGroup>(defaultGroup);
  const [deadline, setDeadline] = useState('');
  const [benefitDeadline, setBenefitDeadline] = useState('');
  const [benefitLabel, setBenefitLabel] = useState('');
  const [isRemote, setIsRemote] = useState<'yes' | 'no' | 'unknown'>('unknown');
  const [isFree, setIsFree] = useState<'yes' | 'no' | 'unknown'>('unknown');
  const [remunerationText, setRemunerationText] = useState('');
  const [remunerationStatus, setRemunerationStatus] = useState<RemunerationStatus>('desconhecida');
  const [effort, setEffort] = useState<EffortLevel>('medio');
  const [compatibilityLevel, setCompatibilityLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [valueLevel, setValueLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FormErrorItem[]>([]);

  const modalRef = useRef<HTMLFormElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const urlRef = useRef<HTMLInputElement | null>(null);
  const deadlineRef = useRef<HTMLInputElement | null>(null);
  const benefitDeadlineRef = useRef<HTMLInputElement | null>(null);

  const errorFor = (fieldId: string) => errors.find((e) => e.fieldId === fieldId)?.message || '';
  const clearFieldError = (fieldId: string) => {
    setErrors((prev) => (prev.some((e) => e.fieldId === fieldId) ? prev.filter((e) => e.fieldId !== fieldId) : prev));
  };

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setTitle(editing.title);
      setUrl(editing.url);
      setGroup(editing.group);
      setDeadline(editing.deadline);
      setBenefitDeadline(editing.benefitDeadline || '');
      setBenefitLabel(editing.benefitLabel || '');
      setIsRemote(editing.isRemote === true ? 'yes' : editing.isRemote === false ? 'no' : 'unknown');
      setIsFree(editing.isFree === true ? 'yes' : editing.isFree === false ? 'no' : 'unknown');
      setRemunerationText(editing.remunerationText);
      setRemunerationStatus(editing.remunerationStatus);
      setEffort(editing.effort);
      setCompatibilityLevel(editing.compatibilityLevel);
      setValueLevel(editing.valueLevel);
      setNotes(editing.notes);
    } else {
      setTitle('');
      setUrl(initialUrl);
      setGroup(defaultGroup);
      setDeadline('');
      setBenefitDeadline('');
      setBenefitLabel('');
      setIsRemote('unknown');
      setIsFree('unknown');
      setRemunerationText('');
      setRemunerationStatus('desconhecida');
      setEffort('medio');
      setCompatibilityLevel(3);
      setValueLevel(3);
      setNotes('');
    }
    setErrors([]);
    window.setTimeout(() => titleRef.current?.focus(), 20);
  }, [open, editing, defaultGroup, initialUrl]);

  useFocusTrap(open, modalRef, {
    onEscape: onClose,
    initialFocusRef: titleRef,
  });

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanUrl = url.trim();
    const found: FormErrorItem[] = [];

    if (!cleanTitle) {
      found.push({ fieldId: 'opp-form-title-input', message: 'Informe um título para a oportunidade.' });
    }
    const urlCheck = validateUrlInput(cleanUrl);
    if (!urlCheck.valid || !urlCheck.normalized) {
      found.push({
        fieldId: 'opp-form-url-input',
        message: urlCheck.error || 'Informe uma URL válida iniciando com http:// ou https://.',
      });
    } else {
      const dupCheck = isDuplicateUrl(cleanUrl, existingOpportunities, editing?.id);
      if (dupCheck.duplicate) {
        found.push({
          fieldId: 'opp-form-url-input',
          message: 'Duplicidade detectada: esta URL normalizada já está cadastrada no Opportunity Planbook.',
        });
      }
    }
    if (deadline && !isValidIsoDate(deadline)) {
      found.push({ fieldId: 'opp-form-deadline-input', message: 'A data de prazo informada é inválida.' });
    }
    if (benefitDeadline && !isValidIsoDate(benefitDeadline)) {
      found.push({
        fieldId: 'opp-form-benefit-deadline-input',
        message: 'A data do prazo de benefício é inválida.',
      });
    }

    if (found.length > 0) {
      setErrors(found);
      return;
    }

    const normalized = urlCheck.normalized!;
    setErrors([]);

    const nowIso = new Date().toISOString();
    const today = getTodayIso();

    const saved: Opportunity = editing
      ? {
          ...editing,
          title: cleanTitle,
          url: cleanUrl,
          normalizedUrl: normalized,
          sourceLabel: extractDomainLabel(cleanUrl),
          group,
          deadline,
          benefitDeadline: benefitDeadline || undefined,
          benefitLabel: benefitLabel.trim() || undefined,
          isRemote: isRemote === 'yes' ? true : isRemote === 'no' ? false : null,
          isFree: isFree === 'yes' ? true : isFree === 'no' ? false : null,
          remunerationText: remunerationText.trim() || 'Não informada',
          remunerationStatus,
          effort,
          compatibilityLevel,
          valueLevel,
          notes: notes.trim(),
          updatedAt: nowIso,
        }
      : {
          id: `opp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanTitle,
          url: cleanUrl,
          normalizedUrl: normalized,
          sourceLabel: extractDomainLabel(cleanUrl),
          group,
          verifiedAt: today,
          deadline,
          benefitDeadline: benefitDeadline || undefined,
          benefitLabel: benefitLabel.trim() || undefined,
          isRemote: isRemote === 'yes' ? true : isRemote === 'no' ? false : null,
          isFree: isFree === 'yes' ? true : isFree === 'no' ? false : null,
          remunerationText: remunerationText.trim() || 'Não informada',
          remunerationStatus,
          effort,
          compatibilityLevel,
          valueLevel,
          notes: notes.trim(),
          isExample: false,
          criteria: [
            {
              id: `crit-${Date.now()}-1`,
              label: 'Elegibilidade e requisitos obrigatórios do edital',
              required: true,
              status: 'desconhecido',
              evidence: 'Aguardando verificação manual da fonte.',
            },
          ],
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSave(saved, !editing);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-ink/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="opp-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        ref={modalRef}
        tabIndex={-1}
        noValidate
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-6 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="opp-form-title" className="font-headline font-bold text-[18px]">
            {editing ? 'Editar oportunidade' : 'Cadastrar oportunidade'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <ErrorSummary
          errors={errors}
          onJumpToField={(fieldId) => {
            if (fieldId === 'opp-form-title-input') titleRef.current?.focus();
            else if (fieldId === 'opp-form-url-input') urlRef.current?.focus();
            else if (fieldId === 'opp-form-deadline-input') deadlineRef.current?.focus();
            else if (fieldId === 'opp-form-benefit-deadline-input') benefitDeadlineRef.current?.focus();
          }}
        />

        <label htmlFor="opp-form-title-input" className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Título *</span>
          <input
            id="opp-form-title-input"
            ref={titleRef}
            type="text"
            value={title}
            aria-invalid={Boolean(errorFor('opp-form-title-input'))}
            aria-describedby={errorFor('opp-form-title-input') ? 'opp-form-title-err' : undefined}
            onChange={(e) => {
              setTitle(e.target.value);
              clearFieldError('opp-form-title-input');
            }}
            placeholder="Ex.: Bolsa de pesquisa aberta"
            className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm ${
              errorFor('opp-form-title-input')
                ? 'border-light-error dark:border-dark-error'
                : 'border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          />
          {errorFor('opp-form-title-input') && (
            <span id="opp-form-title-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
              {errorFor('opp-form-title-input')}
            </span>
          )}
        </label>

        <label htmlFor="opp-form-url-input" className="flex flex-col gap-1">
          <span className="text-xs font-semibold">URL da fonte (verificação automática de duplicidade) *</span>
          <input
            id="opp-form-url-input"
            ref={urlRef}
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            value={url}
            aria-invalid={Boolean(errorFor('opp-form-url-input'))}
            aria-describedby={errorFor('opp-form-url-input') ? 'opp-form-url-err' : undefined}
            onChange={(e) => {
              setUrl(e.target.value);
              clearFieldError('opp-form-url-input');
            }}
            placeholder="https://exemplo.org/edital"
            className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
              errorFor('opp-form-url-input')
                ? 'border-light-error dark:border-dark-error'
                : 'border-light-outline-variant dark:border-dark-outline-variant'
            }`}
          />
          {errorFor('opp-form-url-input') && (
            <span id="opp-form-url-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
              {errorFor('opp-form-url-input')}
            </span>
          )}
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Grupo</span>
            <select
              value={group}
              onChange={(e) => setGroup(e.target.value as OpportunityGroup)}
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm font-semibold"
            >
              <option value="academico">Acadêmico</option>
              <option value="carreira">Carreira e renda</option>
              <option value="beneficios">Benefícios</option>
            </select>
          </label>
          <label htmlFor="opp-form-deadline-input" className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Prazo principal</span>
            <input
              id="opp-form-deadline-input"
              ref={deadlineRef}
              type="date"
              value={deadline}
              aria-invalid={Boolean(errorFor('opp-form-deadline-input'))}
              aria-describedby={errorFor('opp-form-deadline-input') ? 'opp-form-deadline-err' : undefined}
              onChange={(e) => {
                setDeadline(e.target.value);
                clearFieldError('opp-form-deadline-input');
              }}
              className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
                errorFor('opp-form-deadline-input')
                  ? 'border-light-error dark:border-dark-error'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            />
            {errorFor('opp-form-deadline-input') && (
              <span id="opp-form-deadline-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                {errorFor('opp-form-deadline-input')}
              </span>
            )}
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label htmlFor="opp-form-benefit-deadline-input" className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Prazo de benefício separado (opcional)</span>
            <input
              id="opp-form-benefit-deadline-input"
              ref={benefitDeadlineRef}
              type="date"
              value={benefitDeadline}
              aria-invalid={Boolean(errorFor('opp-form-benefit-deadline-input'))}
              aria-describedby={errorFor('opp-form-benefit-deadline-input') ? 'opp-form-benefit-deadline-err' : undefined}
              onChange={(e) => {
                setBenefitDeadline(e.target.value);
                clearFieldError('opp-form-benefit-deadline-input');
              }}
              className={`min-h-[44px] px-3 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
                errorFor('opp-form-benefit-deadline-input')
                  ? 'border-light-error dark:border-dark-error'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            />
            {errorFor('opp-form-benefit-deadline-input') && (
              <span id="opp-form-benefit-deadline-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                {errorFor('opp-form-benefit-deadline-input')}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Descrição do benefício</span>
            <input
              type="text"
              value={benefitLabel}
              onChange={(e) => setBenefitLabel(e.target.value)}
              placeholder="Ex.: Isenção de taxa"
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Remuneração / bolsa / custo</span>
            <input
              type="text"
              value={remunerationText}
              onChange={(e) => setRemunerationText(e.target.value)}
              placeholder="Ex.: Gratuito (R$ 0) ou USD 3.000"
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Confirmação da remuneração</span>
            <select
              value={remunerationStatus}
              onChange={(e) => setRemunerationStatus(e.target.value as RemunerationStatus)}
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm font-semibold"
            >
              <option value="desconhecida">Desconhecida</option>
              <option value="estimada">Estimada</option>
              <option value="confirmada">Confirmada</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">100% remoto?</span>
            <select
              value={isRemote}
              onChange={(e) => setIsRemote(e.target.value as 'yes' | 'no' | 'unknown')}
              className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
            >
              <option value="unknown">Desconhecido</option>
              <option value="yes">Sim</option>
              <option value="no">Não</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Gratuito?</span>
            <select
              value={isFree}
              onChange={(e) => setIsFree(e.target.value as 'yes' | 'no' | 'unknown')}
              className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
            >
              <option value="unknown">Desconhecido</option>
              <option value="yes">Sim (R$ 0)</option>
              <option value="no">Não</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Esforço</span>
            <select
              value={effort}
              onChange={(e) => setEffort(e.target.value as EffortLevel)}
              className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-semibold"
            >
              <option value="baixo">Baixo</option>
              <option value="medio">Médio</option>
              <option value="alto">Alto</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Compatibilidade (1–5)</span>
            <select
              value={compatibilityLevel}
              onChange={(e) => setCompatibilityLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-mono"
            >
              <option value={1}>1 — Baixa</option>
              <option value={2}>2 — Parcial baixa</option>
              <option value={3}>3 — Moderada</option>
              <option value={4}>4 — Boa</option>
              <option value={5}>5 — Alta</option>
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Valor / impacto (1–5)</span>
            <select
              value={valueLevel}
              onChange={(e) => setValueLevel(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="min-h-[44px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-xs font-mono"
            >
              <option value={1}>1 — Baixo</option>
              <option value={2}>2 — Moderado baixo</option>
              <option value={3}>3 — Médio</option>
              <option value={4}>4 — Alto</option>
              <option value={5}>5 — Muito alto</option>
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Notas (sem dados pessoais sensíveis)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Resumo da fonte, documentos exigidos ou pendências..."
            className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low active:bg-light-surface-container dark:active:bg-dark-surface-container"
          >
            Cancelar
          </button>
          <button
            type="submit"
            className="min-h-[44px] px-5 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary text-sm font-semibold hover:bg-light-primary-hover dark:hover:bg-dark-primary-hover active:bg-light-primary-pressed dark:active:bg-dark-primary-pressed"
          >
            Salvar oportunidade
          </button>
        </div>
      </form>
    </div>
  );
}
