/** A small stroke tick, decorative (the text beside it carries the meaning). */
export function CheckMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ?? "size-4 shrink-0"}
    >
      <path d="M3 8.5l3.2 3L13 4.5" />
    </svg>
  );
}
