// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { DzPalette } from "@/components/dz/DzPalette";

const KA = String.fromCodePoint(0x0f40);
const KHA = String.fromCodePoint(0x0f41);
const TSHEG = String.fromCodePoint(0x0f0b);
const I = String.fromCodePoint(0x0f72);

afterEach(cleanup);

function Form() {
  const [dz, setDz] = useState("");
  return (
    <>
      <label>
        Dzongkha <input lang="dz" value={dz} onChange={(e) => setDz(e.target.value)} />
      </label>
      <label>
        Form <input lang="dz" name="form" defaultValue="" />
      </label>
      <label>
        English <input name="en" />
      </label>
      <output data-testid="state">{dz}</output>
      <DzPalette />
    </>
  );
}

async function open() {
  const user = userEvent.setup();
  render(<Form />);
  await user.click(screen.getByRole("button", { name: /dzongkha keyboard/i }));
  return user;
}

describe("DzPalette", () => {
  it("is collapsed by default and expands on request", async () => {
    render(<Form />);
    const toggle = screen.getByRole("button", { name: /dzongkha keyboard/i });
    expect(toggle).toHaveProperty("ariaExpanded", "false");
    expect(screen.queryByRole("button", { name: "ka" })).toBeNull();
    await userEvent.setup().click(toggle);
    expect(toggle).toHaveProperty("ariaExpanded", "true");
    expect(screen.getByRole("button", { name: "ka" })).toBeTruthy();
  });

  it("inserts at the cursor of the last focused Dzongkha field and updates React state", async () => {
    const user = await open();
    const dz = screen.getByLabelText("Dzongkha") as HTMLInputElement;
    await user.click(dz);
    await user.click(screen.getByRole("button", { name: "ka" }));
    await user.click(screen.getByRole("button", { name: "kha" }));
    expect(screen.getByTestId("state").textContent).toBe(KA + KHA);

    dz.setSelectionRange(1, 1); // between ka and kha
    await user.click(screen.getByRole("button", { name: "tsheg" }));
    expect(dz.value).toBe(KA + TSHEG + KHA);
    expect(dz.selectionStart).toBe(2);
  });

  it("keeps focus in the field when a key is tapped", async () => {
    const user = await open();
    const dz = screen.getByLabelText("Dzongkha");
    await user.click(dz);
    await user.click(screen.getByRole("button", { name: "ka" }));
    expect(document.activeElement).toBe(dz);
  });

  it("targets whichever Dzongkha field was focused last, and ignores other fields", async () => {
    const user = await open();
    const form = screen.getByLabelText("Form") as HTMLInputElement;
    await user.click(form);
    await user.click(screen.getByLabelText("English"));
    await user.click(screen.getByRole("button", { name: "ka" }));
    expect(form.value).toBe(KA);
    expect((screen.getByLabelText("English") as HTMLInputElement).value).toBe("");
  });

  it("switches to vowels and deletes one code point with backspace", async () => {
    const user = await open();
    const dz = screen.getByLabelText("Dzongkha") as HTMLInputElement;
    await user.click(dz);
    await user.click(screen.getByRole("button", { name: "ka" }));
    await user.click(screen.getByRole("radio", { name: /vowels/i }));
    await user.click(screen.getByRole("button", { name: "vowel i" }));
    expect(dz.value).toBe(KA + I);
    await user.click(screen.getByRole("button", { name: /delete/i }));
    expect(dz.value).toBe(KA);
  });
});
