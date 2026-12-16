import { requireAuthenticatedUser } from "@/server/authorization";
import { contentDisposition, streamByteResponse } from "@/server/file-response";
import { protectedRouteError } from "@/server/http";
import { getSessionBatchArchive } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(_: Request, context: { params: Promise<{ classId: string; sessionId: string; batchId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, batchId } = await context.params;
    const archive = await getSessionBatchArchive(user.id, classId, sessionId, batchId);
    return streamByteResponse(archive.bytes, {
      "Content-Type": "application/zip",
      "Content-Length": String(archive.size),
      "Content-Disposition": contentDisposition("attachment", archive.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
  } catch (error) {
    return protectedRouteError(error);
  }
}
