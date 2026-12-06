import { NextResponse } from "next/server";
import { db } from "@/db";
import { media } from "@/db/schema";
import {
  assertUploadableImage,
  optimizeAndStoreImage,
  publicImageError,
} from "@/lib/images";
import { requireAdmin } from "@/lib/require-admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const session = await requireAdmin();
  if (!session) {
    return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  }

  const form = await request.formData();
  const file = form.get("file");
  const alt = String(form.get("alt") ?? "").slice(0, 200);

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Envie uma imagem válida" }, { status: 400 });
  }

  try {
    assertUploadableImage(file);
    const optimized = await optimizeAndStoreImage(
      Buffer.from(await file.arrayBuffer()),
      file.type,
    );

    const [row] = await db
      .insert(media)
      .values({
        alt,
        avifUrl: optimized.avifUrl,
        webpUrl: optimized.webpUrl,
        width: String(optimized.width),
        height: String(optimized.height),
        uploadedById: session.user.id,
      })
      .returning();

    return NextResponse.json({
      id: row.id,
      alt: row.alt,
      src: optimized.webpUrl,
      srcAvif: optimized.avifUrl,
      srcWebp: optimized.webpUrl,
      width: optimized.width,
      height: optimized.height,
    });
  } catch (error) {
    const imageError = publicImageError(error);
    if (imageError) {
      return NextResponse.json(
        { error: imageError.message },
        { status: imageError.status },
      );
    }
    return NextResponse.json({ error: "Falha no upload" }, { status: 500 });
  }
}
