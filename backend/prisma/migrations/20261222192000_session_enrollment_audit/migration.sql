ALTER TABLE "users" ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "enrollments" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "subjectId" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "enrollments_studentId_subjectId_key" ON "enrollments"("studentId","subjectId");
CREATE INDEX "enrollments_subjectId_isActive_idx" ON "enrollments"("subjectId","isActive");
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Preserve only the existing implicit department/semester access during upgrade.
-- An administrator must review these provisional enrollments before real use.
INSERT INTO "enrollments"("id","studentId","subjectId","updatedAt")
SELECT 'legacy_' || md5(s."id" || ':' || sub."id"),s."id",sub."id",CURRENT_TIMESTAMP
FROM "students" s JOIN "subjects" sub ON s."departmentId"=sub."departmentId"
JOIN "semesters" sem ON sem."id"=sub."semesterId" AND sem."semesterNo"=s."semester";
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");
CREATE INDEX "audit_logs_userId_createdAt_idx" ON "audit_logs"("userId","createdAt");
