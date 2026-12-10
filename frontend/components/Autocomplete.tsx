"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { control } from "@/components/ui/Field";
import { search, type SearchHit, type SearchKind } from "@/lib/api";
import { KIND_LABEL } from "@/lib/kinds";
import { DEBOUNCE_MS, MIN_QUERY, peopleLabel } from "@/lib/search";
import { cn } from "@/lib/utils";

/** The matched part of a name in semibold, as React nodes (never injected HTML). */
function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent font-semibold text-ink">{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

type AutocompleteBase = {
  label: ReactNode;
  /**
   * Names the listbox. Deliberately not derived from the label, so a lookup by
   * the field's label still finds just the input.
   */
  listLabel?: string;
  hint?: ReactNode;
  error?: ReactNode;
  id?: string;
  name?: string;
  type?: "text" | "search";
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  limit?: number;
  value: string;
  onValueChange: (value: string) => void;
  /** A suggestion was chosen (click, or Enter on the active option). */
  onSelect: (hit: SearchHit) => void;
  /** Keys the combobox doesn't use, e.g. Enter with no active option (free text). */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  className?: string;
  labelClassName?: string;
  inputClassName?: string;
  listClassName?: string;
  /** Drawn inside the input box (the header's search magnifier). */
  adornment?: ReactNode;
};

/** Suggestions come from /api/search (`kinds`) or from a `source` — exactly one. */
export type AutocompleteProps = AutocompleteBase &
  (
    | {
        /** The safe-vocabulary kinds to suggest from /api/search. */
        kinds: readonly SearchKind[];
        source?: never;
      }
    | {
        kinds?: never;
        /**
         * Where suggestions come from instead of /api/search (e.g. a fixed list,
         * filtered locally). Same debounce, minimum length and abort rules.
         */
        source: (q: string, signal: AbortSignal) => Promise<SearchHit[]>;
      }
  );

/**
 * A WAI-ARIA combobox (list autocomplete, no automatic selection) over
 * /api/search. Requests only for 2+ characters, 200 ms after typing stops;
 * a newer keystroke aborts the older request and its late answer is ignored.
 * Arrow keys move the active option (aria-activedescendant), Enter picks it,
 * Escape closes. With no active option Enter goes to `onKeyDown`, so the typed
 * text stays usable: suggestions only ever suggest.
 */
export function Autocomplete({
  label,
  listLabel = "Suggestions",
  hint,
  error,
  id: idProp,
  name,
  type = "text",
  placeholder,
  required,
  autoFocus,
  kinds,
  source,
  limit = 8,
  value,
  onValueChange,
  onSelect,
  onKeyDown,
  onBlur,
  inputRef,
  className,
  labelClassName,
  inputClassName,
  listClassName,
  adornment,
}: AutocompleteProps) {
  const auto = useId();
  const id = idProp ?? `ac${auto}`;
  const listId = `${id}-list`;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const [hits, setHits] = useState<SearchHit[]>([]);
  const [query, setQuery] = useState(""); // the text the shown hits answer
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [status, setStatus] = useState("");

  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inflight = useRef<AbortController | null>(null);
  const seq = useRef(0); // only the newest request may write results
  const kindsRef = useRef(kinds);
  kindsRef.current = kinds;
  const sourceRef = useRef(source);
  sourceRef.current = source;

  /** Drop any pending or in-flight request (its late answer is ignored). The list is left as it is. */
  const abort = useCallback(() => {
    clearTimeout(timer.current);
    inflight.current?.abort();
    inflight.current = null;
    seq.current += 1;
  }, []);

  /** abort(), and close the list. */
  const cancel = useCallback(() => {
    abort();
    setOpen(false);
    setActive(-1);
  }, [abort]);

  useEffect(() => () => {
    clearTimeout(timer.current);
    inflight.current?.abort();
  }, []);

  // The parent cleared or shortened the text (e.g. a tag was added): close.
  useEffect(() => {
    if (value.trim().length < MIN_QUERY) {
      cancel();
      setHits([]);
      setStatus("");
    }
  }, [value, cancel]);

  function schedule(text: string) {
    const q = text.trim();
    // Below the minimum nothing will be asked: close. Otherwise the list stays as it is
    // (the previous results) until the new answer lands, so it doesn't flicker while typing.
    if (q.length < MIN_QUERY) {
      cancel();
      return;
    }
    abort();
    setActive(-1); // an old option must not be picked by Enter on stale results
    const n = seq.current;
    timer.current = setTimeout(() => {
      const ctl = new AbortController();
      inflight.current = ctl;
      const ask = sourceRef.current
        ? sourceRef.current(q, ctl.signal)
        : search(q, { kinds: kindsRef.current, limit, signal: ctl.signal });
      ask.then(
        (found) => {
          if (n !== seq.current) return;
          setHits(found);
          setQuery(q);
          setOpen(found.length > 0);
          setActive(-1);
          setStatus(
            found.length === 0
              ? "No suggestions."
              : `${found.length} suggestion${found.length === 1 ? "" : "s"}. Use the up and down arrows to choose.`,
          );
        },
        () => {
          // Offline, aborted or rejected: suggestions are optional, show none.
          if (n !== seq.current) return;
          setHits([]);
          setOpen(false);
          setActive(-1);
          setStatus("");
        },
      );
    }, DEBOUNCE_MS);
  }

  function onChange(e: ChangeEvent<HTMLInputElement>) {
    onValueChange(e.target.value);
    schedule(e.target.value);
  }

  function choose(hit: SearchHit) {
    cancel();
    setStatus("");
    onSelect(hit);
  }

  function keyDown(e: KeyboardEvent<HTMLInputElement>) {
    const n = hits.length;
    switch (e.key) {
      case "ArrowDown":
        if (n === 0) break;
        if (!open) {
          // Only reopen results that answer what's typed now, not an earlier query.
          if (query !== value.trim()) break;
          e.preventDefault();
          setOpen(true);
          setActive(0);
          return;
        }
        e.preventDefault();
        setActive((a) => (a + 1) % n);
        return;
      case "ArrowUp":
        if (!open || n === 0) break;
        e.preventDefault();
        setActive((a) => (a <= 0 ? n - 1 : a - 1));
        return;
      case "Enter":
        if (open && active >= 0 && hits[active]) {
          e.preventDefault();
          choose(hits[active]);
          return;
        }
        setOpen(false);
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          setOpen(false);
          setActive(-1);
          return;
        }
        break;
      case "Tab":
        setOpen(false);
        break;
    }
    onKeyDown?.(e);
  }

  const optionId = (i: number) => `${id}-opt-${i}`;

  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className={labelClassName ?? "block text-sm font-medium text-ink"}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          name={name}
          type={type}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          required={required}
          autoFocus={autoFocus}
          value={value}
          onChange={onChange}
          onKeyDown={keyDown}
          onBlur={() => {
            setOpen(false);
            onBlur?.();
          }}
          className={cn(control, inputClassName)}
        />
        {adornment}
        <ul
          id={listId}
          role="listbox"
          aria-label={listLabel}
          hidden={!open}
          className={cn(
            "absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-md border border-rule bg-card p-1 shadow-sm",
            listClassName,
          )}
        >
          {hits.map((h, i) => (
            <li
              key={`${h.kind}:${h.key}`}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              // Keep focus in the input so the click lands as a choice.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(h)}
              className={cn(
                "flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-md px-3 py-2 text-sm text-ink",
                "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none",
                "aria-selected:bg-paper-deep aria-selected:outline-2 aria-selected:-outline-offset-2 aria-selected:outline-ring",
              )}
            >
              <span className="min-w-0 break-words">
                <Highlight text={h.name} query={query} />
              </span>
              <span className="shrink-0 font-mono text-xs text-ink-muted">
                {`${KIND_LABEL[h.kind as SearchKind] ?? h.kind} · ${peopleLabel(h.people)}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {hint && (
        <p id={hintId} className="mt-1.5 text-sm text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm font-medium text-danger-ink">
          {error}
        </p>
      )}
      {/* A bare live region (no role="status"): pages keep their one status message. */}
      <p aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
