export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center min-w-0">
      {/* Invisible reserved slot for future official SVG mark — no provisional symbol displayed */}
      <span
        data-brand-slot
        aria-hidden="true"
        className="sr-only"
      >
        OP
      </span>
      <span
        className={`font-headline font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface leading-tight ${
          compact ? 'text-[15px] sm:text-[16px] truncate' : 'text-[18px] text-balance'
        }`}
      >
        Opportunity Planbook
      </span>
    </div>
  );
}
