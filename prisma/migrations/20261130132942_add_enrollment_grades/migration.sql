-- Final grade per enrollment. A grade is visible to the student only after
-- gradeReleasedAt is set by a teacher or administrator.
ALTER TABLE "Enrollment"
  ADD COLUMN "finalGrade" DOUBLE PRECISION,
  ADD COLUMN "gradeReleasedAt" TIMESTAMPTZ(3),
  ADD COLUMN "gradedAt" TIMESTAMPTZ(3),
  ADD COLUMN "gradedById" TEXT;

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_gradedById_fkey"
  FOREIGN KEY ("gradedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
