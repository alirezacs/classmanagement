import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { cancelSessionFileUpload } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function DELETE(_: Request, context: { params: Promise<{ classId: string; sessionId: string; uploadId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId, uploadId } = await context.params;
    return Response.json(await cancelSessionFileUpload(user.id, classId, sessionId, uploadId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}
