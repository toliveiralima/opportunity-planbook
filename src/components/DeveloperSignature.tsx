import { ExternalLink, ShieldCheck, WifiOff, HardDrive } from 'lucide-react';

interface DeveloperSignatureProps {
  compact?: boolean;
}

/**
 * Displays the official developer identity (Thiago Oliveira Lima / toliveiralima.dev)
 * using exclusively the unmodified official SVG wordmarks stored in /public/brand/.
 * Kept intentionally distinct from the Opportunity Planbook product identity.
 */
export function DeveloperSignature({ compact = false }: DeveloperSignatureProps) {
  if (compact) {
    return (
      <div className="pt-2 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1.5 px-1">
        <span className="text-xs text-light-on-surface-variant dark:text-dark-text-muted">
          Desenvolvido por
        </span>
        <a
          href="https://toliveiralima.pages.dev/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="toliveiralima.dev — Portfólio de Thiago Oliveira Lima (abre em nova aba)"
          className="inline-flex items-center rounded py-1 opacity-85 hover:opacity-100 transition-opacity"
        >
          <img
            src="/brand/toliveiralima-wordmark-light.svg"
            alt="toliveiralima.dev"
            width={115}
            height={18}
            className="h-[18px] w-auto dark:hidden select-none"
            loading="lazy"
          />
          <img
            src="/brand/toliveiralima-wordmark-dark.svg"
            alt="toliveiralima.dev"
            width={115}
            height={18}
            className="hidden dark:block h-[18px] w-auto select-none"
            loading="lazy"
          />
        </a>
      </div>
    );
  }

  return (
    <section
      id="sobre-planbook"
      aria-labelledby="about-section-heading"
      className="lg:col-span-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-card p-5 flex flex-col gap-5"
    >
      <div className="flex flex-col gap-1.5">
        <h2 id="about-section-heading" className="font-headline font-bold text-[18px]">
          Sobre o Opportunity Planbook
        </h2>
        <p className="text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl">
          Organize oportunidades, acompanhe candidaturas, desenvolva competências e planeje seus próximos passos.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold">
            <HardDrive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Local-first (IndexedDB)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold">
            <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Funcionamento offline (PWA)</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Gratuito e sem telemetria</span>
          </span>
        </div>
      </div>

      <div className="pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          <span className="text-xs font-semibold text-light-on-surface-variant dark:text-dark-text-muted">
            Desenvolvedor
          </span>
          <div className="py-0.5">
            <img
              src="/brand/toliveiralima-wordmark-light.svg"
              alt="toliveiralima.dev"
              width={153}
              height={24}
              className="h-[24px] w-auto dark:hidden select-none"
              loading="lazy"
            />
            <img
              src="/brand/toliveiralima-wordmark-dark.svg"
              alt="toliveiralima.dev"
              width={153}
              height={24}
              className="hidden dark:block h-[24px] w-auto select-none"
              loading="lazy"
            />
          </div>
          <p className="text-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
            Thiago Oliveira Lima
          </p>
          <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Desenvolvedor Independente &amp; Open Source
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <a
            href="https://toliveiralima.pages.dev/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors"
          >
            <span>Portfólio</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
          <a
            href="https://github.com/toliveiralima"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded border border-light-outline-variant dark:border-dark-outline bg-light-surface-container-low dark:bg-dark-input text-xs font-semibold text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors"
          >
            <span>GitHub</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
