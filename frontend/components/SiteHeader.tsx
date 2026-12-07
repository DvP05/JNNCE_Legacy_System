import Link from "next/link";
import { SignOutButton } from "@/components/SignOutButton";
import { getMe } from "@/lib/session";

export async function SiteHeader() {
  let me = null;
  try {
    me = await getMe();
  } catch {
    // API unreachable: render the signed-out header rather than break every page.
  }
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="font-bold">
          JNNCE Legacy
        </Link>
        <nav className="flex gap-4 text-sm">
          <Link href="/roles">Roles</Link>
          <Link href="/twins">Path Twins</Link>
          {me && <Link href="/me">My profile</Link>}
          {me?.account.role === "staff" && <Link href="/staff">Staff</Link>}
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-2 text-sm">
          {me ? (
            <>
              <span className="min-w-0 break-all">{me.account.email}</span>
              <SignOutButton />
            </>
          ) : (
            <Link href="/login">Sign in</Link>
          )}
        </div>
      </div>
    </header>
  );
}
