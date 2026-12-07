/** Audio clip rules (D4b). Shared by the recorder, the server and tests. */
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 30;
export const AUDIO_BUCKET = "audio";

const EXT_BY_MIME: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
};
export const AUDIO_EXTENSIONS = ["webm", "ogg", "mp3", "m4a", "wav"] as const;
export const ACCEPT_AUDIO = Object.keys(EXT_BY_MIME).join(",");

/** "audio/webm;codecs=opus" → "audio/webm". */
export const baseMime = (mime: string) => mime.split(";")[0].trim().toLowerCase();

export function extForMime(mime: string): string | null {
  return EXT_BY_MIME[baseMime(mime)] ?? null;
}

export function audioPath(userId: string, formId: number, ext: string): string {
  return `${userId}/${formId}.${ext}`;
}

/** Whether `path` is exactly this user's clip for this form. */
export function isOwnAudioPath(path: string, userId: string, formId: number): boolean {
  return AUDIO_EXTENSIONS.some((ext) => path === audioPath(userId, formId, ext));
}

/** Recording formats in order of preference; Safari only offers mp4. */
export const RECORDER_MIME_TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
