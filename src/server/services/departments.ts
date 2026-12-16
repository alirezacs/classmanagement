import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { AccessDeniedError, hasPermission, requireAuthorizationContext, requirePermission } from "@/server/authorization";

export const DEFAULT_DEPARTMENT_CODE = "ICT";
export class DepartmentError extends Error { override readonly name = "DepartmentError"; }

const codeField = z.string().trim().min(2).max(24).regex(/^[A-Za-z][A-Za-z0-9-]*$/, "Use letters, numbers, and hyphens; start with a letter").transform((value) => value.toUpperCase());
export const departmentInput = z.object({
  code: codeField,
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  managerId: z.string().trim().min(1),
});
export const updateDepartmentInput = departmentInput.partial();

type DepartmentClient = Pick<typeof db, "department" | "user">;

async function validatedManagerId(client: DepartmentClient, managerId: string | null | undefined) {
  if (managerId === undefined || managerId === null) return managerId;
  const user = await client.user.findFirst({ where: { id: managerId, disabledAt: null }, select: { id: true } });
  if (!user) throw new DepartmentError("Select an active user as the department manager");
  return managerId;
}

function duplicateDepartment(error: unknown): never {
  if ((error as { code?: string }).code === "P2002") throw new DepartmentError("A department with this code already exists");
  throw error;
}

export async function listDepartments() {
  await requirePermission("departments.read");
  return db.department.findMany({
    orderBy: { name: "asc" },
    include: { manager: { select: { id: true, name: true, email: true } }, _count: { select: { classes: true } } },
  });
}

export async function listDepartmentOptions() {
  const context = await requireAuthorizationContext();
  const allowed = hasPermission(context, "departments.read") || hasPermission(context, "classes.create.own") || hasPermission(context, "classes.create.any");
  if (!allowed) throw new AccessDeniedError("Not found");
  return db.department.findMany({ orderBy: { name: "asc" }, select: { id: true, code: true, name: true } });
}

export async function createDepartment(input: unknown) {
  const context = await requirePermission("departments.create");
  const value = departmentInput.parse(input);
  const managerId = value.managerId;
  try {
    return await db.$transaction(async (tx) => {
      await validatedManagerId(tx, managerId);
      const department = await tx.department.create({
        data: { code: value.code, name: value.name, description: value.description ?? null, managerId },
        include: { manager: { select: { id: true, name: true, email: true } }, _count: { select: { classes: true } } },
      });
      await writeAudit({ actorId: context.id, action: "department.create", targetType: "Department", targetId: department.id, details: { code: department.code, name: department.name, managerId } }, tx);
      return department;
    }, { isolationLevel: "Serializable" });
  } catch (error) { return duplicateDepartment(error); }
}

export async function updateDepartment(departmentId: string, input: unknown) {
  const context = await requirePermission("departments.update");
  const value = updateDepartmentInput.parse(input);
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.department.findUnique({ where: { id: departmentId }, select: { id: true, code: true, name: true, managerId: true } });
      if (!existing) throw new DepartmentError("Department not found");
      if (value.managerId !== undefined) await validatedManagerId(tx, value.managerId);
      const department = await tx.department.update({
        where: { id: departmentId },
        data: {
          ...(value.code !== undefined ? { code: value.code } : {}),
          ...(value.name !== undefined ? { name: value.name } : {}),
          ...(value.description !== undefined ? { description: value.description } : {}),
          ...(value.managerId !== undefined ? { managerId: value.managerId } : {}),
        },
        include: { manager: { select: { id: true, name: true, email: true } }, _count: { select: { classes: true } } },
      });
      await writeAudit({ actorId: context.id, action: "department.update", targetType: "Department", targetId: departmentId, details: { before: existing, after: { code: department.code, name: department.name, managerId: department.managerId } } }, tx);
      return department;
    }, { isolationLevel: "Serializable" });
  } catch (error) { return duplicateDepartment(error); }
}

export async function deleteDepartment(departmentId: string) {
  const context = await requirePermission("departments.delete");
  return db.$transaction(async (tx) => {
    const department = await tx.department.findUnique({ where: { id: departmentId }, select: { id: true, code: true, name: true, _count: { select: { classes: true } } } });
    if (!department) throw new DepartmentError("Department not found");
    if (department._count.classes > 0) throw new DepartmentError("Move or delete every class in this department first");
    if (await tx.department.count() <= 1) throw new DepartmentError("At least one department is required");
    await tx.department.delete({ where: { id: departmentId } });
    await writeAudit({ actorId: context.id, action: "department.delete", targetType: "Department", targetId: departmentId, details: { code: department.code, name: department.name } }, tx);
    return { deleted: true };
  }, { isolationLevel: "Serializable" });
}

/** Classes always belong to a department; when none is supplied use the oldest one. */
export async function resolveDepartmentId(departmentId?: string | null) {
  if (departmentId) return assertDepartmentId(departmentId);
  const fallback = await db.department.findFirst({ orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  if (!fallback) throw new DepartmentError("Create a department before creating classes");
  return fallback.id;
}

export async function assertDepartmentId(departmentId: string) {
  const department = await db.department.findUnique({ where: { id: departmentId }, select: { id: true } });
  if (!department) throw new DepartmentError("Select a valid department");
  return department.id;
}
