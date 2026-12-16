import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  user: {
    id: "student-1",
    email: "student@example.test",
    name: "Student",
    disabledAt: null as Date | null,
    roles: [{ role: { key: "student", name: "Student", permissions: [{ permissionKey: "classes.read.enrolled" }] } }],
  },
  classRecord: { id: "class-1", ownerId: "teacher-1", status: "ARCHIVED", departmentId: "dept_ict" },
  enrollment: { id: "enrollment-1" } as { id: string } | null,
}));

vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession: vi.fn(async () => ({ user: { id: "student-1" } })) } } }));
vi.mock("@/server/db", () => ({
  db: {
    user: { findUnique: vi.fn(async () => state.user) },
    class: { findUnique: vi.fn(async () => state.classRecord) },
    enrollment: {
      findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => (
        where.status === "ACTIVE" && where.studentId === "student-1" && where.classId === "class-1" && !where.class
          ? state.enrollment
          : null
      )),
    },
  },
}));

import { AccessDeniedError, requireActiveEnrollment, requireClassAccess } from "@/server/authorization";

describe("archived class read access", () => {
  beforeEach(() => {
    state.user.disabledAt = null;
    state.classRecord = { id: "class-1", ownerId: "teacher-1", status: "ARCHIVED", departmentId: "dept_ict" };
    state.enrollment = { id: "enrollment-1" };
  });

  it("lets an actively enrolled student read an archived class", async () => {
    const access = await requireClassAccess("student-1", "class-1");
    expect(access.role).toBe("STUDENT");
    expect(access.classRecord.status).toBe("ARCHIVED");
    await expect(requireActiveEnrollment("student-1", "class-1")).resolves.toEqual({ id: "enrollment-1" });
  });

  it("still denies students without an active enrollment", async () => {
    state.enrollment = null;
    await expect(requireClassAccess("student-1", "class-1")).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(requireActiveEnrollment("student-1", "class-1")).rejects.toBeInstanceOf(AccessDeniedError);
  });
});
