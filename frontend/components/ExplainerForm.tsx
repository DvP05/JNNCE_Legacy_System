"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  deleteExplainer,
  errorMessage,
  writeExplainer,
  type ExplainerStatus,
  type MyExplainer,
  type RoleOption,
} from "@/lib/api";

const MIN = 80;
const MAX = 1500;
const BADGE: Record<ExplainerStatus, string> = {
  pending: "Pending review",
  published: "Published",
  rejected: "Not published",
};

export function ExplainerForm({
  roles,
  mine,
  batchYear,
}: {
  roles: RoleOption[];
  mine: MyExplainer[];
  batchYear?: number;
}) {
  const router = useRouter();
  const [role, setRole] = useState(roles[0]?.role_key ?? "");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const n = body.trim().length;
  const canSubmit = !busy && role !== "" && n >= MIN && n <= MAX;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setSent(false);
    try {
      await writeExplainer(role, body.trim());
      setBody("");
      setSent(true);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't send this — try again."));
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: number) {
    setError(null);
    try {
      await deleteExplainer(id);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this — try again."));
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} noValidate className="space-y-3">
        <div>
          <label htmlFor="ex-role" className="block text-sm font-medium">
            Role
          </label>
          <select
            id="ex-role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="mt-1 min-h-11 w-full rounded-md border px-3 py-2"
          >
            {roles.map((r) => (
              <option key={r.role_key} value={r.role_key}>
                {r.role_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ex-body" className="block text-sm font-medium">
            Your day
          </label>
          <textarea
            id="ex-body"
            rows={6}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              setSent(false);
            }}
            className="mt-1 w-full rounded-md border px-3 py-2"
          />
          <p
            className={`mt-1 text-sm ${n > MAX ? "text-red-600" : "text-muted-foreground"}`}
          >
            {`${n} / ${MAX}`}
          </p>
          <p className="text-sm text-muted-foreground">
            {`Write ${MIN}–${MAX} characters about what a typical day looks like. Staff review it before it appears.`}
          </p>
          <p className="text-sm text-muted-foreground">
            {`Shown with your name if your profile is public, otherwise as "A ${batchYear ?? "{your batch year}"} graduate". On roles with fewer than 5 seniors, only notes from public profiles are shown.`}
          </p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        {sent && <p role="status">Sent for review</p>}
        <button
          type="submit"
          disabled={!canSubmit}
          className="min-h-11 w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60 sm:w-auto"
        >
          Send for review
        </button>
      </form>
      {mine.length > 0 && (
        <ul className="space-y-3">
          {mine.map((x) => (
            <li key={x.id} className="min-w-0 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="break-words font-medium">{x.role_name}</span>
                <span className="rounded-full border px-2 py-0.5 text-xs">
                  {BADGE[x.status]}
                </span>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm">{x.body}</p>
              <button
                type="button"
                onClick={() => onDelete(x.id)}
                className="mt-3 min-h-11 w-full rounded-md border px-4 py-2 sm:w-auto"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
