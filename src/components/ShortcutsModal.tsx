import { useRef } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useFocusTrap } from '../lib/useFocusTrap';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl+K', desc: 'Abrir busca global e paleta de comandos (ou ⌘K no macOS)' },
  { keys: 'C', desc: 'Abrir/focar captura rápida de link (em Gerenciamento)' },
  { keys: '/', desc: 'Focar busca em Oportunidades' },
  { keys: '?', desc: 'Abrir ou fechar este guia de atalhos' },
  { keys: 'Esc', desc: 'Fechar janela, painel lateral ou guia' },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useFocusTrap(open, dialogRef, {
    onEscape: onClose,
    initialFocusRef: closeBtnRef,
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-md rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-modal p-5 flex flex-col gap-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Keyboard className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <h2 id="shortcuts-modal-title" className="font-headline font-bold text-[18px]">
              Atalhos e ajuda rápida
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar guia de atalhos"
            className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded border border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-low"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Os atalhos ficam automaticamente desativados enquanto você digita em campos de texto, seletores ou editores.
        </p>

        <dl className="divide-y divide-light-outline-variant dark:divide-dark-outline-variant border border-light-outline-variant dark:border-dark-outline-variant rounded">
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex flex-row-reverse items-center justify-between gap-3 px-3 py-2.5 text-xs">
              <dt className="shrink-0 font-mono font-semibold px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface">
                {item.keys}
              </dt>
              <dd className="text-light-on-surface dark:text-dark-on-surface">{item.desc}</dd>
            </div>
          ))}
        </dl>

        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Todos os registros ficam salvos localmente no IndexedDB do navegador. Ações reversíveis exibem botão <strong>Desfazer</strong> na notificação.
        </p>
      </div>
    </div>
  );
}
