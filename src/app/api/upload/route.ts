import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { media } from "@/db/schema";
import { isAdmin } from "@/lib/admin-auth";

const maxImage = 2 * 1024 * 1024;
const maxRequest = maxImage + 65536;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function detectMime(bytes: Buffer) {
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(pngSignature) && bytes.toString("ascii", 12, 16) === "IHDR") return "image/png";
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 16 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Sign in to upload a photo." }, { status: 401 });

  const type = req.headers.get("content-type") ?? "";
  if (!req.body || !type.toLowerCase().startsWith("multipart/form-data;")) {
    return NextResponse.json({ error: "Select an image to upload." }, { status: 400 });
  }
  if (Number(req.headers.get("content-length")) > maxRequest) {
    return NextResponse.json({ error: "The image must be 2 MB or smaller." }, { status: 413 });
  }

  let form: FormData;
  const reader = req.body.getReader();
  try {
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxRequest) {
        await reader.cancel();
        return NextResponse.json({ error: "The image must be 2 MB or smaller." }, { status: 413 });
      }
      chunks.push(value);
    }
    form = await new Response(Buffer.concat(chunks, size), { headers: { "Content-Type": type } }).formData();
  } catch {
    return NextResponse.json({ error: "The upload could not be read." }, { status: 400 });
  } finally {
    reader.releaseLock();
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Select an image to upload." }, { status: 400 });
  if (file.size > maxImage) return NextResponse.json({ error: "The image must be 2 MB or smaller." }, { status: 413 });
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = detectMime(bytes);
  if (!mime) return NextResponse.json({ error: "Choose a PNG, JPEG, or WebP image." }, { status: 415 });

  try {
    const id = randomUUID();
    await db.insert(media).values({ id, mime, bytes });
    return NextResponse.json({ url: `/api/media/${id}` }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "The image could not be saved. Please try again." }, { status: 500 });
  }
}
