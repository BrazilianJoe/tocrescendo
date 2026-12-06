import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");

const DYNAMIC_ROUTES = [
  "app/blog/page.tsx",
  "app/blog/[slug]/page.tsx",
  "app/sitemap.ts",
];

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next" || entry === ".git") {
      continue;
    }
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (/\.(ts|tsx|md)$/.test(entry)) acc.push(full);
  }
  return acc;
}

describe("páginas públicas dinâmicas", () => {
  it("não revalida rotas que já são force-dynamic", () => {
    for (const route of DYNAMIC_ROUTES) {
      const source = readFileSync(path.join(root, route), "utf8");
      expect(
        source,
        `${route} renders on every request. Keep export const dynamic = "force-dynamic", or drop it and revalidate from the post write path in the same change.`,
      ).toContain('export const dynamic = "force-dynamic"');
    }

    const hits: string[] = [];
    for (const file of sourceFiles(root)) {
      const relative = path.relative(root, file);
      if (relative === "lib/dynamic-pages.test.ts") continue;
      const text = readFileSync(file, "utf8");
      if (/revalidatePath|revalidatePostPages|from "next\/cache"|revalidad/i.test(text)) {
        hits.push(relative);
      }
    }

    if (hits.length > 0) {
      throw new Error(
        `Blog, article and sitemap are force-dynamic, so revalidatePath does not refresh them. Delete revalidatePostPages and do not document a revalidation step. Introduce revalidatePath only in the same change that removes force-dynamic.\n${hits.join("\n")}`,
      );
    }
  });
});
