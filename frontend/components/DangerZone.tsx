"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { FileLabel } from "@/components/ui/FileLabel";
import { FormError } from "@/components/ui/FormError";
import { deleteAccount, errorMessage, exportData } from "@/lib/api";

export function DangerZone({ email }: { email: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Cancelling returns focus to the button that opened the confirm.
  useEffect(() => {
    if (wasConfirming.current && !confirming) startRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  async function onDownload() {
    setError(null);
    try {
      await exportData();
    } catch (e) {
      setError(errorMessage(e, "Couldn't download your data — try again."));
    }
  }

  async function onDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(email);
      router.push("/");
      router.refresh();
    } catch (e) {
      setError(errorMessage(e, "Couldn't delete your data — try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className="max-w-[60ch] text-ink-muted">
          A JSON file with your profile, timeline, consents, notes and vouches.
        </p>
        <Button variant="secondary" onClick={onDownload} className="w-full sm:w-auto">
          Download my data
        </Button>
      </div>
      <Card
        className="border-danger-ink"
        label={<FileLabel parts={["Danger zone", "Cannot be undone"]} />}
      >
        {!confirming ? (
          <Button
            ref={startRef}
            variant="secondary"
            onClick={() => setConfirming(true)}
            className="w-full border-danger-ink text-danger-ink sm:w-auto"
          >
            Delete my profile and data
          </Button>
        ) : (
          <div className="space-y-4">
            <p className="max-w-[60ch] text-ink">
              This permanently deletes your profile, timeline and account. A record that you gave
              and withdrew consent is kept, without your name or email.
            </p>
            <Field
              id="confirm_email"
              label="Type your email to confirm"
              type="email"
              autoComplete="off"
              autoFocus
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
            />
            <div className="flex flex-wrap gap-3">
              <Button
                variant="danger"
                onClick={onDelete}
                disabled={typed !== email || busy}
                className="w-full max-w-full break-all sm:w-auto"
              >
                {`Delete everything for ${email}`}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setConfirming(false);
                  setTyped("");
                }}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Card>
      <FormError>{error}</FormError>
    </div>
  );
}
