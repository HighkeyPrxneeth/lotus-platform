// Guards against import cycles in the web app: two files that import each other, directly or
// through others. A cycle makes load order matter, so one side can see the other's exports as
// undefined while the modules are still loading.
import { describe, expect, it } from "vitest";

/** Every source file's text, keyed by its path from the app root ("/src/..."). */
const sources = import.meta.glob<string>(["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The file a relative or "@/" import points at, or null for packages and missing files. */
function resolveImport(fromFile: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith("@/")) base = `/src/${specifier.slice(2)}`;
  else if (specifier.startsWith(".")) base = new URL(specifier, `file://${fromFile}`).pathname;
  else return null;
  const candidates = [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`];
  return candidates.find((candidate) => candidate in sources) ?? null;
}

/** Each file's runtime imports. `import type` lines are skipped: they vanish when compiled. */
function importGraph(): Map<string, string[]> {
  const importLine = /^\s*(?:import|export)\s+(type\s+)?[^;]*?from\s+"([^"]+)"/gms;
  const graph = new Map<string, string[]>();
  for (const [file, text] of Object.entries(sources)) {
    const targets: string[] = [];
    for (const [, typeOnly, specifier] of text.matchAll(importLine)) {
      if (typeOnly) continue;
      const target = resolveImport(file, specifier!);
      if (target) targets.push(target);
    }
    graph.set(file, targets);
  }
  return graph;
}

/** Every cycle found by a depth-first walk, each written as "a -> b -> a". */
function findCycles(graph: Map<string, string[]>): string[] {
  const cycles: string[] = [];
  const visited = new Set<string>();
  const path: string[] = [];
  const visit = (file: string) => {
    visited.add(file);
    path.push(file);
    for (const target of graph.get(file) ?? []) {
      const start = path.indexOf(target);
      if (start >= 0) cycles.push([...path.slice(start), target].join(" -> "));
      else if (!visited.has(target)) visit(target);
    }
    path.pop();
  };
  for (const file of graph.keys()) if (!visited.has(file)) visit(file);
  return cycles;
}

describe("web app imports", () => {
  it("contain no cycles", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    expect(findCycles(importGraph())).toEqual([]);
  });
});
