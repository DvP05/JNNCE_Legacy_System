/**
 * Ledger table that stacks below 640px: each row becomes a block and each cell
 * shows its column name (from `data-label`) in a mono label column, so nothing
 * scrolls sideways at 375px. Header cells stay in the DOM (visually hidden).
 */
export const stackTable = {
  table: "w-full border-collapse text-left text-sm text-ink max-sm:block",
  thead: "max-sm:sr-only",
  tbody: "max-sm:block",
  tr: "border-b border-rule max-sm:block max-sm:py-3",
  th: "px-3 py-2 align-bottom font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted first:pl-0 last:pr-0",
  /** A plain cell (no mobile label): names, actions. */
  cell:
    "px-3 py-2.5 align-middle first:pl-0 last:pr-0 " +
    "max-sm:flex max-sm:min-w-0 max-sm:gap-3 max-sm:px-0 max-sm:py-1",
  /** A cell that shows its `data-label` as a mono label on mobile. */
  td:
    "px-3 py-2.5 align-middle first:pl-0 last:pr-0 " +
    "max-sm:flex max-sm:min-w-0 max-sm:gap-3 max-sm:px-0 max-sm:py-1 " +
    "max-sm:before:w-24 max-sm:before:shrink-0 max-sm:before:pt-0.5 max-sm:before:font-mono max-sm:before:text-xs " +
    "max-sm:before:font-medium max-sm:before:uppercase max-sm:before:tracking-[0.06em] max-sm:before:text-ink-muted " +
    "max-sm:before:content-[attr(data-label)]",
} as const;
