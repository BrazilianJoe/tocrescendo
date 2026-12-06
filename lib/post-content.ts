import { getSchema } from "@tiptap/core";
import { emptyDoc } from "@/lib/empty-doc";
import { isTiptapDocument, markdownToTiptap } from "@/lib/markdown-to-tiptap";
import { getTiptapExtensions } from "@/lib/tiptap-extensions";

const MAX_CONTENT_CHARS = 500_000;
const tiptapSchema = getSchema(getTiptapExtensions());

declare const postContentBrand: unique symbol;

export type PostContent = Record<string, unknown> & {
  readonly [postContentBrand]: never;
};

export class InvalidPostContentError extends Error {}

function jsonSize(value: unknown): number {
  try {
    return JSON.stringify(value).length;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

export function normalizePostContent(value: unknown | undefined): PostContent {
  if (typeof value === "string" && value.length > MAX_CONTENT_CHARS) {
    throw new InvalidPostContentError("Conteúdo maior que 500.000 caracteres");
  }
  const content =
    typeof value === "string"
      ? markdownToTiptap(value)
      : value === undefined
        ? emptyDoc
        : value;
  if (!isTiptapDocument(content) || jsonSize(content) > MAX_CONTENT_CHARS) {
    throw new InvalidPostContentError("Conteúdo TipTap inválido ou grande demais");
  }
  try {
    tiptapSchema.nodeFromJSON(content).check();
  } catch {
    throw new InvalidPostContentError("Conteúdo TipTap inválido");
  }
  return content as unknown as PostContent;
}
