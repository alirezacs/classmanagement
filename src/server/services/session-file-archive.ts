import "server-only";
import sharp from "sharp";
import { unzipSync, zipSync, type Zippable } from "fflate";
import { SessionFileError } from "@/server/services/session-file-errors";

export const SESSION_FILE_MAX_BYTES = 50 * 1024 * 1024;
export const SESSION_FILE_MAX_LABEL = "50 MB";
export const SESSION_FILE_MAX_COUNT = 500;
export const SESSION_FILE_CHUNK_SIZE = 3 * 1024 * 1024;

export type PreparedSessionFile = {
  relativePath: string;
  fileName: string;
  bytes: Uint8Array;
  mimeType: string;
  originalSize: number;
  optimized: boolean;
};

const SAFE_RENDER_MIME_TYPES = new Set(["application/pdf", "image/png", "image/jpeg", "image/webp", "image/gif"]);

const EXTENSION_MIME_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
  xml: "application/xml",
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  js: "text/javascript",
  ts: "text/plain",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
};

const INCOMPRESSIBLE_EXTENSIONS = new Set([
  "pdf", "jpg", "jpeg", "png", "webp", "gif", "zip", "rar", "7z", "gz",
  "docx", "xlsx", "pptx", "mp3", "aac", "ogg", "mp4", "mov", "webm", "mkv", "avi",
]);

function ascii(bytes: Uint8Array, start: number, text: string): boolean {
  return [...text].every((character, index) => bytes[start + index] === character.charCodeAt(0));
}

/** Accepts folder-relative paths, normalized to forward slashes and rejected if unsafe. */
export function normalizeRelativePath(input: string): string {
  const normalized = input.replace(/\\/g, "/").trim();
  if (!normalized) throw new SessionFileError("A file path is empty");
  if (normalized.length > 400) throw new SessionFileError("A file path is too long");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) throw new SessionFileError("File paths must be relative");
  if (/[\u0000-\u001f\u007f]/.test(normalized)) throw new SessionFileError("A file path contains invalid characters");
  const segments = normalized.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "." || segment === ".." || segment.trim() === "")) {
    throw new SessionFileError("A file path contains an invalid folder or file name");
  }
  return segments.join("/");
}

export function fileNameFromPath(relativePath: string): string {
  const index = relativePath.lastIndexOf("/");
  return index >= 0 ? relativePath.slice(index + 1) : relativePath;
}

export function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index >= 0 ? fileName.slice(index + 1).toLowerCase() : "";
}

/** Detect the real type from magic bytes for safe-renderable formats; fall back to extension for display metadata. */
export function detectSessionFileMime(bytes: Uint8Array, fileName: string): string {
  if (bytes.length >= 5 && ascii(bytes, 0, "%PDF-")) return "application/pdf";
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, "PNG") && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) return "image/webp";
  if (bytes.length >= 6 && (ascii(bytes, 0, "GIF87a") || ascii(bytes, 0, "GIF89a"))) return "image/gif";
  return EXTENSION_MIME_TYPES[extensionOf(fileName)] ?? "application/octet-stream";
}

export function isSafeToRender(mimeType: string): boolean {
  return SAFE_RENDER_MIME_TYPES.has(mimeType);
}

async function optimizeImage(bytes: Uint8Array, mimeType: string): Promise<Uint8Array | null> {
  if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") return null;
  try {
    const metadata = await sharp(bytes, { failOn: "none" }).metadata();
    if ((metadata.pages ?? 1) > 1) return null;
    const pipeline = sharp(bytes, { failOn: "none" }).rotate();
    const output = mimeType === "image/jpeg"
      ? await pipeline.jpeg({ quality: 80, mozjpeg: true }).toBuffer()
      : mimeType === "image/png"
        ? await pipeline.png({ compressionLevel: 9, adaptiveFiltering: true, palette: true }).toBuffer()
        : await pipeline.webp({ quality: 80, effort: 4 }).toBuffer();
    if (output.byteLength <= 0 || output.byteLength >= bytes.byteLength) return null;
    return new Uint8Array(output);
  } catch {
    return null;
  }
}

export async function prepareSessionFile(original: Uint8Array, relativePath: string): Promise<PreparedSessionFile> {
  const fileName = fileNameFromPath(relativePath);
  const mimeType = detectSessionFileMime(original, fileName);
  const optimizedBytes = await optimizeImage(original, mimeType);
  return {
    relativePath,
    fileName,
    bytes: optimizedBytes ?? original,
    mimeType,
    originalSize: original.byteLength,
    optimized: optimizedBytes !== null,
  };
}

/** Creates one ZIP archive for an upload batch, skipping extra compression for already-compressed formats. */
export function createSessionZip(entries: ReadonlyArray<{ relativePath: string; bytes: Uint8Array }>): Uint8Array {
  const input: Record<string, [Uint8Array, { level: 0 | 6 }]> = {};
  for (const entry of entries) {
    const extension = extensionOf(entry.relativePath);
    const level: 0 | 6 = INCOMPRESSIBLE_EXTENSIONS.has(extension) ? 0 : 6;
    input[entry.relativePath] = [entry.bytes, { level }];
  }
  return new Uint8Array(zipSync(input as unknown as Zippable));
}

export function extractSessionZipEntry(zipBytes: Uint8Array, relativePath: string): Uint8Array | null {
  try {
    const entries = unzipSync(zipBytes, { filter: (file) => file.name === relativePath });
    return entries[relativePath] ?? null;
  } catch {
    throw new SessionFileError("The stored file archive could not be read");
  }
}

export function extractSessionZipEntries(zipBytes: Uint8Array): Record<string, Uint8Array> {
  try {
    return unzipSync(zipBytes);
  } catch {
    throw new SessionFileError("The stored file archive could not be read");
  }
}
