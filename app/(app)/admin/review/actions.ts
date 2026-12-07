"use server";

import { revalidatePath } from "next/cache";
import { failValidation, type ActionResult } from "@/lib/action-result";
import { reviewForm } from "@/lib/dal/review";
import { requireAdmin } from "@/lib/dal/session";
import { reviewSchema } from "@/lib/review/schemas";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

async function review(values: unknown): Promise<ActionResult> {
  await requireAdmin();
  const parsed = reviewSchema.safeParse(values);
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));
  const result = await reviewForm(await createClient(), parsed.data);
  // Refresh on failure too: "already reviewed" means the list is stale.
  revalidatePath("/admin/review");
  return result;
}

export async function approveAction(formId: number): Promise<ActionResult> {
  return review({ formId, decision: "approved" });
}

export async function rejectAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  return review({ formId: formData.get("formId"), decision: "rejected", note: formData.get("note") });
}
