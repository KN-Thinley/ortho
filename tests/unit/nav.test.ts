import { describe, expect, it } from "vitest";
import { currentHref, navFor } from "@/lib/nav";

describe("nav", () => {
  const hrefs = ["/dashboard", "/entries/new", "/entries", "/admin/users"];
  it("marks only the most specific matching link", () => {
    expect(currentHref("/entries/new", hrefs)).toBe("/entries/new");
    expect(currentHref("/entries", hrefs)).toBe("/entries");
    expect(currentHref("/entries/12/edit", hrefs)).toBe("/entries");
    expect(currentHref("/entriesx", hrefs)).toBeUndefined();
  });
  it("shows admin links to admins only", () => {
    expect(navFor("contributor").map((i) => i.href)).not.toContain("/admin/users");
    expect(navFor("admin").map((i) => i.href)).toContain("/admin/users");
  });
});
