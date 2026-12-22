CREATE TYPE "AdmissionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TABLE "admission_applications" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "rollNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "semester" INTEGER NOT NULL,
    "admissionYear" INTEGER NOT NULL,
    "dob" TIMESTAMP(3) NOT NULL,
    "batch" TEXT,
    "status" "AdmissionStatus" NOT NULL DEFAULT 'PENDING',
    "createdBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "studentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "admission_applications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "admission_review_consistency" CHECK (
      ("status" = 'PENDING' AND "reviewedBy" IS NULL AND "reviewedAt" IS NULL AND "studentId" IS NULL AND "rejectionReason" IS NULL) OR
      ("status" = 'APPROVED' AND "reviewedBy" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "studentId" IS NOT NULL AND "rejectionReason" IS NULL) OR
      ("status" = 'REJECTED' AND "reviewedBy" IS NOT NULL AND "reviewedAt" IS NOT NULL AND "studentId" IS NULL AND "rejectionReason" IS NOT NULL)
    ),
    CONSTRAINT "admission_normalized_identity" CHECK ("email" = lower("email") AND "rollNumber" = upper("rollNumber")),
    CONSTRAINT "admission_semester_range" CHECK ("semester" BETWEEN 1 AND 12)
);
CREATE UNIQUE INDEX "admission_applications_email_key" ON "admission_applications"("email");
CREATE UNIQUE INDEX "admission_applications_rollNumber_key" ON "admission_applications"("rollNumber");
CREATE UNIQUE INDEX "admission_applications_studentId_key" ON "admission_applications"("studentId");
CREATE INDEX "admission_applications_status_createdAt_id_idx" ON "admission_applications"("status", "createdAt", "id");
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admission_applications" ADD CONSTRAINT "admission_applications_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
