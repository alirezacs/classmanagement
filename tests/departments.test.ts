import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  context: { id: "admin-1", permissions: new Set<string>() } as { id: string; permissions: Set<string> },
  manager: null as null | { id: string },
  existing: null as null | { id: string; code: string; name: string; managerId: string | null; _count: { classes: number } },
  fallback: null as null | { id: string },
  validDepartment: null as null | { id: string },
  departmentCount: 2,
  duplicateError: null as unknown,
  deleted: vi.fn(async () => ({ id: "dept-1" })),
  audit: vi.fn(async () => ({})),
}));

const createMock = vi.fn(async (input: unknown) => { if (state.duplicateError) throw state.duplicateError; return { id: "dept-new", ...(input as { data: object }).data }; });
const updateMock = vi.fn(async (input: unknown) => ({ ...state.existing, ...(input as { data: object }).data }));

vi.mock("@/server/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requirePermission: vi.fn(async () => state.context),
  requireAuthorizationContext: vi.fn(async () => state.context),
  hasPermission: vi.fn((context: { permissions: Set<string> }, permission: string) => context.permissions.has(permission)),
}));
vi.mock("@/server/audit", () => ({ writeAudit: state.audit }));
vi.mock("@/server/db", () => ({ db: {
  $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({
    user: { findFirst: vi.fn(async () => state.manager) },
    department: {
      create: createMock,
      update: updateMock,
      findUnique: vi.fn(async () => state.existing),
      count: vi.fn(async () => state.departmentCount),
      delete: state.deleted,
    },
  })),
  department: {
    findFirst: vi.fn(async () => state.fallback),
    findUnique: vi.fn(async () => state.validDepartment),
  },
} }));

import { assertDepartmentId, createDepartment, deleteDepartment, departmentInput, resolveDepartmentId, updateDepartment } from "@/server/services/departments";

const existingDepartment = { id: "dept-1", code: "ICT", name: "ICT", managerId: null, _count: { classes: 0 } };

describe("departments", () => {
  beforeEach(() => {
    state.context = { id: "admin-1", permissions: new Set(["departments.create", "departments.update", "departments.delete"]) };
    state.manager = null;
    state.existing = { ...existingDepartment };
    state.fallback = { id: "dept-1" };
    state.validDepartment = { id: "dept-1" };
    state.departmentCount = 2;
    state.duplicateError = null;
    vi.clearAllMocks();
  });

  it("normalises department codes and rejects invalid ones", () => {
    expect(departmentInput.parse({ code: "ict", name: "ICT", managerId: "user-1" })).toEqual({ code: "ICT", name: "ICT", managerId: "user-1" });
    expect(() => departmentInput.parse({ code: "1ICT", name: "ICT", managerId: "user-1" })).toThrow();
    expect(() => departmentInput.parse({ code: "I C T", name: "ICT", managerId: "user-1" })).toThrow();
    expect(() => departmentInput.parse({ code: "ICT", name: "I", managerId: "user-1" })).toThrow();
    expect(() => departmentInput.parse({ code: "ICT", name: "ICT" })).toThrow();
  });

  it("creates a department and records an audit entry", async () => {
    state.manager = { id: "user-1" };
    await createDepartment({ code: "ict", name: "ICT", description: "Technology", managerId: "user-1" });
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ data: { code: "ICT", name: "ICT", description: "Technology", managerId: "user-1" } }));
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "department.create", targetType: "Department" }), expect.anything());
  });

  it("requires the manager to be an active user", async () => {
    state.manager = null;
    await expect(createDepartment({ code: "IT", name: "IT", managerId: "missing" })).rejects.toThrow(/active user/);
    expect(createMock).not.toHaveBeenCalled();
  });

  it("accepts an active manager", async () => {
    state.manager = { id: "user-1" };
    await createDepartment({ code: "IT", name: "IT", managerId: "user-1" });
    expect(createMock).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ managerId: "user-1" }) }));
  });

  it("reports duplicate department codes as a domain error", async () => {
    state.manager = { id: "user-1" };
    state.duplicateError = { code: "P2002" };
    await expect(createDepartment({ code: "ICT", name: "ICT", managerId: "user-1" })).rejects.toThrow(/already exists/);
  });

  it("updates a department and audits the before and after state", async () => {
    state.existing = { ...existingDepartment };
    await updateDepartment("dept-1", { name: "Information Technology" });
    expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "dept-1" }, data: { name: "Information Technology" } }));
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "department.update", targetId: "dept-1" }), expect.anything());
  });

  it("refuses to delete a department that still owns classes", async () => {
    state.existing = { ...existingDepartment, _count: { classes: 3 } };
    await expect(deleteDepartment("dept-1")).rejects.toThrow(/Move or delete every class/);
    expect(state.deleted).not.toHaveBeenCalled();
  });

  it("keeps at least one department", async () => {
    state.departmentCount = 1;
    await expect(deleteDepartment("dept-1")).rejects.toThrow(/At least one department/);
    expect(state.deleted).not.toHaveBeenCalled();
  });

  it("deletes an empty department and audits it", async () => {
    await deleteDepartment("dept-1");
    expect(state.deleted).toHaveBeenCalledWith({ where: { id: "dept-1" } });
    expect(state.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "department.delete", targetId: "dept-1" }), expect.anything());
  });

  it("falls back to the oldest department for classes without one", async () => {
    await expect(resolveDepartmentId()).resolves.toBe("dept-1");
    state.fallback = null;
    await expect(resolveDepartmentId()).rejects.toThrow(/Create a department/);
  });

  it("rejects an unknown department selection", async () => {
    await expect(assertDepartmentId("dept-1")).resolves.toBe("dept-1");
    state.validDepartment = null;
    await expect(assertDepartmentId("missing")).rejects.toThrow(/valid department/);
  });
});
