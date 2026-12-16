import "server-only";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { createContext, runInNewContext } from "node:vm";
import { readPuterAuthToken } from "@/server/env";
import { SessionFileStorageError } from "@/server/services/session-file-errors";

const ROOT = "~/ClassManagement";

type PuterFs = {
  write(path: string, data: Uint8Array, options?: { overwrite?: boolean; createMissingParents?: boolean }): Promise<unknown>;
  read(path: string): Promise<Blob>;
  delete(path: string, options?: { recursive?: boolean }): Promise<void>;
};
type PuterLike = { fs: PuterFs };

let cached: { token: string; client: PuterLike } | null = null;

export function sessionFileArchivePath(classId: string, sessionId: string, batchId: string): string {
  return `${ROOT}/classes/${classId}/sessions/${sessionId}/${batchId}.zip`;
}

export function sessionFileTempDir(batchId: string): string {
  return `${ROOT}/tmp/uploads/${batchId}`;
}

export function sessionFileChunkPath(batchId: string, fileIndex: number, chunkIndex: number): string {
  return `${sessionFileTempDir(batchId)}/${fileIndex}_${chunkIndex}.part`;
}

function errorCode(error: unknown): { code?: string; status?: number } {
  if (!error || typeof error !== "object") return {};
  const record = error as { code?: unknown; status?: unknown; body?: unknown };
  const body = record.body && typeof record.body === "object" ? record.body as { code?: unknown; errorCode?: unknown } : null;
  const code = typeof record.code === "string" ? record.code : typeof body?.code === "string" ? body.code : typeof body?.errorCode === "string" ? body.errorCode : undefined;
  const status = typeof record.status === "number" ? record.status : undefined;
  return { ...(code ? { code } : {}), ...(status ? { status } : {}) };
}

function mapStorageError(error: unknown): SessionFileStorageError {
  const { code, status } = errorCode(error);
  if (status === 402 || code === "insufficient_funds" || code === "insufficient_funds_error") return new SessionFileStorageError("Puter storage allowance is exhausted");
  if (status === 413 || code === "storage_limit_reached" || code === "NOT_ENOUGH_SPACE") return new SessionFileStorageError("Puter storage is full");
  return new SessionFileStorageError("Puter storage request failed");
}

function resolvePuterBundlePath(): string {
  const requireFromApp = createRequire(resolve(process.cwd(), "package.json"));
  const packageRoot = resolve(dirname(requireFromApp.resolve("@heyputer/puter.js/src/init.cjs")), "..");
  return join(packageRoot, "dist", "puter.cjs");
}

function initializePuter(token: string): PuterLike {
  const code = readFileSync(resolvePuterBundlePath(), "utf8");
  const globals = globalThis as unknown as Record<string, unknown>;
  const context: Record<string, unknown> = {
    PUTER_API_ORIGIN: globals.PUTER_API_ORIGIN,
    PUTER_ORIGIN: globals.PUTER_ORIGIN,
  };
  Object.getOwnPropertyNames(globalThis).forEach((name) => {
    try { context[name] = globals[name]; } catch { /* skip inaccessible globals */ }
  });
  context.globalThis = context;
  const vmContext = createContext(context);
  runInNewContext(code, vmContext);
  const client = context.puter as (PuterLike & { setAuthToken?: (value: string) => void }) | undefined;
  if (!client?.fs || typeof client.fs.write !== "function") throw new Error("Puter bundle did not initialize");
  if (typeof client.setAuthToken === "function") client.setAuthToken(token);
  else throw new Error("Puter client does not support auth tokens");
  return client;
}

async function getPuter(): Promise<PuterLike> {
  const token = readPuterAuthToken();
  if (!token) throw new SessionFileStorageError("File storage is not configured");
  if (cached?.token === token) return cached.client;
  try {
    const client = initializePuter(token);
    cached = { token, client };
    return client;
  } catch (error) {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
    console.error(`[session-files] Puter initialization failed: ${message}`);
    throw new SessionFileStorageError("File storage could not be initialized");
  }
}

export async function writeSessionFileObject(path: string, bytes: Uint8Array): Promise<void> {
  try {
    const puter = await getPuter();
    await puter.fs.write(path, bytes, { overwrite: true, createMissingParents: true });
  } catch (error) {
    if (error instanceof SessionFileStorageError) throw error;
    throw mapStorageError(error);
  }
}

export async function readSessionFileObject(path: string): Promise<Uint8Array> {
  try {
    const puter = await getPuter();
    const blob = await puter.fs.read(path);
    return new Uint8Array(await blob.arrayBuffer());
  } catch (error) {
    if (error instanceof SessionFileStorageError) throw error;
    throw mapStorageError(error);
  }
}

/** Best-effort cleanup; never blocks deleting users, sessions, or abandoned uploads. */
export async function cleanupSessionFilePaths(paths: readonly string[]): Promise<void> {
  if (paths.length === 0 || !readPuterAuthToken()) return;
  for (const path of paths) {
    try {
      const puter = await getPuter();
      await puter.fs.delete(path, { recursive: true });
    } catch {
      // Temporary or already-deleted objects should not fail the primary action.
    }
  }
}
