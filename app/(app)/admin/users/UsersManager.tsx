"use client";

import { useActionState, useDeferredValue, useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { CheckboxChips } from "@/components/ui/CheckboxChips";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { SecretReveal } from "@/components/ui/SecretReveal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Sheet } from "@/components/ui/Sheet";
import type { ActionResult } from "@/lib/action-result";
import type { Role } from "@/lib/auth/session-core";
import { cx } from "@/lib/cx";
import type { DialectDTO } from "@/lib/dal/dialects";
import type { UserRow } from "@/lib/dal/users";
import { t } from "@/messages";
import {
  createUserAction,
  resetPasswordAction,
  setUserActiveAction,
  updateUserAction,
  type CreatedUser,
} from "./actions";

type Filter = "all" | "active" | "inactive";
type SheetState =
  | { kind: "none" }
  | { kind: "create" }
  | { kind: "actions"; user: UserRow }
  | { kind: "edit"; user: UserRow }
  | { kind: "deactivate"; user: UserRow }
  | { kind: "reset"; user: UserRow }
  | { kind: "password"; title: string; password: string };

type Props = { users: UserRow[]; dialects: DialectDTO[]; currentUserId: string };

export function UsersManager({ users, dialects: allDialects, currentUserId }: Props) {
  // Only active dialects can be newly assigned; names resolve for all of them.
  const dialects = allDialects.filter((d) => d.isActive);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const close = () => setSheet({ kind: "none" });

  const needle = deferredQuery.trim().toLowerCase();
  const visible = users.filter(
    (u) =>
      (filter === "all" || (filter === "active") === u.isActive) &&
      (!needle || u.displayName.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)),
  );
  const dialectName = new Map(allDialects.map((d) => [d.id, d.nameEn]));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field
          label={t("admin.users.searchLabel")}
          type="search"
          placeholder={t("admin.users.searchPlaceholder")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          className="sm:flex-1"
        />
        <SegmentedControl
          label={t("admin.users.filterLabel")}
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: t("admin.users.filterAll") },
            { value: "active", label: t("admin.users.filterActive") },
            { value: "inactive", label: t("admin.users.filterInactive") },
          ]}
          className="sm:w-72"
        />
        <Button onClick={() => setSheet({ kind: "create" })} className="sm:self-end">
          {t("admin.users.add")}
        </Button>
      </div>

      <p className="sr-only" aria-live="polite">
        {t("admin.users.resultsCount", { count: visible.length })}
      </p>

      {visible.length === 0 ? (
        <p className="rounded-card bg-surface p-8 text-center text-[0.9375rem] text-label-2">
          {users.length === 0 ? t("admin.users.empty") : t("admin.users.noMatches", { query: deferredQuery })}
        </p>
      ) : (
        <ul className="divide-y divide-separator overflow-hidden rounded-card bg-surface shadow-card">
          {visible.map((user) => (
            <UserRowItem
              key={user.id}
              user={user}
              isSelf={user.id === currentUserId}
              dialectNames={user.dialectIds.map((id) => dialectName.get(id)).filter((n): n is string => !!n)}
              onActions={() => setSheet({ kind: "actions", user })}
            />
          ))}
        </ul>
      )}

      <Sheet open={sheet.kind === "create"} onClose={close} title={t("admin.users.createTitle")}>
        <CreateUserForm
          dialects={dialects}
          onCreated={(u) =>
            setSheet({ kind: "password", title: t("admin.users.created", { name: u.displayName }), password: u.tempPassword })
          }
        />
      </Sheet>

      <Sheet
        open={sheet.kind === "actions"}
        onClose={close}
        title={sheet.kind === "actions" ? sheet.user.displayName : ""}
        description={sheet.kind === "actions" ? sheet.user.email : undefined}
      >
        {sheet.kind === "actions" && (
          <div className="flex flex-col gap-2">
            <Button variant="secondary" size="lg" onClick={() => setSheet({ kind: "edit", user: sheet.user })}>
              {t("admin.users.edit")}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setSheet({ kind: "reset", user: sheet.user })}>
              {t("admin.users.resetPassword")}
            </Button>
            {sheet.user.id !== currentUserId &&
              (sheet.user.isActive ? (
                <Button variant="destructive" size="lg" onClick={() => setSheet({ kind: "deactivate", user: sheet.user })}>
                  {t("admin.users.deactivate")}
                </Button>
              ) : (
                <ToggleActiveButton user={sheet.user} onDone={close} />
              ))}
          </div>
        )}
      </Sheet>

      <Sheet
        open={sheet.kind === "edit"}
        onClose={close}
        title={sheet.kind === "edit" ? t("admin.users.editTitle", { name: sheet.user.displayName }) : ""}
      >
        {sheet.kind === "edit" && (
          <EditUserForm user={sheet.user} dialects={dialects} isSelf={sheet.user.id === currentUserId} onSaved={close} />
        )}
      </Sheet>

      <Sheet
        open={sheet.kind === "deactivate"}
        onClose={close}
        title={sheet.kind === "deactivate" ? t("admin.users.deactivateTitle", { name: sheet.user.displayName }) : ""}
        description={t("admin.users.deactivateBody")}
      >
        {sheet.kind === "deactivate" && <ToggleActiveButton user={sheet.user} onDone={close} />}
      </Sheet>

      <Sheet
        open={sheet.kind === "reset"}
        onClose={close}
        title={sheet.kind === "reset" ? t("admin.users.resetTitle", { name: sheet.user.displayName }) : ""}
        description={t("admin.users.resetBody")}
      >
        {sheet.kind === "reset" && (
          <ResetPasswordButton
            user={sheet.user}
            onDone={(password) =>
              setSheet({
                kind: "password",
                title: t("admin.users.resetDone", { name: sheet.user.displayName }),
                password,
              })
            }
          />
        )}
      </Sheet>

      <Sheet open={sheet.kind === "password"} onClose={close} title={sheet.kind === "password" ? sheet.title : ""}>
        {sheet.kind === "password" && (
          <div className="flex flex-col gap-5">
            <SecretReveal
              label={t("admin.users.tempPassword")}
              value={sheet.password}
              hint={t("admin.users.tempPasswordHint")}
            />
            <Button size="lg" onClick={close}>
              {t("admin.users.done")}
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function UserRowItem({
  user,
  isSelf,
  dialectNames,
  onActions,
}: {
  user: UserRow;
  isSelf: boolean;
  dialectNames: string[];
  onActions: () => void;
}) {
  return (
    <li className={cx("flex items-center gap-3 px-4 py-3 sm:px-5", !user.isActive && "opacity-60")}>
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-full bg-accent-soft text-[0.875rem] font-semibold text-accent"
      >
        {initials(user.displayName)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate font-semibold">{user.displayName}</span>
          {isSelf && <Badge>{t("admin.users.you")}</Badge>}
          <Badge tone={user.role === "admin" ? "accent" : "plain"}>
            {user.role === "admin" ? t("dashboard.roleAdmin") : t("dashboard.roleContributor")}
          </Badge>
          {!user.isActive && <Badge tone="danger">{t("admin.users.inactive")}</Badge>}
        </p>
        <p className="truncate text-footnote text-label-2">{user.email}</p>
        <p className="truncate text-footnote text-label-3">
          {dialectNames.length ? dialectNames.join(", ") : t("admin.users.noDialects")}
          {user.isActive && user.mustChangePassword && ` · ${t("admin.users.pendingPassword")}`}
        </p>
      </div>
      <button
        type="button"
        onClick={onActions}
        aria-label={t("admin.users.actionsFor", { name: user.displayName })}
        className="grid size-11 shrink-0 place-items-center rounded-full text-accent transition-transform duration-150 hover:bg-fill active:scale-90"
      >
        <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
    </li>
  );
}

function Badge({ children, tone = "plain" }: { children: string; tone?: "plain" | "accent" | "danger" }) {
  return (
    <span
      className={cx(
        "rounded-full px-2 py-0.5 text-[0.75rem] font-medium",
        tone === "plain" && "bg-fill text-label-2",
        tone === "accent" && "bg-accent-soft text-accent",
        tone === "danger" && "bg-danger-soft text-danger",
      )}
    >
      {children}
    </span>
  );
}

function RoleControl({ defaultRole, disabled }: { defaultRole: Role; disabled?: boolean }) {
  const [role, setRole] = useState<Role>(defaultRole);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-footnote font-medium text-label-2">{t("admin.users.role")}</span>
      {disabled ? (
        <input type="hidden" name="role" value={role} />
      ) : (
        <SegmentedControl
          label={t("admin.users.role")}
          name="role"
          value={role}
          onChange={setRole}
          options={[
            { value: "contributor", label: t("dashboard.roleContributor") },
            { value: "admin", label: t("dashboard.roleAdmin") },
          ]}
        />
      )}
      {disabled && <p className="text-footnote text-label-3">{t("admin.users.errors.selfRole")}</p>}
    </div>
  );
}

function DialectChips({ dialects, selected }: { dialects: DialectDTO[]; selected: number[] }) {
  return (
    <CheckboxChips
      name="dialectIds"
      legend={t("admin.users.dialects")}
      hint={t("admin.users.dialectsHint")}
      defaultSelected={selected}
      options={dialects.map((d) => ({ value: d.id, label: d.nameEn, sublabel: d.nameDz, lang: "dz" }))}
    />
  );
}

function FormError({ state }: { state: ActionResult<unknown> | null }) {
  if (!state || state.ok || state.error.fieldErrors) return null;
  return <Notice tone="error">{state.error.message}</Notice>;
}

function CreateUserForm({ dialects, onCreated }: { dialects: DialectDTO[]; onCreated: (u: CreatedUser) => void }) {
  const [state, action, pending] = useActionState(createUserAction, null);
  useEffect(() => {
    if (state?.ok) onCreated(state.data);
  }, [state, onCreated]);
  const errors = state && !state.ok ? state.error.fieldErrors : undefined;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormError state={state} />
      <Field label={t("admin.users.name")} name="displayName" autoComplete="off" required errors={errors?.displayName} />
      <Field
        label={t("admin.users.email")}
        name="email"
        type="email"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="off"
        required
        errors={errors?.email}
      />
      <RoleControl defaultRole="contributor" />
      <DialectChips dialects={dialects} selected={dialects.length === 1 ? [dialects[0].id] : []} />
      <Button type="submit" size="lg" pending={pending} className="mt-1">
        {t("admin.users.createSubmit")}
      </Button>
    </form>
  );
}

function EditUserForm({
  user,
  dialects,
  isSelf,
  onSaved,
}: {
  user: UserRow;
  dialects: DialectDTO[];
  isSelf: boolean;
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState(updateUserAction, null);
  useEffect(() => {
    if (state?.ok) onSaved();
  }, [state, onSaved]);
  const errors = state && !state.ok ? state.error.fieldErrors : undefined;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormError state={state} />
      <input type="hidden" name="userId" value={user.id} />
      <Field
        label={t("admin.users.name")}
        name="displayName"
        defaultValue={user.displayName}
        autoComplete="off"
        required
        errors={errors?.displayName}
      />
      <RoleControl defaultRole={user.role} disabled={isSelf} />
      <DialectChips dialects={dialects} selected={user.dialectIds} />
      {/* Assignments to inactive dialects aren't editable here; keep them so saving doesn't drop them. */}
      {user.dialectIds
        .filter((id) => !dialects.some((d) => d.id === id))
        .map((id) => (
          <input key={id} type="hidden" name="dialectIds" value={id} />
        ))}
      <Button type="submit" size="lg" pending={pending} className="mt-1">
        {t("admin.users.editSubmit")}
      </Button>
    </form>
  );
}

function ToggleActiveButton({ user, onDone }: { user: UserRow; onDone: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const activate = !user.isActive;
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        variant={activate ? "primary" : "destructive"}
        size="lg"
        pending={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await setUserActiveAction(user.id, activate);
            if (result.ok) onDone();
            else setError(result.error.message);
          })
        }
      >
        {activate ? t("admin.users.reactivate") : t("admin.users.deactivate")}
      </Button>
    </div>
  );
}

function ResetPasswordButton({ user, onDone }: { user: UserRow; onDone: (password: string) => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        size="lg"
        pending={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await resetPasswordAction(user.id);
            if (result.ok) onDone(result.data.tempPassword);
            else setError(result.error.message);
          })
        }
      >
        {t("admin.users.resetPassword")}
      </Button>
    </div>
  );
}
