import { NavLinks } from "@/components/shell/NavLinks";
import { signOut } from "@/lib/auth/actions";
import { getCurrentUser } from "@/lib/dal/session";
import { navFor } from "@/lib/nav";
import { t } from "@/messages";

/** User-dependent part of the shell. Streams in behind Suspense (reads the session). */
export async function AccountArea() {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = navFor(user.role).map((item) => ({ href: item.href, label: t(item.label) }));

  return (
    <>
      {/* Narrow screens: nav takes its own scrollable row under the brand. */}
      <nav aria-label={t("nav.main")} className="order-last -mx-2 w-full min-w-0 sm:order-none sm:mx-0 sm:w-auto sm:flex-1">
        <NavLinks links={links} />
      </nav>
      <form action={signOut} className="ml-auto flex shrink-0 items-center gap-3">
        <span className="hidden text-footnote text-label-2 sm:inline">{user.displayName}</span>
        <button
          type="submit"
          className="min-h-11 rounded-full px-3 text-[0.9375rem] font-medium text-accent transition-transform duration-150 hover:bg-fill active:scale-[0.97]"
        >
          {t("auth.signOut")}
        </button>
      </form>
    </>
  );
}
