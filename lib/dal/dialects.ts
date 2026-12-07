import "server-only";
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
