// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioInput } from "@/components/audio/AudioInput";

afterEach(cleanup);

function setup() {
  const onChange = vi.fn();
  render(<AudioInput value={null} onChange={onChange} />);
  const input = screen.getByLabelText("Choose a file", { selector: "input" });
  return { onChange, input, user: userEvent.setup({ applyAccept: false }) };
}

describe("AudioInput", () => {
  it("rejects non-audio files", async () => {
    const { onChange, input, user } = setup();
    await user.upload(input, new File(["x"], "notes.txt", { type: "text/plain" }));
    expect(screen.getByRole("alert").textContent).toMatch(/webm, ogg, mp3, m4a or wav/);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("rejects files over 2 MB", async () => {
    const { onChange, input, user } = setup();
    await user.upload(input, new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.mp3", { type: "audio/mpeg" }));
    expect(screen.getByRole("alert").textContent).toMatch(/2 MB/);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("says so when the browser can't record", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: /record/i }));
    expect(screen.getByRole("alert").textContent).toMatch(/can’t record/);
  });
});
