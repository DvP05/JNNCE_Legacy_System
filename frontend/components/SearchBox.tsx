"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Autocomplete } from "@/components/Autocomplete";
import type { SearchHit } from "@/lib/api";
import { KINDS } from "@/lib/kinds";
import { hitHref, MIN_QUERY } from "@/lib/search";
import { cn } from "@/lib/utils";

function Magnifier({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" className={className}>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4 4" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The header search: a combobox over the whole safe vocabulary. A suggestion
 * opens its role page or its Constellation node; Enter otherwise opens
 * /search?q=. From lg it sits in the header row; below lg a 44px magnifier
 * button reveals it as a full-width row under the header (Esc hides it again).
 */
export function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState("");
  const [expanded, setExpanded] = useState(false); // the small-screen row
  const inputRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // A navigation closes the small-screen row.
  useEffect(() => setExpanded(false), [pathname]);
  // Opening it moves focus into the box.
  useEffect(() => {
    if (expanded) inputRef.current?.focus();
  }, [expanded]);

  function hide() {
    if (!expanded) return;
    setExpanded(false);
    const t = toggleRef.current;
    if (t && getComputedStyle(t).display !== "none") t.focus();
  }

  function go(href: string) {
    setValue("");
    setExpanded(false);
    // Same page, new node: set the hash so /explore's hashchange listener focuses it.
    if (pathname === "/explore" && href.startsWith("/explore#")) {
      const hash = href.slice("/explore".length);
      if (window.location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange"));
      else window.location.hash = hash;
    } else router.push(href);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    if (q.length < MIN_QUERY) return;
    go(`/search?${new URLSearchParams({ q })}`);
  }

  return (
    <div className="lg:relative">
      <button
        ref={toggleRef}
        type="button"
        aria-label="Open search"
        title="Search"
        aria-expanded={expanded}
        aria-controls="site-search"
        onClick={() => setExpanded((x) => !x)}
        className={cn(
          "inline-flex size-11 items-center justify-center rounded-md text-ink lg:hidden",
          "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          expanded && "bg-paper-deep",
        )}
      >
        <Magnifier className="size-5" />
      </button>
      <form
        id="site-search"
        role="search"
        aria-label="Site search"
        action="/search"
        onSubmit={submit}
        className={cn(
          expanded
            ? "max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:z-40 max-lg:border-b max-lg:border-rule max-lg:bg-background max-lg:px-4 max-lg:py-3 sm:max-lg:px-6"
            : "max-lg:hidden",
        )}
      >
        <Autocomplete
          label="Search"
          labelClassName="sr-only"
          type="search"
          name="q"
          placeholder="Roles, courses, skills…"
          kinds={KINDS}
          value={value}
          onValueChange={setValue}
          onSelect={(hit: SearchHit) => go(hitHref(hit))}
          onKeyDown={(e) => {
            if (e.key === "Escape") hide();
          }}
          inputRef={inputRef}
          inputClassName="mt-0 pl-9 lg:w-56 xl:w-64"
          listClassName="lg:left-auto lg:w-[26rem]"
          adornment={
            <Magnifier className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
          }
        />
      </form>
    </div>
  );
}
