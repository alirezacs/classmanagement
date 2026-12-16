import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  access: { role: "OWNER", classRecord: { id: "class-1", status: "ACTIVE" } } as { role: string; classRecord: { id: string; status: string } },
  classRecord: { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" },
  session: { id: "session-1", classId: "class-1", status: "COMPLETED", title: "Session 1" } as null | { id: string; classId: string; status: string; title: string },
  canManage: true,
  batch: null as null | Record<string, unknown>,
  files: [] as Array<Record<string, unknown>>,
  storage: new Map<string, Uint8Array>(),
  cleanupPaths: [] as string[],
  audit: vi.fn(async () => ({})),
  sequence: 0,
}));

const dbHolder = vi.hoisted(() => ({ current: null as unknown }));

const db = {
  classSession: { findFirst: vi.fn(async () => state.session) },
  sessionFileBatch: {
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const id = `batch-${++state.sequence}`;
      state.batch = { id, ...data, storagePath: null, storedSize: 0, createdAt: new Date(), updatedAt: new Date() };
      return { id };
    }),
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
      const batch = state.batch;
      if (!batch) return null;
      if (where.id && batch.id !== where.id) return null;
      if (where.classId && batch.classId !== where.classId) return null;
      if (where.classSessionId && batch.classSessionId !== where.classSessionId) return null;
      if (where.uploadedById && batch.uploadedById !== where.uploadedById) return null;
      if (where.status && batch.status !== where.status) return null;
      return batch;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      if (!state.batch || (where.id && state.batch.id !== where.id) || (where.status && state.batch.status !== where.status)) return { count: 0 };
      Object.assign(state.batch, data);
      return { count: 1 };
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      if (state.batch && state.batch.id === where.id) Object.assign(state.batch, data);
      return state.batch;
    }),
    deleteMany: vi.fn(async ({ where }: { where: { id: string } }) => {
      if (state.batch && state.batch.id === where.id) { state.batch = null; state.files = []; return { count: 1 }; }
      return { count: 0 };
    }),
    delete: vi.fn(async ({ where }: { where: { id: string } }) => {
      if (!state.batch || state.batch.id !== where.id) throw new Error("Batch not found");
      const removed = state.batch;
      state.batch = null;
      state.files = [];
      return removed;
    }),
  },
  sessionFile: {
    findMany: vi.fn(async ({ where = {} }: { where?: Record<string, unknown> } = {}) => state.files.filter((file) => {
      if (where.id && file.id !== where.id) return false;
      if (where.batchId && file.batchId !== where.batchId) return false;
      if (where.classId && file.classId !== where.classId) return false;
      if (where.classSessionId && file.classSessionId !== where.classSessionId) return false;
      const relation = where.batch as { status?: string } | undefined;
      if (relation?.status && state.batch?.status !== relation.status) return false;
      return true;
    }).map((file) => ({ ...file, batch: state.batch ? { id: state.batch.id, zipFileName: state.batch.zipFileName, createdAt: state.batch.createdAt, storedSize: state.batch.storedSize } : undefined }))),
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
      const file = state.files.find((item) => {
        if (where.id && item.id !== where.id) return false;
        if (where.classId && item.classId !== where.classId) return false;
        if (where.classSessionId && item.classSessionId !== where.classSessionId) return false;
        const relation = where.batch as { status?: string } | undefined;
        if (relation?.status && state.batch?.status !== relation.status) return false;
        return true;
      });
      if (!file) return null;
      return {
        ...file,
        batch: state.batch ? {
          id: state.batch.id,
          status: state.batch.status,
          storagePath: state.batch.storagePath,
          originalSize: state.batch.originalSize,
          zipFileName: state.batch.zipFileName,
        } : null,
      };
    }),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const file = { id: `file-${++state.sequence}`, ...data, createdAt: new Date(), updatedAt: new Date() };
      state.files.push(file);
      return file;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const file = state.files.find((item) => item.id === where.id);
      if (!file) throw new Error("File not found");
      Object.assign(file, data);
      return file;
    }),
    delete: vi.fn(async ({ where }: { where: { id: string } }) => {
      state.files = state.files.filter((item) => item.id !== where.id);
      return {};
    }),
  },
  $transaction: vi.fn(async (callback: (tx: typeof db) => unknown) => callback(db)),
};

vi.mock("@/server/db", () => ({ get db() { return dbHolder.current; } }));
dbHolder.current = db;
vi.mock("@/server/audit", () => ({ writeAudit: state.audit }));
vi.mock("@/server/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireClassAccess: vi.fn(async () => state.access),
  requireClassScopedPermission: vi.fn(async () => {
    if (!state.canManage) throw new (class extends Error {})("Not found");
    return state.classRecord;
  }),
}));
vi.mock("@/server/services/session-file-storage", async () => {
  const { SessionFileStorageError } = await import("@/server/services/session-file-errors");
  return {
    sessionFileArchivePath: (classId: string, sessionId: string, batchId: string) => `archive/${classId}/${sessionId}/${batchId}.zip`,
    sessionFileTempDir: (batchId: string) => `tmp/${batchId}`,
    sessionFileChunkPath: (batchId: string, fileIndex: number, chunkIndex: number) => `tmp/${batchId}/${fileIndex}/${chunkIndex}.part`,
    writeSessionFileObject: vi.fn(async (path: string, bytes: Uint8Array) => { state.storage.set(path, new Uint8Array(bytes)); }),
    readSessionFileObject: vi.fn(async (path: string) => {
      const bytes = state.storage.get(path);
      if (!bytes) throw new SessionFileStorageError("Puter storage request failed");
      return new Uint8Array(bytes);
    }),
    cleanupSessionFilePaths: vi.fn(async (paths: readonly string[]) => {
      for (const path of paths) {
        state.cleanupPaths.push(path);
        for (const key of [...state.storage.keys()]) {
          if (key === path || key.startsWith(`${path}/`)) state.storage.delete(key);
        }
      }
    }),
  };
});

import { AccessDeniedError } from "@/server/authorization";
import { SESSION_FILE_MAX_BYTES, createSessionZip, detectSessionFileMime, extractSessionZipEntries, extractSessionZipEntry, isSafeToRender, normalizeRelativePath, prepareSessionFile } from "@/server/services/session-file-archive";
import { SessionFileError, SessionFileTooLargeError } from "@/server/services/session-file-errors";
import {
  cancelSessionFileUpload,
  deleteSessionFile,
  finalizeSessionFileUpload,
  getSessionBatchArchive,
  getSessionFileForDownload,
  initSessionFileUpload,
  listSessionFiles,
  updateSessionFileVisibility,
  uploadSessionFileChunk,
} from "@/server/services/session-files";

const text = (value: string) => new TextEncoder().encode(value);
const pdf = () => text("%PDF-1.7\nsession notes");

describe("session file archive helpers", () => {
  it("normalizes safe relative paths and rejects traversal", () => {
    expect(normalizeRelativePath("folder\\week 1\\notes.txt")).toBe("folder/week 1/notes.txt");
    expect(() => normalizeRelativePath("../secret.txt")).toThrow(SessionFileError);
    expect(() => normalizeRelativePath("/etc/passwd")).toThrow(SessionFileError);
    expect(() => normalizeRelativePath("folder//file.txt")).toThrow(SessionFileError);
    expect(() => normalizeRelativePath("folder/./file.txt")).toThrow(SessionFileError);
  });

  it("detects real MIME types and only marks safe types for inline rendering", async () => {
    expect(detectSessionFileMime(pdf(), "notes.bin")).toBe("application/pdf");
    expect(isSafeToRender("application/pdf")).toBe(true);
    expect(isSafeToRender("image/png")).toBe(true);
    expect(isSafeToRender("text/html")).toBe(false);
    expect(isSafeToRender("image/svg+xml")).toBe(false);
  });

  it("leaves PDF bytes untouched and roundtrips a folder ZIP", async () => {
    const original = pdf();
    const prepared = await prepareSessionFile(original, "docs/lesson.pdf");
    expect(prepared.optimized).toBe(false);
    expect(prepared.mimeType).toBe("application/pdf");
    expect([...prepared.bytes]).toEqual([...original]);
    const zip = createSessionZip([{ relativePath: "docs/lesson.pdf", bytes: prepared.bytes }, { relativePath: "readme.txt", bytes: text("hello") }]);
    expect([...extractSessionZipEntry(zip, "docs/lesson.pdf")!]).toEqual([...original]);
    expect(Object.keys(extractSessionZipEntries(zip)).sort()).toEqual(["docs/lesson.pdf", "readme.txt"]);
  });
});

describe("session file uploads and access", () => {
  beforeEach(() => {
    state.access = { role: "OWNER", classRecord: { id: "class-1", status: "ACTIVE" } };
    state.classRecord = { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" };
    state.session = { id: "session-1", classId: "class-1", status: "COMPLETED", title: "Session 1" };
    state.canManage = true;
    state.batch = null;
    state.files = [];
    state.storage = new Map();
    state.cleanupPaths = [];
    state.sequence = 0;
    vi.clearAllMocks();
  });

  it("rejects oversized total uploads and invalid paths", async () => {
    await expect(initSessionFileUpload("teacher-1", "class-1", "session-1", {
      visibleToStudents: true,
      files: [{ path: "a.bin", size: 26 * 1024 * 1024 }, { path: "b.bin", size: 25 * 1024 * 1024 }],
    })).rejects.toBeInstanceOf(SessionFileTooLargeError);
    expect(SESSION_FILE_MAX_BYTES).toBe(50 * 1024 * 1024);
    await expect(initSessionFileUpload("teacher-1", "class-1", "session-1", {
      visibleToStudents: true,
      files: [{ path: "same.txt", size: 1 }, { path: "same.txt", size: 1 }],
    })).rejects.toBeInstanceOf(SessionFileError);
    await expect(initSessionFileUpload("teacher-1", "class-1", "session-1", {
      visibleToStudents: true,
      files: [{ path: "../escape.txt", size: 1 }],
    })).rejects.toBeInstanceOf(SessionFileError);
  });

  it("chunks, finalizes, lists, hides, downloads, and deletes session files", async () => {
    const init = await initSessionFileUpload("teacher-1", "class-1", "session-1", {
      visibleToStudents: false,
      files: [
        { path: "notes.txt", size: text("hello").byteLength },
        { path: "docs/lesson.pdf", size: pdf().byteLength },
      ],
    });
    expect(state.batch).toMatchObject({ status: "UPLOADING", visibleToStudents: false, zipFileName: "Session 1 files.zip" });
    await uploadSessionFileChunk("teacher-1", "class-1", "session-1", init.uploadId, 0, 0, text("hello"));
    await uploadSessionFileChunk("teacher-1", "class-1", "session-1", init.uploadId, 1, 0, pdf());
    await expect(uploadSessionFileChunk("teacher-1", "class-1", "session-1", init.uploadId, 0, 0, text("wrong-size"))).rejects.toThrow(SessionFileError);

    const finalized = await finalizeSessionFileUpload("teacher-1", "class-1", "session-1", init.uploadId);
    expect(finalized.files).toHaveLength(2);
    expect(state.batch).toMatchObject({ status: "READY" });
    const repeatedFinalize = await finalizeSessionFileUpload("teacher-1", "class-1", "session-1", init.uploadId);
    expect(repeatedFinalize.files.map((file) => file.id).sort()).toEqual(finalized.files.map((file) => file.id).sort());
    expect(state.storage.get(`archive/class-1/session-1/${init.uploadId}.zip`)).toBeInstanceOf(Uint8Array);
    expect([...state.storage.keys()].some((key) => key.startsWith("tmp/"))).toBe(false);
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "session.files.upload" }), expect.anything());
    const hiddenFile = finalized.files.find((file) => file.relativePath === "notes.txt")!;
    const pdfFile = finalized.files.find((file) => file.relativePath === "docs/lesson.pdf")!;
    expect(hiddenFile).toMatchObject({ visibleToStudents: false, mimeType: "text/plain", size: text("hello").byteLength });
    expect(pdfFile).toMatchObject({ visibleToStudents: false, mimeType: "application/pdf", optimized: false });

    // Students still see hidden file metadata and a locked flag, but cannot download it.
    state.access = { role: "STUDENT", classRecord: { id: "class-1", status: "ARCHIVED" } };
    const listed = await listSessionFiles("student-1", "class-1", "session-1");
    expect(listed.items).toHaveLength(2);
    expect(listed.items.find((file) => file.id === hiddenFile.id)).toMatchObject({ visibleToStudents: false });
    expect("storagePath" in listed.items[0]!).toBe(false);
    await expect(getSessionFileForDownload("student-1", "class-1", "session-1", hiddenFile.id)).rejects.toBeInstanceOf(AccessDeniedError);

    // Teachers can reveal a file, and enrolled students can download visible files even after archiving.
    const revealed = await updateSessionFileVisibility("teacher-1", "class-1", "session-1", hiddenFile.id, { visibleToStudents: true });
    expect(revealed.visibleToStudents).toBe(true);
    const download = await getSessionFileForDownload("student-1", "class-1", "session-1", hiddenFile.id);
    expect([...download.bytes]).toEqual([...text("hello")]);
    expect(download.safeToRender).toBe(false);
    await expect(getSessionFileForDownload("student-1", "class-1", "session-1", pdfFile.id)).rejects.toBeInstanceOf(AccessDeniedError);
    await updateSessionFileVisibility("teacher-1", "class-1", "session-1", pdfFile.id, { visibleToStudents: true });
    const pdfDownload = await getSessionFileForDownload("student-1", "class-1", "session-1", pdfFile.id);
    expect(pdfDownload.safeToRender).toBe(true);
    await expect(getSessionBatchArchive("teacher-1", "class-1", "session-1", init.uploadId)).resolves.toMatchObject({ fileName: "Session 1 files.zip" });
    state.canManage = false;
    await expect(getSessionBatchArchive("student-1", "class-1", "session-1", init.uploadId)).rejects.toThrow();

    // Deleting one file rebuilds the ZIP; deleting the last file removes the archive and batch.
    state.canManage = true;
    const removed = await deleteSessionFile("teacher-1", "class-1", "session-1", hiddenFile.id);
    expect(removed).toEqual({ removed: true, batchDeleted: false });
    expect(state.files.map((file) => file.relativePath)).toEqual(["docs/lesson.pdf"]);
    const rebuilt = state.storage.get(`archive/class-1/session-1/${init.uploadId}.zip`)!;
    expect(Object.keys(extractSessionZipEntries(rebuilt))).toEqual(["docs/lesson.pdf"]);
    const removedLast = await deleteSessionFile("teacher-1", "class-1", "session-1", pdfFile.id);
    expect(removedLast).toEqual({ removed: true, batchDeleted: true });
    expect(state.batch).toBeNull();
    expect(state.files).toHaveLength(0);
    expect(state.storage.has(`archive/class-1/session-1/${init.uploadId}.zip`)).toBe(false);
  });

  it("cancels an in-progress upload and cleans up temporary chunks", async () => {
    const init = await initSessionFileUpload("teacher-1", "class-1", "session-1", {
      visibleToStudents: true,
      files: [{ path: "notes.txt", size: text("hello").byteLength }],
    });
    await uploadSessionFileChunk("teacher-1", "class-1", "session-1", init.uploadId, 0, 0, text("hello"));
    expect([...state.storage.keys()].some((key) => key.startsWith("tmp/"))).toBe(true);
    await expect(cancelSessionFileUpload("teacher-1", "class-1", "session-1", init.uploadId)).resolves.toEqual({ cancelled: true });
    expect(state.batch).toBeNull();
    expect([...state.storage.keys()].some((key) => key.startsWith("tmp/"))).toBe(false);
  });
});
