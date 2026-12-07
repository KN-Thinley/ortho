import { describe, expect, it } from "vitest";
import { projectMomentum } from "@/lib/motion";

describe("projectMomentum", () => {
  it("projects ~0.5s of travel at the default rate", () => {
    expect(projectMomentum(1000)).toBeCloseTo(499, 0);
  });
  it("is zero at rest and keeps direction", () => {
    expect(projectMomentum(0)).toBe(0);
    expect(projectMomentum(-800)).toBeLessThan(0);
  });
  it("travels less with a snappier rate", () => {
    expect(projectMomentum(1000, 0.99)).toBeLessThan(projectMomentum(1000));
  });
});
