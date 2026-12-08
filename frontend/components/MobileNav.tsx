"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Under 768px: a "Menu" button opening a full-screen, opaque Paper sheet
 * (1px Rule, no blur). Focus is trapped inside; Esc or a followed link closes
 * it and focus returns to the toggle. `children` = extra controls (theme, account).
 */
export function MobileNav({
  links,
  children,
  className,
}: {
  links: ReadonlyArray<{ href: string; label: string }>;
  children?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      sheetRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      toggleRef.current?.focus();
    }
  }, [open]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const items = Array.from(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !sheetRef.current?.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  }

  return (
    <div className={className}>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-nav-sheet"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-rule px-3 text-sm font-medium text-ink"
      >
        Menu
      </button>
      {open && (
        <div
          ref={sheetRef}
          id="mobile-nav-sheet"
          role="dialog"
          aria-modal="true"
          aria-label="Site menu"
          onKeyDown={onKeyDown}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest("a")) close();
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background text-ink"
        >
          <div className="flex h-16 shrink-0 items-center justify-between border-b border-rule px-4">
            <span className="font-display text-xl font-extrabold tracking-[-0.02em]">JNNCE Legacy</span>
            <button
              type="button"
              onClick={close}
              aria-label="Close menu"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-rule px-3 text-sm font-medium"
            >
              Close
            </button>
          </div>
          <nav aria-label="Main" className="px-4 py-6">
            <ul className="divide-y divide-rule border-y border-rule">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="flex min-h-14 items-center font-display text-3xl font-bold tracking-[-0.02em]"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {children && <div className={cn("flex flex-col items-start gap-3 px-4 pb-8")}>{children}</div>}
        </div>
      )}
    </div>
  );
}
