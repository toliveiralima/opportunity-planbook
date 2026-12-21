import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  });
}

interface UseFocusTrapOptions {
  onEscape?: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
  returnFocusRef?: RefObject<HTMLElement | null>;
  autoFocus?: boolean;
}

/**
 * Traps Tab/Shift+Tab focus inside `containerRef` while `active` is true,
 * optionally handles Escape, sets initial focus, and restores focus on close.
 */
export function useFocusTrap(
  active: boolean,
  containerRef: RefObject<HTMLElement | null>,
  options: UseFocusTrapOptions = {},
): void {
  const { onEscape, initialFocusRef, restoreFocus = false, returnFocusRef, autoFocus = true } = options;
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  const restoreFocusRef = useRef(restoreFocus);
  restoreFocusRef.current = restoreFocus;

  useEffect(() => {
    if (!active) return;

    const triggerEl = returnFocusRef?.current ?? (document.activeElement as HTMLElement | null);

    let focusTimer: number | null = null;
    if (autoFocus) {
      focusTimer = window.setTimeout(() => {
        const container = containerRef.current;
        if (!container) return;
        const explicit = initialFocusRef?.current;
        if (explicit && explicit.isConnected && !explicit.hasAttribute('disabled')) {
          explicit.focus();
          return;
        }
        if (container.contains(document.activeElement)) return;
        const focusables = getFocusableElements(container);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          container.focus();
        }
      }, 0);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onEscapeRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onEscapeRef.current();
        return;
      }

      if (e.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (!current || !container.contains(current)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey && current === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      if (focusTimer !== null) window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (restoreFocusRef.current) {
        const target = returnFocusRef?.current ?? triggerEl;
        if (target && target.isConnected && typeof target.focus === 'function') {
          window.setTimeout(() => {
            if (target.isConnected) target.focus();
          }, 0);
        }
      }
    };
  }, [active, autoFocus, containerRef, initialFocusRef, returnFocusRef]);
}
