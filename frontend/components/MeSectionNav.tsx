import { cn } from "@/lib/utils";

export type MeSectionId = "profile" | "path" | "timeline" | "trust" | "explainers" | "letters" | "card" | "data";
export type MeSectionLink = { id: MeSectionId; label: string };

export const ME_SECTIONS: readonly MeSectionLink[] = [
  { id: "profile", label: "Profile" },
  { id: "path", label: "My path" },
  { id: "timeline", label: "Timeline" },
  { id: "trust", label: "Trust" },
  { id: "explainers", label: "Explainers" },
  { id: "letters", label: "Your letters" },
  { id: "card", label: "Your Legacy Card" },
  { id: "data", label: "Your data" },
];

const link =
  "inline-flex min-h-11 items-center whitespace-nowrap rounded-md border border-rule bg-card px-3 text-sm font-medium text-ink " +
  "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none " +
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring " +
  "lg:w-full lg:border-transparent lg:bg-transparent lg:px-2.5";

/**
 * In-page section nav for /me. Below lg it is a sticky horizontal chip row that
 * scrolls inside itself (never widens the page); from lg up a sticky side list.
 */
export function MeSectionNav({
  sections,
  className,
}: {
  sections: readonly MeSectionLink[];
  className?: string;
}) {
  return (
    <nav
      aria-label="On this page"
      className={cn(
        "sticky top-0 z-10 -mx-4 min-w-0 border-b border-rule bg-background px-4 sm:-mx-6 sm:px-6",
        "lg:top-8 lg:mx-0 lg:self-start lg:border-0 lg:bg-transparent lg:px-0",
        className,
      )}
    >
      <ul className="flex gap-2 overflow-x-auto py-2 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:py-0">
        {sections.map((s) => (
          <li key={s.id} className="shrink-0">
            <a href={`#${s.id}`} className={link}>
              {s.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
