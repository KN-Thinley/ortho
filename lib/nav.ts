import type { Role } from "@/lib/auth/session-core";
import type { MessageKey } from "@/messages";

export type NavItem = { href: string; label: MessageKey; roles: readonly Role[] };

/** Primary navigation. Items are added as each phase ships its screens. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/dashboard", label: "nav.dashboard", roles: ["admin", "contributor"] },
  { href: "/entries/new", label: "nav.addWord", roles: ["admin", "contributor"] },
  { href: "/entries", label: "nav.myEntries", roles: ["admin", "contributor"] },
  { href: "/admin/review", label: "nav.review", roles: ["admin"] },
  { href: "/admin/lexemes", label: "nav.lexemes", roles: ["admin"] },
  { href: "/admin/users", label: "nav.users", roles: ["admin"] },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

/** The link to mark current: the longest href that is the path or a parent of it. */
export function currentHref(pathname: string, hrefs: readonly string[]): string | undefined {
  return hrefs
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];
}
