"use client";

import { useEffect, useRef } from 'react';

/**
 * Small accessible dialog: labelled heading, Escape to close, initial focus
 * inside, focus returned to the opener, and Tab kept within while open.
 */
export function Dialog({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  useEffect(() => {
    // Still the opener: focus only moves to the heading below, in this effect.
    openerRef.current = document.activeElement;
    const box = boxRef.current;
    const heading = box?.querySelector<HTMLElement>('[data-dialog-title]');
    heading?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); onClose(); return; }
      if (event.key !== 'Tab' || !box) return;
      const focusables = [...box.querySelectorAll<HTMLElement>(
        'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')]
        .filter(el => el.getClientRects().length > 0);
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      (openerRef.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={e => e.stopPropagation()}
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-paper p-5 pb-8 sm:rounded-3xl sm:p-7 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 data-dialog-title tabIndex={-1} className="text-xl font-semibold outline-none">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Sulje" className="flex min-h-11 min-w-11 items-center justify-center rounded-full bg-paper-deep px-3 font-medium">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
