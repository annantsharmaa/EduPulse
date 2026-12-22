-- Preserve every existing submission; fail explicitly if duplicates need manual reconciliation.
CREATE UNIQUE INDEX "assignment_submissions_assignmentId_studentId_key" ON "assignment_submissions"("assignmentId", "studentId");
