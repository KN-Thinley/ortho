import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOTS = ["app", "components", "lib"];
const SERVER_ONLY = [
  /@\/lib\/supabase\/admin/,
  /@\/lib\/supabase\/server/,
  /@\/lib\/env\.server/,
  /@\/lib\/dal\//,
  /@\/lib\/search\/server/,
  /@\/lib\/rate-limit/,
];

function walk(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("server-only boundary", () => {
  const clientFiles = ROOTS.flatMap(walk).filter((file) =>
    /^\s*["']use client["']/m.test(readFileSync(file, "utf8")),
  );

  it.each(clientFiles.length ? clientFiles : ["(no client files yet)"])(
    "%s imports no server-only module",
    (file) => {
      if (file.startsWith("(")) return;
      // `import type` is erased at compile time, so it can't pull server code into the bundle.
      const src = readFileSync(file, "utf8");
      const runtimeImports = [...src.matchAll(/^\s*(?:import|export)\b[\s\S]*?from\s*["'][^"']+["']|^\s*import\s*["'][^"']+["']/gm)]
        .map((m) => m[0])
        .filter((stmt) => !/^\s*(?:import|export)\s+type\b/.test(stmt))
        .join("\n");
      for (const pattern of SERVER_ONLY) expect(runtimeImports).not.toMatch(pattern);
    },
  );

  it("every server-only module declares import \"server-only\"", () => {
    const files = [
      "lib/supabase/admin.ts",
      "lib/supabase/server.ts",
      "lib/env.server.ts",
      ...walk("lib/dal"),
    ];
    for (const file of files) expect(readFileSync(file, "utf8"), file).toMatch(/^import "server-only";/m);
  });
});
