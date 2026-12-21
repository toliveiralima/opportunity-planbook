import { useRef } from 'react';
import { Archive, Columns2, Eye, Layers, X } from 'lucide-react';
import type { Opportunity } from '../types';
import {
  type DuplicateOpportunityPair,
  evaluateEligibility,
  formatDateBr,
  GROUP_LABELS,
} from '../lib/domain';
import { EligibilityBadge, WarningBadge } from './StatusBadge';
import { useFocusTrap } from '../lib/useFocusTrap';

interface DuplicatesModalProps {
  open: boolean;
  pairs: DuplicateOpportunityPair[];
  onClose: () => void;
  onInspect: (opp: Opportunity) => void;
  onArchive: (opp: Opportunity) => void;
  onComparePair?: (pair: DuplicateOpportunityPair) => void;
}

export function DuplicatesModal({
  open,
  pairs,
  onClose,
  onInspect,
  onArchive,
  onComparePair,
}: DuplicatesModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(open, panelRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dup-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="dup-modal-title"
              className="font-headline font-bold text-[19px] leading-tight flex items-center gap-2"
            >
              <Layers className="w-5 h-5 text-light-warning dark:text-dark-warning shrink-0" aria-hidden="true" />
              <span>Possíveis duplicatas ({pairs.length})</span>
            </h2>
            <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
              Revise pares semelhantes antes de arquivar. Nada é excluído automaticamente — o arquivamento preserva os registros localmente e pode ser desfeito.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar revisão de duplicatas"
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {pairs.length === 0 ? (
          <div className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-6 text-center text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Nenhuma duplicata provável encontrada entre as oportunidades ativas.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {pairs.map((pair) => (
              <section
                key={pair.key}
                aria-label={`Par: ${pair.first.title} e ${pair.second.title}`}
                className="rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/60 p-3.5 flex flex-col gap-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <WarningBadge label={pair.reason} />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-mono text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Prioridade: {pair.severity === 'alta' ? 'Alta' : 'Média'}
                    </span>
                    {onComparePair && (
                      <button
                        type="button"
                        onClick={() => onComparePair(pair)}
                        className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-card text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary dark:hover:bg-dark-hover"
                      >
                        <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Comparar par</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {[pair.first, pair.second].map((opp) => {
                    const elig = evaluateEligibility(opp.criteria);
                    return (
                      <article
                        key={opp.id}
                        className="rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest p-3 flex flex-col gap-2"
                      >
                        <div className="flex flex-col gap-1 min-w-0">
                          <h3 className="font-semibold text-[13px] leading-snug break-words">
                            {opp.title}
                          </h3>
                          <span className="font-mono text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant break-all">
                            {opp.sourceLabel} · {GROUP_LABELS[opp.group]}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <EligibilityBadge status={elig.status} />
                          <span className="font-mono tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Prazo: {formatDateBr(opp.deadline)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 mt-auto border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onInspect(opp);
                            }}
                            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:border-light-primary dark:hover:border-dark-primary"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Inspecionar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onArchive(opp)}
                            className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:border-light-warning dark:hover:border-dark-warning"
                          >
                            <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Arquivar</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
