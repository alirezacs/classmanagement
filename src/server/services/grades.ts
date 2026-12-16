import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { writeAudit } from "@/server/audit";
import { AccessDeniedError, requireClassAccess, requireClassScopedPermission } from "@/server/authorization";

/** Final grades use a 0–100 scale. */
export const GRADE_MAX = 100;
export class GradeError extends Error { override readonly name = "GradeError"; }

const gradeValue = z.number().min(0).max(GRADE_MAX).nullable();
export const gradesInput = z.object({
  records: z.array(z.object({ enrollmentId: z.string().min(1), finalGrade: gradeValue, release: z.boolean().optional() })).max(500).optional(),
  releaseAll: z.boolean().optional(),
}).refine((value) => value.records !== undefined || value.releaseAll !== undefined, { message: "Provide grade records or a release action" });

export async function listClassGrades(userId: string, classId: string) {
  const access = await requireClassAccess(userId, classId);
  if (access.role === "STUDENT") {
    const enrollment = access.enrollment;
    if (!enrollment || !enrollment.gradeReleasedAt || enrollment.finalGrade === null) return { role: access.role, items: [] };
    return {
      role: access.role,
      items: [{ enrollmentId: enrollment.id, status: enrollment.status, finalGrade: enrollment.finalGrade, gradeReleasedAt: enrollment.gradeReleasedAt, gradedAt: enrollment.gradedAt, student: { name: "", image: null } }],
    };
  }
  const rows = await db.enrollment.findMany({
    where: { classId, status: { in: ["ACTIVE", "WITHDRAWN"] } },
    orderBy: { student: { name: "asc" } },
    select: { id: true, status: true, finalGrade: true, gradeReleasedAt: true, gradedAt: true, student: { select: { name: true, image: true } } },
  });
  return {
    role: access.role,
    items: rows.map((row) => ({ enrollmentId: row.id, status: row.status, finalGrade: row.finalGrade, gradeReleasedAt: row.gradeReleasedAt, gradedAt: row.gradedAt, student: row.student })),
  };
}

export async function saveClassGrades(userId: string, classId: string, input: unknown) {
  const classRecord = await requireClassScopedPermission(userId, classId, "grades.manage.own", "grades.manage.any");
  if (classRecord.status === "ARCHIVED") throw new AccessDeniedError("Not found");
  const value = gradesInput.parse(input);
  return db.$transaction(async (tx) => {
    if (value.records?.length) {
      const ids = value.records.map((record) => record.enrollmentId);
      if (new Set(ids).size !== ids.length) throw new GradeError("Grade records contain duplicates");
      const enrollments = await tx.enrollment.findMany({ where: { classId, id: { in: ids }, status: { in: ["ACTIVE", "WITHDRAWN"] } }, select: { id: true } });
      if (enrollments.length !== ids.length) throw new GradeError("A grade enrollment does not belong to this class");
      const now = new Date();
      for (const record of value.records) {
        const data = record.finalGrade === null
          ? { finalGrade: null, gradedAt: null, gradedById: null, gradeReleasedAt: null }
          : { finalGrade: record.finalGrade, gradedAt: now, gradedById: userId, ...(record.release === true ? { gradeReleasedAt: now } : record.release === false ? { gradeReleasedAt: null } : {}) };
        await tx.enrollment.update({ where: { id: record.enrollmentId }, data });
      }
    }
    if (value.releaseAll !== undefined) {
      await tx.enrollment.updateMany({ where: { classId, status: "ACTIVE", finalGrade: { not: null } }, data: { gradeReleasedAt: value.releaseAll ? new Date() : null } });
    }
    await writeAudit({ actorId: userId, action: "grades.update", targetType: "Class", targetId: classId, details: { records: value.records?.length ?? 0, releaseAll: value.releaseAll ?? null } }, tx);
    return { updated: value.records?.length ?? 0, releasedAll: value.releaseAll ?? null };
  }, { isolationLevel: "Serializable" });
}
