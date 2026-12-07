import type { ExplainerOut } from "@/lib/api";

export function ExplainerList({
  roleName,
  items,
}: {
  roleName: string;
  items: ExplainerOut[];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="explainers-h" className="space-y-3">
      <h2 id="explainers-h" className="break-words text-lg font-semibold">
        {`A day as a ${roleName}`}
      </h2>
      <ul className="space-y-3">
        {items.map((x) => (
          <li key={x.id} className="min-w-0 rounded-lg border p-3">
            <p className="whitespace-pre-wrap break-words">{x.body}</p>
            <p className="mt-2 break-words text-sm text-muted-foreground">
              {`— ${x.author_label}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
