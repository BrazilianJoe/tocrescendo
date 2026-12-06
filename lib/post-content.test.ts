import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const inserted = vi.hoisted(() => vi.fn());

vi.mock("@/lib/require-admin", () => ({
  requireAdmin: async () => ({
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      role: "ADMIN",
    },
  }),
}));

vi.mock("@/lib/posts", () => ({
  ensureUniqueSlug: async (value: string) => value,
  listAllPosts: async () => [],
}));

vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (values: unknown) => {
        inserted(values);
        return {
          returning: async () => [
            { id: "00000000-0000-4000-8000-000000000002", ...(values as object) },
          ],
        };
      },
    }),
  },
}));

import { POST } from "@/app/api/admin/posts/route";

const root = path.resolve(import.meta.dirname, "..");

function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === ".next" || entry === ".git") {
      continue;
    }
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) sourceFiles(full, acc);
    else if (/\.(ts|tsx)$/.test(entry)) acc.push(full);
  }
  return acc;
}

describe("validação única do conteúdo do artigo", () => {
  it("o admin recusa TipTap fora do schema antes de gravar", async () => {
    const response = await POST(
      new Request("https://example.test/api/admin/posts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title: "Artigo",
          content: { type: "doc", content: [{ type: "unknown" }] },
        }),
      }),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Conteúdo TipTap inválido" });
    expect(inserted).not.toHaveBeenCalled();
  });

  it("não copia o limite de 500 mil caracteres nem o cast que fura o normalizador", () => {
    const hits: string[] = [];
    for (const file of sourceFiles(root)) {
      const relative = path.relative(root, file);
      if (relative === "lib/post-content.ts" || relative.endsWith(".test.ts")) {
        continue;
      }
      const text = readFileSync(file, "utf8");
      if (/500_000|contentTooLarge|as PostContent/.test(text)) hits.push(relative);
    }

    if (hits.length > 0) {
      throw new Error(
        `Validate article JSON with normalizePostContent from lib/post-content.ts. Do not copy the 500000 character limit, contentTooLarge, or cast to PostContent.\n${hits.join("\n")}`,
      );
    }
  });
});
