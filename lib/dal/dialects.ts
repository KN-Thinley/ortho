import "server-only";
import type { SessionUser } from "@/lib/auth/session-core";
import { createClient } from "@/lib/supabase/server";

export type DialectDTO = { id: number; code: string; nameEn: string; nameDz: string; isActive: boolean };

export async function listDialects(): Promise<DialectDTO[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("dialects")
    .select("id, code, name_en, name_dz, is_active")
    .order("name_en");
  if (error) throw error;
  return data.map((d) => ({ id: d.id, code: d.code, nameEn: d.name_en, nameDz: d.name_dz, isActive: d.is_active }));
}

/** Active dialects this user may add words for (admins: all active ones). */
export async function listWritableDialects(user: SessionUser): Promise<DialectDTO[]> {
  return (await listDialects()).filter(
    (d) => d.isActive && (user.role === "admin" || user.dialectIds.includes(d.id)),
  );
}
