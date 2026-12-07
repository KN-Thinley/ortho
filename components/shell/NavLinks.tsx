"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/lib/cx";
import { currentHref } from "@/lib/nav";

export type NavLink = { href: string; label: string };

export function NavLinks({ links }: { links: NavLink[] }) {
  const active = currentHref(usePathname(), links.map((l) => l.href));
  return (
    <ul className="flex gap-1 overflow-x-auto">
      {links.map(({ href, label }) => {
        const current = href === active;
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={current ? "page" : undefined}
              className={cx(
                "flex min-h-11 items-center rounded-full px-3.5 text-[0.9375rem] font-medium whitespace-nowrap",
                "transition-[background-color,transform] duration-150 active:scale-[0.97] active:duration-75",
                current ? "bg-accent-soft text-accent" : "text-label-2 hover:bg-fill",
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
