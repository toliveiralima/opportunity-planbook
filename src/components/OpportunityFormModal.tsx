import { randomSuffix } from '../lib/randomSuffix';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type {
  EffortLevel,
  FormErrorItem,
  Opportunity,
  OpportunityGroup,
  RemunerationStatus,
} from '../types';
import {
  appendChangeHistory,
  extractDomainLabel,
  findSimilarOpportunities,
  getTodayBrazilIso,
  isDuplicateUrl,
  isValidIsoDate,
  validateUrlInput,
} from '../lib/domain';
import { ErrorSummary } from './ErrorSummary';
import { useFocusTrap } from '../lib/useFocusTrap';
import {
  buildCriteriaFromTemplate,
  CRITERIA_TEMPLATE_PRESETS,
} from '../lib/workflows';

interface OpportunityFormModalProps {
  open: boolean;
  editing: Opportunity | null;
  prefill?: Partial<Opportunity> | null;
  prefillNotice?: string;
  defaultGroup?: OpportunityGroup;
  initialUrl?: string;
  existingOpportunities: Opportunity[];
  onClose: () => void;
  onSave: (opp: Opportunity, isNew: boolean) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

function parseListInput(raw: string, separator: RegExp): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(separator)) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function OpportunityFormModal({
  open,
  editing,
  prefill = null,
  prefillNotice = '',
  defaultGroup = 'academico',
  initialUrl = '',
  existingOpportunities,
  onClose,
  onSave,
  onDirtyChange,
}: OpportunityFormModalProps) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [group, setGroup] = useState<OpportunityGroup>(defaultGroup);
  const [verifiedAt, setVerifiedAt] = useState(getTodayBrazilIso());
  const [deadline, setDeadline] = useState('');
  const [benefitDeadline, setBenefitDeadline] = useState('');
  const [benefitLabel, setBenefitLabel] = useState('');
  const [isRemote, setIsRemote] = useState<'yes' | 'no' | 'unknown'>('unknown');
  const [isFree, setIsFree] = useState<'yes' | 'no' | 'unknown'>('unknown');
  const [remunerationText, setRemunerationText] = useState('');
  const [remunerationStatus, setRemunerationStatus] = useState<RemunerationStatus>('desconhecida');
  const [costsText, setCostsText] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [docsText, setDocsText] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [effort, setEffort] = useState<EffortLevel>('medio');
  const [compatibilityLevel, setCompatibilityLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [valueLevel, setValueLevel] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [notes, setNotes] = useState('');
  const [criteriaTemplateId, setCriteriaTemplateId] = useState('');
  const [errors, setErrors] = useState<FormErrorItem[]>([]);

  const modalRef = useRef<HTMLFormElement | null>(null);
  const titleRef = useRef<HTMLInputElement | null>(null);
  const urlRef = useRef<HTMLInputElement | null>(null);
  const deadlineRef = useRef<HTMLInputElement | null>(null);
  const benefitDeadlineRef = useRef<HTMLInputElement | null>(null);
  const verifiedAtRef = useRef<HTMLInputElement | null>(null);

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
      setVerifiedAt(editing.verifiedAt || getTodayBrazilIso());
      setDeadline(editing.deadline);
      setBenefitDeadline(editing.benefitDeadline || '');
      setBenefitLabel(editing.benefitLabel || '');
      setIsRemote(editing.isRemote === true ? 'yes' : editing.isRemote === false ? 'no' : 'unknown');
      setIsFree(editing.isFree === true ? 'yes' : editing.isFree === false ? 'no' : 'unknown');
      setRemunerationText(editing.remunerationText);
      setRemunerationStatus(editing.remunerationStatus);
      setCostsText(editing.costsText || '');
      setTagsText((editing.tags || []).join(', '));
      setDocsText((editing.requiredDocs || []).join('\n'));
      setFavorite(Boolean(editing.favorite));
      setEffort(editing.effort);
      setCompatibilityLevel(editing.compatibilityLevel);
      setValueLevel(editing.valueLevel);
      setNotes(editing.notes);
    } else if (prefill) {
      setTitle(prefill.title || '');
      setUrl(prefill.url ?? initialUrl);
      setGroup(prefill.group || defaultGroup);
      setVerifiedAt(getTodayBrazilIso());
      setDeadline(prefill.deadline || '');
      setBenefitDeadline(prefill.benefitDeadline || '');
      setBenefitLabel(prefill.benefitLabel || '');
      setIsRemote(prefill.isRemote === true ? 'yes' : prefill.isRemote === false ? 'no' : 'unknown');
      setIsFree(prefill.isFree === true ? 'yes' : prefill.isFree === false ? 'no' : 'unknown');
      setRemunerationText(prefill.remunerationText || '');
      setRemunerationStatus(prefill.remunerationStatus || 'desconhecida');
      setCostsText(prefill.costsText || '');
      setTagsText((prefill.tags || []).join(', '));
      setDocsText((prefill.requiredDocs || []).join('\n'));
      setFavorite(Boolean(prefill.favorite));
      setEffort(prefill.effort || 'medio');
      setCompatibilityLevel(prefill.compatibilityLevel || 3);
      setValueLevel(prefill.valueLevel || 3);
      setNotes(prefill.notes || '');
    } else {
      setTitle('');
      setUrl(initialUrl);
      setGroup(defaultGroup);
      setVerifiedAt(getTodayBrazilIso());
      setDeadline('');
      setBenefitDeadline('');
      setBenefitLabel('');
      setIsRemote('unknown');
      setIsFree('unknown');
      setRemunerationText('');
      setRemunerationStatus('desconhecida');
      setCostsText('');
      setTagsText('');
      setDocsText('');
      setFavorite(false);
      setEffort('medio');
      setCompatibilityLevel(3);
      setValueLevel(3);
      setNotes('');
    }
    setCriteriaTemplateId('');
    setErrors([]);
    setConfirmDiscard(false);
  }, [open, editing, prefill, defaultGroup, initialUrl]);

  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const initialSnapshot = useMemo(() => {
    if (editing) {
      return JSON.stringify({
        title: editing.title,
        url: editing.url,
        group: editing.group,
        verifiedAt: editing.verifiedAt || getTodayBrazilIso(),
        deadline: editing.deadline || '',
        benefitDeadline: editing.benefitDeadline || '',
        benefitLabel: editing.benefitLabel || '',
        isRemote: editing.isRemote === true ? 'yes' : editing.isRemote === false ? 'no' : 'unknown',
        isFree: editing.isFree === true ? 'yes' : editing.isFree === false ? 'no' : 'unknown',
        remunerationText: editing.remunerationText || '',
        remunerationStatus: editing.remunerationStatus,
        costsText: editing.costsText || '',
        tagsText: (editing.tags || []).join(', '),
        docsText: (editing.requiredDocs || []).join('\n'),
        favorite: Boolean(editing.favorite),
        effort: editing.effort,
        compatibilityLevel: editing.compatibilityLevel,
        valueLevel: editing.valueLevel,
        notes: editing.notes || '',
      });
    }
    if (prefill) {
      return JSON.stringify({
        title: prefill.title || '',
        url: prefill.url || initialUrl,
        group: prefill.group || defaultGroup,
        verifiedAt: prefill.verifiedAt || getTodayBrazilIso(),
        deadline: prefill.deadline || '',
        benefitDeadline: prefill.benefitDeadline || '',
        benefitLabel: prefill.benefitLabel || '',
        isRemote: prefill.isRemote === true ? 'yes' : prefill.isRemote === false ? 'no' : 'unknown',
        isFree: prefill.isFree === true ? 'yes' : prefill.isFree === false ? 'no' : 'unknown',
        remunerationText: prefill.remunerationText || '',
        remunerationStatus: prefill.remunerationStatus || 'desconhecida',
        costsText: prefill.costsText || '',
        tagsText: (prefill.tags || []).join(', '),
        docsText: (prefill.requiredDocs || []).join('\n'),
        favorite: Boolean(prefill.favorite),
        effort: prefill.effort || 'medio',
        compatibilityLevel: prefill.compatibilityLevel || 3,
        valueLevel: prefill.valueLevel || 3,
        notes: prefill.notes || '',
      });
    }
    return JSON.stringify({
      title: '',
      url: initialUrl,
      group: defaultGroup,
      verifiedAt: getTodayBrazilIso(),
      deadline: '',
      benefitDeadline: '',
      benefitLabel: '',
      isRemote: 'unknown',
      isFree: 'unknown',
      remunerationText: '',
      remunerationStatus: 'desconhecida',
      costsText: '',
      tagsText: '',
      docsText: '',
      favorite: false,
      effort: 'medio',
      compatibilityLevel: 3,
      valueLevel: 3,
      notes: '',
    });
  }, [editing, prefill, defaultGroup, initialUrl]);

  const currentSnapshot = JSON.stringify({
    title,
    url,
    group,
    verifiedAt,
    deadline,
    benefitDeadline,
    benefitLabel,
    isRemote,
    isFree,
    remunerationText,
    remunerationStatus,
    costsText,
    tagsText,
    docsText,
    favorite,
    effort,
    compatibilityLevel,
    valueLevel,
    notes,
  });

  const isDirty = open && currentSnapshot !== initialSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      if (isDirty) onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  const requestClose = () => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  };

  useFocusTrap(open, modalRef, {
    onEscape: requestClose,
    initialFocusRef: titleRef,
  });

  const similarMatches = useMemo(() => {
    if (!open) return [];
    if (title.trim().length < 4 && !url.trim()) return [];
    return findSimilarOpportunities(title, url, existingOpportunities, editing?.id);
  }, [open, title, url, existingOpportunities, editing?.id]);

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
      const urlUnchangedOnExisting = Boolean(editing && editing.normalizedUrl === urlCheck.normalized);
      if (!urlUnchangedOnExisting) {
        const dupCheck = isDuplicateUrl(cleanUrl, existingOpportunities, editing?.id);
        if (dupCheck.duplicate) {
          found.push({
            fieldId: 'opp-form-url-input',
            message: 'Duplicidade detectada: esta URL normalizada já está cadastrada no Opportunity Planbook.',
          });
        }
      }
    }
    if (verifiedAt && !isValidIsoDate(verifiedAt)) {
      found.push({
        fieldId: 'opp-form-verified-input',
        message: 'A data de última verificação é inválida.',
      });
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
      const firstId = found[0].fieldId;
      window.requestAnimationFrame(() => {
        if (firstId === 'opp-form-title-input') titleRef.current?.focus();
        else if (firstId === 'opp-form-url-input') urlRef.current?.focus();
        else if (firstId === 'opp-form-verified-input') verifiedAtRef.current?.focus();
        else if (firstId === 'opp-form-deadline-input') deadlineRef.current?.focus();
        else if (firstId === 'opp-form-benefit-deadline-input') benefitDeadlineRef.current?.focus();
      });
      return;
    }

    const normalized = urlCheck.normalized!;
    setErrors([]);

    const nowIso = new Date().toISOString();
    const today = verifiedAt && isValidIsoDate(verifiedAt) ? verifiedAt : getTodayBrazilIso();
    const tags = parseListInput(tagsText, /[,;]+/).slice(0, 20);
    const requiredDocs = parseListInput(docsText, /[\n;]+/).slice(0, 30);

    const saved: Opportunity = editing
      ? {
          ...editing,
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
          costsText: costsText.trim() || undefined,
          tags: tags.length > 0 ? tags : undefined,
          requiredDocs: requiredDocs.length > 0 ? requiredDocs : undefined,
          favorite: favorite || undefined,
          effort,
          compatibilityLevel,
          valueLevel,
          notes: notes.trim(),
          changeHistory: appendChangeHistory(editing.changeHistory, 'Dados da oportunidade editados.', nowIso),
          updatedAt: nowIso,
        }
      : {
          id: `opp-${Date.now()}-${randomSuffix()}`,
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
          costsText: costsText.trim() || undefined,
          tags: tags.length > 0 ? tags : undefined,
          requiredDocs: requiredDocs.length > 0 ? requiredDocs : undefined,
          favorite: favorite || undefined,
          effort,
          compatibilityLevel,
          valueLevel,
          notes: notes.trim(),
          isExample: false,
          criteria: (() => {
            const baseCriteria =
              prefill?.criteria && prefill.criteria.length > 0 ? prefill.criteria : [];
            if (criteriaTemplateId) {
              const fromTemplate = buildCriteriaFromTemplate(criteriaTemplateId, baseCriteria);
              const combined = [...baseCriteria, ...fromTemplate];
              if (combined.length > 0) return combined;
            }
            if (baseCriteria.length > 0) return baseCriteria;
            return [
              {
                id: `crit-${Date.now()}-1`,
                label: 'Elegibilidade e requisitos obrigatórios do edital',
                required: true,
                status: 'desconhecido',
                evidence: 'Aguardando verificação manual da fonte.',
              },
            ];
          })(),
          changeHistory: appendChangeHistory(
            undefined,
            criteriaTemplateId
              ? 'Oportunidade cadastrada com modelo pronto de critérios (aguardando verificação).'
              : prefill
                ? 'Criada a partir de cópia ou modelo não verificado.'
                : 'Oportunidade cadastrada manualmente.',
            nowIso,
          ),
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    onSave(saved, !editing);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="opp-form-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <form
        ref={modalRef}
        tabIndex={-1}
        noValidate
        onSubmit={handleSubmit}
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 sm:p-6 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="opp-form-title" className="font-headline font-bold text-[18px]">
            {editing ? 'Editar oportunidade' : 'Cadastrar oportunidade'}
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Fechar janela"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {confirmDiscard && (
          <div
            role="alert"
            className="rounded border border-light-warning/50 dark:border-dark-warning/60 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
          >
            <span>Há alterações não salvas. Deseja descartar este rascunho?</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="min-h-[36px] px-3 rounded border border-current/30 hover:opacity-90"
              >
                Continuar editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="min-h-[36px] px-3 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        {prefillNotice && (
          <p
            role="note"
            className="rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container px-3 py-2 text-xs font-medium"
          >
            {prefillNotice}
          </p>
        )}

        <ErrorSummary
          errors={errors}
          onJumpToField={(fieldId) => {
            if (fieldId === 'opp-form-title-input') titleRef.current?.focus();
            else if (fieldId === 'opp-form-url-input') urlRef.current?.focus();
            else if (fieldId === 'opp-form-verified-input') verifiedAtRef.current?.focus();
            else if (fieldId === 'opp-form-deadline-input') deadlineRef.current?.focus();
            else if (fieldId === 'opp-form-benefit-deadline-input') benefitDeadlineRef.current?.focus();
          }}
        />

        {similarMatches.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="rounded border border-light-warning/40 dark:border-dark-warning/40 bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 flex flex-col gap-1.5 text-xs"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-light-warning dark:text-dark-warning">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Possível semelhança com registros já existentes</span>
            </span>
            <ul className="list-disc pl-5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {similarMatches.slice(0, 3).map((m) => (
                <li key={m.opportunity.id}>
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    {m.opportunity.title}
                  </strong>{' '}
                  — {m.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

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
          <span className="text-xs font-semibold">URL da fonte oficial (deduplicação automática) *</span>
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              className={`min-h-[44px] px-2.5 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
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
          <label htmlFor="opp-form-verified-input" className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Última verificação</span>
            <input
              id="opp-form-verified-input"
              ref={verifiedAtRef}
              type="date"
              value={verifiedAt}
              aria-invalid={Boolean(errorFor('opp-form-verified-input'))}
              aria-describedby={errorFor('opp-form-verified-input') ? 'opp-form-verified-err' : undefined}
              onChange={(e) => {
                setVerifiedAt(e.target.value);
                clearFieldError('opp-form-verified-input');
              }}
              className={`min-h-[44px] px-2.5 rounded border bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest font-mono text-xs ${
                errorFor('opp-form-verified-input')
                  ? 'border-light-error dark:border-dark-error'
                  : 'border-light-outline-variant dark:border-dark-outline-variant'
              }`}
            />
            {errorFor('opp-form-verified-input') && (
              <span id="opp-form-verified-err" className="text-xs font-semibold text-light-error dark:text-dark-error">
                {errorFor('opp-form-verified-input')}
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
              placeholder="Ex.: Isenção de taxa ou créditos"
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Remuneração / bolsa / valor</span>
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

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Custos e condições (opcional)</span>
          <input
            type="text"
            value={costsText}
            onChange={(e) => setCostsText(e.target.value)}
            placeholder="Ex.: Sem taxa de inscrição; renovação anual exigida"
            className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
          />
        </label>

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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">Etiquetas (separadas por vírgula)</span>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="Ex.: bolsa, remoto, nuvem"
              className="min-h-[44px] px-3 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
            />
          </label>
          <label className="inline-flex items-center gap-2 self-end min-h-[44px] cursor-pointer text-xs font-semibold">
            <input
              type="checkbox"
              checked={favorite}
              onChange={(e) => setFavorite(e.target.checked)}
              className="rounded border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary"
            />
            <span>Marcar como favorita</span>
          </label>
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Documentação necessária (um item por linha ou separado por ;)</span>
          <textarea
            rows={2}
            value={docsText}
            onChange={(e) => setDocsText(e.target.value)}
            placeholder="Ex.: Comprovante de matrícula&#10;Currículo atualizado"
            className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
          />
        </label>

        {!editing && (
          <div className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card p-3 flex flex-col gap-2">
            <label htmlFor="opp-criteria-template" className="flex flex-col gap-1">
              <span className="text-xs font-semibold">
                Modelo pronto de critérios por tipo de edital (opcional)
              </span>
              <select
                id="opp-criteria-template"
                value={criteriaTemplateId}
                onChange={(e) => setCriteriaTemplateId(e.target.value)}
                className="min-h-[40px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-input text-xs font-semibold"
              >
                <option value="">
                  {prefill?.criteria && prefill.criteria.length > 0
                    ? `Manter ${prefill.criteria.length} critérios clonados (como Desconhecido)`
                    : 'Critério inicial genérico (1 item)'}
                </option>
                {CRITERIA_TEMPLATE_PRESETS.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.label} ({tpl.criteria.length} critérios)
                  </option>
                ))}
              </select>
            </label>
            {criteriaTemplateId && (() => {
              const selected = CRITERIA_TEMPLATE_PRESETS.find((t) => t.id === criteriaTemplateId);
              if (!selected) return null;
              return (
                <ul className="list-disc pl-5 flex flex-col gap-0.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {selected.criteria.map((c) => (
                    <li key={c.label}>
                      {c.label} {c.required ? '(obrigatório · Desconhecido)' : '(opcional · Desconhecido)'}
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">Notas (sem dados pessoais sensíveis)</span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Resumo da fonte ou pendências..."
            className="p-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest text-sm"
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={requestClose}
            className="min-h-[44px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-sm font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-hover active:bg-light-surface-container dark:active:bg-dark-selected"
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
