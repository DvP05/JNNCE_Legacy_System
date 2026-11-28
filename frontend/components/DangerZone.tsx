"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAccount, errorMessage, exportData } from "@/lib/api";

const BTN = "min-h-11 w-full rounded-md border px-4 py-2 sm:w-auto";

export function DangerZone({ email }: { email: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="space-y-4">
      <button type="button" onClick={onDownload} className={BTN}>
        Download my data
      </button>
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`${BTN} border-red-600 text-red-600`}
        >
          Delete my profile and data
        </button>
      ) : (
        <div className="space-y-3 rounded-md border border-red-600 p-3">
          <p className="text-sm">
            This permanently deletes your profile, timeline and account. A
            record that you gave and withdrew consent is kept, without your
            name or email.
          </p>
          <div>
            <label htmlFor="confirm_email" className="block text-sm font-medium">
              Type your email to confirm
            </label>
            <input
              id="confirm_email"
              type="email"
              autoComplete="off"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="mt-1 min-h-11 w-full rounded-md border px-3 py-2"
            />
          </div>
          <button
            type="button"
            onClick={onDelete}
            disabled={typed !== email || busy}
            className="min-h-11 w-full break-all rounded-md bg-red-600 px-4 py-2 text-white disabled:opacity-60"
          >
            {`Delete everything for ${email}`}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              setTyped("");
            }}
            className={BTN}
          >
            Cancel
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
