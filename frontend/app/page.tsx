import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-2xl font-bold">JNNCE Legacy</h1>
      <p className="mt-3 text-muted-foreground">
        The real paths JNNCE seniors took, shown honestly. We only show a path&apos;s
        patterns once at least 5 seniors share that path.
      </p>
      <nav className="mt-6 flex flex-col gap-3 sm:flex-row">
        <Link href="/roles" className="rounded-lg border p-4 font-medium">
          Role pathways
        </Link>
        <Link href="/twins" className="rounded-lg border p-4 font-medium">
          Path twins
        </Link>
      </nav>
    </main>
  );
}
