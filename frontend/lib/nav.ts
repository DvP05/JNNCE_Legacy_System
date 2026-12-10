import type { Me } from "@/lib/api";

export type NavLink = { href: string; label: string };

/** The header's main links for this visitor (shared by the desktop nav and the mobile sheet). */
export function mainLinks(me: Me | null): NavLink[] {
  return [
    { href: "/roles", label: "Roles" },
    { href: "/twins", label: "Path Twins" },
    { href: "/explore", label: "Explore" },
    ...(me ? [{ href: "/me", label: "My profile" }] : []),
    ...(me?.is_proctor ? [{ href: "/proctor", label: "Proctor" }] : []),
    ...(me?.account.role === "staff" ? [{ href: "/staff", label: "Staff" }] : []),
  ];
}
