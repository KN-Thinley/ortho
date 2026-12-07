import { describe, expect, it } from "vitest";
import { audioPath, extForMime, isOwnAudioPath } from "@/lib/audio/rules";

const uid = "0b7c4e7e-3f43-4f5b-9a55-8d6c2b8a1e10";

describe("audio rules", () => {
  it("maps recorder and upload mime types to extensions", () => {
    expect(extForMime("audio/webm;codecs=opus")).toBe("webm");
    expect(extForMime("audio/mp4")).toBe("m4a");
    expect(extForMime("audio/mpeg")).toBe("mp3");
    expect(extForMime("AUDIO/WAV")).toBe("wav");
    expect(extForMime("video/mp4")).toBeNull();
  });

  it("accepts only the owner's path for that form", () => {
    expect(isOwnAudioPath(audioPath(uid, 7, "webm"), uid, 7)).toBe(true);
    expect(isOwnAudioPath(audioPath(uid, 8, "webm"), uid, 7)).toBe(false);
    expect(isOwnAudioPath(`other/${7}.webm`, uid, 7)).toBe(false);
    expect(isOwnAudioPath(audioPath(uid, 7, "exe"), uid, 7)).toBe(false);
    expect(isOwnAudioPath(`${uid}/7.webm/../8.webm`, uid, 7)).toBe(false);
  });
});
