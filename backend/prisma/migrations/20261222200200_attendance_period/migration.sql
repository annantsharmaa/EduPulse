ALTER TABLE "attendance" ADD COLUMN "period" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_period_valid" CHECK("period" BETWEEN 1 AND 12);
DROP INDEX "attendance_studentId_subjectId_date_key";
CREATE UNIQUE INDEX "attendance_studentId_subjectId_date_period_key" ON "attendance"("studentId","subjectId","date","period");
