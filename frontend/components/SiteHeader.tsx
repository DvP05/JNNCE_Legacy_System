import Link from "next/link";
import { MobileNav } from "@/components/MobileNav";
import { SearchBox } from "@/components/SearchBox";
import { SignOutButton } from "@/components/SignOutButton";
import { LiveMeta } from "@/components/ui/LiveMeta";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { mainLinks } from "@/lib/nav";
import { getMe } from "@/lib/session";
import { cn } from "@/lib/utils";

const navLink =
  "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-md px-2.5 text-sm font-medium text-ink " +
  "transition-colors duration-150 hover:bg-paper-deep motion-reduce:transition-none";

export async function SiteHeader() {
  let me = null;
  try {
    me = await getMe();
  } catch {
    // API unreachable: render the signed-out header rather than break every page.
  }

  const links = mainLinks(me);
  // Six links (a staff account that is also a proctor) don't fit beside search
  // below 1280px: that header keeps the Menu sheet until then.
  const crowded = links.length > 5;

  return (
    <header className="relative border-b border-rule bg-background">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 shrink-0 items-center font-display text-xl font-extrabold tracking-[-0.02em] text-ink"
        >
          JNNCE Legacy
        </Link>
        {/* The live metadata yields first when the header gets crowded (signed in; staff and proctors get extra links). */}
        <LiveMeta className={cn("hidden shrink-0", links.length > 4 ? "2xl:block" : "xl:block")} />

        <div className="ml-auto flex min-w-0 items-center gap-1">
          <nav aria-label="Main" className={cn("hidden items-center gap-0.5", crowded ? "xl:flex" : "md:flex")}>
            {links.map((l) => (
              <Link key={l.href} href={l.href} className={navLink}>
                {l.label}
              </Link>
            ))}
          </nav>

          <SearchBox />

          <ThemeToggle compact className={cn("hidden", crowded ? "xl:inline-flex" : "md:inline-flex")} />

          {me ? (
            <div
              className={cn(
                "hidden min-w-0 shrink-0 items-center gap-2 whitespace-nowrap",
                crowded ? "xl:flex" : "md:flex",
              )}
            >
              <span
                className="hidden max-w-[22ch] truncate text-sm text-ink-muted 2xl:inline"
                title={me.account.email}
              >
                {me.account.email}
              </span>
              <SignOutButton />
            </div>
          ) : (
            <Link href="/login" className={navLink}>
              Sign in
            </Link>
          )}

          <MobileNav links={links} className={crowded ? "xl:hidden" : "md:hidden"}>
            <ThemeToggle className="-ml-2.5" />
            {me && (
              <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-rule pt-4 text-sm">
                <span className="min-w-0 break-all text-ink-muted">{me.account.email}</span>
                <SignOutButton />
              </div>
            )}
          </MobileNav>
        </div>
      </div>
    </header>
  );
}
