"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Autocomplete } from "@/components/Autocomplete";
import { TwinsResults } from "@/components/TwinsResults";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Field } from "@/components/ui/Field";
import { Page } from "@/components/ui/Page";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApiError, postTwins, type SearchKind, type TwinsResult } from "@/lib/api";
import { PILOT_BRANCH } from "@/lib/branches";

// What a senior "looked like" at a semester: these kinds, never roles.
const TAG_KINDS: readonly SearchKind[] = ["course", "skill", "project_domain", "company"];

export default function TwinsPage() {
  const [semester, setSemester] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  // Validation belongs to the items field (Field renders it as the one alert);
  // server/network failures are a separate page-level alert.
  const [fieldError, setFieldError] = useState<string | null>(null);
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
    if (next.length > 0) setFieldError(null);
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
      setFieldError("Add at least one course, skill or project.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setResult(await postTwins({ branch_code: PILOT_BRANCH.code, semester, items }));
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

  return (
    <Page>
      <PageHeader
        eyebrow={`Path Twins · ${PILOT_BRANCH.short}`}
        title="Find my twins"
        description={`Tell us where you are. We find seniors who looked like you at the same point (${PILOT_BRANCH.short}) and show what they did next.`}
      />

      <div className="mt-12 grid gap-10 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-5">
          <Card className="lg:sticky lg:top-6">
            <form onSubmit={onSubmit} noValidate className="space-y-6">
              <Field
                as="select"
                label="Semester"
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="sm:max-w-40"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Field>
              <div className="min-w-0">
                <Autocomplete
                  label="Courses, skills, projects"
                  hint="Type one, press Enter or comma, or pick a suggestion."
                  kinds={TAG_KINDS}
                  value={draft}
                  onValueChange={setDraft}
                  onSelect={(hit) => addTags(hit.name)}
                  onKeyDown={onKeyDown}
                  placeholder="e.g. Machine Learning"
                  error={fieldError}
                />
                {tags.length > 0 && (
                  <ul aria-label="Your items" className="mt-3 flex flex-wrap gap-2">
                    {tags.map((t) => (
                      <li
                        key={t}
                        className="flex min-h-11 max-w-full items-center rounded-md border border-rule bg-paper pl-3 text-sm text-ink"
                      >
                        <span className="min-w-0 break-words">{t}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${t}`}
                          onClick={() => setTags(tags.filter((x) => x !== t))}
                          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-lg leading-none text-ink-muted transition-colors duration-150 hover:text-ink motion-reduce:transition-none"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <Button type="submit" disabled={loading} className="w-full sm:w-auto">
                Find my twins
              </Button>
            </form>
          </Card>
        </div>

        <div className="min-w-0 space-y-6 lg:col-span-7" aria-busy={loading || undefined}>
          {loading && (
            <p role="status" className="font-mono text-xs font-medium uppercase tracking-[0.06em] text-ink-muted">
              Finding your twins…
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-danger-ink">
              {error}
            </p>
          )}

          {result && !loading ? (
            <TwinsResults result={result} />
          ) : (
            !loading && (
              <div className="min-w-0 space-y-4 border-t border-rule pt-6">
                <Eyebrow>How matching works</Eyebrow>
                <p className="max-w-[52ch] text-ink-muted">
                  We compare your courses, skills and projects with what each senior had done by the
                  same semester, then show the closest matches and where they went next.
                </p>
                <p className="max-w-[52ch] text-ink-muted">
                  Where people like you ended up is shown only when at least 5 similar seniors share it.
                </p>
              </div>
            )
          )}
        </div>
      </div>
    </Page>
  );
}
