import { createDepartment, listDepartments } from "@/server/services/departments";
import { protectedRouteError } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(): Promise<Response> { try { return Response.json({ items: await listDepartments() }, { headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
export async function POST(request: Request): Promise<Response> { try { return Response.json(await createDepartment(await request.json()), { status: 201, headers: { "Cache-Control": "private, no-store" } }); } catch (error) { return protectedRouteError(error); } }
