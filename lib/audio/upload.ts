"use client";

import { attachAudioAction, prepareAudioUploadAction } from "@/app/(app)/entries/actions";
import type { Clip } from "@/components/audio/AudioInput";
import { AUDIO_BUCKET, baseMime } from "@/lib/audio/rules";
import { createClient } from "@/lib/supabase/browser";

/** Uploads a clip straight to Storage (RLS-checked), then attaches it to the form. */
export async function uploadClip(formId: number, clip: Clip): Promise<boolean> {
  const prepared = await prepareAudioUploadAction(formId, clip.mime);
  if (!prepared.ok) return false;
  const { error } = await createClient()
    .storage.from(AUDIO_BUCKET)
    .upload(prepared.data.path, clip.blob, { contentType: baseMime(clip.mime), upsert: true });
  if (error) return false;
  return (await attachAudioAction(formId, prepared.data.path)).ok;
}
