import { useEffect, useRef } from 'react';
import { AlertCircle } from 'lucide-react';
import type { FormErrorItem } from '../types';

interface ErrorSummaryProps {
  errors: FormErrorItem[];
  title?: string;
  onJumpToField?: (fieldId: string) => void;
}

/**
 * GOV.UK-inspired accessible error summary box.
 * Moves focus to itself when rendered with errors and links directly to each invalid field.
 */
export function ErrorSummary({
  errors,
  title = 'Revise os campos abaixo antes de continuar',
  onJumpToField,
}: ErrorSummaryProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errors.length > 0) {
      containerRef.current?.focus();
    }
  }, [errors]);

  if (errors.length === 0) return null;

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, fieldId: string) => {
    e.preventDefault();
    if (onJumpToField) {
      onJumpToField(fieldId);
      return;
    }
    const target = document.getElementById(fieldId);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      target.focus();
    }
  };

  return (
    <div
      ref={containerRef}
      role="alert"
      aria-live="assertive"
      tabIndex={-1}
      className="rounded-md border border-light-error dark:border-dark-error bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container p-3 flex flex-col gap-1.5"
    >
      <div className="flex items-center gap-2 text-xs font-bold">
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{title}</span>
      </div>
      <ul className="list-disc pl-6 flex flex-col gap-1 text-xs">
        {errors.map((err) => (
          <li key={`${err.fieldId}-${err.message}`}>
            <a
              href={`#${err.fieldId}`}
              onClick={(e) => handleLinkClick(e, err.fieldId)}
              className="underline font-semibold hover:opacity-80"
            >
              {err.message}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
