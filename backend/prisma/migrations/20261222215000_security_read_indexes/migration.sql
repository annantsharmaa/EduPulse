-- Ordered page reads across all subjects and per-student history avoid sorting
-- the entire attendance table. Existing uniqueness and subject/date indexes
-- remain authoritative for writes and group queries.
CREATE INDEX "attendance_date_id_idx" ON "attendance"("date", "id");
CREATE INDEX "attendance_studentId_date_id_idx" ON "attendance"("studentId", "date", "id");
