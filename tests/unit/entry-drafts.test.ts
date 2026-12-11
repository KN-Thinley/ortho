// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { clearAllDrafts, DRAFT_TTL_MS, draftsOf, readDrafts, restoreDrafts, writeDrafts, type Draft } from "@/lib/entries/drafts";

const values = (v: Partial<Draft["values"]> = {}) => ({ dz: "", form: "", en: "", note: "", ...v });
type Row = ReturnType<typeof values> & { key: string; dialectId: number; formId?: number; saved?: ReturnType<typeof values>; status?: string };
let n = 0;
const newRow = (dialectId: number): Row => ({ key: `new-${++n}`, dialectId, ...values() });

afterEach(() => localStorage.clear());

describe("kept drafts", () => {
  it("round-trips per user and removes the key when nothing is left", () => {
    const drafts: Draft[] = [{ dialectId: 1, values: values({ dz: "a" }) }];
    writeDrafts("u1", drafts);
    expect(readDrafts("u1")).toEqual(drafts);
    expect(readDrafts("u2")).toEqual([]);
    writeDrafts("u1", []);
    expect(localStorage.length).toBe(0);
  });

  it("drops expired, malformed or tampered data", () => {
    writeDrafts("u1", [{ dialectId: 1, values: values({ en: "x" }) }], 0);
    expect(readDrafts("u1", DRAFT_TTL_MS + 1)).toEqual([]);
    expect(localStorage.length).toBe(0);
    localStorage.setItem("ortho:entry-drafts:v1:u1", "{not json");
    expect(readDrafts("u1")).toEqual([]);
    localStorage.setItem(
      "ortho:entry-drafts:v1:u1",
      JSON.stringify({ v: 1, savedAt: Date.now(), drafts: [{ dialectId: "1", values: values() }, { dialectId: 1, values: { dz: 1 } }, { dialectId: 1, values: values({ dz: "ok" }) }] }),
    );
    expect(readDrafts("u1")).toEqual([{ dialectId: 1, values: values({ dz: "ok" }) }]);
  });

  it("clearAllDrafts removes every user's drafts and nothing else", () => {
    writeDrafts("u1", [{ dialectId: 1, values: values({ dz: "a" }) }]);
    writeDrafts("u2", [{ dialectId: 1, values: values({ dz: "b" }) }]);
    localStorage.setItem("other", "1");
    clearAllDrafts();
    expect(Object.keys(localStorage)).toEqual(["other"]);
  });

  it("keeps new rows with text and unsaved edits, not saved, blank or approved rows", () => {
    const saved = values({ dz: "a", form: "b" });
    const rows: Row[] = [
      { key: "1", dialectId: 1, ...values({ en: "typed" }) },
      { key: "2", dialectId: 1, ...values({ note: "  " }) },
      { key: "3", dialectId: 1, formId: 7, saved, ...saved, en: "edited" },
      { key: "4", dialectId: 1, formId: 8, saved, ...saved, note: " " },
      { key: "5", dialectId: 1, formId: 9, saved, status: "approved", ...saved, en: "x" },
    ];
    expect(draftsOf(rows)).toEqual([
      { dialectId: 1, values: values({ en: "typed" }) },
      { dialectId: 1, formId: 7, values: { ...saved, en: "edited" } },
    ]);
  });

  it("restores new rows on top (replacing blank ones) and edits onto entries still editable", () => {
    const saved = values({ dz: "a", form: "b" });
    const rows: Row[] = [
      { key: "blank", dialectId: 1, ...values() },
      { key: "e7", dialectId: 1, formId: 7, saved, ...saved },
      { key: "e8", dialectId: 1, formId: 8, saved, status: "approved", ...saved },
      { key: "e9", dialectId: 1, formId: 9, saved: values({ dz: "done" }), ...values({ dz: "done" }) },
    ];
    const drafts: Draft[] = [
      { dialectId: 1, values: values({ dz: "new" }) },
      { dialectId: 1, values: values({ dz: "done" }) }, // saved meanwhile
      { dialectId: 1, formId: 7, values: { ...saved, en: "edited" } },
      { dialectId: 1, formId: 8, values: { ...saved, en: "too late" } }, // approved meanwhile
      { dialectId: 1, formId: 99, values: values({ dz: "gone" }) }, // deleted meanwhile
    ];
    const { rows: out, restored } = restoreDrafts(rows, drafts, newRow);
    expect(out.map((r) => [r.key.startsWith("new-") ? "new" : r.key, r.dz, r.en])).toEqual([
      ["new", "new", ""],
      ["e7", "a", "edited"],
      ["e8", "a", ""],
      ["e9", "done", ""],
    ]);
    expect(restored).toEqual(["e7", out[0].key]);
  });
});
