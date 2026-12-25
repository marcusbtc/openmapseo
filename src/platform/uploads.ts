import "server-only";

import { randomUUID } from "node:crypto";

import { TranslatableError } from "@/platform/i18n/error";
import { isConvertibleToWebp, optimizeImageToWebp } from "@/platform/image-processing";
import { prisma } from "@/platform/db/prisma";

const UPLOAD_API_PREFIX = "/api/uploads";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const IMAGE_EXT_BY_MIME: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

function buildUploadPublicUrl(storagePath: string): string {
  return `${UPLOAD_API_PREFIX}/${storagePath.replace(/^\/+/, "")}`;
}

function storagePathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /^\/(?:api\/)?uploads\/([\w/.-]+)$/.exec(url);
  if (!m || m[1].includes("..")) return null;
  return m[1];
}

function detectImageMimeFromMagicBytes(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buffer.length >= 6 && (buffer.toString("ascii", 0, 6) === "GIF87a" || buffer.toString("ascii", 0, 6) === "GIF89a")) return "image/gif";
  return null;
}

export async function saveUploadedImage(file: File, subdir: string, filenamePrefix: string, options: { maxWidth?: number } = {}): Promise<string> {
  if (file.size > MAX_IMAGE_SIZE) throw new TranslatableError("servidor.uploads", "grande");
  return saveImageBuffer(Buffer.from(await file.arrayBuffer()), subdir, filenamePrefix, options);
}

export async function saveImageBuffer(rawBuffer: Buffer, subdir: string, filenamePrefix: string, options: { maxWidth?: number } = {}): Promise<string> {
  const detected = detectImageMimeFromMagicBytes(rawBuffer);
  if (!detected || !ALLOWED_IMAGE_TYPES.has(detected)) throw new TranslatableError("servidor.uploads", "formato");
  let buffer: Buffer = rawBuffer;
  let mime = detected;
  let ext = IMAGE_EXT_BY_MIME[detected] ?? "jpg";
  if (isConvertibleToWebp(detected)) {
    const o = await optimizeImageToWebp(rawBuffer, { maxWidth: options.maxWidth });
    buffer = o.buffer;
    mime = o.mime;
    ext = o.extension;
  }
  const folder = subdir.replace(/[^\w/-]/g, "").replace(/^\/+|\/+$/g, "") || "general";
  const prefix = filenamePrefix.replace(/[^\w-]/g, "").slice(0, 40) || "img";
  const storagePath = `${folder}/${prefix}-${randomUUID()}.${ext}`;
  await prisma.storedFile.create({ data: { path: storagePath, type: mime, size: buffer.length, data: new Uint8Array(buffer) } });
  return buildUploadPublicUrl(storagePath);
}

async function saveJpeg(jpg: Buffer, folder: "posts" | "products", prefix: "photo" | "ai"): Promise<string> {
  const storagePath = `${folder}/${prefix}-${randomUUID()}.jpg`;
  await prisma.storedFile.create({ data: { path: storagePath, type: "image/jpeg", size: jpg.length, data: new Uint8Array(jpg) } });
  return buildUploadPublicUrl(storagePath);
}

export async function savePostPhoto(jpg: Buffer, prefix: "photo" | "ai" = "photo"): Promise<string> {
  return saveJpeg(jpg, "posts", prefix);
}

export async function saveProductPhoto(jpg: Buffer): Promise<string> {
  return saveJpeg(jpg, "products", "photo");
}

export async function readUploadedImage(url: string): Promise<{ mimeType: string; bytes: Uint8Array } | null> {
  const storagePath = storagePathFromUrl(url);
  const file = storagePath ? await prisma.storedFile.findUnique({ where: { path: storagePath }, select: { type: true, data: true } }) : null;
  return file ? { mimeType: file.type, bytes: new Uint8Array(file.data) } : null;
}

export async function removeUploadedImage(url: string | null | undefined) {
  const storagePath = storagePathFromUrl(url);
  if (storagePath) await prisma.storedFile.deleteMany({ where: { path: storagePath } });
}
