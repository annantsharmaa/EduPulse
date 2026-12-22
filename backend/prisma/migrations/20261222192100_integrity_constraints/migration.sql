ALTER TABLE "marks" ADD COLUMN "assessmentName" TEXT NOT NULL DEFAULT 'Default';
-- Preserve historical repeated exam types by assigning a distinct legacy name.
UPDATE "marks" SET "assessmentName" = 'Legacy ' || "id";
CREATE UNIQUE INDEX "marks_studentId_subjectId_examType_assessmentName_key" ON "marks"("studentId","subjectId","examType","assessmentName");
ALTER TABLE "marks" ADD CONSTRAINT "marks_valid_score" CHECK ("marks">=0 AND "totalMarks">0 AND "marks"<="totalMarks");
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_positive_max_marks" CHECK ("maxMarks">0);
ALTER TABLE "assignment_submissions" ADD CONSTRAINT "submission_nonnegative_grade" CHECK ("marksObtained" IS NULL OR "marksObtained">=0);
ALTER TABLE "leaves" ADD CONSTRAINT "leaves_valid_dates" CHECK ("endDate">="startDate");
