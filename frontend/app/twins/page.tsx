"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { ShareBar } from "@/components/ShareBar";
import { SuppressedNotice } from "@/components/SuppressedNotice";
import { TwinCard } from "@/components/TwinCard";
import { ApiError, postTwins, type TwinsResult } from "@/lib/api";

const K_MIN = 5;

export default function TwinsPage() {
  const [semester, setSemester] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TwinsResult | null>(null);

  function addTags(raw: string): string[] {
    const parts = raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    const next = [...tags];
    for (const p of parts) {
      if (!next.some((t) => t.toLowerCase() === p.toLowerCase())) next.push(p);
    }
    setTags(next);
    setDraft("");
    return next;
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addTags(draft);
    } else if (e.key === "Backspace" && draft === "" && tags.length > 0) {
      setTags(tags.slice(0, -1));
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const items = draft.trim() ? addTags(draft) : tags;
    if (items.length === 0) {
      setError("Add at least one course, skill or project.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setResult(await postTwins({ branch_code: "CSE", semester, items }));
    } catch (err) {
      setResult(null);
      setError(
        err instanceof ApiError
          ? err.detail
          : "Could not reach the server. Try again.",
      );
    } finally {
      setLoading(false);
    }
  }

  const dist = result?.outcome_distribution
    ? Object.entries(result.outcome_distribution).sort((a, b) => b[1] - a[1])
    : [];

  return (
    <main className="mx-auto w-full max-w-3xl space-y-8 px-4 py-8">
      <header>
        <h1 className="text-2xl font-bold">Find my twins</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Tell us where you are. We find seniors who looked like you at the same
          point (CSE) and show what they did next.
        </p>
      </header>

      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="semester" className="block text-sm font-medium">
            Semester
          </label>
          <select
            id="semester"
            value={semester}
            onChange={(e) => setSemester(Number(e.target.value))}
            className="mt-1 w-full rounded-lg border bg-background p-2 sm:w-40"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="items" className="block text-sm font-medium">
            Courses, skills, projects
          </label>
          <input
            id="items"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type one, press Enter or comma"
            className="mt-1 w-full rounded-lg border bg-background p-2"
          />
          {tags.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-2">
              {tags.map((t) => (
                <li
                  key={t}
                  className="flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-sm"
                >
                  <span className="break-words">{t}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${t}`}
                    onClick={() => setTags(tags.filter((x) => x !== t))}
                    className="px-1 text-muted-foreground"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="submit"
          disabled={loading}
          className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-60"
        >
          Find my twins
        </button>
      </form>

      {loading && <p role="status">Finding your twins…</p>}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {result && !loading && (
        <section className="space-y-6">
          {result.unknown_items.length > 0 && (
            <p className="break-words text-sm text-muted-foreground">
              {`Not in our records yet: ${result.unknown_items.join(", ")}`}
            </p>
          )}
          {result.suppressed ? (
            <SuppressedNotice cohortSize={result.twins.length} kMin={K_MIN} />
          ) : (
            <>
              {dist.length > 0 && (
                <div>
                  <h2 className="text-lg font-semibold">Where twins ended up</h2>
                  <ul className="mt-2 space-y-3">
                    {dist.map(([name, count]) => (
                      <li key={name} className="min-w-0">
                        <div className="break-words text-sm font-medium">
                          {name}
                        </div>
                        <ShareBar
                          people={count}
                          share={count / result.twins.length}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <h2 className="text-lg font-semibold">Your twins</h2>
                <ul className="mt-2 grid grid-cols-1 gap-3">
                  {result.twins.map((t, i) => (
                    <TwinCard key={`${t.label}-${i}`} twin={t} />
                  ))}
                </ul>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}
