import type { RiverResult } from "@/lib/api";

export const STAGE_NAMES = { 1: "Project area", 2: "First internship", 3: "First outcome" } as const;

/** The River's links as a plain table: the accessible (and exact) reading of the chart. */
export function RiverTable({ data }: { data: RiverResult }) {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const name = (id: string) => {
    const n = byId.get(id);
    return n ? `${STAGE_NAMES[n.stage]}: ${n.label}` : id;
  };
  return (
    <table className="w-full min-w-0 table-fixed border-collapse text-left text-sm">
      <caption className="sr-only">Flows between stages, in seniors</caption>
      <thead>
        <tr className="border-b border-rule font-mono text-xs uppercase tracking-[0.06em] text-ink-muted">
          <th scope="col" className="py-2 pr-3 font-medium">From</th>
          <th scope="col" className="py-2 pr-3 font-medium">To</th>
          <th scope="col" className="w-20 py-2 text-right font-medium">Seniors</th>
        </tr>
      </thead>
      <tbody>
        {data.links.map((l) => (
          <tr key={`${l.source}->${l.target}`} className="border-b border-rule last:border-b-0">
            <td className="break-words py-2 pr-3 text-ink">{name(l.source)}</td>
            <td className="break-words py-2 pr-3 text-ink">{name(l.target)}</td>
            <td className="py-2 text-right font-mono tabular-nums text-ink">{l.people}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
