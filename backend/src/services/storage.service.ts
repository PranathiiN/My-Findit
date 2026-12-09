import { createHash, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import multer from "multer";
import sharp from "sharp";
import type { FileKind } from "@prisma/client";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const uploadRoot = path.resolve(backendRoot, env.UPLOAD_DIR);
const dirs: Record<FileKind, string> = {
  ITEM_IMAGE: path.join(uploadRoot, "items"),
  CLAIM_EVIDENCE: path.join(uploadRoot, "evidence"),
};
for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true });

/** Multer keeps uploads in memory so content is validated before anything touches disk. */
export const itemImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_ITEM_IMAGE_BYTES, files: env.MAX_ITEM_IMAGES, fields: 10, fieldSize: 64 * 1024 },
});
export const evidenceUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_EVIDENCE_BYTES, files: env.MAX_EVIDENCE_FILES, fields: 10, fieldSize: 64 * 1024 },
});

type Detected = { mime: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; ext: string } | null;

/** Detect file type from content (magic bytes) – never trust extension or client MIME type. */
export function detectFileType(buf: Buffer): Detected {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (buf.length >= 5 && buf.toString("ascii", 0, 5) === "%PDF-") return { mime: "application/pdf", ext: "pdf" };
  return null;
}

const ALLOWED_EXT: Record<FileKind, RegExp> = {
  ITEM_IMAGE: /\.(jpe?g|png|webp)$/i,
  CLAIM_EVIDENCE: /\.(jpe?g|png|webp|pdf)$/i,
};

export type StoredFile = {
  storageName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  perceptualHash: string | null;
  absolutePath: string;
};

function safeOriginalName(name: string) {
  const base = path.basename(name).replace(/[^\w.\- ()]/g, "_").slice(0, 120);
  return base || "file";
}

/**
 * Validate and persist an uploaded file.
 * Images are decoded and re-encoded (auto-orient, max 1600px, metadata incl. GPS stripped),
 * which also proves the content is a real image. PDFs are stored as-is after signature check.
 */
export async function storeUpload(file: Express.Multer.File, kind: FileKind): Promise<StoredFile> {
  const maxBytes = kind === "ITEM_IMAGE" ? env.MAX_ITEM_IMAGE_BYTES : env.MAX_EVIDENCE_BYTES;
  if (file.size > maxBytes) throw new HttpError(400, "FILE_TOO_LARGE", `${file.originalname} exceeds the ${Math.round(maxBytes / 1048576)} MB limit`);
  if (!ALLOWED_EXT[kind].test(file.originalname)) {
    throw new HttpError(400, "INVALID_FILE_TYPE", kind === "ITEM_IMAGE" ? "Only JPG, PNG or WEBP images are allowed" : "Only JPG, PNG, WEBP or PDF files are allowed");
  }
  const detected = detectFileType(file.buffer);
  const allowed = kind === "ITEM_IMAGE" ? detected && detected.mime !== "application/pdf" : !!detected;
  if (!detected || !allowed) throw new HttpError(400, "INVALID_FILE_CONTENT", `${file.originalname} is not a valid ${kind === "ITEM_IMAGE" ? "image" : "image or PDF"} file`);

  let output: Buffer;
  let mimeType: string;
  let ext: string;
  let perceptualHash: string | null = null;
  if (detected.mime === "application/pdf") {
    output = file.buffer;
    mimeType = "application/pdf";
    ext = "pdf";
  } else {
    try {
      output = await sharp(file.buffer, { limitInputPixels: 40_000_000 })
        .rotate()
        .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new HttpError(400, "INVALID_FILE_CONTENT", `${file.originalname} could not be processed as an image`);
    }
    mimeType = "image/webp";
    ext = "webp";
    if (kind === "ITEM_IMAGE") perceptualHash = await computePerceptualHash(output).catch(() => null);
  }
  const storageName = `${randomUUID()}.${ext}`;
  const absolutePath = path.join(dirs[kind], storageName);
  await fs.writeFile(absolutePath, output, { flag: "wx" });
  return {
    storageName,
    originalName: safeOriginalName(file.originalname),
    mimeType,
    sizeBytes: output.length,
    sha256: createHash("sha256").update(output).digest("hex"),
    perceptualHash,
    absolutePath,
  };
}

/**
 * Validate an item photo exactly like `storeUpload` but keep it in memory only: returns a small re-encoded
 * JPEG (metadata stripped) for AI analysis. Nothing is written to disk.
 */
export async function prepareImageForAnalysis(file: Express.Multer.File): Promise<Buffer> {
  if (file.size > env.MAX_ITEM_IMAGE_BYTES) throw new HttpError(400, "FILE_TOO_LARGE", `${file.originalname} exceeds the ${Math.round(env.MAX_ITEM_IMAGE_BYTES / 1048576)} MB limit`);
  if (!ALLOWED_EXT.ITEM_IMAGE.test(file.originalname)) throw new HttpError(400, "INVALID_FILE_TYPE", "Only JPG, PNG or WEBP images are allowed");
  const detected = detectFileType(file.buffer);
  if (!detected || detected.mime === "application/pdf") throw new HttpError(400, "INVALID_FILE_CONTENT", `${file.originalname} is not a valid image file`);
  try {
    return await sharp(file.buffer, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  } catch {
    throw new HttpError(400, "INVALID_FILE_CONTENT", `${file.originalname} could not be processed as an image`);
  }
}

export async function storeUploads(files: Express.Multer.File[] | undefined, kind: FileKind) {
  const stored: StoredFile[] = [];
  try {
    for (const f of files ?? []) stored.push(await storeUpload(f, kind));
    return stored;
  } catch (error) {
    await removeStored(stored);
    throw error;
  }
}

export async function removeStored(files: { absolutePath: string }[]) {
  await Promise.all(files.map((f) => fs.rm(f.absolutePath, { force: true })));
}

export function resolveStoragePath(kind: FileKind, storageName: string) {
  // storageName is server-generated, but guard against traversal regardless.
  if (!/^[0-9a-f-]{36}\.(webp|pdf|jpg|png)$/.test(storageName)) throw new HttpError(404, "NOT_FOUND", "File not found");
  return path.join(dirs[kind], storageName);
}

export async function deleteStoredFile(kind: FileKind, storageName: string) {
  await fs.rm(resolveStoragePath(kind, storageName), { force: true });
}

/**
 * 64-bit difference hash (dHash). Robust to resizing/compression; used as the first,
 * fully local image-similarity signal (PRD §6.6). Returned as 16 hex chars.
 */
export async function computePerceptualHash(image: Buffer): Promise<string> {
  const { data } = await sharp(image).grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (data[y * 9 + x] > data[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

export function hammingDistance(a: string, b: string) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}
