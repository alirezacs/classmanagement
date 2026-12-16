import { requireAuthenticatedUser } from "@/server/authorization";
import { contentDisposition, streamByteResponse } from "@/server/file-response";
import { protectedRouteError } from "@/server/http";
import { deleteSessionFile, getSessionFileForDownload, updateSessionFileVisibility } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Context = { params: Promise<{ classId: string; sessionId: string; fileId: string }> };

export async function GET(request: Request, context: Context): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, fileId } = await context.params;
    const result = await getSessionFileForDownload(user.id, classId, sessionId, fileId);
    const forceDownload = new URL(request.url).searchParams.get("download") === "1";
    const disposition = result.safeToRender && !forceDownload ? "inline" : "attachment";
    return streamByteResponse(result.bytes, {
      "Content-Type": result.safeToRender ? result.file.mimeType : "application/octet-stream",
      "Content-Length": String(result.bytes.byteLength),
      "Content-Disposition": contentDisposition(disposition, result.file.fileName),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    });
  } catch (error) {
    return protectedRouteError(error);
  }
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, fileId } = await context.params;
    const file = await updateSessionFileVisibility(user.id, classId, sessionId, fileId, await request.json());
    return Response.json({ file }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}

export async function DELETE(_: Request, context: Context): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, fileId } = await context.params;
    return Response.json(await deleteSessionFile(user.id, classId, sessionId, fileId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}
