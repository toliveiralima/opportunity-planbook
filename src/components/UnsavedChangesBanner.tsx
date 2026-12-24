export function UnsavedChangesBanner({
  message,
  onContinue,
  onDiscard,
}: {
  message: string;
  onContinue: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded border border-light-warning/50 dark:border-dark-warning/60 bg-light-warning-container dark:bg-dark-warning-container text-light-on-warning-container dark:text-dark-on-warning-container p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold"
    >
      <span>{message}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onContinue}
          className="min-h-[36px] px-3 rounded border border-current/30"
        >
          Continuar editando
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="min-h-[36px] px-3 rounded bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}
