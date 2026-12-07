import type { Role } from "@/lib/auth/session-core";
import type { MessageKey } from "@/messages";

export type NavItem = { href: string; label: MessageKey; roles: readonly Role[] };

/** Primary navigation. Items are added as each phase ships its screens. */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/dashboard", label: "nav.dashboard", roles: ["admin", "contributor"] },
  { href: "/admin/users", label: "nav.users", roles: ["admin"] },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}
