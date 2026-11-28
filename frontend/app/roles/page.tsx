import Link from "next/link";
import { getRoles } from "@/lib/session";

export default async function RolesPage() {
  const roles = await getRoles("CSE");
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold">Where did seniors end up?</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Pick a role to see how seniors got there (CSE).
      </p>
      <ul className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {roles.map((r) => (
          <li key={r.key} className="min-w-0">
            <Link
              href={`/roles/${r.key}`}
              className="block rounded-lg border p-4 hover:bg-muted/50"
            >
              <div className="break-words font-medium">{r.name}</div>
              <div className="text-sm text-muted-foreground">
                {r.people === null ? "fewer than 5" : `${r.people} seniors`}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
