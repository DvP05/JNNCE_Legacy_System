"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { requestLink } from "@/lib/api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError("Enter a valid email address");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await requestLink(value);
      setSentTo(value);
    } catch {
      setError("Could not send the link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (sentTo) {
    return (
      <div className="space-y-3">
        <p className="font-display text-3xl font-bold leading-[0.95] tracking-[-0.02em] text-ink">
          Check your inbox.
        </p>
        <p role="status" className="break-words text-ink-muted">
          {`Check your inbox — we sent a sign-in link to ${sentTo}. It expires in 15 minutes.`}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {/* Field renders the error once, as role="alert", wired to the input. */}
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
          setError(null);
        }}
        error={error}
      />
      <Button type="submit" disabled={busy} className="w-full">
        Email me a sign-in link
      </Button>
    </form>
  );
}
