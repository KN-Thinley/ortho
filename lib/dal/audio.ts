import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { AUDIO_BUCKET, audioPath, extForMime, isOwnAudioPath } from "@/lib/audio/rules";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type Db = SupabaseClient<Database>;

const SIGNED_URL_SECONDS = 60 * 10;

/** The storage path a clip for this form must be uploaded to. RLS checks the upload itself. */
export function prepareAudioUpload(userId: string, formId: number, mime: string): ActionResult<{ path: string }> {
  const ext = extForMime(mime);
  if (!ext) return fail("validation", t("audio.errors.type"));
  return ok({ path: audioPath(userId, formId, ext) });
}

/** Points the form at an uploaded clip, replacing (and removing) any previous one. */
export async function attachAudio(db: Db, userId: string, formId: number, path: string): Promise<ActionResult> {
  if (!isOwnAudioPath(path, userId, formId)) return fail("validation", t("audio.errors.missing"));

  const fileName = path.split("/")[1];
  const { data: objects, error: listError } = await db.storage.from(AUDIO_BUCKET).list(userId, { search: fileName });
  if (listError) return fail("server", t("common.error"));
  if (!objects.some((o) => o.name === fileName)) return fail("validation", t("audio.errors.missing"));

  const { data: before } = await db.from("dialect_forms").select("audio_path").eq("id", formId).maybeSingle();
  const { data, error } = await db.from("dialect_forms").update({ audio_path: path }).eq("id", formId).select("id");
  if (error) return fail("server", t("common.error"));
  if (!data.length) return fail("not_found", t("entries.errors.notEditable"));

  if (before?.audio_path && before.audio_path !== path) await removeObject(db, before.audio_path);
  return ok(undefined);
}

export async function removeAudio(db: Db, formId: number): Promise<ActionResult> {
  const { data: before } = await db.from("dialect_forms").select("audio_path").eq("id", formId).maybeSingle();
  const { data, error } = await db.from("dialect_forms").update({ audio_path: null }).eq("id", formId).select("id");
  if (error) return fail("server", t("common.error"));
  if (!data.length) return fail("not_found", t("entries.errors.notEditable"));
  if (before?.audio_path) await removeObject(db, before.audio_path);
  return ok(undefined);
}

/** Best effort: an orphaned clip is harmless (private, and unreferenced). */
export async function removeObject(db: Db, path: string) {
  const { error } = await db.storage.from(AUDIO_BUCKET).remove([path]);
  if (error) console.error("audio: could not remove object", path, error.message);
}

/** Short-lived playback URLs, keyed by path. Paths the caller can't read are left out. */
export async function signAudioUrls(db: Db, paths: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await db.storage.from(AUDIO_BUCKET).createSignedUrls(unique, SIGNED_URL_SECONDS);
  if (error) throw error;
  const urls = new Map<string, string>();
  for (const d of data) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  return urls;
}
