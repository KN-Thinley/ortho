// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { EntryTable } from "@/app/(app)/entries/new/EntryTable";
import type { MyEntry } from "@/lib/dal/entries";

vi.mock("@/app/(app)/entries/actions", () => ({
  checkDzAction: vi.fn().mockResolvedValue([]), checkEnAction: vi.fn().mockResolvedValue([]), checkFormsAction: vi.fn().mockResolvedValue([]), createEntriesAction: vi.fn(),
  deleteEntryAction: vi.fn(), updateEntryRowAction: vi.fn(),
}));
vi.mock("@/components/ui/Sheet", () => ({ Sheet: () => null }));
afterEach(cleanup);

const entries: MyEntry[] = [
  { id: 1, dialectId: 1, entryNo: 1, dz: "རྫོང་ཁ", form: "ཀ་ཁ", en: "Language", status: "approved", region: null, note: null, reviewNote: null, audioPath: null, createdAt: "2026-01-01", dialectName: "Tshangla", partOfSpeech: null },
  { id: 2, dialectId: 1, entryNo: 2, dz: "ཆུ", form: "ཆུ", en: "Water", status: "approved", region: null, note: null, reviewNote: null, audioPath: null, createdAt: "2026-01-01", dialectName: "Tshangla", partOfSpeech: null },
];

it("filters immediately while typing Dzongkha and English and shows only matching rows", async () => {
  const user = userEvent.setup();
  render(<EntryTable dialects={[{ id: 1, code: "tsj", nameEn: "Tshangla", nameDz: "", isActive: true }]} entries={entries} />);
  const input = screen.getByRole("searchbox", { name: "Search your words" });
  await user.type(input, "རྫོང་\u200Bཁ།");
  expect(screen.getByText("Language")).toBeTruthy();
  expect(screen.queryByText("Water")).toBeNull();
  expect(screen.queryByRole("textbox", { name: "Dzongkha, new row" })).toBeNull();
  await user.clear(input);
  expect(screen.getByText("Language")).toBeTruthy();
  expect(screen.getByText("Water")).toBeTruthy();
  await user.type(input, "WATER");
  expect(screen.getByText("Water")).toBeTruthy();
  expect(screen.queryByText("Language")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(screen.getByText("Language")).toBeTruthy();
  expect(screen.getByText("Water")).toBeTruthy();
  await user.type(input, "unmatched");
  expect(screen.getByText("No matching words.")).toBeTruthy();
  expect(screen.queryByText("Language")).toBeNull();
  expect(screen.queryByText("Water")).toBeNull();
  expect(screen.queryByRole("textbox", { name: "Dzongkha, new row" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "New row" }));
  expect(screen.getByText("Language")).toBeTruthy();
  expect(input).toHaveProperty("value", "");
});
