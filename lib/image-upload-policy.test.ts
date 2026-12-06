import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  optimize: vi.fn(),
  requireAdmin: vi.fn(),
  insertReturning: vi.fn(),
}));

vi.mock("@/lib/require-admin", () => ({
  requireAdmin: mocks.requireAdmin,
}));

vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: () => ({
        returning: mocks.insertReturning,
      }),
    }),
  },
}));

vi.mock("@/lib/images", async () => {
  const actual = await vi.importActual<typeof import("@/lib/images")>(
    "@/lib/images",
  );
  return {
    ...actual,
    optimizeAndStoreImage: mocks.optimize,
  };
});

import { POST as adminUpload } from "@/app/api/admin/upload/route";
import {
  ImageTooLargeError,
  InvalidImageError,
  MAX_IMAGE_BYTES,
  assertUploadableImage,
} from "@/lib/images";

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

function uploadRequest(file: File): Request {
  const form = new FormData();
  form.append("file", file);
  form.append("alt", "capa");
  return new Request("https://example.test/api/admin/upload", {
    method: "POST",
    body: form,
  });
}

describe("política única de upload de imagem", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("aceita exatamente 4 MiB e rejeita o byte seguinte ou um MIME de fora da lista", () => {
    expect(() =>
      assertUploadableImage({ size: MAX_IMAGE_BYTES, type: "image/webp" }),
    ).not.toThrow();
    expect(() =>
      assertUploadableImage({ size: MAX_IMAGE_BYTES + 1, type: "image/webp" }),
    ).toThrow(ImageTooLargeError);
    expect(() =>
      assertUploadableImage({ size: 12, type: "image/svg+xml" }),
    ).toThrow(InvalidImageError);
  });

  it("rejeita no admin um arquivo acima de 4 MiB antes de otimizar", async () => {
    mocks.requireAdmin.mockResolvedValue({
      user: { id: "00000000-0000-4000-8000-000000000001", role: "ADMIN" },
    });
    const file = new File(
      [new Uint8Array(4 * 1024 * 1024 + 1)],
      "grande.png",
      { type: "image/png" },
    );

    const response = await adminUpload(uploadRequest(file));

    expect(mocks.optimize).not.toHaveBeenCalled();
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "Imagem maior que 4 MiB" });
  });

  it("entrega o tipo declarado ao otimizador", async () => {
    mocks.requireAdmin.mockResolvedValue({
      user: { id: "00000000-0000-4000-8000-000000000001", role: "ADMIN" },
    });
    mocks.optimize.mockResolvedValue({
      avifUrl: "/uploads/a.avif",
      webpUrl: "/uploads/a.webp",
      width: 2,
      height: 2,
    });
    mocks.insertReturning.mockResolvedValue([{ id: "1", alt: "capa" }]);

    const response = await adminUpload(
      uploadRequest(new File([Uint8Array.from([1, 2, 3])], "a.png", { type: "image/png" })),
    );

    expect(response.status).toBe(200);
    expect(mocks.optimize).toHaveBeenCalledWith(expect.any(Buffer), "image/png");
  });

  it("não deixa o limite de 8 MB nem a lista de MIME se copiar para fora de lib/images.ts", () => {
    const hits: string[] = [];
    for (const file of sourceFiles(root)) {
      if (file.endsWith(".test.ts")) continue;
      const relative = path.relative(root, file);
      const text = readFileSync(file, "utf8");
      if (/8 \* 1024 \* 1024|Imagem maior que 8 MB|ALLOWED_TYPES/.test(text)) {
        hits.push(relative);
      }
      if (relative !== "lib/images.ts" && /4 \* 1024 \* 1024/.test(text)) {
        hits.push(`${relative} (copied 4 MiB cap)`);
      }
      if (relative !== "lib/images.ts" && text.includes('"image/jpeg"')) {
        hits.push(`${relative} (image/jpeg)`);
      }
    }

    if (hits.length > 0) {
      throw new Error(
        `Use assertUploadableImage, MAX_IMAGE_BYTES and isAllowedImageType from lib/images.ts. Do not copy the byte cap or a local MIME allowlist.\n${hits.join("\n")}`,
      );
    }
  });
});
