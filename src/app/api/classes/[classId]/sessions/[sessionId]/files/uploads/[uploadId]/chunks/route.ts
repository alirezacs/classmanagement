import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { SESSION_FILE_CHUNK_SIZE } from "@/server/services/session-file-archive";
import { SessionFileError, SessionFileTooLargeError } from "@/server/services/session-file-errors";
import { uploadSessionFileChunk } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function PUT(request: Request, context: { params: Promise<{ classId: string; sessionId: string; uploadId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, uploadId } = await context.params;
    const url = new URL(request.url);
    const fileIndex = Number(url.searchParams.get("file"));
    const chunkIndex = Number(url.searchParams.get("chunk"));
    const declaredLength = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > SESSION_FILE_CHUNK_SIZE + 16 * 1024) throw new SessionFileTooLargeError("Upload chunk is too large");
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > SESSION_FILE_CHUNK_SIZE) throw new SessionFileTooLargeError("Upload chunk is too large");
    if (!Number.isInteger(fileIndex) || !Number.isInteger(chunkIndex)) throw new SessionFileError("Invalid upload chunk coordinates");
    const result = await uploadSessionFileChunk(user.id, classId, sessionId, uploadId, fileIndex, chunkIndex, bytes);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}
