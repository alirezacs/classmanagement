import { requireAuthenticatedUser } from "@/server/authorization";
import { protectedRouteError } from "@/server/http";
import { listClassGrades, saveClassGrades } from "@/server/services/grades";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_: Request, context: { params: Promise<{ classId: string }> }): Promise<Response> { try { const user = await requireAuthenticatedUser(); const { classId } = await context.params; return Response.json(await listClassGrades(user.id, classId), { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
export async function PUT(request: Request, context: { params: Promise<{ classId: string }> }): Promise<Response> { try { const user = await requireAuthenticatedUser(); const { classId } = await context.params; return Response.json(await saveClassGrades(user.id, classId, await request.json()), { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
