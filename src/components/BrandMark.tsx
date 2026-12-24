export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <img
        data-brand-slot="official"
        src="/icon.svg"
        alt=""
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        aria-hidden="true"
        className={compact ? 'w-6 h-6 rounded-md shrink-0' : 'w-7 h-7 rounded-lg shrink-0'}
      />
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
