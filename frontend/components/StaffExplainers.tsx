"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  errorMessage,
  publishExplainer,
  rejectExplainer,
  type StaffExplainer,
} from "@/lib/api";

const BTN =
  "inline-flex min-h-11 w-full items-center justify-center rounded-md border px-4 py-2 disabled:opacity-60 sm:w-auto";

export function StaffExplainers({ initial }: { initial: StaffExplainer[] }) {
  const router = useRouter();
  const [decided, setDecided] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(id: number, fn: (id: number) => Promise<void>) {
    setBusyId(id);
    setError(null);
    try {
      await fn(id);
      setDecided((d) => [...d, id]);
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "That didn't work — try again."));
    } finally {
      setBusyId(null);
    }
  }

  const rows = initial.filter((x) => !decided.includes(x.id));
  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <p className="text-muted-foreground">Nothing waiting for review.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((x) => (
            <li key={x.id} className="min-w-0 rounded-lg border p-3">
              <p className="break-words font-medium">{x.role_name}</p>
              <p className="break-words text-sm text-muted-foreground">
                {`${x.author_display_name}, batch ${x.author_batch_year} · `}
                <span className="break-all">{x.email ?? "—"}</span>
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words">{x.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${BTN} bg-primary text-primary-foreground`}
                  disabled={busyId === x.id}
                  onClick={() => act(x.id, publishExplainer)}
                >
                  Publish
                </button>
                <button
                  type="button"
                  className={BTN}
                  disabled={busyId === x.id}
                  onClick={() => act(x.id, rejectExplainer)}
                >
                  Reject
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
