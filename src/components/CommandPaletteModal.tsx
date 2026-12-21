import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckSquare,
  Compass,
  KanbanSquare,
  Search,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type { ApplicationItem, Competency, Opportunity } from '../types';
import {
  type GlobalSearchItem,
  type GlobalSearchKind,
  searchGlobalPlanbook,
} from '../lib/workflows';
import { useFocusTrap } from '../lib/useFocusTrap';

interface CommandPaletteModalProps {
  open: boolean;
  opportunities: Opportunity[];
  applications: ApplicationItem[];
  competencies: Competency[];
  onClose: () => void;
  onSelect: (item: GlobalSearchItem) => void;
}

const KIND_LABELS: Record<GlobalSearchKind, string> = {
  action: 'Ação rápida',
  route: 'Navegação',
  opportunity: 'Oportunidade',
  application: 'Candidatura',
  task: 'Tarefa',
  competency: 'Competência',
};

function KindIcon({ kind }: { kind: GlobalSearchKind }) {
  const cls = 'w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant';
  switch (kind) {
    case 'action':
      return <Sparkles className={cls} aria-hidden="true" />;
    case 'route':
      return <Compass className={cls} aria-hidden="true" />;
    case 'opportunity':
      return <Target className={cls} aria-hidden="true" />;
    case 'application':
      return <KanbanSquare className={cls} aria-hidden="true" />;
    case 'task':
      return <CheckSquare className={cls} aria-hidden="true" />;
    case 'competency':
      return <Brain className={cls} aria-hidden="true" />;
  }
}

export function CommandPaletteModal({
  open,
  opportunities,
  applications,
  competencies,
  onClose,
  onSelect,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const results = useMemo(
    () =>
      searchGlobalPlanbook({
        query,
        opportunities,
        applications,
        competencies,
        limit: 18,
      }),
    [query, opportunities, applications, competencies],
  );

  useEffect(() => {
    setActiveIndex((prev) => {
      if (results.length === 0) return 0;
      return Math.min(prev, results.length - 1);
    });
  }, [results]);

  useFocusTrap(open, dialogRef, {
    onEscape: onClose,
    initialFocusRef: inputRef,
  });

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter') {
      if (results[activeIndex]) {
        e.preventDefault();
        onSelect(results[activeIndex]);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-start justify-center p-3 sm:p-6 pt-12 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-palette-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl rounded-md border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-lowest dark:bg-dark-modal shadow-xl flex flex-col overflow-hidden max-h-[78vh]"
      >
        <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-light-outline-variant dark:border-dark-outline-variant">
          <Search
            className="w-4 h-4 text-light-on-surface-variant dark:text-dark-on-surface-variant shrink-0"
            aria-hidden="true"
          />
          <label htmlFor="global-command-input" id="command-palette-title" className="sr-only">
            Busca global e paleta de comandos
          </label>
          <input
            id="global-command-input"
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-listbox"
            aria-activedescendant={results[activeIndex] ? `cmd-opt-${results[activeIndex].id}` : undefined}
            placeholder="Buscar oportunidades, candidaturas, tarefas, competências ou ações..."
            className="flex-1 min-w-0 bg-transparent text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant dark:placeholder:text-dark-on-surface-variant focus:outline-none py-1"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar busca global"
            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-hover shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          id="command-palette-listbox"
          role="listbox"
          aria-label="Resultados da busca global"
          className="flex-1 overflow-y-auto p-2 flex flex-col gap-1"
        >
          {results.length === 0 ? (
            <div className="px-4 py-8 text-center flex flex-col items-center gap-1.5">
              <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
                Nenhum resultado encontrado para "{query}"
              </p>
              <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tente buscar por título, fonte, etiqueta, tarefa, competência ou nome da tela.
              </p>
            </div>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  id={`cmd-opt-${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => onSelect(item)}
                  className={`w-full text-left px-3 py-2.5 rounded border flex items-center justify-between gap-3 transition-colors ${
                    isActive
                      ? 'bg-light-primary-container dark:bg-dark-selected border-light-primary/30 dark:border-dark-outline text-light-on-primary-container dark:text-dark-on-surface'
                      : 'border-transparent hover:bg-light-surface-container-low dark:hover:bg-dark-hover text-light-on-surface dark:text-dark-on-surface'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <div className="mt-0.5">
                      <KindIcon kind={item.kind} />
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="text-sm font-semibold leading-snug truncate">
                        {item.title}
                      </span>
                      <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                        {item.subtitle}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-xs px-2 py-0.5 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {item.badge || KIND_LABELS[item.kind]}
                    </span>
                    <ArrowRight
                      className="w-3.5 h-3.5 text-light-on-surface-variant dark:text-dark-on-surface-variant hidden sm:block"
                      aria-hidden="true"
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-3.5 py-2 border-t border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-card flex flex-wrap items-center justify-between gap-2 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          <span>Use ↑ ↓ para navegar · Enter para abrir · Esc para fechar</span>
          <span className="font-mono tabular-nums">{results.length} itens</span>
        </div>
      </div>
    </div>
  );
}
