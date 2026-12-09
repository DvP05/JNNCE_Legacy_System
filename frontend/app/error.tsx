"use client";

import { Button } from "@/components/ui/Button";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { Page } from "@/components/ui/Page";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Page>
      <div className="max-w-[68ch] space-y-4">
        <Eyebrow>Error · ledger unavailable</Eyebrow>
        <h1 className="font-display text-4xl font-extrabold leading-[0.95] tracking-[-0.02em] text-ink sm:text-6xl">
          Something went wrong
        </h1>
        <p role="alert" className="text-ink-muted">
          We couldn&apos;t reach the Legacy API.
          {process.env.NODE_ENV === "development" && " Is the backend running on port 8000?"}
        </p>
        <Button onClick={() => reset()}>Try again</Button>
      </div>
    </Page>
  );
}
