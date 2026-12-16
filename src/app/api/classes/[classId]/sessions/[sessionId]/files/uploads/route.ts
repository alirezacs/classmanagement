import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { initSessionFileUpload } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(request: Request, context: { params: Promise<{ classId: string; sessionId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId } = await context.params;
    const result = await initSessionFileUpload(user.id, classId, sessionId, await request.json());
    return Response.json(result, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}
