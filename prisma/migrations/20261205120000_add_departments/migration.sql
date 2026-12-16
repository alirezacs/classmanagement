-- Departments own classes. Every existing class is placed in the initial ICT
-- department so the new required relation can be enforced without data loss.
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "managerId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Department_code_key" ON "Department"("code");
CREATE INDEX "Department_managerId_idx" ON "Department"("managerId");

INSERT INTO "Department" ("id", "code", "name", "description", "createdAt", "updatedAt")
VALUES ('dept_ict', 'ICT', 'ICT', 'Information and Communication Technology', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

ALTER TABLE "Department" ADD CONSTRAINT "Department_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Class" ADD COLUMN "departmentId" TEXT;
UPDATE "Class" SET "departmentId" = 'dept_ict' WHERE "departmentId" IS NULL;
ALTER TABLE "Class" ALTER COLUMN "departmentId" SET NOT NULL;

CREATE INDEX "Class_departmentId_status_idx" ON "Class"("departmentId", "status");

ALTER TABLE "Class" ADD CONSTRAINT "Class_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Give the initial department a manager when an active administrator already exists.
UPDATE "Department"
SET "managerId" = (
    SELECT u."id"
    FROM "User" u
    JOIN "UserRole" ur ON ur."userId" = u."id"
    JOIN "Role" r ON r."id" = ur."roleId"
    WHERE r."key" = 'admin' AND u."disabledAt" IS NULL
    ORDER BY u."createdAt" ASC
    LIMIT 1
)
WHERE "id" = 'dept_ict' AND "managerId" IS NULL;
