import type { Metadata } from "next";
import { Suspense } from "react";
import { listDialects } from "@/lib/dal/dialects";
import { requireAdmin } from "@/lib/dal/session";
import { listUsers } from "@/lib/dal/users";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";
import { UsersManager } from "./UsersManager";

export const metadata: Metadata = { title: t("admin.users.title") };

export default function UsersPage() {
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-title">{t("admin.users.title")}</h1>
        <p className="mt-1 max-w-prose text-[0.9375rem] text-label-2">{t("admin.users.subtitle")}</p>
      </header>
      <Suspense fallback={<UsersSkeleton />}>
        <UsersContent />
      </Suspense>
    </div>
  );
}

async function UsersContent() {
  const me = await requireAdmin();
  const [users, dialects] = await Promise.all([
    listUsers({ actor: await createClient(), admin: createAdminClient() }),
    listDialects(),
  ]);
  return <UsersManager users={users} dialects={dialects.filter((d) => d.isActive)} currentUserId={me.id} />;
}

function UsersSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{t("common.loading")}</span>
      <div className="h-11 animate-pulse rounded-control bg-fill motion-reduce:animate-none" />
      <div className="h-64 animate-pulse rounded-card bg-fill motion-reduce:animate-none" />
    </div>
  );
}
