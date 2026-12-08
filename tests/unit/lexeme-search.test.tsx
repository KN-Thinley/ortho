// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { LexemeManager } from "@/app/(app)/admin/lexemes/LexemeManager";

const { replace } = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }), usePathname: () => "/admin/lexemes" }));
vi.mock("@/app/(app)/admin/lexemes/actions", () => ({
  mergeLexemesAction: vi.fn(), searchLexemesAction: vi.fn(), updateLexemeAction: vi.fn(),
}));
vi.mock("@/components/ui/Sheet", () => ({ Sheet: () => null }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("submits Dzongkha text with the Search button", async () => {
  const user = userEvent.setup();
  render(<LexemeManager rows={[]} query="" truncated={false} />);
  await user.type(screen.getByRole("searchbox"), "རྫོང་ཁ");
  await user.click(screen.getByRole("button", { name: "Search" }));
  expect(replace).toHaveBeenCalledWith(`/admin/lexemes?q=${encodeURIComponent("རྫོང་ཁ")}`, { scroll: false });
});

it("submits English with Enter and clears the search with an empty submission", async () => {
  const user = userEvent.setup();
  render(<LexemeManager rows={[]} query="old" truncated={false} />);
  const input = screen.getByRole("searchbox");
  await user.clear(input);
  await user.type(input, "  Water  {Enter}");
  expect(replace).toHaveBeenLastCalledWith("/admin/lexemes?q=Water", { scroll: false });
  await user.clear(input);
  await user.click(screen.getByRole("button", { name: "Search" }));
  expect(replace).toHaveBeenLastCalledWith("/admin/lexemes", { scroll: false });
});


it.each(["རྫོང་ཁ", "Water"])("searches %s while typing without submission", async (text) => {
  const user = userEvent.setup();
  const view = render(<LexemeManager rows={[]} query="" truncated={false} />);
  const input = screen.getByRole("searchbox");
  await user.type(input, text);
  await waitFor(() => expect(replace).toHaveBeenLastCalledWith(`/admin/lexemes?q=${encodeURIComponent(text)}`, { scroll: false }));
  view.rerender(<LexemeManager rows={[]} query={text} truncated={false} />);
  expect(document.activeElement).toBe(input);
  await user.clear(input);
  await waitFor(() => expect(replace).toHaveBeenLastCalledWith("/admin/lexemes", { scroll: false }));
});

it("waits for IME composition to finish and cancels obsolete searches", async () => {
  vi.useFakeTimers();
  try {
    render(<LexemeManager rows={[]} query="" truncated={false} />);
    const input = screen.getByRole("searchbox");
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: "རྫོང" } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(replace).not.toHaveBeenCalled();
    fireEvent.compositionEnd(input);
    fireEvent.change(input, { target: { value: "རྫོང་ཁ" } });
    await act(() => vi.advanceTimersByTimeAsync(250));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace).toHaveBeenCalledWith(`/admin/lexemes?q=${encodeURIComponent("རྫོང་ཁ")}`, { scroll: false });
  } finally {
    vi.useRealTimers();
  }
});
