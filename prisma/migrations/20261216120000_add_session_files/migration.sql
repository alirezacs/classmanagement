-- Per-session file uploads. ZIP archives live in Puter; only metadata lives
-- in PostgreSQL. Hidden files remain listed for students but the API denies
-- downloading them.
CREATE TYPE "SessionFileBatchStatus" AS ENUM ('UPLOADING', 'READY', 'FAILED');

CREATE TABLE "SessionFileBatch" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classSessionId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "status" "SessionFileBatchStatus" NOT NULL DEFAULT 'UPLOADING',
    "visibleToStudents" BOOLEAN NOT NULL DEFAULT false,
    "storagePath" TEXT,
    "zipFileName" TEXT NOT NULL,
    "manifest" JSONB,
    "originalSize" INTEGER NOT NULL DEFAULT 0,
    "storedSize" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SessionFileBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SessionFile" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classSessionId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "relativePath" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "originalSize" INTEGER NOT NULL,
    "optimized" BOOLEAN NOT NULL DEFAULT false,
    "visibleToStudents" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SessionFile_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SessionFileBatch_classSessionId_idx" ON "SessionFileBatch"("classSessionId");
CREATE INDEX "SessionFileBatch_classId_idx" ON "SessionFileBatch"("classId");
CREATE INDEX "SessionFileBatch_status_createdAt_idx" ON "SessionFileBatch"("status", "createdAt");
CREATE UNIQUE INDEX "SessionFile_batchId_relativePath_key" ON "SessionFile"("batchId", "relativePath");
CREATE INDEX "SessionFile_classSessionId_idx" ON "SessionFile"("classSessionId");
CREATE INDEX "SessionFile_classId_idx" ON "SessionFile"("classId");

ALTER TABLE "SessionFileBatch" ADD CONSTRAINT "SessionFileBatch_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionFileBatch" ADD CONSTRAINT "SessionFileBatch_classSessionId_classId_fkey" FOREIGN KEY ("classSessionId", "classId") REFERENCES "ClassSession"("id", "classId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionFileBatch" ADD CONSTRAINT "SessionFileBatch_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SessionFile" ADD CONSTRAINT "SessionFile_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SessionFileBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionFile" ADD CONSTRAINT "SessionFile_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionFile" ADD CONSTRAINT "SessionFile_classSessionId_classId_fkey" FOREIGN KEY ("classSessionId", "classId") REFERENCES "ClassSession"("id", "classId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionFile" ADD CONSTRAINT "SessionFile_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
