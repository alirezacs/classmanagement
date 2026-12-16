import { deleteDepartment, updateDepartment } from "@/server/services/departments";
import { protectedRouteError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function PATCH(request: Request, context: { params: Promise<{ departmentId: string }> }): Promise<Response> { try { const { departmentId } = await context.params; return Response.json(await updateDepartment(departmentId, await request.json()), { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
export async function DELETE(_: Request, context: { params: Promise<{ departmentId: string }> }): Promise<Response> { try { const { departmentId } = await context.params; return Response.json(await deleteDepartment(departmentId), { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
