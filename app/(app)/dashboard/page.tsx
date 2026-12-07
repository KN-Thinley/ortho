import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/Card";
import { listDialects } from "@/lib/dal/dialects";
import { requireUser } from "@/lib/dal/session";
import { t } from "@/messages";

export const metadata: Metadata = { title: t("nav.dashboard") };

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  const user = await requireUser();
  const dialects = (await listDialects()).filter(
    (d) => d.isActive && (user.role === "admin" || user.dialectIds.includes(d.id)),
  );

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-title">{t("dashboard.greeting", { name: user.displayName })}</h1>
        <p className="mt-1 text-[0.9375rem] text-label-2">
          {user.role === "admin" ? t("dashboard.roleAdmin") : t("dashboard.roleContributor")}
        </p>
      </header>
      <Card>
        {dialects.length ? (
          <p className="text-[0.9375rem]">
            {t("dashboard.dialectsLabel")}:{" "}
            {dialects.map((d, i) => (
              <span key={d.id}>
                {i > 0 && ", "}
                <strong>{d.nameEn}</strong> (<span lang="dz">{d.nameDz}</span>)
              </span>
            ))}
          </p>
        ) : (
          <p className="text-[0.9375rem] text-label-2">{t("dashboard.noDialects")}</p>
        )}
        <p className="mt-3 text-footnote text-label-3">{t("dashboard.comingSoon")}</p>
      </Card>
    </div>
  );
}

/** Same footprint as the loaded content to avoid layout shift. */
function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{t("common.loading")}</span>
      <div>
        <div className="h-[2.0125rem] w-64 animate-pulse rounded-control bg-fill motion-reduce:animate-none" />
        <div className="mt-2 h-5 w-28 animate-pulse rounded-control bg-fill motion-reduce:animate-none" />
      </div>
      <div className="h-[6.5rem] animate-pulse rounded-card bg-fill motion-reduce:animate-none" />
    </div>
  );
}
