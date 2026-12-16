import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { listSessionFiles } from "@/server/services/session-files";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(_: Request, context: { params: Promise<{ classId: string; sessionId: string }> }): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser();
    const { classId, sessionId } = await context.params;
    return Response.json(await listSessionFiles(user.id, classId, sessionId), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return protectedRouteError(error);
  }
}
