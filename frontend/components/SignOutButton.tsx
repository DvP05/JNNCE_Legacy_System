"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { logout } from "@/lib/api";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onClick() {
    setBusy(true);
    setFailed(false);
    try {
      await logout();
      router.push("/");
      router.refresh();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={busy}
        className="min-h-11 rounded-md border px-3 py-1 text-sm disabled:opacity-60"
      >
        Sign out
      </button>
      {failed && (
        <span role="alert" className="text-sm text-red-600">
          Couldn&apos;t sign out — try again.
        </span>
      )}
    </>
  );
}
