import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { AccessDeniedError, requireClassAccess, requireClassScopedPermission } from "@/server/authorization";
import { SessionFileError, SessionFileStorageError, SessionFileTooLargeError } from "@/server/services/session-file-errors";
import {
  SESSION_FILE_CHUNK_SIZE,
  SESSION_FILE_MAX_BYTES,
  SESSION_FILE_MAX_COUNT,
  SESSION_FILE_MAX_LABEL,
  createSessionZip,
  extractSessionZipEntries,
  extractSessionZipEntry,
  isSafeToRender,
  normalizeRelativePath,
  prepareSessionFile,
  type PreparedSessionFile,
} from "@/server/services/session-file-archive";
import {
  cleanupSessionFilePaths,
  readSessionFileObject,
  sessionFileArchivePath,
  sessionFileChunkPath,
  sessionFileTempDir,
  writeSessionFileObject,
} from "@/server/services/session-file-storage";

export { SESSION_FILE_MAX_BYTES, SESSION_FILE_MAX_LABEL } from "@/server/services/session-file-archive";

const manifestSchema = z.object({
  chunkSize: z.number().int().min(1).max(SESSION_FILE_CHUNK_SIZE),
  files: z.array(z.object({
    index: z.number().int().min(0),
    path: z.string().min(1),
    size: z.number().int().min(0).max(SESSION_FILE_MAX_BYTES),
  })).min(1),
});
type UploadManifest = z.infer<typeof manifestSchema>;

class UploadAlreadyFinalizedError extends Error {}

const uploadInitSchema = z.object({
  visibleToStudents: z.boolean(),
  files: z.array(z.object({
    path: z.string().min(1).max(500),
    size: z.number().int().min(0).max(SESSION_FILE_MAX_BYTES),
  })).min(1).max(SESSION_FILE_MAX_COUNT),
});

const visibilitySchema = z.object({ visibleToStudents: z.boolean() });

const fileSelect = {
  id: true,
  batchId: true,
  classId: true,
  classSessionId: true,
  relativePath: true,
  fileName: true,
  mimeType: true,
  size: true,
  originalSize: true,
  optimized: true,
  visibleToStudents: true,
  createdAt: true,
  updatedAt: true,
} as const;

function parseManifest(value: unknown): UploadManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) throw new SessionFileError("This upload session is invalid. Start a new upload.");
  return parsed.data;
}

function safeZipFileName(title: string): string {
  const cleaned = title.replace(/[\u0000-\u001f\u007f\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  return `${cleaned || "session"} files.zip`;
}

function validateInit(value: unknown) {
  const parsed = uploadInitSchema.safeParse(value);
  if (!parsed.success) throw new SessionFileError(parsed.error.issues[0]?.message ?? "Invalid upload details");
  const seen = new Set<string>();
  const files = parsed.data.files.map((file, index) => {
    const path = normalizeRelativePath(file.path);
    if (seen.has(path)) throw new SessionFileError("The upload contains duplicate file paths");
    seen.add(path);
    return { index, path, size: file.size };
  });
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > SESSION_FILE_MAX_BYTES) throw new SessionFileTooLargeError(`Each upload can be at most ${SESSION_FILE_MAX_LABEL}`);
  return { visibleToStudents: parsed.data.visibleToStudents, files, total };
}

async function requireSessionFileWrite(userId: string, classId: string, sessionId: string) {
  const classRecord = await requireClassScopedPermission(userId, classId, "sessions.manage.own", "sessions.manage.any");
  if (classRecord.status === "ARCHIVED") throw new AccessDeniedError("Not found");
  const session = await db.classSession.findFirst({ where: { id: sessionId, classId }, select: { id: true, classId: true, title: true } });
  if (!session) throw new AccessDeniedError("Not found");
  return { classRecord, session };
}

async function requireSessionFileRead(userId: string, classId: string, sessionId: string) {
  const access = await requireClassAccess(userId, classId);
  const session = await db.classSession.findFirst({ where: { id: sessionId, classId }, select: { id: true, classId: true, status: true } });
  if (!session) throw new AccessDeniedError("Not found");
  if (access.role === "STUDENT" && session.status === "CANCELLED") throw new AccessDeniedError("Not found");
  return { access, session };
}

function mapFile(item: {
  id: string; batchId: string; classId: string; classSessionId: string; relativePath: string; fileName: string;
  mimeType: string; size: number; originalSize: number; optimized: boolean; visibleToStudents: boolean;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: item.id,
    batchId: item.batchId,
    classId: item.classId,
    sessionId: item.classSessionId,
    relativePath: item.relativePath,
    fileName: item.fileName,
    mimeType: item.mimeType,
    size: item.size,
    originalSize: item.originalSize,
    optimized: item.optimized,
    visibleToStudents: item.visibleToStudents,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export async function listSessionFiles(userId: string, classId: string, sessionId: string) {
  const { access } = await requireSessionFileRead(userId, classId, sessionId);
  const items = await db.sessionFile.findMany({
    where: { classId, classSessionId: sessionId, batch: { status: "READY" } },
    orderBy: [{ createdAt: "desc" }, { relativePath: "asc" }],
    select: { ...fileSelect, batch: { select: { id: true, zipFileName: true, createdAt: true, storedSize: true } } },
  });
  return {
    role: access.role,
    items: items.map((item) => ({
      ...mapFile(item),
      batch: {
        id: item.batch.id,
        zipFileName: item.batch.zipFileName,
        createdAt: item.batch.createdAt,
        storedSize: item.batch.storedSize,
      },
    })),
  };
}

/** Flat list used by the class workspace to render files under each session. */
export async function listClassSessionFiles(userId: string, classId: string) {
  const access = await requireClassAccess(userId, classId);
  const items = await db.sessionFile.findMany({
    where: {
      classId,
      batch: { status: "READY" },
      ...(access.role === "STUDENT" ? { session: { status: { not: "CANCELLED" } } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { relativePath: "asc" }],
    select: { ...fileSelect, batch: { select: { id: true, zipFileName: true, createdAt: true, storedSize: true } } },
  });
  return {
    role: access.role,
    items: items.map((item) => ({
      ...mapFile(item),
      batch: {
        id: item.batch.id,
        zipFileName: item.batch.zipFileName,
        createdAt: item.batch.createdAt,
        storedSize: item.batch.storedSize,
      },
    })),
  };
}

export async function initSessionFileUpload(userId: string, classId: string, sessionId: string, input: unknown) {
  const { session } = await requireSessionFileWrite(userId, classId, sessionId);
  const validated = validateInit(input);
  const manifest: UploadManifest = { chunkSize: SESSION_FILE_CHUNK_SIZE, files: validated.files };
  const batch = await db.sessionFileBatch.create({
    data: {
      classId,
      classSessionId: sessionId,
      uploadedById: userId,
      status: "UPLOADING",
      visibleToStudents: validated.visibleToStudents,
      zipFileName: safeZipFileName(session.title),
      manifest: manifest as unknown as Prisma.InputJsonValue,
      originalSize: validated.total,
    },
    select: { id: true },
  });
  return {
    uploadId: batch.id,
    chunkSize: SESSION_FILE_CHUNK_SIZE,
    maxBytes: SESSION_FILE_MAX_BYTES,
  };
}

export async function uploadSessionFileChunk(
  userId: string,
  classId: string,
  sessionId: string,
  uploadId: string,
  fileIndex: number,
  chunkIndex: number,
  bytes: Uint8Array,
) {
  await requireSessionFileWrite(userId, classId, sessionId);
  const batch = await db.sessionFileBatch.findFirst({
    where: { id: uploadId, classId, classSessionId: sessionId, uploadedById: userId },
    select: { id: true, status: true, manifest: true },
  });
  if (!batch) throw new AccessDeniedError("Not found");
  if (batch.status !== "UPLOADING") throw new SessionFileError("This upload session is no longer accepting files");
  const manifest = parseManifest(batch.manifest);
  const file = manifest.files[fileIndex];
  if (!file) throw new SessionFileError("Unknown file in upload session");
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) throw new SessionFileError("Invalid upload chunk");
  const chunkCount = Math.ceil(file.size / manifest.chunkSize);
  if (chunkIndex >= chunkCount) throw new SessionFileError("Upload chunk is outside the file");
  const expectedSize = chunkIndex === chunkCount - 1 ? file.size - manifest.chunkSize * chunkIndex : manifest.chunkSize;
  if (bytes.byteLength !== expectedSize) throw new SessionFileError("Upload chunk size does not match the upload plan");
  await writeSessionFileObject(sessionFileChunkPath(batch.id, fileIndex, chunkIndex), bytes);
  return { uploaded: true, fileIndex, chunkIndex, size: bytes.byteLength };
}

export async function cancelSessionFileUpload(userId: string, classId: string, sessionId: string, uploadId: string) {
  await requireSessionFileWrite(userId, classId, sessionId);
  const batch = await db.sessionFileBatch.findFirst({
    where: { id: uploadId, classId, classSessionId: sessionId, uploadedById: userId, status: "UPLOADING" },
    select: { id: true },
  });
  if (!batch) throw new AccessDeniedError("Not found");
  await cleanupSessionFilePaths([sessionFileTempDir(batch.id)]);
  await db.sessionFileBatch.deleteMany({ where: { id: batch.id, status: "UPLOADING" } });
  return { cancelled: true };
}

async function readUploadedFile(batchId: string, file: UploadManifest["files"][number], chunkSize: number): Promise<Uint8Array> {
  if (file.size === 0) return new Uint8Array(0);
  const chunkCount = Math.ceil(file.size / chunkSize);
  const combined = new Uint8Array(file.size);
  let offset = 0;
  for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
    let chunk: Uint8Array;
    try {
      chunk = await readSessionFileObject(sessionFileChunkPath(batchId, file.index, chunkIndex));
    } catch (error) {
      if (error instanceof SessionFileStorageError && error.message === "Puter storage request failed") {
        throw new SessionFileError("The upload is incomplete. Please upload the files again.");
      }
      throw error;
    }
    if (offset + chunk.byteLength > combined.byteLength) throw new SessionFileError("The upload is incomplete. Please upload the files again.");
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (offset !== file.size) throw new SessionFileError("The upload is incomplete. Please upload the files again.");
  return combined;
}

export async function finalizeSessionFileUpload(userId: string, classId: string, sessionId: string, uploadId: string) {
  await requireSessionFileWrite(userId, classId, sessionId);
  const batch = await db.sessionFileBatch.findFirst({
    where: { id: uploadId, classId, classSessionId: sessionId, uploadedById: userId },
    select: { id: true, status: true, visibleToStudents: true, manifest: true, uploadedById: true },
  });
  if (!batch) throw new AccessDeniedError("Not found");
  if (batch.status === "READY") {
    const files = await db.sessionFile.findMany({ where: { batchId: batch.id }, select: fileSelect, orderBy: { relativePath: "asc" } });
    return { batchId: batch.id, files: files.map(mapFile) };
  }
  if (batch.status !== "UPLOADING") throw new SessionFileError("This upload session cannot be finalized");
  const manifest = parseManifest(batch.manifest);
  const prepared: PreparedSessionFile[] = [];
  for (const file of manifest.files) {
    const original = await readUploadedFile(batch.id, file, manifest.chunkSize);
    prepared.push(await prepareSessionFile(original, file.path));
  }
  const zip = createSessionZip(prepared);
  const storagePath = sessionFileArchivePath(classId, sessionId, batch.id);
  let archiveWritten = false;
  try {
    await writeSessionFileObject(storagePath, zip);
    archiveWritten = true;
    const result = await db.$transaction(async (tx) => {
      const claimed = await tx.sessionFileBatch.updateMany({
        where: { id: batch.id, status: "UPLOADING" },
        data: {
          status: "READY",
          storagePath,
          storedSize: zip.byteLength,
          originalSize: prepared.reduce((sum, file) => sum + file.originalSize, 0),
        },
      });
      if (claimed.count !== 1) throw new UploadAlreadyFinalizedError();
      const files = [];
      for (const file of prepared) {
        files.push(await tx.sessionFile.create({
          data: {
            batchId: batch.id,
            classId,
            classSessionId: sessionId,
            uploadedById: batch.uploadedById,
            relativePath: file.relativePath,
            fileName: file.fileName,
            mimeType: file.mimeType,
            size: file.bytes.byteLength,
            originalSize: file.originalSize,
            optimized: file.optimized,
            visibleToStudents: batch.visibleToStudents,
          },
          select: fileSelect,
        }));
      }
      await writeAudit({
        actorId: userId,
        action: "session.files.upload",
        targetType: "ClassSession",
        targetId: sessionId,
        details: { classId, batchId: batch.id, fileCount: prepared.length, storedSize: zip.byteLength, visibleToStudents: batch.visibleToStudents },
      }, tx);
      return files;
    });
    await cleanupSessionFilePaths([sessionFileTempDir(batch.id)]);
    return { batchId: batch.id, files: result.map(mapFile) };
  } catch (error) {
    if (error instanceof UploadAlreadyFinalizedError) {
      // Another request won the finalize race. Its archive lives at the same
      // storage path, so return the finalized rows without deleting it.
      const existing = await db.sessionFile.findMany({ where: { batchId: batch.id }, select: fileSelect, orderBy: { relativePath: "asc" } });
      if (existing.length > 0) {
        await cleanupSessionFilePaths([sessionFileTempDir(batch.id)]);
        return { batchId: batch.id, files: existing.map(mapFile) };
      }
      if (archiveWritten) await cleanupSessionFilePaths([storagePath]);
      throw new SessionFileError("This upload session was already finalized");
    }
    if (archiveWritten) {
      const current = await db.sessionFileBatch.findFirst({ where: { id: batch.id }, select: { status: true, storagePath: true } });
      if (!(current?.status === "READY" && current.storagePath === storagePath)) await cleanupSessionFilePaths([storagePath]);
    }
    throw error;
  }
}

export async function getSessionFileForDownload(userId: string, classId: string, sessionId: string, fileId: string) {
  const { access } = await requireSessionFileRead(userId, classId, sessionId);
  const file = await db.sessionFile.findFirst({
    where: { id: fileId, classId, classSessionId: sessionId, batch: { status: "READY" } },
    select: { ...fileSelect, batch: { select: { storagePath: true } } },
  });
  if (!file) throw new AccessDeniedError("Not found");
  if (access.role === "STUDENT" && !file.visibleToStudents) throw new AccessDeniedError("Not found");
  const storagePath = file.batch.storagePath;
  if (!storagePath) throw new SessionFileStorageError("File archive is not available");
  const archive = await readSessionFileObject(storagePath);
  const bytes = extractSessionZipEntry(archive, file.relativePath);
  if (!bytes) throw new SessionFileStorageError("File archive is missing this file");
  if (bytes.byteLength !== file.size) throw new SessionFileStorageError("File archive is damaged");
  return {
    file: mapFile(file),
    bytes,
    safeToRender: isSafeToRender(file.mimeType),
  };
}

export async function getSessionBatchArchive(userId: string, classId: string, sessionId: string, batchId: string) {
  await requireClassScopedPermission(userId, classId, "sessions.manage.own", "sessions.manage.any");
  const batch = await db.sessionFileBatch.findFirst({
    where: { id: batchId, classId, classSessionId: sessionId, status: "READY" },
    select: { id: true, zipFileName: true, storagePath: true },
  });
  if (!batch || !batch.storagePath) throw new AccessDeniedError("Not found");
  const bytes = await readSessionFileObject(batch.storagePath);
  return { fileName: batch.zipFileName, size: bytes.byteLength, bytes };
}

export async function updateSessionFileVisibility(userId: string, classId: string, sessionId: string, fileId: string, input: unknown) {
  await requireSessionFileWrite(userId, classId, sessionId);
  const parsed = visibilitySchema.safeParse(input);
  if (!parsed.success) throw new SessionFileError(parsed.error.issues[0]?.message ?? "Invalid visibility value");
  const file = await db.sessionFile.findFirst({
    where: { id: fileId, classId, classSessionId: sessionId, batch: { status: "READY" } },
    select: { id: true },
  });
  if (!file) throw new AccessDeniedError("Not found");
  const updated = await db.sessionFile.update({
    where: { id: fileId },
    data: { visibleToStudents: parsed.data.visibleToStudents },
    select: fileSelect,
  });
  await writeAudit({
    actorId: userId,
    action: "session.files.visibility",
    targetType: "SessionFile",
    targetId: fileId,
    details: { classId, sessionId, visibleToStudents: parsed.data.visibleToStudents },
  });
  return mapFile(updated);
}

export async function deleteSessionFile(userId: string, classId: string, sessionId: string, fileId: string) {
  await requireSessionFileWrite(userId, classId, sessionId);
  const file = await db.sessionFile.findFirst({
    where: { id: fileId, classId, classSessionId: sessionId, batch: { status: "READY" } },
    select: { ...fileSelect, batch: { select: { id: true, storagePath: true, originalSize: true } } },
  });
  if (!file) throw new AccessDeniedError("Not found");
  if (!file.batch.storagePath) throw new SessionFileStorageError("File archive is not available");
  const archive = await readSessionFileObject(file.batch.storagePath);
  const entries = extractSessionZipEntries(archive);
  if (!(file.relativePath in entries)) throw new SessionFileStorageError("File archive is missing this file");
  delete entries[file.relativePath];
  const remaining = Object.entries(entries).map(([relativePath, bytes]) => ({ relativePath, bytes }));
  if (remaining.length === 0) {
    await db.$transaction(async (tx) => {
      await tx.sessionFileBatch.delete({ where: { id: file.batch.id } });
      await writeAudit({ actorId: userId, action: "session.files.remove", targetType: "SessionFile", targetId: fileId, details: { classId, sessionId, batchId: file.batch.id, batchDeleted: true } }, tx);
    });
    await cleanupSessionFilePaths([file.batch.storagePath]);
    return { removed: true, batchDeleted: true };
  }
  const zip = createSessionZip(remaining);
  await writeSessionFileObject(file.batch.storagePath, zip);
  try {
    await db.$transaction(async (tx) => {
      await tx.sessionFile.delete({ where: { id: fileId } });
      await tx.sessionFileBatch.update({
        where: { id: file.batch.id },
        data: { storedSize: zip.byteLength, originalSize: Math.max(0, file.batch.originalSize - file.originalSize) },
      });
      await writeAudit({ actorId: userId, action: "session.files.remove", targetType: "SessionFile", targetId: fileId, details: { classId, sessionId, batchId: file.batch.id, batchDeleted: false } }, tx);
    });
  } catch (error) {
    // Restore the previous archive so the database rows still match storage.
    try { await writeSessionFileObject(file.batch.storagePath, archive); } catch { /* best effort */ }
    throw error;
  }
  return { removed: true, batchDeleted: false };
}

/** Best-effort cleanup for DB cascades such as deleting a class owner or regenerating sessions. */
export async function cleanupSessionFileBatchRecords(
  batches: ReadonlyArray<{ id: string; status?: string | null; storagePath?: string | null }>,
  options: { includeArchives?: boolean } = {},
): Promise<void> {
  const paths: string[] = [];
  for (const batch of batches) {
    if (batch.storagePath && options.includeArchives !== false) paths.push(batch.storagePath);
    if (batch.status === "UPLOADING") paths.push(sessionFileTempDir(batch.id));
  }
  await cleanupSessionFilePaths(paths);
}

export async function collectSessionFileBatchesForClasses(classIds: readonly string[]) {
  if (classIds.length === 0) return [];
  return db.sessionFileBatch.findMany({
    where: { classId: { in: [...classIds] } },
    select: { id: true, status: true, storagePath: true },
  });
}
