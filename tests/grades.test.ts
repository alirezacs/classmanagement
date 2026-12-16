import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  classRecord: { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" } as { id: string; status: string; ownerId: string },
  enrollments: [] as Array<{ id: string }>,
  rows: [] as Array<{ id: string; status: string; finalGrade: number | null; gradeReleasedAt: Date | null; gradedAt: Date | null; student: { name: string; image: string | null } }>,
  access: null as unknown,
  update: vi.fn(async () => ({})),
  updateMany: vi.fn(async () => ({ count: 0 })),
  audit: vi.fn(async () => ({})),
}));

vi.mock("@/server/authorization", () => ({
  AccessDeniedError: class AccessDeniedError extends Error {},
  requireClassScopedPermission: vi.fn(async () => state.classRecord),
  requireClassAccess: vi.fn(async () => state.access),
}));
vi.mock("@/server/db", () => ({ db: {
  $transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({
    enrollment: { findMany: vi.fn(async () => state.enrollments), update: state.update, updateMany: state.updateMany },
    auditLog: { create: state.audit },
  })),
  enrollment: { findMany: vi.fn(async () => state.rows) },
} }));

import { AccessDeniedError } from "@/server/authorization";
import { GRADE_MAX, GradeError, gradesInput, listClassGrades, saveClassGrades } from "@/server/services/grades";

describe("final grades", () => {
  beforeEach(() => {
    state.classRecord = { id: "class-1", status: "ACTIVE", ownerId: "teacher-1" };
    state.enrollments = [];
    state.rows = [];
    state.access = null;
    vi.clearAllMocks();
  });

  it("validates the grade scale and requires an action", () => {
    expect(gradesInput.parse({ records: [{ enrollmentId: "e1", finalGrade: GRADE_MAX, release: true }] }).records).toHaveLength(1);
    expect(gradesInput.parse({ releaseAll: true }).releaseAll).toBe(true);
    expect(() => gradesInput.parse({ records: [{ enrollmentId: "e1", finalGrade: GRADE_MAX + 1 }] })).toThrow();
    expect(() => gradesInput.parse({})).toThrow();
  });

  it("stores a released final grade with the grading teacher", async () => {
    state.enrollments = [{ id: "e1" }];
    await saveClassGrades("teacher-1", "class-1", { records: [{ enrollmentId: "e1", finalGrade: 18.5, release: true }] });
    expect(state.update).toHaveBeenCalledWith({ where: { id: "e1" }, data: expect.objectContaining({ finalGrade: 18.5, gradedById: "teacher-1", gradedAt: expect.any(Date), gradeReleasedAt: expect.any(Date) }) });
    expect(state.audit).toHaveBeenCalled();
  });

  it("keeps a grade hidden unless it is released", async () => {
    state.enrollments = [{ id: "e1" }];
    await saveClassGrades("teacher-1", "class-1", { records: [{ enrollmentId: "e1", finalGrade: 15, release: false }] });
    expect(state.update).toHaveBeenCalledWith({ where: { id: "e1" }, data: expect.objectContaining({ finalGrade: 15, gradeReleasedAt: null }) });
  });

  it("clears the grading metadata when a grade is removed", async () => {
    state.enrollments = [{ id: "e1" }];
    await saveClassGrades("teacher-1", "class-1", { records: [{ enrollmentId: "e1", finalGrade: null }] });
    expect(state.update).toHaveBeenCalledWith({ where: { id: "e1" }, data: { finalGrade: null, gradedAt: null, gradedById: null, gradeReleasedAt: null } });
  });

  it("rejects a grade for an enrollment outside the class", async () => {
    await expect(saveClassGrades("teacher-1", "class-1", { records: [{ enrollmentId: "other", finalGrade: 10 }] })).rejects.toBeInstanceOf(GradeError);
  });

  it("rejects grade changes for archived classes", async () => {
    state.classRecord = { id: "class-1", status: "ARCHIVED", ownerId: "teacher-1" };
    await expect(saveClassGrades("teacher-1", "class-1", { releaseAll: true })).rejects.toBeInstanceOf(AccessDeniedError);
  });

  it("releases every graded enrollment at once", async () => {
    await saveClassGrades("teacher-1", "class-1", { releaseAll: true });
    expect(state.updateMany).toHaveBeenCalledWith({ where: { classId: "class-1", status: "ACTIVE", finalGrade: { not: null } }, data: { gradeReleasedAt: expect.any(Date) } });
  });

  it("hides every released grade at once", async () => {
    await saveClassGrades("teacher-1", "class-1", { releaseAll: false });
    expect(state.updateMany).toHaveBeenCalledWith({ where: { classId: "class-1", status: "ACTIVE", finalGrade: { not: null } }, data: { gradeReleasedAt: null } });
  });

  it("only exposes a released grade to the enrolled student", async () => {
    state.access = { role: "STUDENT", enrollment: { id: "e1", status: "ACTIVE", finalGrade: 17, gradeReleasedAt: null, gradedAt: new Date() } };
    await expect(listClassGrades("student-1", "class-1")).resolves.toEqual({ role: "STUDENT", items: [] });

    const releasedAt = new Date("2026-11-30T10:00:00Z");
    state.access = { role: "STUDENT", enrollment: { id: "e1", status: "ACTIVE", finalGrade: 17, gradeReleasedAt: releasedAt, gradedAt: releasedAt } };
    await expect(listClassGrades("student-1", "class-1")).resolves.toMatchObject({ role: "STUDENT", items: [{ enrollmentId: "e1", finalGrade: 17, gradeReleasedAt: releasedAt }] });
  });

  it("returns every grade to teachers, including unreleased ones", async () => {
    state.access = { role: "OWNER", enrollment: null };
    state.rows = [{ id: "e1", status: "ACTIVE", finalGrade: 12, gradeReleasedAt: null, gradedAt: new Date(), student: { name: "Student", image: null } }];
    const result = await listClassGrades("teacher-1", "class-1");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ enrollmentId: "e1", finalGrade: 12, gradeReleasedAt: null });
  });
});
