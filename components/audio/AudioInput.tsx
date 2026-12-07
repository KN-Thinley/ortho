"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ACCEPT_AUDIO, extForMime, MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS, RECORDER_MIME_TYPES } from "@/lib/audio/rules";
import { t } from "@/messages";

/** `url` is an object URL owned by AudioInput; it is revoked when the clip changes. */
export type Clip = { blob: Blob; mime: string; seconds: number | null; url: string };

const toClip = (blob: Blob, mime: string, seconds: number | null): Clip => ({
  blob,
  mime,
  seconds,
  url: URL.createObjectURL(blob),
});

type Props = {
  value: Clip | null;
  onChange: (clip: Clip | null) => void;
  /** Disable while the surrounding form is saving. */
  disabled?: boolean;
};

/** Duration from metadata; null when the browser can't tell (e.g. some webm). */
function readDuration(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(blob);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => done(null), 3000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => done(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => done(null);
    audio.src = url;
  });
}

/**
 * Record in the browser (stops itself at 30 s) or choose a file. Shows a
 * player for the chosen clip. Validation mirrors the bucket's limits.
 */
export function AudioInput({ value, onChange, disabled }: Props) {
  const [recording, setRecording] = useState<{ startedAt: number; left: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const errorId = useId();

  // Each clip's object URL is released once the clip is replaced or removed.
  useEffect(() => (value ? () => URL.revokeObjectURL(value.url) : undefined), [value]);

  // Countdown while recording; the recorder stops itself at the limit.
  useEffect(() => {
    if (!recording) return;
    const tick = setInterval(() => {
      const left = Math.max(0, MAX_AUDIO_SECONDS - Math.floor((Date.now() - recording.startedAt) / 1000));
      setRecording((r) => (r ? { ...r, left } : r));
      if (left === 0) recorder.current?.stop();
    }, 250);
    return () => clearInterval(tick);
  }, [recording?.startedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Release the microphone if the component goes away mid-recording.
  useEffect(() => () => recorder.current?.stream.getTracks().forEach((track) => track.stop()), []);

  async function startRecording() {
    setError(null);
    const mime = typeof MediaRecorder === "undefined" ? undefined : RECORDER_MIME_TYPES.find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime || !navigator.mediaDevices?.getUserMedia) return setError(t("audio.errors.unsupported"));

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setError(t("audio.errors.mic"));
    }
    const rec = new MediaRecorder(stream, { mimeType: mime });
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      setRecording(null);
      const blob = new Blob(chunks, { type: rec.mimeType || mime });
      const seconds = Math.min(MAX_AUDIO_SECONDS, (Date.now() - startedAt) / 1000);
      if (blob.size > MAX_AUDIO_BYTES) return setError(t("audio.errors.tooBig"));
      onChange(toClip(blob, blob.type, seconds));
    };
    recorder.current = rec;
    rec.start(1000);
    setRecording({ startedAt, left: MAX_AUDIO_SECONDS });
  }

  async function chooseFile(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!extForMime(file.type)) return setError(t("audio.errors.type"));
    if (file.size > MAX_AUDIO_BYTES) return setError(t("audio.errors.tooBig"));
    const seconds = await readDuration(file);
    if (seconds !== null && seconds > MAX_AUDIO_SECONDS + 0.5) return setError(t("audio.errors.tooLong"));
    onChange(toClip(file, file.type, seconds));
  }

  return (
    <div role="group" aria-labelledby={`${hintId}-label`} aria-describedby={error ? `${hintId} ${errorId}` : hintId} className="flex flex-col gap-2">
      <span id={`${hintId}-label`} className="text-footnote font-medium text-label-2">
        {t("audio.label")}
      </span>

      {value ? (
        <div className="flex items-center gap-2 rounded-control bg-fill p-1.5 pl-3">
          <audio controls src={value.url} className="h-10 min-w-0 flex-1" aria-label={t("audio.play")} />
          <Button type="button" variant="plain" disabled={disabled} onClick={() => onChange(null)} aria-label={t("audio.remove")}>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" />
            </svg>
          </Button>
        </div>
      ) : recording ? (
        <div className="flex items-center gap-3 rounded-control bg-danger-soft p-1.5 pl-4">
          <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" />
          <span className="flex-1 text-[0.9375rem] tabular-nums text-danger" aria-live="polite">
            {t("audio.recording", { seconds: recording.left })}
          </span>
          <Button type="button" variant="destructive" onClick={() => recorder.current?.stop()}>
            {t("audio.stop")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={disabled} onClick={startRecording}>
            <svg aria-hidden viewBox="0 0 24 24" className="-ml-1 mr-1.5 inline size-5 align-[-0.3em]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" />
            </svg>
            {t("audio.record")}
          </Button>
          <Button type="button" variant="secondary" disabled={disabled} onClick={() => fileInput.current?.click()}>
            {t("audio.upload")}
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPT_AUDIO}
            className="sr-only"
            tabIndex={-1}
            aria-label={t("audio.upload")}
            onChange={(e) => {
              void chooseFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}

      <p id={hintId} className="text-footnote text-label-3">
        {t("audio.hint")}
      </p>
      {error && (
        <p id={errorId} role="alert" className="text-footnote text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
