"use client";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto w-full max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-xl font-bold">Something went wrong</h1>
      <p role="alert" className="text-muted-foreground">
        We couldn&apos;t reach the Legacy API. Is the backend running on port 8000?
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="rounded-lg bg-primary px-4 py-2 text-primary-foreground"
      >
        Try again
      </button>
    </main>
  );
}
